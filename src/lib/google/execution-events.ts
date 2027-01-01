import type { calendar_v3 } from "googleapis";
import { addDaysToDay, dayInChile, dayToNoonUtc, EXECUTION_TZ } from "@/lib/crm/work-executions";
import type { WorkExecution } from "@/lib/crm/types";
import { getCalendarId } from "@/lib/google/auth";
import { EXECUTION_EVENT_KEY, getCalendarClient } from "@/lib/google/calendar";

/**
 * Eventos de Google Calendar que representan ejecuciones del CRM. Llevan una
 * marca privada (EXECUTION_EVENT_KEY) para que la sincronización de citas no
 * los confunda con una reserva de un cliente nuevo.
 */

const DONE_PREFIX = "✓ ";

/** Id fijo por ejecución: reintentar un envío nunca duplica el evento. */
export function executionEventId(executionId: string): string {
  // Google solo acepta a-v y 0-9; el id del CRM es "exe_" + hexadecimal.
  return `crm${executionId.replace(/^exe_/, "").toLowerCase().replace(/[^a-v0-9]/g, "")}`;
}

function httpStatus(error: unknown): number | null {
  const e = error as { code?: number | string; response?: { status?: number } };
  const status = e?.response?.status ?? Number(e?.code);
  return Number.isFinite(status) ? Number(status) : null;
}

function isGone(error: unknown): boolean {
  const status = httpStatus(error);
  return status === 404 || status === 410;
}

export type ExecutionProjectInfo = {
  /** "Juan Pérez (P12)": va después del nombre de la ejecución en Google */
  label: string;
  url: string;
};

function toEventBody(
  e: WorkExecution,
  project: ExecutionProjectInfo,
): calendar_v3.Schema$Event {
  const point = (
    date: Date,
    addDays: number,
  ): calendar_v3.Schema$EventDateTime =>
    // El campo que no se usa va en null: así un cambio de "todo el día" a una
    // hora (o al revés) no deja los dos puestos.
    e.allDay
      ? { date: addDaysToDay(dayInChile(date), addDays), dateTime: null, timeZone: null }
      : { dateTime: date.toISOString(), timeZone: EXECUTION_TZ, date: null };
  return {
    summary: `${e.status === "REALIZADA" ? DONE_PREFIX : ""}${e.title} — ${project.label}`,
    location: e.address,
    description: [
      e.responsible ? `Responsable: ${e.responsible}` : "",
      e.notes,
      `Ver en el CRM: ${project.url}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    start: point(e.startAt, 0),
    // En Google el término de un evento de día completo es exclusivo.
    end: point(e.endAt, 1),
    status: "confirmed",
    extendedProperties: { private: { [EXECUTION_EVENT_KEY]: e.id } },
  };
}

/** Crea o actualiza el evento. No invita a nadie ni envía correos. */
export async function pushExecutionEvent(
  e: WorkExecution,
  project: ExecutionProjectInfo,
): Promise<calendar_v3.Schema$Event> {
  const { events } = getCalendarClient();
  const calendarId = getCalendarId();
  const requestBody = toEventBody(e, project);
  const id = e.googleEventId ?? executionEventId(e.id);

  const patch = async () =>
    (await events.patch({ calendarId, eventId: id, requestBody, sendUpdates: "none" })).data;
  const insert = async () =>
    (
      await events.insert({
        calendarId,
        requestBody: { ...requestBody, id },
        sendUpdates: "none",
      })
    ).data;

  if (e.googleEventId) {
    try {
      return await patch();
    } catch (error) {
      if (!isGone(error)) throw error;
      return insert();
    }
  }
  try {
    return await insert();
  } catch (error) {
    // 409: ya existía (o estaba borrado): se actualiza y se reactiva.
    if (httpStatus(error) !== 409) throw error;
    return patch();
  }
}

export async function deleteExecutionEvent(eventId: string): Promise<void> {
  try {
    await getCalendarClient().events.delete({
      calendarId: getCalendarId(),
      eventId,
      sendUpdates: "none",
    });
  } catch (error) {
    if (!isGone(error)) throw error;
  }
}

/** El evento, o null si fue borrado en Google. */
export async function getExecutionEvent(
  eventId: string,
): Promise<calendar_v3.Schema$Event | null> {
  try {
    const { data } = await getCalendarClient().events.get({
      calendarId: getCalendarId(),
      eventId,
    });
    return data.status === "cancelled" ? null : data;
  } catch (error) {
    if (isGone(error)) return null;
    throw error;
  }
}

/** Fechas de un evento en el formato del CRM; null si no trae fechas. */
export function eventSpan(
  event: calendar_v3.Schema$Event,
): { allDay: boolean; startAt: Date; endAt: Date } | null {
  if (event.start?.date) {
    const last = event.end?.date
      ? addDaysToDay(event.end.date, -1)
      : event.start.date;
    return {
      allDay: true,
      startAt: dayToNoonUtc(event.start.date),
      endAt: dayToNoonUtc(last < event.start.date ? event.start.date : last),
    };
  }
  if (!event.start?.dateTime) return null;
  const startAt = new Date(event.start.dateTime);
  return {
    allDay: false,
    startAt,
    endAt: event.end?.dateTime ? new Date(event.end.dateTime) : startAt,
  };
}

/**
 * Lo que se trae de Google cuando alguien mueve o edita el evento allá:
 * nombre, fechas y dirección. Responsable y notas se editan solo en el CRM.
 */
export function readExecutionEvent(
  event: calendar_v3.Schema$Event,
  current: WorkExecution,
  project: ExecutionProjectInfo,
): Pick<WorkExecution, "title" | "allDay" | "startAt" | "endAt" | "address"> {
  let title = (event.summary ?? "").trim();
  if (title.startsWith(DONE_PREFIX.trim())) title = title.slice(1).trim();
  const suffix = `— ${project.label}`;
  if (title.endsWith(suffix)) title = title.slice(0, -suffix.length).trim();
  // El cliente pudo cambiar de nombre en el CRM después del último envío:
  // el sufijo viejo igual termina en "(P12)".
  else title = title.replace(/\s+— [^—]*\(P\d+\)$/, "").trim();
  return {
    title: title || current.title,
    address: (event.location ?? "").trim(),
    ...(eventSpan(event) ?? {
      allDay: current.allDay,
      startAt: current.startAt,
      endAt: current.endAt,
    }),
  };
}
