import { es } from "date-fns/locale";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import type {
  WorkExecution,
  WorkExecutionGoogleSync,
  WorkExecutionStatus,
  WorkExecutionType,
} from "@/lib/crm/types";

/** Visitas y acciones agendadas: módulo sin servidor, lo usan la API y las vistas. */
export const EXECUTION_TZ = "America/Santiago";

/** Una ejecución es puntual: más que esto es un error de tipeo en la fecha. */
export const MAX_EXECUTION_DAYS = 120;

const DAY_MS = 86_400_000;

/** Fechas tal como las escribe la persona, en hora de Chile. */
export type ExecutionSchedule = {
  allDay: boolean;
  /** yyyy-MM-dd */
  startDate: string;
  /** HH:mm; se ignora con `allDay` */
  startTime: string;
  endDate: string;
  endTime: string;
};

export type SerializedExecution = {
  id: string;
  projectId: string;
  type: WorkExecutionType;
  title: string;
  status: WorkExecutionStatus;
  allDay: boolean;
  startAt: string;
  endAt: string;
  responsible: string;
  address: string;
  notes: string;
  googleHtmlLink: string | null;
  googleSync: WorkExecutionGoogleSync;
};

/** Evento de Google Calendar que no es del CRM: solo se muestra. */
export type ExternalCalendarEvent = {
  id: string;
  title: string;
  allDay: boolean;
  startAt: string;
  endAt: string;
  location: string;
  htmlLink: string | null;
};

export function serializeExecution(e: WorkExecution): SerializedExecution {
  return {
    id: e.id,
    projectId: e.projectId,
    type: e.type,
    title: e.title,
    status: e.status,
    allDay: e.allDay,
    startAt: e.startAt.toISOString(),
    endAt: e.endAt.toISOString(),
    responsible: e.responsible,
    address: e.address,
    notes: e.notes,
    googleHtmlLink: e.googleHtmlLink,
    googleSync: e.googleSync,
  };
}

/* ---------- Días como texto yyyy-MM-dd (sin enredos de zona horaria) ---------- */

export function dayInChile(date: Date | string): string {
  return formatInTimeZone(new Date(date), EXECUTION_TZ, "yyyy-MM-dd");
}

/** Mediodía UTC: el mismo día en Chile, con o sin horario de verano. */
export function dayToNoonUtc(day: string): Date {
  return new Date(`${day}T12:00:00.000Z`);
}

export function addDaysToDay(day: string, days: number): string {
  return new Date(dayToNoonUtc(day).getTime() + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

type Span = { allDay: boolean; startAt: Date | string; endAt: Date | string };

/** Primer y último día que ocupa. Terminar a las 00:00 no ocupa el día nuevo. */
export function spanDays(span: Span): { first: string; last: string } {
  const first = dayInChile(span.startAt);
  const end = new Date(span.endAt).getTime();
  const last = dayInChile(
    new Date(span.allDay ? end : Math.max(end - 1, new Date(span.startAt).getTime())),
  );
  return { first, last: last < first ? first : last };
}

export function spanStartTime(span: Span): string | null {
  return span.allDay
    ? null
    : formatInTimeZone(new Date(span.startAt), EXECUTION_TZ, "HH:mm");
}

/* ---------- Formulario ⇄ fechas ---------- */

export function parseSchedule(
  s: ExecutionSchedule,
): { allDay: boolean; startAt: Date; endAt: Date } | { error: string } {
  const startAt = s.allDay
    ? dayToNoonUtc(s.startDate)
    : fromZonedTime(`${s.startDate}T${s.startTime}:00`, EXECUTION_TZ);
  const endAt = s.allDay
    ? dayToNoonUtc(s.endDate)
    : fromZonedTime(`${s.endDate}T${s.endTime}:00`, EXECUTION_TZ);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    return { error: "Fecha u hora inválida" };
  }
  if (s.allDay ? endAt < startAt : endAt <= startAt) {
    return { error: "El término debe ser después del inicio" };
  }
  if (endAt.getTime() - startAt.getTime() > MAX_EXECUTION_DAYS * DAY_MS) {
    return { error: `Una visita o acción puede durar hasta ${MAX_EXECUTION_DAYS} días` };
  }
  return { allDay: s.allDay, startAt, endAt };
}

export function scheduleOf(span: Span): ExecutionSchedule {
  const start = new Date(span.startAt);
  const end = new Date(span.endAt);
  return {
    allDay: span.allDay,
    startDate: dayInChile(start),
    endDate: dayInChile(end),
    startTime: span.allDay ? "09:00" : formatInTimeZone(start, EXECUTION_TZ, "HH:mm"),
    endTime: span.allDay ? "18:00" : formatInTimeZone(end, EXECUTION_TZ, "HH:mm"),
  };
}

/* ---------- Textos ---------- */

/** "vie 8 ene 2027 · 09:00–13:00" / "vie 8 ene 2027 – dom 10 ene 2027 · todo el día" */
export function describeWhen(span: Span): string {
  const start = new Date(span.startAt);
  const end = new Date(span.endAt);
  const day = (d: Date) =>
    formatInTimeZone(d, EXECUTION_TZ, "EEE d MMM yyyy", { locale: es });
  const time = (d: Date) => formatInTimeZone(d, EXECUTION_TZ, "HH:mm");
  const sameDay = dayInChile(start) === dayInChile(end);
  if (span.allDay) {
    return `${sameDay ? day(start) : `${day(start)} – ${day(end)}`} · todo el día`;
  }
  return sameDay
    ? `${day(start)} · ${time(start)}–${time(end)}`
    : `${day(start)} ${time(start)} – ${day(end)} ${time(end)}`;
}

export const EXECUTION_STATUS_LABELS: Record<WorkExecutionStatus, string> = {
  PENDIENTE: "Pendiente",
  REALIZADA: "Realizada",
};

export const EXECUTION_TYPE_LABELS: Record<WorkExecutionType, string> = {
  VISITA: "Visita",
  ACCION: "Acción",
};

export function describeExecution(e: WorkExecution): string {
  return [EXECUTION_TYPE_LABELS[e.type], e.title, describeWhen(e), e.responsible].filter(Boolean).join(" · ");
}

/** Qué cambió, para el historial del proyecto; null si nada visible cambió. */
export function describeExecutionChanges(
  before: WorkExecution,
  after: WorkExecution,
): string | null {
  const changes: string[] = [];
  const text = (label: string, a: string, b: string) => {
    if (a !== b) changes.push(`${label} "${a || "—"}" → "${b || "—"}"`);
  };
  if (before.type !== after.type) {
    changes.push(
      `tipo ${EXECUTION_TYPE_LABELS[before.type]} → ${EXECUTION_TYPE_LABELS[after.type]}`,
    );
  }
  text("nombre", before.title, after.title);
  if (describeWhen(before) !== describeWhen(after)) {
    changes.push(`fecha ${describeWhen(before)} → ${describeWhen(after)}`);
  }
  if (before.status !== after.status) {
    changes.push(
      `estado ${EXECUTION_STATUS_LABELS[before.status]} → ${EXECUTION_STATUS_LABELS[after.status]}`,
    );
  }
  text("responsable", before.responsible, after.responsible);
  text("dirección", before.address, after.address);
  if (before.notes !== after.notes) changes.push("notas editadas");
  return changes.length ? `${after.title}: ${changes.join("; ")}` : null;
}
