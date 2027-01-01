"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PencilIcon, PlusIcon } from "@/components/crm/LineIcons";
import { TaskFormModal } from "@/components/crm/TaskFormModal";
import {
  errorText,
  PriorityBadge,
  requestTask,
  TaskCheck,
  TaskLinkLabel,
} from "@/components/crm/task-ui";
import {
  compareCompleted,
  compareTasks,
  formatTaskDay,
  isTaskOverdue,
  TASK_STATUS_LABELS,
  type TaskItem,
} from "@/lib/crm/tasks";
import { dayInChile } from "@/lib/crm/work-executions";

/** En el panel lateral se muestran solo las primeras. */
const COMPACT_LIMIT = 4;

/**
 * Tareas de un proyecto (ficha y panel lateral) o de un cliente con las de
 * todos sus proyectos. Son las mismas de la página Tareas.
 */
export function TasksSection({
  projectId,
  clientId,
  compact = false,
}: {
  projectId?: string;
  clientId?: string;
  compact?: boolean;
}) {
  const [tasks, setTasks] = useState<TaskItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ task: TaskItem | null } | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const closeForm = useCallback(() => setForm(null), []);

  useEffect(() => {
    let cancelled = false;
    const query = new URLSearchParams(
      projectId ? { projectId } : { clientId: clientId ?? "" },
    );
    void (async () => {
      try {
        const res = await fetch(`/api/tasks?${query}`);
        const json = (await res.json()) as { tasks?: TaskItem[] };
        if (cancelled) return;
        if (!res.ok) setError("No se pudieron cargar las tareas");
        else setTasks(json.tasks ?? []);
      } catch {
        if (!cancelled) setError("Error de red");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, clientId]);

  function upsert(saved: TaskItem) {
    setTasks((list) => [...(list ?? []).filter((t) => t.id !== saved.id), saved]);
  }

  async function toggle(task: TaskItem) {
    setSavingId(task.id);
    setError(null);
    try {
      const saved = await requestTask("PATCH", task, {
        status: task.status === "COMPLETADA" ? "POR_REALIZAR" : "COMPLETADA",
      });
      upsert(saved!);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSavingId(null);
    }
  }

  const today = dayInChile(new Date());
  const open = (tasks ?? [])
    .filter((t) => t.status !== "COMPLETADA")
    .sort(compareTasks);
  const done = (tasks ?? [])
    .filter((t) => t.status === "COMPLETADA")
    .sort(compareCompleted);
  const sorted = [...open, ...done];
  const visible = compact && !showAll ? sorted.slice(0, COMPACT_LIMIT) : sorted;
  const hidden = sorted.length - visible.length;

  return (
    <section
      className={
        compact ? "space-y-2" : "rounded-xl border border-border bg-surface p-5"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-foreground">
          Tareas{" "}
          {tasks ? (
            <span className="text-xs font-normal text-muted">
              ({open.length} {open.length === 1 ? "pendiente" : "pendientes"})
            </span>
          ) : null}
        </h3>
        <div className="flex items-center gap-3">
          <Link
            href="/tareas"
            className="text-xs text-primary-text hover:underline"
          >
            Ver todas
          </Link>
          <button
            type="button"
            onClick={() => setForm({ task: null })}
            className="inline-flex items-center gap-1 rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover"
          >
            <PlusIcon size={14} />
            Nueva tarea
          </button>
        </div>
      </div>

      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
      {tasks === null ? (
        error ? null : <p className="mt-2 text-sm text-muted">Cargando…</p>
      ) : sorted.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Aún no hay tareas.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {visible.map((task) => {
            const overdue = isTaskOverdue(task, today);
            const isDone = task.status === "COMPLETADA";
            return (
              <li key={task.id} className="flex items-start gap-3 py-3">
                {task.kind === "task" ? (
                  <TaskCheck
                    task={task}
                    disabled={savingId !== null}
                    onToggle={() => void toggle(task)}
                  />
                ) : (
                  <span aria-hidden className="w-6 shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <p
                    className={`break-words text-sm font-medium ${isDone ? "text-muted line-through" : "text-foreground"}`}
                  >
                    {task.title}
                  </p>
                  {clientId && task.link?.kind === "project" ? (
                    <div className="text-xs">
                      <TaskLinkLabel task={task} />
                    </div>
                  ) : null}
                  <p className="text-xs text-muted">
                    {TASK_STATUS_LABELS[task.status]}
                    {task.dueDate ? (
                      <span className={overdue ? "font-medium text-danger" : ""}>
                        {" · "}
                        {overdue ? "Venció" : "Vence"}{" "}
                        {formatTaskDay(task.dueDate)}
                      </span>
                    ) : null}
                    {task.responsible ? ` · ${task.responsible}` : ""}
                  </p>
                </div>
                {!isDone ? <PriorityBadge priority={task.priority} /> : null}
                {task.kind === "task" ? (
                  <button
                    type="button"
                    onClick={() => setForm({ task })}
                    aria-label={`Editar ${task.title}`}
                    title="Editar tarea"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text"
                  >
                    <PencilIcon />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {compact && (hidden > 0 || showAll) ? (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="text-xs text-primary-text hover:underline"
        >
          {showAll ? "Ver menos" : `Ver ${hidden} más`}
        </button>
      ) : null}

      {form ? (
        <TaskFormModal
          task={form.task}
          fixedProjectId={projectId}
          fixedClientId={clientId}
          onClose={closeForm}
          onSaved={(saved) => {
            upsert(saved);
            closeForm();
          }}
          onDeleted={(id) => {
            setTasks((list) => (list ?? []).filter((t) => t.id !== id));
            closeForm();
          }}
        />
      ) : null}
    </section>
  );
}
