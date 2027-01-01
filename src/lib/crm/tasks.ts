import type {
  CrmTask,
  TaskGoogleSync,
  TaskPriority,
  TaskStatus,
} from "@/lib/crm/types";

/** Tareas: módulo sin servidor, lo usan la API y las vistas. */

/** En el orden de las columnas del tablero. */
export const TASK_STATUSES: TaskStatus[] = [
  "POR_REALIZAR",
  "EN_CURSO",
  "EN_REVISION",
  "COMPLETADA",
];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  POR_REALIZAR: "Por realizar",
  EN_CURSO: "En curso",
  EN_REVISION: "En revisión",
  COMPLETADA: "Completada",
};

/** De más a menos urgente. */
export const TASK_PRIORITIES: TaskPriority[] = [
  "URGENTE",
  "ALTA",
  "MEDIA",
  "BAJA",
];

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  URGENTE: "Urgente",
  ALTA: "Alta",
  MEDIA: "Media",
  BAJA: "Baja",
};

/** A qué está enlazada una tarea, con lo necesario para mostrarlo. */
export type TaskLink = {
  kind: "project" | "client";
  id: string;
  name: string;
  /** Nombre del cliente cuando el enlace es a un proyecto */
  clientName: string | null;
  code: string;
};

/** Tarea tal como la reciben las vistas. */
export type TaskItem = {
  id: string;
  /**
   * `followUp`: seguimiento agendado de un proyecto. También está en Google
   * Tasks, pero lo maneja la secuencia de seguimientos del proyecto.
   */
  kind: "task" | "followUp";
  title: string;
  notes: string;
  dueDate: string | null;
  status: TaskStatus;
  /** null en los seguimientos */
  priority: TaskPriority | null;
  responsible: string;
  link: TaskLink | null;
  googleHtmlLink: string | null;
  googleSync: TaskGoogleSync;
  completedAt: string | null;
};

export function isTaskOverdue(
  task: Pick<TaskItem, "dueDate" | "status">,
  today: string,
): boolean {
  return (
    task.status !== "COMPLETADA" && task.dueDate !== null && task.dueDate < today
  );
}

/** "2027-01-05" → "05/01/2027" */
export function formatTaskDay(day: string): string {
  return day.split("-").reverse().join("/");
}

/** Lo que vence antes arriba; a igual fecha, lo más urgente; sin fecha al final. */
export function compareTasks(a: TaskItem, b: TaskItem): number {
  const rank = (t: TaskItem) =>
    t.priority ? TASK_PRIORITIES.indexOf(t.priority) : 2;
  return (
    (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
    rank(a) - rank(b) ||
    a.title.localeCompare(b.title, "es")
  );
}

/** Lo último que se completó, arriba. */
export function compareCompleted(a: TaskItem, b: TaskItem): number {
  return (b.completedAt ?? "").localeCompare(a.completedAt ?? "");
}

export function describeTask(task: CrmTask): string {
  return [
    task.title,
    task.dueDate ? `vence ${formatTaskDay(task.dueDate)}` : "",
    task.responsible,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Qué cambió, para el historial; null si nada visible cambió. */
export function describeTaskChanges(
  before: CrmTask,
  after: CrmTask,
): string | null {
  const changes: string[] = [];
  const change = (label: string, a: string, b: string) => {
    if (a !== b) changes.push(`${label} "${a || "—"}" → "${b || "—"}"`);
  };
  const day = (value: string | null) => (value ? formatTaskDay(value) : "");
  change("nombre", before.title, after.title);
  change("vence", day(before.dueDate), day(after.dueDate));
  change(
    "estado",
    TASK_STATUS_LABELS[before.status],
    TASK_STATUS_LABELS[after.status],
  );
  change(
    "prioridad",
    TASK_PRIORITY_LABELS[before.priority],
    TASK_PRIORITY_LABELS[after.priority],
  );
  change("responsable", before.responsible, after.responsible);
  if (before.notes !== after.notes) changes.push("notas editadas");
  return changes.length ? `${after.title}: ${changes.join("; ")}` : null;
}
