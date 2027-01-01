import { createHash } from "node:crypto";
import type { tasks_v1 } from "googleapis";
import { recordAudit } from "@/lib/crm/audit";
import { shortEntityCode } from "@/lib/crm/project-codes";
import {
  isTaskVisible,
  loadTaskContext,
  taskLink,
  type TaskContext,
} from "@/lib/crm/task-items";
import { describeTask, describeTaskChanges } from "@/lib/crm/tasks";
import type { AuditAction, CrmTask } from "@/lib/crm/types";
import { db } from "@/lib/db";
import { getAppUrl } from "@/lib/env";
import { isGoogleConfigured } from "@/lib/google/auth";
import {
  crmTaskIdOf,
  getGoogleTask,
  listOpenGoogleTasks,
  readGoogleTask,
  removeGoogleTask,
  saveGoogleTask,
} from "@/lib/google/crm-tasks";

/** Autor que se ve en el historial cuando el cambio se hizo en Google. */
const GOOGLE_ACTOR = "Google Tasks";
/** Envíos pendientes que se reintentan por sincronización. */
const MAX_RETRIES_PER_SYNC = 15;
/** Un pendiente más nuevo puede estar enviándose ahora mismo. */
const RETRY_AFTER_MS = 60_000;
const IMPORT_BATCH = 20;

type GoogleTask = tasks_v1.Schema$Task;

/** Historial del proyecto (o registro del cliente) al que pertenece la tarea. */
export async function auditTask(
  action: Extract<AuditAction, "TASK_CREATE" | "TASK_UPDATE" | "TASK_DELETE">,
  actorEmail: string,
  task: CrmTask,
  detail: string,
  context: TaskContext,
): Promise<void> {
  const link = taskLink(task, context);
  await recordAudit({
    action,
    actorEmail,
    target: link?.id ?? task.id,
    detail: link ? `${link.code}: ${detail}` : detail,
  });
}

/**
 * Envía la tarea a Google. Si falla, queda guardada en el CRM como pendiente
 * de envío y se reintenta al abrir Tareas o el Calendario.
 */
export async function pushTask(
  task: CrmTask,
  context: TaskContext,
): Promise<CrmTask> {
  try {
    if (!isGoogleConfigured()) throw new Error("Google no está configurado");
    const link = taskLink(task, context);
    const saved = await saveGoogleTask(task, {
      linkLine: link
        ? `${link.kind === "project" ? "Proyecto" : "Cliente"}: ${link.name} (${shortEntityCode(link.code)})`.replace(
            /\s+/g,
            " ",
          )
        : null,
      url: `${getAppUrl()}/tareas?tarea=${task.id}`,
    });
    return await db.updateTask(task.id, {
      googleTaskId: saved.task.id ?? task.googleTaskId,
      googleTaskListId: saved.listId,
      googleHtmlLink: saved.task.webViewLink ?? null,
      googleVersion: saved.task.updated ?? null,
      googleSync: "SYNCED",
    });
  } catch (error) {
    if (isGoogleConfigured()) console.error("pushTask failed", task.id, error);
    return task.googleSync === "PENDING"
      ? task
      : db.updateTask(task.id, { googleSync: "PENDING" });
  }
}

/** Quita la tarea de Google. Lanza si Google no responde. */
export async function removeTaskFromGoogle(task: CrmTask): Promise<void> {
  if (!isGoogleConfigured() || !task.googleTaskId || !task.googleTaskListId) {
    return;
  }
  await removeGoogleTask(task.googleTaskId, task.googleTaskListId);
}

/**
 * Las tareas abiertas de un proyecto o cliente en la papelera salen de Google.
 * Quedan pendientes de envío: si se restaura, vuelven solas.
 */
export async function withdrawTasks(owner: {
  projectId?: string;
  clientId?: string;
}): Promise<void> {
  try {
    const tasks = (await db.listTasks()).filter(
      (t) =>
        t.googleSync === "SYNCED" &&
        t.status !== "COMPLETADA" &&
        (owner.projectId
          ? t.projectId === owner.projectId
          : t.clientId === owner.clientId),
    );
    for (const task of tasks) {
      await removeTaskFromGoogle(task);
      await db.updateTask(task.id, {
        googleTaskId: null,
        googleTaskListId: null,
        googleHtmlLink: null,
        googleVersion: null,
        googleSync: "PENDING",
      });
    }
  } catch (error) {
    console.error("withdrawTasks failed", owner, error);
  }
}

/** Trae al CRM lo que se cambió en Google. `null`: Google no la encuentra. */
async function pullTask(
  taskId: string,
  google: GoogleTask | null,
  context: TaskContext,
): Promise<void> {
  // Lectura fresca: la lista puede venir de caché y el cambio ser del CRM.
  const current = await db.getTaskById(taskId);
  if (!current || current.googleSync !== "SYNCED") return;
  if (google && google.id !== current.googleTaskId) return;

  if (google?.deleted && current.status !== "COMPLETADA") {
    await db.deleteTask(current.id);
    await auditTask(
      "TASK_DELETE",
      GOOGLE_ACTOR,
      current,
      describeTask(current),
      context,
    );
    return;
  }
  if (!google || google.deleted) {
    await db.updateTask(current.id, { googleSync: "REMOVED" });
    return;
  }

  // Igual, o más vieja que lo último que envió el CRM: nada que traer.
  const version = google.updated ?? null;
  if (version === current.googleVersion) return;
  if (version && current.googleVersion && version < current.googleVersion) {
    return;
  }

  const { title, notes, dueDate, completed } = readGoogleTask(google);
  const wasCompleted = current.status === "COMPLETADA";
  const after = await db.updateTask(current.id, {
    title: title || current.title,
    notes,
    dueDate,
    status: completed
      ? "COMPLETADA"
      : wasCompleted
        ? "POR_REALIZAR"
        : current.status,
    completedAt: completed
      ? (current.completedAt ?? new Date(google.completed ?? Date.now()))
      : null,
    googleHtmlLink: google.webViewLink ?? current.googleHtmlLink,
    googleVersion: version,
  });
  const changes = describeTaskChanges(current, after);
  if (changes) {
    await auditTask("TASK_UPDATE", GOOGLE_ACTOR, after, changes, context);
  }
}

/** Trae una tarea anotada directamente en Google. */
async function importGoogleTask(
  google: GoogleTask,
  listId: string,
  context: TaskContext,
): Promise<void> {
  const ownId = crmTaskIdOf(google);
  const own = ownId ? await db.getTaskById(ownId) : null;
  if (own) {
    // La creó el CRM pero se perdió la respuesta de Google: se reconoce aquí
    // en vez de crearla dos veces.
    if (!own.googleTaskId && own.googleSync === "PENDING") {
      await db.updateTask(own.id, {
        googleTaskId: google.id,
        googleTaskListId: listId,
        googleVersion: google.updated ?? null,
      });
    }
    return;
  }

  const { title, notes, dueDate } = readGoogleTask(google);
  if (!title && !notes) return;
  // Los seguimientos anteriores traen el enlace a la ficha de su proyecto.
  const projectId = notes.match(/\/proyectos\/([A-Za-z0-9_-]+)/)?.[1];
  // Id fijo: dos sincronizaciones a la vez no la traen dos veces.
  const id = `tsk_g${createHash("sha256").update(google.id!).digest("hex").slice(0, 24)}`;
  await db.importTask(id, {
    title: title || notes.split("\n")[0].slice(0, 200),
    notes,
    dueDate,
    status: "POR_REALIZAR",
    priority: "MEDIA",
    responsible: "",
    projectId: projectId && context.projects.has(projectId) ? projectId : null,
    clientId: null,
    googleTaskId: google.id!,
    googleTaskListId: listId,
    googleHtmlLink: google.webViewLink ?? null,
    googleVersion: google.updated ?? null,
    googleSync: "SYNCED",
    completedAt: null,
  });
}

/**
 * Pone de acuerdo el CRM y Google Tasks: trae las tareas nuevas y los cambios
 * hechos en Google, y reintenta los envíos pendientes. Solo escribe en la base
 * lo que cambió.
 */
export async function syncTasksWithGoogle(): Promise<void> {
  const context = await loadTaskContext();
  const google = await listOpenGoogleTasks();
  const openById = new Map(
    google.tasks.flatMap((t) => (t.id ? [[t.id, t] as const] : [])),
  );
  const tasks = (await db.listTasks()).filter((t) =>
    isTaskVisible(t, context),
  );

  for (const task of tasks) {
    if (task.googleSync !== "SYNCED" || !task.googleTaskId) continue;
    const open = openById.get(task.googleTaskId);
    if (open) {
      if (open.updated !== task.googleVersion) {
        await pullTask(task.id, open, context);
      }
    } else if (task.status !== "COMPLETADA") {
      // Estaba abierta y ya no aparece: se completó o se borró en Google.
      await pullTask(
        task.id,
        await getGoogleTask(task.googleTaskId, task.googleTaskListId!),
        context,
      );
    }
  }

  const known = new Set(
    (await db.listTasks()).flatMap((t) =>
      t.googleTaskId ? [t.googleTaskId] : [],
    ),
  );
  let unknown = [...openById.values()].filter((t) => !known.has(t.id!));
  if (unknown.length > 0) {
    // Los seguimientos vigentes se muestran desde su proyecto.
    const followUps = new Set(
      [
        ...context.projects.values(),
        ...(await db.listTrashedProjects()),
      ].map((p) => p.followUpTaskId),
    );
    unknown = unknown.filter((t) => !followUps.has(t.id!));
    for (let i = 0; i < unknown.length; i += IMPORT_BATCH) {
      await Promise.all(
        unknown
          .slice(i, i + IMPORT_BATCH)
          .map((t) => importGoogleTask(t, google.listId, context)),
      );
    }
  }

  const isWaiting = (t: CrmTask) =>
    t.googleSync === "PENDING" &&
    Date.now() - t.updatedAt.getTime() > RETRY_AFTER_MS;
  for (const task of tasks.filter(isWaiting).slice(0, MAX_RETRIES_PER_SYNC)) {
    const fresh = await db.getTaskById(task.id);
    if (!fresh || !isWaiting(fresh)) continue;
    // Tocarla la reserva: otra sincronización simultánea no la envía también.
    const pushed = await pushTask(await db.updateTask(fresh.id, {}), context);
    // Si Google está caído no tiene sentido insistir con el resto.
    if (pushed.googleSync === "PENDING") break;
  }
}
