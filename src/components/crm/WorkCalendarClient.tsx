"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { es } from "date-fns/locale";
import { formatInTimeZone } from "date-fns-tz";
import { CalendarDayModal } from "@/components/crm/CalendarDayModal";
import {
  CalendarChip,
  CALENDAR_DOT,
  calendarTone,
  type CalendarItem,
} from "@/components/crm/CalendarChip";
import type { ClientOption } from "@/components/crm/ClientPicker";
import { ExecutionFormModal } from "@/components/crm/ExecutionFormModal";
import { ExecutionRow } from "@/components/crm/ExecutionRow";
import { PlusIcon } from "@/components/crm/LineIcons";
import {
  ListPagination,
  ListSearchInput,
  usePagination,
} from "@/components/crm/ListPagination";
import type { OptimizerProjectOption } from "@/components/crm/ProjectPicker";
import { TaskFormModal } from "@/components/crm/TaskFormModal";
import { projectDisplayName, shortEntityCode } from "@/lib/crm/project-codes";
import type { TaskItem } from "@/lib/crm/tasks";
import {
  addDaysToDay,
  dayToNoonUtc,
  spanDays,
  spanStartTime,
  type ExternalCalendarEvent,
  type SerializedExecution,
} from "@/lib/crm/work-executions";

type Visit = { id: string; projectId: string; startAt: string; endAt: string };
type Tab = "calendar" | "pending" | "done";
type View = "month" | "week";

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const MAX_PER_CELL = 3;

/* Los días son texto yyyy-MM-dd y se formatean en UTC: no dependen de la zona
   horaria del computador. */
function fmt(day: string, pattern: string): string {
  return formatInTimeZone(dayToNoonUtc(day), "UTC", pattern, { locale: es });
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function weekStart(day: string): string {
  return addDaysToDay(day, -((dayToNoonUtc(day).getUTCDay() + 6) % 7));
}

function addMonths(day: string, delta: number): string {
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 10);
}

/** Días visibles: semanas completas (lunes a domingo). */
function visibleDays(cursor: string, view: View): string[] {
  if (view === "week") {
    const start = weekStart(cursor);
    return Array.from({ length: 7 }, (_, i) => addDaysToDay(start, i));
  }
  const start = weekStart(`${cursor.slice(0, 7)}-01`);
  const nextMonth = addMonths(cursor, 1);
  const days: string[] = [];
  for (let day = start; day < nextMonth || days.length % 7 !== 0; day = addDaysToDay(day, 1)) {
    days.push(day);
  }
  return days;
}

export function WorkCalendarClient({
  today,
  projects,
  initialExecutions,
  visits,
  initialTasks,
  clients,
}: {
  today: string;
  projects: OptimizerProjectOption[];
  initialExecutions: SerializedExecution[];
  visits: Visit[];
  initialTasks: TaskItem[];
  clients: ClientOption[];
}) {
  const [executions, setExecutions] = useState(initialExecutions);
  const [tasks, setTasks] = useState(initialTasks);
  const [taskForm, setTaskForm] = useState<{
    task: TaskItem | null;
    day: string;
  } | null>(null);
  const [external, setExternal] = useState<ExternalCalendarEvent[]>([]);
  const [tab, setTab] = useState<Tab>("calendar");
  const [view, setView] = useState<View>("month");
  const [cursor, setCursor] = useState(today);
  const [hidden, setHidden] = useState<ReadonlySet<CalendarItem["kind"]>>(new Set());
  const [query, setQuery] = useState("");
  const [form, setForm] = useState<{
    execution: SerializedExecution | null;
    day: string;
  } | null>(null);
  const [sync, setSync] = useState<
    | { state: "loading" }
    | { state: "ok" }
    | { state: "off" }
    | { state: "error"; message: string }
  >({ state: "loading" });
  const [openDay, setOpenDay] = useState<string | null>(null);
  const closeDay = useCallback(() => setOpenDay(null), []);
  const closeForm = useCallback(() => setForm(null), []);
  const closeTaskForm = useCallback(() => setTaskForm(null), []);

  const days = useMemo(() => visibleDays(cursor, view), [cursor, view]);
  const from = days[0];
  const to = days[days.length - 1];

  // Solo cuenta la respuesta del último pedido, y una lista pedida antes de
  // guardar algo no puede pisar lo recién guardado.
  const request = useRef(0);
  const edits = useRef(0);

  const runSync = useCallback(async () => {
    const id = ++request.current;
    const editsBefore = edits.current;
    setSync({ state: "loading" });
    try {
      const res = await fetch("/api/executions/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from, to }),
      });
      const json = (await res.json()) as {
        configured?: boolean;
        external?: ExternalCalendarEvent[];
        executions?: SerializedExecution[];
        error?: string;
      };
      if (id !== request.current) return;
      if (!res.ok) {
        setSync({
          state: "error",
          message: json.error ?? "No se pudo leer Google Calendar",
        });
        return;
      }
      setExternal(json.external ?? []);
      if (json.executions && edits.current === editsBefore) {
        setExecutions(json.executions);
      }
      setSync(json.configured ? { state: "ok" } : { state: "off" });
    } catch {
      if (id === request.current) {
        setSync({ state: "error", message: "No se pudo leer Google Calendar" });
      }
    }
  }, [from, to]);

  useEffect(() => {
    // Un respiro, para no llamar a Google por cada mes que se pasa de largo.
    const timer = window.setTimeout(() => void runSync(), 250);
    return () => window.clearTimeout(timer);
  }, [runSync]);

  // Las tareas no dependen del mes: basta con traerlas de Google al entrar. Si
  // falla, se ven las del CRM; el aviso con el motivo está en Tareas.
  const taskEdits = useRef(0);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/tasks/sync", { method: "POST" });
        const json = (await res.json()) as { tasks?: TaskItem[] };
        if (!cancelled && json.tasks && taskEdits.current === 0) {
          setTasks(json.tasks);
        }
      } catch {
        /* se conservan las del CRM */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function changeTasks(change: (list: TaskItem[]) => TaskItem[]) {
    taskEdits.current += 1;
    setTasks(change);
    closeTaskForm();
  }

  function upsert(saved: SerializedExecution) {
    edits.current += 1;
    setExecutions((list) => [...list.filter((e) => e.id !== saved.id), saved]);
  }

  const projectsById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects],
  );

  // Sin los de proyectos en la papelera.
  const active = useMemo(
    () => executions.filter((e) => projectsById.has(e.projectId)),
    [executions, projectsById],
  );

  const items = useMemo<CalendarItem[]>(() => {
    const nameOf = (projectId: string) => {
      const p = projectsById.get(projectId);
      return p
        ? `${projectDisplayName(p)} · ${shortEntityCode(p.publicCode)}`
        : "";
    };
    return [
      ...active.map((e) => ({
        key: e.id,
        kind: e.type === "VISITA" ? ("visit" as const) : ("action" as const),
        ...spanDays(e),
        time: spanStartTime(e),
        title: e.title,
        detail: [nameOf(e.projectId), e.responsible].filter(Boolean).join(" · "),
        done: e.status === "REALIZADA",
        execution: e,
      })),
      ...visits.map((v) => {
        const span = { ...v, allDay: false };
        return {
          key: v.id,
          kind: "visit" as const,
          ...spanDays(span),
          time: spanStartTime(span),
          title: `Visita · ${projectsById.get(v.projectId)?.clientName ?? "Cliente"}`,
          detail: nameOf(v.projectId),
          done: false,
          href: `/proyectos/${v.projectId}#visitas`,
        };
      }),
      ...tasks.flatMap((t) =>
        t.dueDate
          ? [
              {
                key: t.id,
                kind: "task" as const,
                first: t.dueDate,
                last: t.dueDate,
                time: null,
                title: t.title,
                detail: [
                  t.link
                    ? `${t.link.name} · ${shortEntityCode(t.link.code)}`
                    : "",
                  t.responsible,
                ]
                  .filter(Boolean)
                  .join(" · "),
                done: t.status === "COMPLETADA",
                // Los seguimientos se manejan en la ficha de su proyecto.
                ...(t.kind === "task"
                  ? { task: t }
                  : { href: `/proyectos/${t.link?.id}` }),
              },
            ]
          : [],
      ),
      ...external.map((g) => ({
        key: g.id,
        kind: "google" as const,
        ...spanDays(g),
        time: spanStartTime(g),
        title: g.title,
        detail: g.location,
        done: false,
        href: g.htmlLink ?? undefined,
      })),
    ].sort(
      (a, b) =>
        (a.time ?? "").localeCompare(b.time ?? "") ||
        a.title.localeCompare(b.title, "es"),
    );
  }, [active, visits, tasks, external, projectsById]);

  const itemsByDay = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    const shown = items.filter((i) => !hidden.has(i.kind));
    for (const day of days) {
      map.set(
        day,
        shown.filter((i) => i.first <= day && i.last >= day),
      );
    }
    return map;
  }, [items, hidden, days]);

  // Las tarjetas resumen el mes que se está mirando.
  const monthFirst = `${cursor.slice(0, 7)}-01`;
  const monthLast = addDaysToDay(addMonths(cursor, 1), -1);
  const inMonth = items.filter(
    (i) => i.first <= monthLast && i.last >= monthFirst,
  );
  const monthActions = inMonth.filter((i) => i.kind === "action");
  const monthTasks = inMonth.filter((i) => i.kind === "task").length;
  const monthDone = inMonth.filter((i) => i.done).length;

  const pending = active.filter((e) => e.status === "PENDIENTE");
  const done = active.filter((e) => e.status === "REALIZADA");
  const overdue = pending.filter((e) => spanDays(e).last < today).length;

  function openItem(item: CalendarItem) {
    if (item.execution) setForm({ execution: item.execution, day: item.first });
    if (item.task) setTaskForm({ task: item.task, day: item.first });
  }

  function move(delta: number) {
    setCursor((c) => (view === "month" ? addMonths(c, delta) : addDaysToDay(c, delta * 7)));
  }

  const rangeLabel =
    view === "month"
      ? capitalize(fmt(cursor, "MMMM yyyy"))
      : `${fmt(from, from.slice(0, 7) === to.slice(0, 7) ? "d" : "d MMM")} – ${fmt(to, "d MMM yyyy")}`;
  const tabCls = (on: boolean) =>
    `whitespace-nowrap rounded-full px-2.5 py-1.5 text-sm font-medium transition sm:px-3.5 ${
      on ? "bg-brand text-white" : "text-muted-strong hover:bg-hover"
    }`;

  return (
    <div className="space-y-4">
      <section
        aria-label="Resumen del mes"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <Stat
          label={`Visitas de ${fmt(cursor, "MMMM")}`}
          value={inMonth.filter((i) => i.kind === "visit").length}
        />
        <Stat label="Acciones" value={monthActions.length} />
        <Stat label="Tareas" value={monthTasks} />
        <Stat label="Realizadas" value={monthDone} tone="text-success" />
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Vista de la agenda"
          className="flex gap-1 rounded-full border border-border bg-surface p-1"
        >
          <button type="button" role="tab" aria-selected={tab === "calendar"} onClick={() => setTab("calendar")} className={tabCls(tab === "calendar")}>
            Calendario
          </button>
          <button type="button" role="tab" aria-selected={tab === "pending"} onClick={() => setTab("pending")} className={tabCls(tab === "pending")}>
            Pendientes{pending.length ? ` (${pending.length})` : ""}
          </button>
          <button type="button" role="tab" aria-selected={tab === "done"} onClick={() => setTab("done")} className={tabCls(tab === "done")}>
            Realizadas
          </button>
        </div>
        <button
          type="button"
          onClick={() =>
            setForm({
              execution: null,
              day: tab === "calendar" && from <= cursor && cursor >= today ? cursor : today,
            })
          }
          className="inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover"
        >
          <PlusIcon />
          Agendar visita/acción
        </button>
      </div>

      {tab === "calendar" ? (
        <section className="rounded-xl border border-border bg-surface p-3 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1" aria-label="Qué se muestra">
              {(
                [
                  ["visit", "Visitas"],
                  ["action", "Acciones"],
                  ["task", "Tareas"],
                  ["google", "Otros de Google"],
                ] as const
              ).map(([kind, label]) => {
                const on = !hidden.has(kind);
                return (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={on}
                    title={on ? `Ocultar ${label.toLowerCase()}` : `Mostrar ${label.toLowerCase()}`}
                    onClick={() =>
                      setHidden((prev) => {
                        const next = new Set(prev);
                        if (!next.delete(kind)) next.add(kind);
                        return next;
                      })
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-muted-strong hover:bg-hover ${on ? "" : "line-through opacity-50"}`}
                  >
                    <span aria-hidden className={`h-2 w-2 rounded-full ${CALENDAR_DOT[kind]}`} />
                    {label}
                  </button>
                );
              })}
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-muted-strong">
                <span aria-hidden className={`h-2 w-2 rounded-full ${CALENDAR_DOT.done}`} />
                Realizada
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-full border border-border p-0.5">
                {(["month", "week"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={view === v}
                    onClick={() => setView(v)}
                    className={`rounded-full px-3 py-1 text-xs font-medium ${view === v ? "bg-primary-soft text-primary-text" : "text-muted hover:text-foreground"}`}
                  >
                    {v === "month" ? "Mes" : "Semana"}
                  </button>
                ))}
              </div>
              <div className="flex items-center rounded-full border border-border p-0.5">
                <StepButton label={view === "month" ? "Mes anterior" : "Semana anterior"} onClick={() => move(-1)} path="M15 18l-6-6 6-6" />
                <span aria-live="polite" className="min-w-[8.5rem] text-center text-sm font-semibold text-foreground">
                  {rangeLabel}
                </span>
                <StepButton label={view === "month" ? "Mes siguiente" : "Semana siguiente"} onClick={() => move(1)} path="M9 18l6-6-6-6" />
              </div>
              <button
                type="button"
                onClick={() => setCursor(today)}
                className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-strong hover:bg-hover"
              >
                Hoy
              </button>
            </div>
          </div>

          {view === "month" ? (
            <div className="overflow-hidden rounded-lg border border-border">
              <div className="grid grid-cols-7 border-b border-border bg-surface-muted">
                {WEEKDAYS.map((name) => (
                  <div key={name} className="px-1 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-muted md:px-3 md:text-left">
                    {name}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-px bg-border">
                {days.map((day) => {
                  const list = itemsByDay.get(day) ?? [];
                  const outside = day.slice(0, 7) !== cursor.slice(0, 7);
                  return (
                    <div
                      key={day}
                      className={`relative min-h-14 min-w-0 md:min-h-28 ${day === today ? "bg-primary-soft/60" : "bg-surface"}`}
                    >
                      <button
                        type="button"
                        aria-label={`Ver ${fmt(day, "d 'de' MMMM")}, ${list.length} en agenda`}
                        aria-haspopup="dialog"
                        onClick={() => setOpenDay(day)}
                        className="absolute inset-0 hover:bg-hover/70"
                      />
                      <div className="pointer-events-none relative p-1 md:p-1.5">
                        <span
                          className={`mx-auto flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium tabular-nums md:mx-0 ${
                            day === today
                              ? "bg-brand text-white"
                              : outside
                                ? "text-muted opacity-60"
                                : "text-foreground"
                          }`}
                        >
                          {Number(day.slice(8))}
                        </span>
                        <div aria-hidden className="mt-1 flex justify-center gap-0.5 md:hidden">
                          {list.slice(0, 4).map((item) => (
                            <span key={item.key} className={`h-1.5 w-1.5 rounded-full ${CALENDAR_DOT[calendarTone(item)]}`} />
                          ))}
                        </div>
                        <div className="mt-1 hidden space-y-1 md:block">
                          {list.slice(0, MAX_PER_CELL).map((item) => (
                            <CalendarChip key={item.key} item={item} day={day} onOpen={() => openItem(item)} />
                          ))}
                          {list.length > MAX_PER_CELL ? (
                            <button
                              type="button"
                              onClick={() => setOpenDay(day)}
                              className="pointer-events-auto px-1.5 text-[11px] font-medium text-primary-text hover:underline"
                            >
                              +{list.length - MAX_PER_CELL} más
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-7">
              {days.map((day) => {
                const list = itemsByDay.get(day) ?? [];
                return (
                  <div key={day} className={`min-w-0 p-2 md:min-h-80 ${day === today ? "bg-primary-soft/60" : "bg-surface"}`}>
                    <div className="mb-2 flex items-center justify-between gap-1">
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        aria-label={`Ver ${fmt(day, "d 'de' MMMM")}, ${list.length} en agenda`}
                        onClick={() => setOpenDay(day)}
                        className={`text-xs font-semibold hover:underline ${day === today ? "text-primary-text" : "text-muted-strong"}`}
                      >
                        {capitalize(fmt(day, "EEE d"))}
                      </button>
                      <button
                        type="button"
                        aria-label={`Agendar el ${fmt(day, "d 'de' MMMM")}`}
                        title="Agendar visita/acción"
                        onClick={() => setForm({ execution: null, day })}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text"
                      >
                        <PlusIcon size={14} />
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {list.map((item) => (
                        <CalendarChip key={item.key} item={item} day={day} onOpen={() => openItem(item)} wrap />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <p className="mt-3 text-xs text-muted">
            {sync.state === "loading" ? (
              "Sincronizando con Google Calendar…"
            ) : sync.state === "ok" ? (
              <>
                Al día con Google Calendar.{" "}
                <button type="button" onClick={() => void runSync()} className="text-primary-text hover:underline">
                  Actualizar
                </button>
              </>
            ) : sync.state === "off" ? (
              "Google Calendar no está configurado: la agenda se guarda solo en el CRM."
            ) : (
              <span className="text-warning">
                {sync.message}{" "}
                <button type="button" onClick={() => void runSync()} className="underline">
                  Reintentar
                </button>
              </span>
            )}
          </p>
        </section>
      ) : (
        <ExecutionList
          key={tab}
          executions={tab === "pending" ? pending : done}
          newestFirst={tab === "done"}
          note={
            tab === "pending" && overdue > 0
              ? `${overdue} con la fecha vencida`
              : null
          }
          projectsById={projectsById}
          query={query}
          onQuery={setQuery}
          onEdit={(execution) => setForm({ execution, day: today })}
          onSaved={upsert}
        />
      )}

      {openDay ? (
        <CalendarDayModal
          title={capitalize(fmt(openDay, "EEEE d 'de' MMMM"))}
          day={openDay}
          items={items.filter((i) => i.first <= openDay && i.last >= openDay)}
          covered={form !== null || taskForm !== null}
          onOpenItem={openItem}
          onAdd={() => setForm({ execution: null, day: openDay })}
          onAddTask={() => setTaskForm({ task: null, day: openDay })}
          onClose={closeDay}
        />
      ) : null}

      {taskForm ? (
        <TaskFormModal
          task={taskForm.task}
          initialDay={taskForm.day}
          projects={projects}
          clients={clients}
          onClose={closeTaskForm}
          onSaved={(saved) =>
            changeTasks((list) => [
              ...list.filter((t) => t.id !== saved.id),
              saved,
            ])
          }
          onDeleted={(id) => changeTasks((list) => list.filter((t) => t.id !== id))}
        />
      ) : null}

      {form ? (
        <ExecutionFormModal
          execution={form.execution}
          initialDay={form.day}
          projects={projects}
          onClose={closeForm}
          onSaved={(saved) => {
            upsert(saved);
            closeForm();
          }}
          onDeleted={(id) => {
            edits.current += 1;
            setExecutions((list) => list.filter((e) => e.id !== id));
            closeForm();
          }}
        />
      ) : null}
    </div>
  );
}

function ExecutionList({
  executions,
  newestFirst,
  note,
  projectsById,
  query,
  onQuery,
  onEdit,
  onSaved,
}: {
  executions: SerializedExecution[];
  newestFirst: boolean;
  note: string | null;
  projectsById: Map<string, OptimizerProjectOption>;
  query: string;
  onQuery: (value: string) => void;
  onEdit: (execution: SerializedExecution) => void;
  onSaved: (execution: SerializedExecution) => void;
}) {
  const normalize = (text: string) =>
    text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const filtered = executions
    .filter((e) => {
      const text = normalize(
        `${e.title} ${e.responsible} ${e.address} ${projectsById.get(e.projectId)?.label ?? ""}`,
      );
      return words.every((word) => text.includes(word));
    })
    .sort(
      (a, b) => a.startAt.localeCompare(b.startAt) * (newestFirst ? -1 : 1),
    );
  const pagination = usePagination(filtered, { resetKey: query });

  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <ListSearchInput
          value={query}
          onChange={onQuery}
          label="Buscar en la agenda"
          placeholder="Buscar visita, acción, cliente…"
          className="w-full sm:max-w-sm"
        />
        {note ? <p className="text-xs font-medium text-warning">{note}</p> : null}
      </div>
      {filtered.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">
          {query.trim()
            ? "Nada coincide con la búsqueda."
            : newestFirst
              ? "Aún no hay visitas ni acciones realizadas."
              : "No hay visitas ni acciones pendientes."}
        </p>
      ) : (
        <>
          <ul className="divide-y divide-border">
            {pagination.pageItems.map((execution) => {
              const project = projectsById.get(execution.projectId);
              return (
                <ExecutionRow
                  key={execution.id}
                  execution={execution}
                  project={
                    project
                      ? {
                          id: project.id,
                          name: projectDisplayName(project),
                          publicCode: project.publicCode,
                        }
                      : undefined
                  }
                  onEdit={() => onEdit(execution)}
                  onSaved={onSaved}
                />
              );
            })}
          </ul>
          <ListPagination pagination={pagination} itemLabel="en la agenda" />
        </>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  tone = "text-foreground",
}: {
  label: string;
  value: number;
  tone?: string;
}) {
  return (
    <article className="min-w-0 rounded-xl border border-border bg-surface px-4 py-3">
      <p className="truncate text-xs text-muted">{label}</p>
      <p className={`mt-1 text-xl font-semibold tabular-nums ${tone}`}>{value}</p>
    </article>
  );
}

function StepButton({
  label,
  onClick,
  path,
}: {
  label: string;
  onClick: () => void;
  path: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-strong hover:bg-primary-soft hover:text-primary-text"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={path} />
      </svg>
    </button>
  );
}
