"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarStepButton } from "@/components/crm/CalendarStepButton";
import type { ClientOption } from "@/components/crm/ClientPicker";
import { PencilIcon, PlusIcon } from "@/components/crm/LineIcons";
import type { OptimizerProjectOption } from "@/components/crm/ProjectPicker";
import { TaskFormModal } from "@/components/crm/TaskFormModal";
import {
  errorText,
  PriorityBadge,
  requestTask,
  TaskCheck,
  TaskLinkLabel,
} from "@/components/crm/task-ui";
import {
  addMonths,
  capitalize,
  formatDay,
  visibleDays,
  WEEKDAYS,
} from "@/lib/crm/calendar-days";
import { SYNC_TASKS_EVENT } from "@/lib/crm/task-events";
import {
  compareTasks,
  formatTaskDay,
  isTaskOverdue,
  type TaskItem,
} from "@/lib/crm/tasks";

/** Cada sincronización lee la base (plan gratuito): no más seguido que esto. */
const SYNC_EVERY_MS = 5 * 60_000;
// Fuera del componente: volver al dashboard no repite una sincronización reciente.
let lastSyncOkAt = 0;

const CARD =
  "flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface xl:only:col-span-2";

/** Tareas pendientes y mini calendario del dashboard: las mismas de Tareas. */
export function DashboardTasks({
  today,
  initialTasks,
  projects,
  clients,
  showList,
  showCalendar,
}: {
  today: string;
  initialTasks: TaskItem[];
  projects: OptimizerProjectOption[];
  clients: ClientOption[];
  showList: boolean;
  showCalendar: boolean;
}) {
  const [tasks, setTasks] = useState(initialTasks);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [form, setForm] = useState<{
    task: TaskItem | null;
    day: string;
  } | null>(null);
  const closeForm = useCallback(() => setForm(null), []);
  const visible = showList || showCalendar;

  // Una lista pedida antes de guardar algo no puede pisar lo recién guardado.
  const edits = useRef(0);
  const syncing = useRef(false);

  const runSync = useCallback(async () => {
    if (syncing.current) return;
    syncing.current = true;
    const editsBefore = edits.current;
    try {
      const res = await fetch("/api/tasks/sync", { method: "POST" });
      const json = (await res.json()) as { tasks?: TaskItem[]; error?: string };
      if (!res.ok) {
        setSyncError(json.error ?? "No se pudo leer Google Tasks");
        return;
      }
      lastSyncOkAt = Date.now();
      setSyncError(null);
      if (json.tasks && edits.current === editsBefore) setTasks(json.tasks);
    } catch {
      setSyncError("No se pudo leer Google Tasks");
    } finally {
      syncing.current = false;
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    const runIfDue = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastSyncOkAt < SYNC_EVERY_MS) return;
      void runSync();
    };
    const timer = window.setTimeout(runIfDue, 0);
    const runNow = () => void runSync();
    document.addEventListener("visibilitychange", runIfDue);
    window.addEventListener(SYNC_TASKS_EVENT, runNow);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", runIfDue);
      window.removeEventListener(SYNC_TASKS_EVENT, runNow);
    };
  }, [visible, runSync]);

  function change(update: (list: TaskItem[]) => TaskItem[]) {
    edits.current += 1;
    setTasks(update);
  }
  const upsert = (saved: TaskItem) =>
    change((list) => [...list.filter((t) => t.id !== saved.id), saved]);

  async function complete(task: TaskItem) {
    setSavingId(task.id);
    setError(null);
    try {
      upsert((await requestTask("PATCH", task, { status: "COMPLETADA" }))!);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSavingId(null);
    }
  }

  const pending = useMemo(
    () => tasks.filter((t) => t.status !== "COMPLETADA").sort(compareTasks),
    [tasks],
  );
  const responsibles = useMemo(
    () => [...new Set(tasks.map((t) => t.responsible).filter(Boolean))].sort(),
    [tasks],
  );

  if (!visible) return null;

  const overdue = pending.filter((t) => isTaskOverdue(t, today)).length;
  const row = (task: TaskItem) => (
    <TaskRow
      key={task.id}
      task={task}
      today={today}
      disabled={savingId !== null}
      onComplete={() => void complete(task)}
      onEdit={() => setForm({ task, day: "" })}
    />
  );
  const notice =
    (error ?? syncError) ? (
      <p
        role="alert"
        className={`px-5 pt-3 text-sm ${error ? "text-danger" : "text-warning"}`}
      >
        {error ?? syncError}{" "}
        {error ? null : (
          <button
            type="button"
            onClick={() => void runSync()}
            className="underline"
          >
            Reintentar
          </button>
        )}
      </p>
    ) : null;

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {showList ? (
        <section aria-label="Tareas" className={CARD}>
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Tareas{" "}
                <span className="font-normal text-muted">
                  ({pending.length})
                </span>
              </h2>
              {overdue > 0 ? (
                <p className="text-sm font-medium text-danger">
                  {overdue} {overdue === 1 ? "atrasada" : "atrasadas"}
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-3">
              <Link
                href="/tareas"
                className="text-sm font-medium text-primary-text hover:underline"
              >
                Ver todas
              </Link>
              <AddButton
                label="Nueva tarea"
                onClick={() => setForm({ task: null, day: "" })}
              />
            </div>
          </div>
          {notice}
          {pending.length === 0 ? (
            <p className="px-5 py-10 text-sm text-muted">
              No hay tareas pendientes.
            </p>
          ) : (
            <ul className="crm-scroll max-h-[28rem] divide-y divide-border overflow-y-auto px-5">
              {pending.map(row)}
            </ul>
          )}
        </section>
      ) : null}

      {showCalendar ? (
        <MiniCalendar
          today={today}
          tasks={pending}
          notice={showList ? null : notice}
          renderTask={row}
          onAdd={(day) => setForm({ task: null, day })}
        />
      ) : null}

      {form ? (
        <TaskFormModal
          task={form.task}
          initialDay={form.day}
          projects={projects}
          clients={clients}
          responsibles={responsibles}
          onClose={closeForm}
          onSaved={(saved) => {
            upsert(saved);
            closeForm();
          }}
          onDeleted={(id) => {
            change((list) => list.filter((t) => t.id !== id));
            closeForm();
          }}
        />
      ) : null}
    </div>
  );
}

/** Mes con los días que tienen tareas pendientes, y las del día elegido. */
function MiniCalendar({
  today,
  tasks,
  notice,
  renderTask,
  onAdd,
}: {
  today: string;
  tasks: TaskItem[];
  notice: React.ReactNode;
  renderTask: (task: TaskItem) => React.ReactNode;
  onAdd: (day: string) => void;
}) {
  const [cursor, setCursor] = useState(today);
  const [selected, setSelected] = useState(today);
  const days = useMemo(() => visibleDays(cursor, "month"), [cursor]);
  const byDay = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const task of tasks) {
      if (!task.dueDate) continue;
      map.set(task.dueDate, [...(map.get(task.dueDate) ?? []), task]);
    }
    return map;
  }, [tasks]);
  const ofDay = byDay.get(selected) ?? [];

  return (
    <section aria-label="Mini calendario" className={CARD}>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-5 py-4">
        <div className="flex items-center gap-1">
          <CalendarStepButton
            label="Mes anterior"
            onClick={() => setCursor((c) => addMonths(c, -1))}
            path="M15 18l-6-6 6-6"
          />
          <h2
            aria-live="polite"
            className="min-w-32 text-center text-base font-semibold text-foreground"
          >
            {capitalize(formatDay(cursor, "MMMM yyyy"))}
          </h2>
          <CalendarStepButton
            label="Mes siguiente"
            onClick={() => setCursor((c) => addMonths(c, 1))}
            path="M9 18l6-6-6-6"
          />
        </div>
        <div className="flex items-center gap-3">
          {cursor.slice(0, 7) !== today.slice(0, 7) || selected !== today ? (
            <button
              type="button"
              onClick={() => {
                setCursor(today);
                setSelected(today);
              }}
              className="text-sm font-medium text-primary-text hover:underline"
            >
              Hoy
            </button>
          ) : null}
          <Link
            href="/calendario"
            className="text-sm font-medium text-primary-text hover:underline"
          >
            Ver calendario
          </Link>
        </div>
      </div>
      {notice}

      <div className="@container flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col @2xl:flex-row">
          <div className="grid shrink-0 grid-cols-7 content-start gap-y-1 px-4 py-3 @2xl:w-[24rem]">
            {WEEKDAYS.map((name) => (
              <span key={name} className="pb-1 text-center text-xs text-muted">
                {name}
              </span>
            ))}
            {days.map((day) => {
              const list = byDay.get(day) ?? [];
              const late = list.length > 0 && day < today;
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={day === selected}
                  aria-current={day === today ? "date" : undefined}
                  aria-label={`${formatDay(day, "d 'de' MMMM")}, ${list.length} ${list.length === 1 ? "tarea pendiente" : "tareas pendientes"}`}
                  onClick={() => setSelected(day)}
                  className={`relative mx-auto flex h-9 w-9 items-center justify-center rounded-full text-sm tabular-nums transition ${
                    day === selected
                      ? "bg-brand font-semibold text-white"
                      : `hover:bg-hover ${
                          day === today
                            ? "font-semibold text-primary-text ring-1 ring-primary"
                            : day.slice(0, 7) === cursor.slice(0, 7)
                              ? "text-foreground"
                              : "text-muted opacity-60"
                        }`
                  }`}
                >
                  {Number(day.slice(8))}
                  {list.length > 0 ? (
                    <span
                      aria-hidden
                      className={`absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold ${
                        late
                          ? "bg-danger-solid text-white"
                          : "bg-primary-soft text-primary-text"
                      }`}
                    >
                      {list.length}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col border-t border-border px-5 pt-3 @2xl:border-l @2xl:border-t-0">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-foreground">
                {selected === today ? "Hoy, " : ""}
                {selected === today
                  ? formatDay(selected, "d 'de' MMMM")
                  : capitalize(formatDay(selected, "EEEE d 'de' MMMM"))}
              </h3>
              <AddButton
                label={`Nueva tarea para el ${formatDay(selected, "d 'de' MMMM")}`}
                onClick={() => onAdd(selected)}
              />
            </div>
            {ofDay.length === 0 ? (
              <p className="pb-4 pt-1 text-sm text-muted">
                Sin tareas pendientes este día.
              </p>
            ) : (
              <ul className="crm-scroll max-h-56 divide-y divide-border overflow-y-auto">
                {ofDay.map(renderTask)}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-white hover:bg-brand-hover"
    >
      <PlusIcon />
    </button>
  );
}

function TaskRow({
  task,
  today,
  disabled,
  onComplete,
  onEdit,
}: {
  task: TaskItem;
  today: string;
  disabled: boolean;
  onComplete: () => void;
  onEdit: () => void;
}) {
  return (
    <li className="flex items-start gap-3 py-3">
      {task.kind === "task" ? (
        <TaskCheck task={task} disabled={disabled} onToggle={onComplete} />
      ) : (
        <span aria-hidden className="w-6 shrink-0" />
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <p className="break-words text-sm font-medium text-foreground">
          {task.title}
        </p>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <PriorityBadge priority={task.priority} />
          {task.dueDate ? (
            <span
              className={`tabular-nums ${isTaskOverdue(task, today) ? "font-medium text-danger" : "text-muted"}`}
            >
              {task.dueDate === today ? "Hoy" : formatTaskDay(task.dueDate)}
            </span>
          ) : null}
          <TaskLinkLabel task={task} />
        </div>
      </div>
      {task.kind === "task" ? (
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Editar ${task.title}`}
          title="Editar tarea"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text"
        >
          <PencilIcon />
        </button>
      ) : null}
    </li>
  );
}
