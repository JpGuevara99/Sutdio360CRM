import type { calendar_v3 } from "googleapis";
import { recordAudit } from "@/lib/crm/audit";
import { clientFullName } from "@/lib/crm/labels";
import { shortEntityCode } from "@/lib/crm/project-codes";
import {
  describeExecutionChanges,
  spanDays,
  type ExternalCalendarEvent,
} from "@/lib/crm/work-executions";
import type { Client, Project, WorkExecution } from "@/lib/crm/types";
import { db } from "@/lib/db";
import { getAppUrl } from "@/lib/env";
import { isGoogleConfigured } from "@/lib/google/auth";
import {
  EXECUTION_EVENT_KEY,
  listRecentCalendarEvents,
} from "@/lib/google/calendar";
import {
  deleteExecutionEvent,
  eventSpan,
  executionEventId,
  getExecutionEvent,
  pushExecutionEvent,
  readExecutionEvent,
  type ExecutionProjectInfo,
} from "@/lib/google/execution-events";

/** Autor que se ve en el historial cuando el cambio se hizo en Google. */
const GOOGLE_ACTOR = "Google Calendar";
/** Envíos pendientes que se reintentan por sincronización. */
const MAX_RETRIES_PER_SYNC = 15;

type ProjectWithClient = Project & { client: Client };

function projectInfo(project: ProjectWithClient): ExecutionProjectInfo {
  return {
    label: `${clientFullName(project.client)} (${shortEntityCode(project.publicCode)})`,
    url: `${getAppUrl()}/proyectos/${project.id}#ejecuciones`,
  };
}

/**
 * Envía la ejecución a Google. Si falla, la ejecución queda guardada en el CRM
 * como pendiente de envío y se reintenta al abrir el calendario.
 */
export async function pushExecution(
  execution: WorkExecution,
  project: ProjectWithClient,
): Promise<WorkExecution> {
  if (!isGoogleConfigured()) {
    return execution.googleSync === "PENDING"
      ? execution
      : db.updateWorkExecution(execution.id, { googleSync: "PENDING" });
  }
  try {
    const event = await pushExecutionEvent(execution, projectInfo(project));
    return await db.updateWorkExecution(execution.id, {
      googleEventId: event.id ?? executionEventId(execution.id),
      googleHtmlLink: event.htmlLink ?? null,
      googleVersion: event.updated ?? null,
      googleSync: "SYNCED",
    });
  } catch (error) {
    console.error("pushExecution failed", execution.id, error);
    return execution.googleSync === "PENDING"
      ? execution
      : db.updateWorkExecution(execution.id, { googleSync: "PENDING" });
  }
}

/** Quita el evento de Google. Lanza si Google no responde. */
export async function removeExecutionEvent(
  execution: WorkExecution,
): Promise<void> {
  if (!isGoogleConfigured()) return;
  // Sin googleEventId puede haber un envío que llegó a Google y cuya respuesta
  // se perdió: el id es predecible, así que se borra igual.
  await deleteExecutionEvent(
    execution.googleEventId ?? executionEventId(execution.id),
  );
}

/**
 * Un proyecto en la papelera no debe seguir en la agenda de Google. Sus
 * ejecuciones quedan pendientes de envío: si se restaura, vuelven solas.
 */
export async function withdrawProjectExecutions(
  projectId: string,
): Promise<void> {
  try {
    const executions = (await db.listWorkExecutions()).filter(
      (e) => e.projectId === projectId && e.googleSync === "SYNCED",
    );
    for (const execution of executions) {
      await removeExecutionEvent(execution);
      await db.updateWorkExecution(execution.id, { googleSync: "PENDING" });
    }
  } catch (error) {
    console.error("withdrawProjectExecutions failed", projectId, error);
  }
}

/** Trae al CRM lo que se cambió en Google. */
async function pullFromGoogle(
  executionId: string,
  event: calendar_v3.Schema$Event | null,
  project: ProjectWithClient,
): Promise<boolean> {
  // Lectura fresca: la lista puede venir de caché y el cambio ser del CRM.
  const current = await db.getWorkExecutionById(executionId);
  if (!current || current.googleSync === "PENDING") return false;

  if (!event) {
    if (current.googleSync === "REMOVED") return false;
    await db.updateWorkExecution(current.id, { googleSync: "REMOVED" });
    await recordAudit({
      action: "WORK_EXECUTION_UPDATE",
      actorEmail: GOOGLE_ACTOR,
      target: current.projectId,
      detail: `${project.publicCode}: ${current.title}: el evento se borró en Google Calendar`,
    });
    return true;
  }

  const version = event.updated ?? null;
  if (current.googleSync === "SYNCED" && current.googleVersion === version) {
    return false;
  }
  const after = await db.updateWorkExecution(current.id, {
    ...readExecutionEvent(event, current, projectInfo(project)),
    googleVersion: version,
    googleHtmlLink: event.htmlLink ?? current.googleHtmlLink,
    googleSync: "SYNCED",
  });
  const changes = describeExecutionChanges(current, after);
  if (changes) {
    await recordAudit({
      action: "WORK_EXECUTION_UPDATE",
      actorEmail: GOOGLE_ACTOR,
      target: current.projectId,
      detail: `${project.publicCode}: ${changes}`,
    });
  }
  return true;
}

function toExternal(
  event: calendar_v3.Schema$Event,
): ExternalCalendarEvent | null {
  const span = eventSpan(event);
  if (!event.id || !span || event.status === "cancelled") return null;
  if (event.eventType === "workingLocation" || event.eventType === "birthday") {
    return null;
  }
  // La agenda la ve todo el equipo: de un evento privado solo el horario.
  const isPrivate =
    event.visibility === "private" || event.visibility === "confidential";
  return {
    id: event.id,
    title: isPrivate ? "Ocupado" : event.summary?.trim() || "(sin título)",
    allDay: span.allDay,
    startAt: span.startAt.toISOString(),
    endAt: span.endAt.toISOString(),
    location: isPrivate ? "" : (event.location ?? ""),
    htmlLink: isPrivate ? null : (event.htmlLink ?? null),
  };
}

/**
 * Pone de acuerdo el CRM y Google para los días [from, to] (yyyy-MM-dd):
 * reintenta envíos pendientes, trae cambios hechos en Google y devuelve los
 * demás eventos de esa agenda. Solo escribe en la base lo que cambió.
 */
export async function syncExecutionsWithGoogle(
  from: string,
  to: string,
): Promise<{ external: ExternalCalendarEvent[] }> {
  const projects = new Map((await db.listProjects()).map((p) => [p.id, p]));
  const executions = (await db.listWorkExecutions()).filter((e) =>
    projects.has(e.projectId),
  );

  for (const execution of executions
    .filter((e) => e.googleSync === "PENDING")
    .slice(0, MAX_RETRIES_PER_SYNC)) {
    const fresh = await db.getWorkExecutionById(execution.id);
    if (fresh?.googleSync !== "PENDING") continue;
    const pushed = await pushExecution(fresh, projects.get(fresh.projectId)!);
    // Si Google está caído no tiene sentido insistir con el resto.
    if (pushed.googleSync === "PENDING") break;
  }

  const { events } = await listRecentCalendarEvents({
    timeMin: new Date(`${from}T00:00:00.000Z`),
    // Chile va detrás de UTC: un día extra cubre la noche del último día.
    timeMax: new Date(new Date(`${to}T12:00:00.000Z`).getTime() + 86_400_000),
  });
  const eventsById = new Map(
    events.flatMap((e) => (e.id ? [[e.id, e] as const] : [])),
  );

  const ownEventIds = new Set<string>();
  for (const execution of executions) {
    const eventId = execution.googleEventId ?? executionEventId(execution.id);
    ownEventIds.add(eventId);
    if (execution.googleSync === "PENDING") continue;

    const project = projects.get(execution.projectId)!;
    const listed = eventsById.get(eventId);
    if (listed) {
      if (
        execution.googleSync === "REMOVED" ||
        listed.updated !== execution.googleVersion
      ) {
        await pullFromGoogle(execution.id, listed, project);
      }
      continue;
    }
    // Debía estar en estos días y no está: se movió a otra fecha o se borró.
    const days = spanDays(execution);
    if (
      execution.googleSync === "SYNCED" &&
      days.first <= to &&
      days.last >= from
    ) {
      await pullFromGoogle(
        execution.id,
        await getExecutionEvent(eventId),
        project,
      );
    }
  }

  // Las citas que ya son un proyecto se muestran como visitas del CRM.
  const visitEventIds = new Set(
    [...projects.values()].map((p) => p.calendarEventId),
  );
  const external = events.flatMap((event) => {
    if (!event.id || ownEventIds.has(event.id) || visitEventIds.has(event.id)) {
      return [];
    }
    // Ejecución recién creada en otra pestaña, o de un proyecto en la papelera.
    const ownerId = event.extendedProperties?.private?.[EXECUTION_EVENT_KEY];
    if (ownerId && event.id === executionEventId(ownerId)) return [];
    const item = toExternal(event);
    return item ? [item] : [];
  });

  return { external };
}
