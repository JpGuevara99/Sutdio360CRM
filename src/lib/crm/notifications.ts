import { compareTasks, formatTaskDay, type TaskItem } from "@/lib/crm/tasks";
import type { WorkExecution } from "@/lib/crm/types";
import {
  EXECUTION_TYPE_LABELS,
  dayInChile,
  spanDays,
  spanStartTime,
} from "@/lib/crm/work-executions";

/** Notificaciones de la barra general: módulo sin servidor. */

export type NotificationGroup = "agenda" | "today" | "late";

export type NotificationItem = {
  /** Cambia si cambia la fecha: lo reagendado vuelve a aparecer como nuevo */
  key: string;
  group: NotificationGroup;
  title: string;
  detail: string;
  href: string;
  /** Hora de inicio de lo agendado para hoy, para el recordatorio */
  startAt: string | null;
};

export const NOTIFICATION_GROUPS: { id: NotificationGroup; label: string }[] = [
  { id: "agenda", label: "Agenda de hoy" },
  { id: "today", label: "Tareas para hoy" },
  { id: "late", label: "Atrasadas" },
];

type AgendaProject = {
  id: string;
  name: string;
  clientName: string;
  visits: { id: string; scheduledAt: Date }[];
};

/** Visitas y acciones de hoy, tareas que vencen hoy y tareas atrasadas. */
export function buildNotifications({
  today,
  projects,
  executions,
  tasks,
}: {
  today: string;
  projects: AgendaProject[];
  executions: WorkExecution[];
  tasks: TaskItem[];
}): NotificationItem[] {
  const projectsById = new Map(projects.map((p) => [p.id, p]));
  const where = (p: AgendaProject) =>
    p.name.includes(p.clientName) ? p.name : `${p.name} · ${p.clientName}`;

  const visits = projects.flatMap((project) =>
    project.visits
      .filter((visit) => dayInChile(visit.scheduledAt) === today)
      .map((visit) => {
        const startAt = visit.scheduledAt.toISOString();
        const time = spanStartTime({ allDay: false, startAt, endAt: startAt });
        return {
          key: `visit:${visit.id}:${startAt}`,
          group: "agenda" as const,
          title: `${time} · Visita de cliente`,
          detail: where(project),
          href: `/proyectos/${project.id}`,
          startAt,
        };
      }),
  );

  const scheduled = executions.flatMap((execution) => {
    const project = projectsById.get(execution.projectId);
    const { first, last } = spanDays(execution);
    if (!project || execution.status !== "PENDIENTE") return [];
    if (first > today || last < today) return [];
    const time = first === today ? spanStartTime(execution) : null;
    const startAt = execution.startAt.toISOString();
    return [
      {
        key: `execution:${execution.id}:${startAt}:${today}`,
        group: "agenda" as const,
        title: `${time ?? "Todo el día"} · ${EXECUTION_TYPE_LABELS[execution.type]}: ${execution.title}`,
        detail: where(project),
        href: `/proyectos/${project.id}`,
        startAt: time ? startAt : null,
      },
    ];
  });

  const due = tasks
    .filter((t) => t.status !== "COMPLETADA" && t.dueDate && t.dueDate <= today)
    .sort(compareTasks)
    .map((task): NotificationItem => {
      const late = task.dueDate! < today;
      return {
        key: `task:${task.id}:${task.dueDate}:${late ? "late" : "today"}`,
        group: late ? "late" : "today",
        title: task.title,
        detail: [
          late ? `Venció el ${formatTaskDay(task.dueDate!)}` : "Vence hoy",
          task.link?.name,
        ]
          .filter(Boolean)
          .join(" · "),
        // Los seguimientos se manejan en la ficha del proyecto.
        href:
          task.kind === "followUp" && task.link
            ? `/proyectos/${task.link.id}`
            : `/tareas?tarea=${encodeURIComponent(task.id)}`,
        startAt: null,
      };
    });

  return [
    ...[...visits, ...scheduled].sort((a, b) =>
      (a.startAt ?? "").localeCompare(b.startAt ?? ""),
    ),
    ...due,
  ];
}
