"use client";

import Link from "next/link";
import { EntityCode } from "@/components/crm/EntityCode";
import { CheckIcon } from "@/components/crm/LineIcons";
import { notifyProjectHistoryChanged } from "@/components/crm/ProjectHistoryPanel";
import { notifyTasksChanged } from "@/lib/crm/task-events";
import { TASK_PRIORITY_LABELS, type TaskItem } from "@/lib/crm/tasks";
import type { TaskPriority } from "@/lib/crm/types";

/* Piezas que comparten la página Tareas, las fichas y el Calendario. */

/** Crea (sin `id`), edita o elimina. Lanza con un mensaje para mostrar. */
export async function requestTask(
  method: "POST" | "PATCH" | "DELETE",
  task: TaskItem | null,
  body?: Record<string, unknown>,
): Promise<TaskItem | null> {
  let res: Response;
  let json: { task?: TaskItem; error?: string };
  try {
    res = await fetch(task ? `/api/tasks/${task.id}` : "/api/tasks", {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    json = (await res.json()) as typeof json;
  } catch {
    throw new Error("Error de red");
  }
  if (!res.ok) throw new Error(json.error ?? "No se pudo guardar");
  for (const item of [task, json.task]) {
    if (item?.link?.kind === "project") notifyProjectHistoryChanged(item.link.id);
  }
  notifyTasksChanged();
  return json.task ?? null;
}

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "No se pudo guardar";

const PRIORITY_TONE: Record<TaskPriority, string> = {
  URGENTE: "bg-danger-soft text-danger",
  ALTA: "bg-warning-soft text-warning",
  MEDIA: "bg-primary-soft text-primary-text",
  BAJA: "bg-surface-muted text-muted-strong",
};

export function PriorityBadge({ priority }: { priority: TaskPriority | null }) {
  return (
    <span
      className={`inline-block shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${
        priority ? PRIORITY_TONE[priority] : "bg-primary-soft text-primary-text"
      }`}
    >
      {priority ? TASK_PRIORITY_LABELS[priority] : "Seguimiento"}
    </span>
  );
}

export function TaskCheck({
  task,
  disabled,
  onToggle,
}: {
  task: TaskItem;
  disabled: boolean;
  onToggle: () => void;
}) {
  const done = task.status === "COMPLETADA";
  const label = done ? "Volver a pendiente" : "Marcar como completada";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={`${label}: ${task.title}`}
      title={label}
      disabled={disabled}
      onClick={onToggle}
      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition disabled:opacity-50 ${
        done
          ? "border-success-solid bg-success-solid text-white"
          : "border-muted text-transparent hover:border-success-solid hover:text-success"
      }`}
    >
      <CheckIcon size={13} />
    </button>
  );
}

/** Proyecto o cliente al que pertenece, con enlace a su ficha. */
export function TaskLinkLabel({ task }: { task: TaskItem }) {
  const { link } = task;
  if (!link) return <span className="text-muted">General</span>;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Link
        href={`/${link.kind === "project" ? "proyectos" : "clientes"}/${link.id}`}
        title={[link.name, link.clientName].filter(Boolean).join(" · ")}
        className="min-w-0 truncate text-primary-text hover:underline"
      >
        {link.name}
      </Link>
      <EntityCode code={link.code} />
    </span>
  );
}
