"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ClientOption } from "@/components/crm/ClientPicker";
import { PencilIcon, PlusIcon, TrashIcon } from "@/components/crm/LineIcons";
import {
  ListPagination,
  ListSearchInput,
  usePagination,
} from "@/components/crm/ListPagination";
import type { OptimizerProjectOption } from "@/components/crm/ProjectPicker";
import { TaskFormModal } from "@/components/crm/TaskFormModal";
import { TasksBoard } from "@/components/crm/TasksBoard";
import {
  errorText,
  PriorityBadge,
  requestTask,
  TaskCheck,
  TaskLinkLabel,
} from "@/components/crm/task-ui";
import { entityCodeSearchText } from "@/lib/crm/project-codes";
import {
  compareCompleted,
  compareTasks,
  formatTaskDay,
  isTaskOverdue,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
  type TaskItem,
} from "@/lib/crm/tasks";
import { OPEN_TASK_EVENT } from "@/lib/crm/task-events";
import type { TaskPriority, TaskStatus } from "@/lib/crm/types";

type Filter = "pending" | "todo" | "doing" | "overdue" | "done";

const FILTERS: Array<{ id: Filter; label: string; columns: TaskStatus[] }> = [
  // En el tablero, "Pendientes" deja a la vista también lo completado.
  { id: "pending", label: "Pendientes", columns: TASK_STATUSES },
  { id: "todo", label: "Por realizar", columns: ["POR_REALIZAR"] },
  { id: "doing", label: "En curso", columns: ["EN_CURSO", "EN_REVISION"] },
  {
    id: "overdue",
    label: "Atrasadas",
    columns: ["POR_REALIZAR", "EN_CURSO", "EN_REVISION"],
  },
  { id: "done", label: "Completadas", columns: ["COMPLETADA"] },
];

function matchesFilter(task: TaskItem, filter: Filter, today: string): boolean {
  switch (filter) {
    case "pending":
      return task.status !== "COMPLETADA";
    case "overdue":
      return isTaskOverdue(task, today);
    default:
      return FILTERS.find((f) => f.id === filter)!.columns.includes(task.status);
  }
}

const normalize = (text: string) =>
  text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const SELECT =
  "rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-foreground outline-none focus:border-primary";

export function TasksClient({
  today,
  initialTasks,
  projects,
  clients,
  openTaskId,
}: {
  today: string;
  initialTasks: TaskItem[];
  projects: OptimizerProjectOption[];
  clients: ClientOption[];
  /** Tarea que se abre al entrar (enlace desde Google Tasks) */
  openTaskId: string | null;
}) {
  const [tasks, setTasks] = useState(initialTasks);
  const [view, setView] = useState<"list" | "board">("list");
  const [filter, setFilter] = useState<Filter>("pending");
  const [query, setQuery] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [linkFilter, setLinkFilter] = useState<"" | "project" | "client" | "general">("");
  const [priority, setPriority] = useState<"" | TaskPriority>("");
  const [responsible, setResponsible] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ task: TaskItem | null } | null>(() => {
    const task = initialTasks.find((t) => t.id === openTaskId);
    return task ? { task } : null;
  });
  const closeForm = useCallback(() => setForm(null), []);
  // El formulario se monta en document.body, que no existe en el servidor: sin
  // esto, abrir directo un enlace `?tarea=…` daba error.
  const inBrowser = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  // La barra general abre aquí mismo la tarea elegida.
  useEffect(() => {
    const onOpenTask = (event: Event) => {
      const task = tasks.find(
        (t) => t.id === (event as CustomEvent<string>).detail,
      );
      if (!task) return;
      event.preventDefault();
      setForm({ task });
    };
    window.addEventListener(OPEN_TASK_EVENT, onOpenTask);
    return () => window.removeEventListener(OPEN_TASK_EVENT, onOpenTask);
  }, [tasks]);

  const [sync, setSync] = useState<
    { state: "loading" | "ok" | "off" } | { state: "error"; message: string }
  >({ state: "loading" });

  // Una lista pedida antes de guardar algo no puede pisar lo recién guardado.
  const edits = useRef(0);

  const runSync = useCallback(async () => {
    const editsBefore = edits.current;
    setSync({ state: "loading" });
    try {
      const res = await fetch("/api/tasks/sync", { method: "POST" });
      const json = (await res.json()) as {
        configured?: boolean;
        tasks?: TaskItem[];
        error?: string;
      };
      if (!res.ok) {
        setSync({
          state: "error",
          message: json.error ?? "No se pudo leer Google Tasks",
        });
        return;
      }
      if (json.tasks && edits.current === editsBefore) setTasks(json.tasks);
      setSync({ state: json.configured ? "ok" : "off" });
    } catch {
      setSync({ state: "error", message: "No se pudo leer Google Tasks" });
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void runSync(), 0);
    return () => window.clearTimeout(timer);
  }, [runSync]);

  function upsert(saved: TaskItem) {
    edits.current += 1;
    setTasks((list) => [...list.filter((t) => t.id !== saved.id), saved]);
  }
  function drop(id: string) {
    edits.current += 1;
    setTasks((list) => list.filter((t) => t.id !== id));
    setSelected((prev) => new Set([...prev].filter((x) => x !== id)));
  }

  async function setStatus(task: TaskItem, status: TaskStatus) {
    setError(null);
    // Se mueve al instante; si no se pudo guardar, vuelve a su lugar.
    upsert({ ...task, status });
    try {
      upsert((await requestTask("PATCH", task, { status }))!);
    } catch (e) {
      upsert(task);
      setError(errorText(e));
    }
  }
  const toggle = (task: TaskItem) =>
    void setStatus(
      task,
      task.status === "COMPLETADA" ? "POR_REALIZAR" : "COMPLETADA",
    );

  const responsibles = useMemo(
    () =>
      [...new Set(tasks.map((t) => t.responsible).filter(Boolean))].sort(
        (a, b) => a.localeCompare(b, "es"),
      ),
    [tasks],
  );

  const found = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return tasks.filter((t) => {
      if (linkFilter && (t.link?.kind ?? "general") !== linkFilter) return false;
      if (priority && t.priority !== priority) return false;
      if (responsible && t.responsible !== responsible) return false;
      if (!words.length) return true;
      const text = normalize(
        `${t.title} ${t.notes} ${t.responsible} ${t.link?.name ?? ""} ${t.link?.clientName ?? ""} ${t.link ? entityCodeSearchText(t.link.code) : ""}`,
      );
      return words.every((word) => text.includes(word));
    });
  }, [tasks, query, linkFilter, priority, responsible]);

  const listed = useMemo(
    () =>
      found
        .filter((t) => matchesFilter(t, filter, today))
        .sort(filter === "done" ? compareCompleted : compareTasks),
    [found, filter, today],
  );
  const pagination = usePagination(listed, {
    resetKey: `${filter}|${query}|${linkFilter}|${priority}|${responsible}`,
  });

  // Solo cuenta lo seleccionado que sigue a la vista con los filtros actuales.
  const selectedTasks = listed.filter((t) => selected.has(t.id));
  const pageTasks = pagination.pageItems.filter((t) => t.kind === "task");
  const pageSelected =
    pageTasks.length > 0 && pageTasks.every((t) => selected.has(t.id));

  function select(ids: string[], on: boolean) {
    setConfirmingDelete(false);
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function runBulk(action: "complete" | "delete") {
    setBusy(true);
    setError(null);
    let failed = 0;
    let reason = "";
    // Una por una: Google limita los cambios simultáneos de una misma lista.
    for (const task of selectedTasks) {
      try {
        if (action === "delete") {
          await requestTask("DELETE", task);
          drop(task.id);
        } else if (task.status !== "COMPLETADA") {
          upsert((await requestTask("PATCH", task, { status: "COMPLETADA" }))!);
        }
      } catch (e) {
        failed += 1;
        reason = errorText(e);
      }
    }
    if (failed > 0) {
      setError(
        `${failed} ${failed === 1 ? "tarea no se pudo" : "tareas no se pudieron"} ${action === "delete" ? "eliminar" : "completar"}. ${reason}`,
      );
    }
    setSelected(new Set());
    setConfirmingDelete(false);
    setBusy(false);
  }

  const activeFilters = [linkFilter, priority, responsible].filter(Boolean).length;
  const tabCls = (on: boolean) =>
    `whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
      on ? "bg-brand text-white" : "text-muted-strong hover:bg-hover"
    }`;

  const actions = (task: TaskItem) =>
    task.kind === "task" ? (
      <button
        type="button"
        onClick={() => setForm({ task })}
        aria-label={`Editar ${task.title}`}
        title="Editar tarea"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text"
      >
        <PencilIcon />
      </button>
    ) : null;

  return (
    // Página `fill`: encabezado y filtros fijos; solo la lista o cada columna
    // del tablero se desplaza por dentro.
    <div className="flex min-h-0 flex-1 flex-col gap-3 sm:gap-4">
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Vista de las tareas"
          className="flex gap-1 rounded-full border border-border bg-surface p-1"
        >
          <button type="button" role="tab" aria-selected={view === "list"} onClick={() => setView("list")} className={tabCls(view === "list")}>
            Lista
          </button>
          <button type="button" role="tab" aria-selected={view === "board"} onClick={() => setView("board")} className={tabCls(view === "board")}>
            Tablero
          </button>
          <Link href="/calendario" className={tabCls(false)}>
            Calendario
          </Link>
        </div>
        <button
          type="button"
          onClick={() => setForm({ task: null })}
          aria-label="Nueva tarea"
          className="inline-flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-brand text-sm font-medium text-white hover:bg-brand-hover sm:px-4"
        >
          <PlusIcon />
          <span className="hidden sm:inline">Nueva tarea</span>
        </button>
      </div>

      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface p-4 pb-3 sm:p-5 sm:pb-3">
        <div role="group" aria-label="Filtrar por estado" className="-mx-1 flex shrink-0 gap-2 overflow-x-auto px-1 pb-1">
          {FILTERS.map(({ id, label }) => {
            const on = filter === id;
            const count = found.filter((t) => matchesFilter(t, id, today)).length;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                onClick={() => setFilter(id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
                  on
                    ? "border-brand bg-brand text-white"
                    : "border-border text-muted-strong hover:bg-hover"
                }`}
              >
                {label}
                <span
                  className={`min-w-5 rounded-full px-1.5 text-center text-xs tabular-nums ${
                    on
                      ? "bg-white/20"
                      : id === "overdue" && count > 0
                        ? "bg-danger-soft text-danger"
                        : "bg-surface-muted"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex items-center gap-2">
          <ListSearchInput
            value={query}
            onChange={setQuery}
            label="Buscar tarea"
            placeholder="Buscar tarea, proyecto, cliente, responsable…"
            className="w-full sm:max-w-md"
          />
          <button
            type="button"
            aria-expanded={showFilters}
            onClick={() => setShowFilters((v) => !v)}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium ${
              activeFilters
                ? "border-primary text-primary-text"
                : "border-border text-muted-strong hover:bg-hover"
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M4 7h16M7 12h10M10 17h4" />
            </svg>
            Filtros{activeFilters ? ` (${activeFilters})` : ""}
          </button>
        </div>

        {showFilters ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select aria-label="Enlace" value={linkFilter} onChange={(e) => setLinkFilter(e.target.value as typeof linkFilter)} className={SELECT}>
              <option value="">Todas las tareas</option>
              <option value="project">De un proyecto</option>
              <option value="client">De un cliente</option>
              <option value="general">Generales</option>
            </select>
            <select aria-label="Prioridad" value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)} className={SELECT}>
              <option value="">Toda prioridad</option>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {TASK_PRIORITY_LABELS[p]}
                </option>
              ))}
            </select>
            <select aria-label="Responsable" value={responsible} onChange={(e) => setResponsible(e.target.value)} className={`${SELECT} max-w-full`}>
              <option value="">Todo responsable</option>
              {responsibles.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            {activeFilters ? (
              <button
                type="button"
                onClick={() => {
                  setLinkFilter("");
                  setPriority("");
                  setResponsible("");
                }}
                className="text-sm text-primary-text hover:underline"
              >
                Limpiar
              </button>
            ) : null}
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        ) : null}

        {view === "list" && selectedTasks.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-primary-soft px-3 py-2 text-sm">
            <span className="mr-auto font-medium text-primary-text">
              {confirmingDelete
                ? `¿Eliminar ${selectedTasks.length} también de Google Tasks?`
                : `${selectedTasks.length} ${selectedTasks.length === 1 ? "seleccionada" : "seleccionadas"}`}
            </span>
            {confirmingDelete ? (
              <>
                <button type="button" disabled={busy} onClick={() => setConfirmingDelete(false)} className="rounded-full border border-border bg-surface px-3 py-1.5 text-muted-strong hover:bg-hover">
                  No
                </button>
                <button type="button" disabled={busy} onClick={() => void runBulk("delete")} className="rounded-full bg-danger-solid px-3 py-1.5 font-medium text-white hover:bg-danger-solid-hover disabled:opacity-60">
                  {busy ? "Eliminando…" : "Sí, eliminar"}
                </button>
              </>
            ) : (
              <>
                {filter !== "done" ? (
                  <button type="button" disabled={busy} onClick={() => void runBulk("complete")} className="rounded-full bg-brand px-3 py-1.5 font-medium text-white hover:bg-brand-hover disabled:opacity-60">
                    {busy ? "Guardando…" : "Completar"}
                  </button>
                ) : null}
                <button type="button" disabled={busy} aria-label="Eliminar las seleccionadas" title="Eliminar" onClick={() => setConfirmingDelete(true)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-danger hover:bg-danger-soft">
                  <TrashIcon />
                </button>
              </>
            )}
          </div>
        ) : null}

        <div className="mt-3 flex min-h-0 flex-1 flex-col">
          {view === "board" ? (
            <TasksBoard
              tasks={
                filter === "overdue"
                  ? found.filter((t) => isTaskOverdue(t, today))
                  : found
              }
              columns={FILTERS.find((f) => f.id === filter)!.columns}
              today={today}
              onMove={(task, status) => void setStatus(task, status)}
              onOpen={(task) => setForm({ task })}
            />
          ) : listed.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">
              {query.trim() || activeFilters
                ? "Ninguna tarea coincide."
                : filter === "done"
                  ? "Aún no hay tareas completadas."
                  : filter === "overdue"
                    ? "No hay tareas atrasadas."
                    : "No hay tareas aquí."}
            </p>
          ) : (
            <>
              <div
                // Otra página u otro filtro parten desde arriba.
                key={`${filter}-${pagination.page}-${pagination.pageSize}`}
                className="crm-scroll min-h-0 flex-1 overflow-y-auto"
              >
                <table className="hidden w-full table-fixed text-sm md:table">
                  <thead className="sticky top-0 z-10 bg-surface shadow-[0_1px_0_var(--border)]">
                    <tr className="border-b border-border text-left text-xs text-muted">
                      <th className="w-9 py-2 pl-1">
                        <input
                          type="checkbox"
                          aria-label="Seleccionar las de esta página"
                          checked={pageSelected}
                          onChange={(e) =>
                            select(pageTasks.map((t) => t.id), e.target.checked)
                          }
                          className="accent-brand"
                        />
                      </th>
                      <th className="py-2 font-medium">Tarea</th>
                      <th className="w-[22%] px-3 py-2 font-medium">Proyecto o cliente</th>
                      <th className="hidden w-32 px-3 py-2 font-medium lg:table-cell">Responsable</th>
                      <th className="w-28 px-3 py-2 font-medium">Vence</th>
                      <th className="w-32 px-3 py-2 font-medium">Prioridad</th>
                      <th className="w-32 px-3 py-2 font-medium">Estado</th>
                      <th className="w-10 py-2">
                        <span className="sr-only">Editar</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {pagination.pageItems.map((task) => (
                      <tr key={task.id} className="hover:bg-hover/60">
                        <td className="py-3 pl-1">
                          {task.kind === "task" ? (
                            <input
                              type="checkbox"
                              aria-label={`Seleccionar ${task.title}`}
                              checked={selected.has(task.id)}
                              onChange={(e) => select([task.id], e.target.checked)}
                              className="accent-brand"
                            />
                          ) : null}
                        </td>
                        <td className="py-3">
                          <div className="flex items-start gap-3">
                            {task.kind === "task" ? (
                              <TaskCheck task={task} disabled={busy} onToggle={() => toggle(task)} />
                            ) : (
                              <span aria-hidden className="w-6 shrink-0" />
                            )}
                            <span className={`line-clamp-2 min-w-0 break-words pt-0.5 font-medium ${task.status === "COMPLETADA" ? "text-muted" : "text-foreground"}`}>
                              {task.title}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <TaskLinkLabel task={task} />
                          {task.link?.clientName ? (
                            <span className="block truncate text-xs text-muted">{task.link.clientName}</span>
                          ) : null}
                        </td>
                        <td className="hidden truncate px-3 py-3 text-muted-strong lg:table-cell">{task.responsible || "—"}</td>
                        <td className={`px-3 py-3 tabular-nums ${isTaskOverdue(task, today) ? "font-medium text-danger" : "text-muted-strong"}`}>
                          {task.dueDate ? formatTaskDay(task.dueDate) : "—"}
                        </td>
                        <td className="px-3 py-3">
                          <PriorityBadge priority={task.priority} />
                        </td>
                        <td className="px-3 py-3">
                          <StatusPill task={task} today={today} />
                        </td>
                        <td className="py-3 text-right">{actions(task)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <ul className="divide-y divide-border md:hidden">
                  {pagination.pageItems.map((task) => (
                    <li key={task.id} className="flex items-start gap-3 py-3">
                      {task.kind === "task" ? (
                        <TaskCheck task={task} disabled={busy} onToggle={() => toggle(task)} />
                      ) : (
                        <span aria-hidden className="w-6 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className={`break-words text-sm font-medium ${task.status === "COMPLETADA" ? "text-muted" : "text-foreground"}`}>
                          {task.title}
                        </p>
                        <div className="text-xs">
                          <TaskLinkLabel task={task} />
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <StatusPill task={task} today={today} />
                          <PriorityBadge priority={task.priority} />
                          {task.dueDate ? (
                            <span className={`tabular-nums ${isTaskOverdue(task, today) ? "font-medium text-danger" : "text-muted"}`}>
                              {formatTaskDay(task.dueDate)}
                            </span>
                          ) : null}
                          {task.responsible ? <span className="text-muted">{task.responsible}</span> : null}
                        </div>
                      </div>
                      {actions(task)}
                    </li>
                  ))}
                </ul>
                {/* En celular va al final de la lista, para dejarle más alto. */}
                <div className="md:hidden">
                  <ListPagination pagination={pagination} itemLabel="tareas" className="!px-0" />
                </div>
              </div>
              <div className="hidden shrink-0 md:block">
                <ListPagination pagination={pagination} itemLabel="tareas" className="!px-0" />
              </div>
            </>
          )}
        </div>

        <p className="mt-2 shrink-0 text-xs text-muted">
          {sync.state === "loading" ? (
            "Sincronizando con Google Tasks…"
          ) : sync.state === "ok" ? (
            <>
              Al día con Google Tasks.{" "}
              <button type="button" onClick={() => void runSync()} className="text-primary-text hover:underline">
                Actualizar
              </button>
            </>
          ) : sync.state === "off" ? (
            "Google Tasks no está configurado: las tareas se guardan solo en el CRM."
          ) : (
            <span className="text-warning">
              {"message" in sync ? sync.message : ""}{" "}
              <button type="button" onClick={() => void runSync()} className="underline">
                Reintentar
              </button>
            </span>
          )}
        </p>
      </section>

      {form && inBrowser ? (
        <TaskFormModal
          task={form.task}
          projects={projects}
          clients={clients}
          responsibles={responsibles}
          onClose={closeForm}
          onSaved={(saved) => {
            upsert(saved);
            closeForm();
          }}
          onDeleted={(id) => {
            drop(id);
            closeForm();
          }}
        />
      ) : null}
    </div>
  );
}

const STATUS_TONE: Record<TaskStatus, string> = {
  POR_REALIZAR: "border-border text-muted-strong",
  EN_CURSO: "border-transparent bg-warning-soft text-warning",
  EN_REVISION: "border-transparent bg-primary-soft text-primary-text",
  COMPLETADA: "border-transparent bg-success-soft text-success",
};

function StatusPill({ task, today }: { task: TaskItem; today: string }) {
  const overdue = isTaskOverdue(task, today);
  return (
    <span
      title={TASK_STATUS_LABELS[task.status]}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${
        overdue
          ? "border-transparent bg-danger-soft text-danger"
          : STATUS_TONE[task.status]
      }`}
    >
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {overdue ? "Atrasada" : TASK_STATUS_LABELS[task.status]}
    </span>
  );
}
