"use client";

import Link from "next/link";
import { useCallback, useMemo, useRef, useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { es } from "date-fns/locale";
import type { ClientOption } from "@/components/crm/ClientPicker";
import { DashboardCustomizeModal } from "@/components/crm/DashboardCustomizeModal";
import { DashboardTasks } from "@/components/crm/DashboardTasks";
import { SlidersIcon } from "@/components/crm/LineIcons";
import type { OptimizerProjectOption } from "@/components/crm/ProjectPicker";
import { StatusBadge } from "@/components/crm/StatusBadge";
import { PageBody } from "@/components/crm/PageBody";
import { SyncButton } from "@/components/crm/SyncButton";
import { TopBar } from "@/components/crm/TopBar";
import {
  DASHBOARD_SEGMENT_LABELS,
  formatDashboardAmount,
  type DashboardMetrics,
  type DashboardRecentProject,
  type DashboardSegment,
} from "@/lib/crm/dashboard-metrics";
import {
  DASHBOARD_BLOCKS,
  type DashboardBlockId,
} from "@/lib/crm/dashboard-blocks";
import type { TaskItem } from "@/lib/crm/tasks";
import { EntityCode } from "@/components/crm/EntityCode";

const TZ = "America/Santiago";

type DashboardPayload = {
  metrics: DashboardMetrics;
  recentProjects: DashboardRecentProject[];
};

function todayInputValue(): string {
  return formatInTimeZone(new Date(), TZ, "yyyy-MM-dd");
}

function rangeInputValue(value: string | null, fallback: () => string): string {
  return value
    ? formatInTimeZone(new Date(value), TZ, "yyyy-MM-dd")
    : fallback();
}

function daysAgoInputValue(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return formatInTimeZone(d, TZ, "yyyy-MM-dd");
}

export function DashboardClient({
  usingFirestore,
  initial,
  initialHidden,
  today,
  initialTasks,
  projects,
  clients,
}: {
  usingFirestore: boolean;
  initial: DashboardPayload;
  /** Bloques que esta persona ocultó */
  initialHidden: DashboardBlockId[];
  /** yyyy-MM-dd, en hora de Chile */
  today: string;
  initialTasks: TaskItem[];
  projects: OptimizerProjectOption[];
  clients: ClientOption[];
}) {
  const [hidden, setHidden] = useState<ReadonlySet<DashboardBlockId>>(
    () => new Set(initialHidden),
  );
  const [customizing, setCustomizing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [prefsError, setPrefsError] = useState<string | null>(null);
  const closeCustomize = useCallback(() => setCustomizing(false), []);
  // De a uno y en orden: el último cambio es el que queda guardado.
  const saving = useRef<Promise<void>>(Promise.resolve());
  const shows = (id: DashboardBlockId) => !hidden.has(id);

  const [from, setFrom] = useState(() =>
    rangeInputValue(initial.metrics.range.from, () => daysAgoInputValue(90)),
  );
  const [to, setTo] = useState(() =>
    rangeInputValue(initial.metrics.range.to, todayInputValue),
  );
  const [segment, setSegment] = useState<DashboardSegment | "ALL">("ALL");
  const [amountMin, setAmountMin] = useState("");
  const [amountMax, setAmountMax] = useState("");
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listSegment, setListSegment] = useState<DashboardSegment>("SENT");

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (segment !== "ALL") params.set("segment", segment);
      if (amountMin.trim()) params.set("amountMin", amountMin.trim());
      if (amountMax.trim()) params.set("amountMax", amountMax.trim());
      const res = await fetch(`/api/dashboard?${params.toString()}`);
      const json = (await res.json()) as DashboardPayload & { error?: string };
      if (!res.ok) {
        setError(json.error ?? "No se pudo cargar el dashboard");
        return;
      }
      setData(json);
    } catch {
      setError("Error de red");
    } finally {
      setLoading(false);
    }
  }

  function changeHidden(next: ReadonlySet<DashboardBlockId>) {
    // Sin los filtros a la vista, las cifras no pueden quedar filtradas.
    if (next.has("filters") && !hidden.has("filters")) {
      setFrom(
        rangeInputValue(initial.metrics.range.from, () =>
          daysAgoInputValue(90),
        ),
      );
      setTo(rangeInputValue(initial.metrics.range.to, todayInputValue));
      setSegment("ALL");
      setAmountMin("");
      setAmountMax("");
      setError(null);
      setData(initial);
    }
    setHidden(next);
    saving.current = saving.current.then(async () => {
      try {
        const res = await fetch("/api/dashboard/preferences", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ hidden: [...next] }),
        });
        if (!res.ok) throw new Error();
        setPrefsError(null);
      } catch {
        setPrefsError(
          "No se pudo guardar: el cambio se perderá al recargar. Intenta de nuevo.",
        );
      }
    });
  }

  const metrics = data.metrics;
  const listItems = metrics.segments[listSegment].items;

  const donutData = useMemo(
    () =>
      (["SENT", "ACCEPTED", "REJECTED"] as DashboardSegment[]).map((key) => ({
        key,
        label: DASHBOARD_SEGMENT_LABELS[key],
        value: metrics.segments[key].count,
        amount: metrics.segments[key].amount,
        color:
          key === "SENT"
            ? "#f59e0b"
            : key === "ACCEPTED"
              ? "#10b981"
              : "#ef4444",
      })),
    [metrics],
  );

  return (
    <>
      <TopBar
        title="Dashboard CRM"
        actions={
          <>
            <SyncButton hidden={!shows("sync")} onError={setSyncError} />
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label="Personalizar"
              title="Personalizar el dashboard"
              onClick={() => setCustomizing(true)}
              className="inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full border border-border bg-surface text-sm font-medium text-muted-strong transition hover:bg-hover hover:text-primary-text sm:px-4"
            >
              <SlidersIcon size={16} />
              <span className="hidden sm:inline">Personalizar</span>
            </button>
          </>
        }
      />
      <PageBody>
        <div className="flex flex-col gap-6">
          {syncError ? (
            <p role="alert" className="text-sm text-danger">
              {syncError}
            </p>
          ) : null}
          {!usingFirestore ? (
            <p className="text-sm text-warning">
              Modo local: datos en archivo (sin Firestore).
            </p>
          ) : null}

          {hidden.size === DASHBOARD_BLOCKS.length ? (
            <p className="py-10 text-center text-sm text-muted">
              Todo está oculto. Elige qué ver en Personalizar.
            </p>
          ) : null}

          {shows("stats") ? (
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              <StatCard label="Visitas hoy" value={metrics.visitsToday} />
              <StatCard
                label="Proyectos reservados"
                value={metrics.reservados}
              />
              <StatCard
                label="Enviados"
                value={metrics.segments.SENT.count}
                accent="amber"
                sub={formatDashboardAmount(metrics.segments.SENT.amount)}
                onClick={() => setListSegment("SENT")}
                active={listSegment === "SENT"}
              />
              <StatCard
                label="Aceptados"
                value={metrics.segments.ACCEPTED.count}
                accent="green"
                sub={formatDashboardAmount(metrics.segments.ACCEPTED.amount)}
                onClick={() => setListSegment("ACCEPTED")}
                active={listSegment === "ACCEPTED"}
              />
              <StatCard
                label="Rechazados"
                value={metrics.segments.REJECTED.count}
                accent="red"
                sub={formatDashboardAmount(metrics.segments.REJECTED.amount)}
                onClick={() => setListSegment("REJECTED")}
                active={listSegment === "REJECTED"}
              />
            </section>
          ) : null}

          <DashboardTasks
            today={today}
            initialTasks={initialTasks}
            projects={projects}
            clients={clients}
            showList={shows("tasks")}
            showCalendar={shows("calendar")}
          />

          {shows("filters") ? (
            <section className="rounded-xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Desde">
                  <input
                    type="date"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                    className="rounded-lg border border-border bg-surface px-2 py-1.5 text-sm"
                  />
                </Field>
                <Field label="Hasta">
                  <input
                    type="date"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                    className="rounded-lg border border-border bg-surface px-2 py-1.5 text-sm"
                  />
                </Field>
                <Field label="Segmento (gráficos)">
                  <select
                    value={segment}
                    onChange={(e) =>
                      setSegment(e.target.value as DashboardSegment | "ALL")
                    }
                    className="rounded-lg border border-border bg-surface px-2 py-1.5 text-sm"
                  >
                    <option value="ALL">Todos</option>
                    <option value="SENT">Enviados</option>
                    <option value="ACCEPTED">Aceptados</option>
                    <option value="REJECTED">Rechazados</option>
                  </select>
                </Field>
                <Field label="Monto mín.">
                  <input
                    type="number"
                    inputMode="numeric"
                    value={amountMin}
                    onChange={(e) => setAmountMin(e.target.value)}
                    placeholder="0"
                    className="w-28 rounded-lg border border-border bg-surface px-2 py-1.5 text-sm"
                  />
                </Field>
                <Field label="Monto máx.">
                  <input
                    type="number"
                    inputMode="numeric"
                    value={amountMax}
                    onChange={(e) => setAmountMax(e.target.value)}
                    placeholder="—"
                    className="w-28 rounded-lg border border-border bg-surface px-2 py-1.5 text-sm"
                  />
                </Field>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void load()}
                  className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
                >
                  {loading ? "Actualizando…" : "Aplicar"}
                </button>
              </div>
              {error ? (
                <p className="mt-2 text-sm text-danger">{error}</p>
              ) : null}
            </section>
          ) : null}

          <div className="grid gap-4 empty:hidden xl:grid-cols-2">
            {shows("quotes") ? (
              <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface xl:only:col-span-2">
                <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 border-b border-border px-5 py-4">
                  <div>
                    <h2 className="text-base font-semibold text-foreground">
                      {DASHBOARD_SEGMENT_LABELS[listSegment]}{" "}
                      <span className="font-normal text-muted">
                        ({metrics.segments[listSegment].count})
                      </span>
                    </h2>
                    <p className="text-sm text-muted">
                      Total{" "}
                      <span className="font-medium tabular-nums text-muted-strong">
                        {formatDashboardAmount(
                          metrics.segments[listSegment].amount,
                        )}
                      </span>
                    </p>
                  </div>
                  <SegmentTabs value={listSegment} onChange={setListSegment} />
                </div>
                <ul className="crm-scroll max-h-[34rem] min-h-[18rem] divide-y divide-border overflow-y-auto">
                  {listItems.length === 0 ? (
                    <li className="px-5 py-10 text-sm text-muted">
                      Sin cotizaciones en este segmento para los filtros
                      actuales.
                    </li>
                  ) : (
                    listItems.map((item) => (
                      <li key={item.quoteId}>
                        <Link
                          href={`/proyectos/${item.projectId}/cotizador/${item.quoteId}?from=cotizador`}
                          className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-surface-muted"
                        >
                          <div className="min-w-0">
                            <p className="flex min-w-0 items-center gap-2">
                              <span className="truncate text-[15px] font-semibold text-foreground">
                                {item.projectName}
                              </span>
                              <EntityCode code={item.projectCode} />
                            </p>
                            <p className="mt-0.5 truncate text-sm text-muted">
                              {item.clientName}
                              {item.quoteCode
                                ? ` · Cotización #${item.quoteCode}`
                                : item.title
                                  ? ` · ${item.title}`
                                  : ""}
                              {` · ${formatInTimeZone(new Date(item.updatedAt), TZ, "dd MMM yyyy", { locale: es })}`}
                            </p>
                          </div>
                          <p className="shrink-0 text-base font-semibold tabular-nums text-foreground">
                            {formatDashboardAmount(item.amount)}
                          </p>
                        </Link>
                      </li>
                    ))
                  )}
                </ul>
              </section>
            ) : null}

            {shows("recent") ? (
              <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface xl:only:col-span-2">
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-4">
                  <h2 className="text-base font-semibold text-foreground">
                    Proyectos recientes
                  </h2>
                  <Link
                    href="/proyectos"
                    className="text-sm font-medium text-primary-text hover:underline"
                  >
                    Ver todos
                  </Link>
                </div>
                <ul className="crm-scroll max-h-[34rem] min-h-[18rem] divide-y divide-border overflow-y-auto">
                  {data.recentProjects.length === 0 ? (
                    <li className="px-5 py-10 text-sm text-muted">
                      Aún no hay proyectos.
                    </li>
                  ) : (
                    data.recentProjects.map((project) => (
                      <li key={project.id}>
                        <Link
                          href={`/proyectos/${project.id}`}
                          className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-surface-muted"
                        >
                          <div className="min-w-0">
                            <p className="flex min-w-0 items-center gap-2">
                              <span className="truncate text-[15px] font-semibold text-foreground">
                                {project.projectName}
                              </span>
                              <EntityCode code={project.publicCode} />
                            </p>
                            <p className="mt-0.5 truncate text-sm text-muted">
                              {project.clientName}
                              {project.visitAt
                                ? ` · Visita ${formatInTimeZone(new Date(project.visitAt), TZ, "dd MMM yyyy · HH:mm", { locale: es })}`
                                : ""}
                            </p>
                          </div>
                          <StatusBadge status={project.status} />
                        </Link>
                      </li>
                    ))
                  )}
                </ul>
              </section>
            ) : null}
          </div>

          <div className="grid gap-4 empty:hidden lg:grid-cols-2">
            {shows("weekly") ? (
              <div className="rounded-xl border border-border bg-surface p-4 lg:only:col-span-2">
                <h3 className="mb-3 text-sm font-medium text-foreground">
                  Cantidad y monto por semana
                </h3>
                <BarChart buckets={metrics.periodBuckets} />
              </div>
            ) : null}
            {shows("mix") ? (
              <div className="rounded-xl border border-border bg-surface p-4 lg:only:col-span-2">
                <h3 className="mb-3 text-sm font-medium text-foreground">
                  Mix comercial
                </h3>
                <DonutChart slices={donutData} />
              </div>
            ) : null}
          </div>

          {customizing ? (
            <DashboardCustomizeModal
              hidden={hidden}
              error={prefsError}
              onChange={changeHidden}
              onClose={closeCustomize}
            />
          ) : null}
        </div>
      </PageBody>
    </>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted">
      {label}
      {children}
    </label>
  );
}

function StatCard({
  label,
  value,
  sub,
  accent,
  onClick,
  active,
}: {
  label: string;
  value: number | string;
  sub?: string;
  accent?: "amber" | "green" | "red";
  onClick?: () => void;
  active?: boolean;
}) {
  const tone =
    accent === "amber"
      ? "bg-warning-soft text-warning"
      : accent === "green"
        ? "bg-success-soft text-success"
        : accent === "red"
          ? "bg-danger-soft text-danger"
          : "bg-primary-soft text-primary-text";
  const className = `flex items-center gap-4 rounded-2xl border border-border bg-surface px-5 py-4 text-left ${
    onClick ? "transition hover:-translate-y-0.5" : ""
  } ${active ? "ring-2 ring-primary" : ""}`;

  const body = (
    <>
      <span
        aria-hidden
        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${tone}`}
      >
        <StatIcon accent={accent} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-xs text-muted">{label}</span>
        <span className="text-2xl font-semibold leading-tight text-foreground">
          {value}
        </span>
        {sub ? (
          <span className="text-xs font-medium tabular-nums text-muted-strong">
            {sub}
          </span>
        ) : null}
      </span>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={className}>
        {body}
      </button>
    );
  }
  return <div className={className}>{body}</div>;
}

function StatIcon({ accent }: { accent?: "amber" | "green" | "red" }) {
  const path =
    accent === "amber" ? (
      <path d="M4 12l16-8-6 16-2.5-6.5L4 12z" />
    ) : accent === "green" ? (
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    ) : accent === "red" ? (
      <path d="M7 7l10 10M17 7L7 17" />
    ) : (
      <path d="M4 20h16M7 16v-4M12 16V8M17 16v-6" />
    );
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {path}
    </svg>
  );
}

function BarChart({ buckets }: { buckets: DashboardMetrics["periodBuckets"] }) {
  if (buckets.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted">
        Sin datos en el rango
      </p>
    );
  }
  const maxCount = Math.max(...buckets.map((b) => b.count), 1);
  const maxAmount = Math.max(...buckets.map((b) => b.amount), 1);
  const w = 420;
  const h = 160;
  const padL = 28;
  const padB = 28;
  const padT = 12;
  const padR = 8;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const gap = 6;
  const barW = Math.max(
    8,
    (innerW - gap * (buckets.length - 1)) / buckets.length,
  );

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-44 w-full" role="img">
      {buckets.map((b, i) => {
        const x = padL + i * (barW + gap);
        const countH = (b.count / maxCount) * innerH * 0.55;
        const amountH = (b.amount / maxAmount) * innerH * 0.9;
        return (
          <g key={b.key}>
            <rect
              x={x}
              y={padT + innerH - amountH}
              width={barW * 0.45}
              height={amountH}
              style={{ fill: "var(--chart-muted)" }}
              rx={2}
            />
            <rect
              x={x + barW * 0.5}
              y={padT + innerH - countH}
              width={barW * 0.45}
              height={countH}
              style={{ fill: "var(--brand)" }}
              rx={2}
            />
            <text
              x={x + barW / 2}
              y={h - 8}
              textAnchor="middle"
              className="fill-muted"
              fontSize={9}
            >
              {b.label}
            </text>
          </g>
        );
      })}
      <text x={padL} y={10} fontSize={9} className="fill-muted">
        Lila = monto · Morado = cantidad
      </text>
    </svg>
  );
}

function DonutChart({
  slices,
}: {
  slices: Array<{
    key: string;
    label: string;
    value: number;
    amount: number;
    color: string;
  }>;
}) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const r = 54;
  const cx = 70;
  const cy = 70;
  const stroke = 18;
  let offset = 0;
  const circ = 2 * Math.PI * r;

  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg width="140" height="140" viewBox="0 0 140 140" role="img">
        {total === 0 ? (
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            style={{ stroke: "var(--border)" }}
            strokeWidth={stroke}
          />
        ) : (
          slices.map((slice) => {
            const len = (slice.value / total) * circ;
            const el = (
              <circle
                key={slice.key}
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={slice.color}
                strokeWidth={stroke}
                strokeDasharray={`${len} ${circ - len}`}
                strokeDashoffset={-offset}
                transform={`rotate(-90 ${cx} ${cy})`}
              />
            );
            offset += len;
            return el;
          })
        )}
        <text
          x={cx}
          y={cy}
          textAnchor="middle"
          dominantBaseline="central"
          className="fill-foreground"
          fontSize={18}
          fontWeight={600}
        >
          {total}
        </text>
      </svg>
      <ul className="space-y-2 text-sm">
        {slices.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ background: s.color }}
            />
            <span className="text-muted-strong">
              {s.label}:{" "}
              <span className="font-medium text-foreground">{s.value}</span>
              <span className="text-muted">
                {" "}
                · {formatDashboardAmount(s.amount)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Cambia la lista entre Enviados / Aceptados / Rechazados sin subir a las tarjetas. */
function SegmentTabs({
  value,
  onChange,
}: {
  value: DashboardSegment;
  onChange: (segment: DashboardSegment) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Segmento de la lista"
      className="flex rounded-full bg-surface-muted p-1 text-sm"
    >
      {(["SENT", "ACCEPTED", "REJECTED"] as DashboardSegment[]).map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          onClick={() => onChange(key)}
          className={`rounded-full px-3 py-1 font-medium transition ${
            value === key
              ? "bg-surface text-primary-text shadow-card"
              : "text-muted hover:text-foreground"
          }`}
        >
          {DASHBOARD_SEGMENT_LABELS[key]}
        </button>
      ))}
    </div>
  );
}
