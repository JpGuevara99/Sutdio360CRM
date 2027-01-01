"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { RoofDrawingSvg } from "@/components/crm/RoofDrawingSvg";
import { ProjectPicker, type OptimizerProjectOption } from "@/components/crm/ProjectPicker";
import {
  BEFORE_NAVIGATE_EVENT,
  type BeforeNavigateDetail,
} from "@/lib/crm/nav-history";
import {
  DEFAULT_ROOF_INPUT,
  GRID_COLS,
  GRID_ROWS,
  LIST_SOURCE_NAME,
  buildPriceSources,
  buildSnapshot,
  calculateRoof,
  fmt,
  gridClosingSide,
  gridVertices,
  isOkPlan,
  listRoofSlots,
  resolveSlotMaterials,
  type OkPlan,
} from "@/lib/crm/roof-optimizer";
import type { SerializedRoofDraft } from "@/lib/crm/roof-drafts";
import type { Material, RoofDraftInput, Supplier, SupplierPrice } from "@/lib/crm/types";

const money = (n: number) => `$${fmt(n, 0)}`;

export type { OptimizerProjectOption } from "@/components/crm/ProjectPicker";

type QuoteOption = { id: string; label: string };

const inputCls =
  "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm tabular-nums text-foreground outline-none focus:border-primary";
const labelCls = "mb-1 mt-3 block text-xs font-medium text-muted-strong";
const cardCls = "rounded-xl border border-border bg-surface p-4 sm:p-5";
const btnPrimary =
  "rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60";
const btnSecondary =
  "rounded-full border border-border px-4 py-2 text-sm text-muted-strong hover:bg-hover disabled:opacity-60";
const thCls = "px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted";

function SectionHeading({ n, kicker, title, text }: { n: string; kicker: string; title: string; text: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary-text">
          {kicker} · {n}
        </p>
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        <p className="text-xs text-muted">{text}</p>
      </div>
      <span className="text-4xl font-semibold leading-none text-border" aria-hidden>
        {n}
      </span>
    </div>
  );
}

function NumberField({
  id,
  label,
  hint,
  value,
  step = 0.01,
  min = 0,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: number;
  step?: number;
  min?: number;
  onChange: (n: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setText(String(value));
  }
  return (
    <div>
      <label htmlFor={id} className={labelCls}>
        {label} {hint ? <span className="font-normal text-muted">{hint}</span> : null}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const n = parseFloat(e.target.value.replace(",", "."));
          const next = Number.isFinite(n) ? n : 0;
          setLastValue(next);
          onChange(next);
        }}
        className={inputCls}
      />
    </div>
  );
}

/** Medida real de un lado del dibujo (m). Vacío = la medida de la cuadrícula. */
function SideLengthInput({
  value,
  onChange,
  className,
  ariaLabel,
}: {
  value: number;
  onChange: (n: number | null) => void;
  className: string;
  ariaLabel: string;
}) {
  const shown = String(+value.toFixed(3));
  const [text, setText] = useState(shown);
  const [last, setLast] = useState(shown);
  if (shown !== last) {
    setLast(shown);
    setText(shown);
  }
  return (
    <input
      type="number"
      inputMode="decimal"
      min={0.01}
      step={0.01}
      value={text}
      aria-label={ariaLabel}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => {
        setText(e.target.value);
        const n = parseFloat(e.target.value.replace(",", "."));
        const next = Number.isFinite(n) && n > 0 ? n : null;
        setLast(next ? String(+next.toFixed(3)) : shown);
        onChange(next);
      }}
      className={className}
    />
  );
}

export function RoofOptimizerEditor({
  draft,
  initialProjectId = null,
  materials,
  suppliers,
  prices,
  slotOverrides,
  projects,
}: {
  draft: SerializedRoofDraft | null;
  initialProjectId?: string | null;
  materials: Array<Pick<Material, "id" | "name" | "costPrice">>;
  suppliers: Array<Pick<Supplier, "id" | "name">>;
  prices: Array<Pick<SupplierPrice, "supplierId" | "materialId" | "price">>;
  slotOverrides: Record<string, string>;
  projects: OptimizerProjectOption[];
}) {
  const router = useRouter();
  const [input, setInput] = useState<RoofDraftInput>(
    () => ({ ...DEFAULT_ROOF_INPUT, ...(draft?.input ?? {}) }),
  );
  const [title, setTitle] = useState(draft?.title ?? "");
  const [projectId, setProjectId] = useState<string | null>(
    draft?.projectId ?? initialProjectId,
  );
  const [saved, setSaved] = useState<SerializedRoofDraft | null>(draft);
  const [dirty, setDirty] = useState(!draft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [overrides, setOverrides] = useState(slotOverrides);
  const [slotsOpen, setSlotsOpen] = useState(false);
  const [slotDraft, setSlotDraft] = useState<Record<string, string>>({});
  const [slotSaving, setSlotSaving] = useState(false);
  const [gridFull, setGridFull] = useState(false);
  const [quotes, setQuotes] = useState<QuoteOption[]>([]);
  const [quoteChoice, setQuoteChoice] = useState("");
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [leaveHref, setLeaveHref] = useState<string | null>(null);
  const dirtyRef = useRef(dirty);
  const allowLeaveRef = useRef(false);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  const slotMaterials = useMemo(
    () => resolveSlotMaterials(materials, overrides),
    [materials, overrides],
  );
  const { sources, list } = useMemo(
    () => buildPriceSources(slotMaterials, materials, suppliers, prices),
    [slotMaterials, materials, suppliers, prices],
  );
  const usingListOnly = sources.length === 1 && sources[0].supplierId === null;
  const calc = useMemo(
    () => calculateRoof(input, sources, list, slotMaterials),
    [input, sources, list, slotMaterials],
  );
  const materialName = useMemo(
    () => new Map(materials.map((m) => [m.id, m.name])),
    [materials],
  );
  const projectLabel = projects.find((p) => p.id === projectId)?.label ?? null;
  const savedProjectId = saved?.projectId ?? null;

  function update<K extends keyof RoofDraftInput>(key: K, value: RoofDraftInput[K]) {
    setInput((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    setNotice(null);
  }

  // Cotizaciones del proyecto vinculado (para "agregar a una existente").
  useEffect(() => {
    if (!savedProjectId) return;
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/projects/${savedProjectId}/quotes`);
      if (!res.ok || cancelled) return;
      const json = (await res.json()) as {
        quotes?: Array<{ id: string; title: string; quoteCode: string | null }>;
      };
      if (cancelled) return;
      const options = (json.quotes ?? []).map((q) => ({
        id: q.id,
        label: q.quoteCode ? `#${q.quoteCode} · ${q.title}` : q.title,
      }));
      setQuotes(options);
      setQuoteChoice((prev) => prev || options[0]?.id || "");
    })();
    return () => {
      cancelled = true;
    };
  }, [savedProjectId]);

  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!dirtyRef.current || allowLeaveRef.current) return;
      event.preventDefault();
    }
    function onBeforeNavigate(event: Event) {
      if (!dirtyRef.current || allowLeaveRef.current) return;
      const href = (event as CustomEvent<BeforeNavigateDetail>).detail?.href;
      if (!href) return;
      event.preventDefault();
      setLeaveHref(href);
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener(BEFORE_NAVIGATE_EVENT, onBeforeNavigate);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener(BEFORE_NAVIGATE_EVENT, onBeforeNavigate);
    };
  }, []);

  async function save(): Promise<SerializedRoofDraft | null> {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const snapshot = buildSnapshot(input, calc);
      const body = JSON.stringify({ title, projectId, input, snapshot });
      const res = await fetch(saved ? `/api/roof-drafts/${saved.id}` : "/api/roof-drafts", {
        method: saved ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });
      const json = (await res.json().catch(() => ({}))) as {
        draft?: SerializedRoofDraft;
        error?: string;
      };
      if (!res.ok || !json.draft) {
        setError(json.error ?? "No se pudo guardar el borrador");
        return null;
      }
      const wasNew = !saved;
      setSaved(json.draft);
      setDirty(false);
      dirtyRef.current = false;
      setNotice(
        snapshot
          ? "Borrador guardado. Ahora puedes crear la cotización o agregarlo a una existente."
          : "Borrador guardado, pero aún no tiene un resultado: revisa las medidas y los precios.",
      );
      if (wasNew) router.replace(`/optimizador/${json.draft.id}`);
      return json.draft;
    } catch {
      setError("Error de red");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function sendToQuote(mode: "new" | "existing") {
    if (!saved) return;
    setQuoteBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/roof-drafts/${saved.id}/quote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "new" ? { mode } : { mode, quoteId: quoteChoice }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        draft?: SerializedRoofDraft;
        quoteId?: string;
        projectId?: string;
        missing?: string[];
        merged?: string[];
        error?: string;
      };
      if (!res.ok || !json.quoteId || !json.draft) {
        setError(json.error ?? "No se pudo crear la cotización");
        return;
      }
      setSaved(json.draft);
      const href = `/proyectos/${json.projectId}/cotizador/${json.quoteId}`;
      const missing = json.missing ?? [];
      const merged = json.merged ?? [];
      if (missing.length === 0 && merged.length === 0) {
        allowLeaveRef.current = true;
        router.push(href);
        return;
      }
      const parts: string[] = [];
      if (missing.length) {
        parts.push(
          `No se agregaron (no tienen material en la lista): ${missing.join(", ")}.`,
        );
      }
      if (merged.length) {
        parts.push(`Ya estaban en la cotización y se sumó la cantidad: ${merged.join(", ")}.`);
      }
      setNotice(`Cotización lista. ${parts.join(" ")}`);
      setQuoteLink(href);
    } catch {
      setError("Error de red");
    } finally {
      setQuoteBusy(false);
    }
  }
  const [quoteLink, setQuoteLink] = useState<string | null>(null);

  async function saveSlots() {
    setSlotSaving(true);
    setError(null);
    try {
      const next = { ...overrides };
      for (const [slot, value] of Object.entries(slotDraft)) {
        if (value) next[slot] = value;
        else delete next[slot];
      }
      const res = await fetch("/api/roof-drafts/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slots: next }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        slots?: Record<string, string>;
        error?: string;
      };
      if (!res.ok || !json.slots) {
        setError(json.error ?? "No se pudieron guardar los materiales");
        return;
      }
      setOverrides(json.slots);
      setSlotDraft({});
    } catch {
      setError("Error de red");
    } finally {
      setSlotSaving(false);
    }
  }

  /* --------------------------- Cuadrícula --------------------------- */
  function setSideLength(i: number, value: number | null) {
    setInput((prev) => {
      const lengths = [...(prev.gridLengths ?? [])];
      while (lengths.length < i) lengths.push(null);
      lengths[i] = value;
      return { ...prev, gridLengths: lengths };
    });
    setDirty(true);
    setNotice(null);
  }
  const gridV = gridVertices(input);
  const closing = gridClosingSide(input);
  const gridRef = useRef<SVGSVGElement | null>(null);
  function onGridClick(e: React.MouseEvent<SVGSVGElement>) {
    if (input.gridClosed) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - r.left) / r.width) * GRID_COLS);
    const y = Math.round(((e.clientY - r.top) / r.height) * GRID_ROWS);
    const pts = input.gridPoints;
    const last = pts[pts.length - 1];
    if (last && last[0] === x && last[1] === y) return;
    if (pts.length >= 3 && pts[0][0] === x && pts[0][1] === y) {
      update("gridClosed", true);
    } else {
      update("gridPoints", [...pts, [x, y]]);
    }
  }

  const gridSvg = (() => {
    const c = 20;
    const q = input.gridPoints.map((a) => [a[0] * c, a[1] * c] as const);
    const dv = { down: [0, 1], up: [0, -1], right: [1, 0], left: [-1, 0] }[input.gridDirection];
    const cx = 568;
    const cy = 44;
    return (
      <svg
        ref={gridRef}
        viewBox="0 0 600 400"
        onClick={onGridClick}
        className={`block h-auto w-full cursor-crosshair touch-manipulation rounded-lg border border-border bg-background ${gridFull ? "roof-grid-full" : ""}`}
        style={gridFull ? { width: "min(100%, calc((100vh - 190px) * 1.5))", margin: "0 auto" } : undefined}
        role="img"
        aria-label="Cuadrícula para dibujar el techo"
      >
        {Array.from({ length: GRID_COLS + 1 }, (_, i) => (
          <line key={`v${i}`} x1={i * c} y1={0} x2={i * c} y2={400} className="stroke-border" strokeWidth={0.6} />
        ))}
        {Array.from({ length: GRID_ROWS + 1 }, (_, j) => (
          <line key={`h${j}`} x1={0} y1={j * c} x2={600} y2={j * c} className="stroke-border" strokeWidth={0.6} />
        ))}
        {q.length > 1 ? (
          <polyline
            points={[...q, ...(input.gridClosed ? [q[0]] : [])].map((a) => a.join(",")).join(" ")}
            className={input.gridClosed ? "fill-primary-soft stroke-brand" : "stroke-brand"}
            fill={input.gridClosed ? undefined : "none"}
            fillOpacity={0.7}
            strokeWidth={2}
          />
        ) : null}
        {input.gridPoints.map((a, i) => {
          const b = input.gridPoints[i + 1] ?? (input.gridClosed ? input.gridPoints[0] : null);
          if (!b) return null;
          const va = gridV[i];
          const vb = gridV[i + 1] ?? gridV[0];
          const d = Math.hypot(va[0] - vb[0], va[1] - vb[1]);
          const mx = ((a[0] + b[0]) * c) / 2;
          const my = ((a[1] + b[1]) * c) / 2;
          const closingSide = input.gridClosed && i === input.gridPoints.length - 1;
          if (input.gridClosed && !closingSide) {
            // Con la forma cerrada, cada medida se toca y se corrige aquí mismo.
            return (
              <foreignObject key={`t${i}`} x={mx - 34} y={my - 17} width={68} height={24}>
                <SideLengthInput
                  value={d}
                  onChange={(n) => setSideLength(i, n)}
                  ariaLabel={`Medida real del lado ${i + 1} (m)`}
                  className="h-full w-full rounded border border-brand bg-surface px-0.5 text-center text-xs font-semibold text-foreground outline-none"
                />
              </foreignObject>
            );
          }
          return (
            <text
              key={`t${i}`}
              x={mx}
              y={my - 4}
              textAnchor="middle"
              fontSize={11}
              fontWeight={600}
              strokeWidth={3}
              paintOrder="stroke"
              className="fill-foreground stroke-background"
            >
              {fmt(d)} m{closingSide ? " (cierra)" : ""}
            </text>
          );
        })}
        {q.map((a, i) => (
          <circle key={`c${i}`} cx={a[0]} cy={a[1]} r={i ? 4 : 6} className="fill-brand" />
        ))}
        <rect x={542} y={12} width={52} height={62} rx={6} className="fill-surface stroke-border" fillOpacity={0.92} />
        <line
          x1={cx - dv[0] * 16}
          y1={cy - dv[1] * 16}
          x2={cx + dv[0] * 6}
          y2={cy + dv[1] * 6}
          className="stroke-brand"
          strokeWidth={3}
        />
        <polygon
          points={`${cx + dv[0] * 18},${cy + dv[1] * 18} ${cx + dv[0] * 6 - dv[1] * 8},${cy + dv[1] * 6 + dv[0] * 8} ${cx + dv[0] * 6 + dv[1] * 8},${cy + dv[1] * 6 - dv[0] * 8}`}
          className="fill-brand"
        />
        <text x={cx} y={68} textAnchor="middle" fontSize={10} className="fill-foreground">
          Caída
        </text>
      </svg>
    );
  })();

  /* ---------------------------- Render ----------------------------- */
  const detail = calc.ok ? calc.detail : null;
  const okDetail: OkPlan | null = isOkPlan(detail) ? detail : null;
  const slots = listRoofSlots();
  const missingSlots = slots.filter(
    (s) =>
      (s.key.startsWith(`sheet:${input.gauge}:`) ||
        s.key === `u:${input.gauge}` ||
        s.key.startsWith("h:") ||
        s.key === "bolt" ||
        s.key === "sealant") &&
      !slotMaterials[s.key],
  );

  return (
    <div className="mx-auto min-w-0 max-w-6xl space-y-6">
      {/* Encabezado: título, proyecto, guardar */}
      <div className={`${cardCls} flex flex-wrap items-end gap-4`}>
        <div className="min-w-0 flex-1 basis-56">
          <label htmlFor="roof-title" className="mb-1 block text-xs font-medium text-muted-strong">
            Nombre del borrador
          </label>
          <input
            id="roof-title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
            placeholder="Ej. Techo terraza, casa Pérez"
            className={inputCls}
          />
        </div>
        <div className="min-w-0 flex-1 basis-56">
          <span id="roof-project-label" className="mb-1 block text-xs font-medium text-muted-strong">
            Proyecto
          </span>
          <ProjectPicker
            labelledBy="roof-project-label"
            projects={projects}
            value={projectId}
            onChange={(id) => {
              setProjectId(id);
              setDirty(true);
            }}
          />
        </div>
        <div className="flex items-center gap-3">
          {dirty ? <span className="text-xs text-warning">Cambios sin guardar</span> : null}
          <button type="button" disabled={saving} onClick={() => void save()} className={btnPrimary}>
            {saving ? "Guardando…" : saved ? "Guardar cambios" : "Guardar borrador"}
          </button>
        </div>
        {error ? <p className="w-full text-sm text-danger">{error}</p> : null}
        {notice ? (
          <p className="w-full text-sm text-success">
            {notice}{" "}
            {quoteLink ? (
              <Link href={quoteLink} className="font-medium text-primary-text underline">
                Abrir cotización
              </Link>
            ) : null}
          </p>
        ) : null}
      </div>

      {/* Siguiente paso: cotización */}
      {saved && !dirty ? (
        <div className={`${cardCls} border-primary/40 bg-primary-soft/40`}>
          <h2 className="text-sm font-semibold text-foreground">Cotización</h2>
          {!savedProjectId ? (
            <p className="mt-1 text-sm text-muted-strong">
              Vincula el borrador a un proyecto (arriba) y guárdalo para crear la cotización.
            </p>
          ) : !saved.snapshot ? (
            <p className="mt-1 text-sm text-muted-strong">
              El borrador aún no tiene un resumen de compra. Revisa las medidas y los precios, y guárdalo de nuevo.
            </p>
          ) : (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {saved.quoteId ? (
                <Link
                  href={`/proyectos/${savedProjectId}/cotizador/${saved.quoteId}`}
                  className="text-sm font-medium text-primary-text underline"
                >
                  Abrir la cotización vinculada
                </Link>
              ) : null}
              <button
                type="button"
                disabled={quoteBusy}
                onClick={() => void sendToQuote("new")}
                className={btnPrimary}
              >
                {quoteBusy ? "Creando…" : "Crear cotización nueva"}
              </button>
              {quotes.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-muted">o agregar a</span>
                  <select
                    value={quoteChoice}
                    onChange={(e) => setQuoteChoice(e.target.value)}
                    aria-label="Cotización existente"
                    className="rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                  >
                    {quotes.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={quoteBusy || !quoteChoice}
                    onClick={() => void sendToQuote("existing")}
                    className={btnSecondary}
                  >
                    Agregar materiales
                  </button>
                </div>
              ) : null}
              <p className="w-full text-xs text-muted">
                Se agregan las planchas, perfiles, pernos y sellador del resumen de compra, con su precio. Luego
                sumas en la cotización la mano de obra y los materiales extra. El esquema y el resumen se pueden
                mostrar o no en la cotización.
              </p>
            </div>
          )}
          {projectLabel && savedProjectId ? (
            <p className="mt-2 text-xs text-muted">
              Proyecto:{" "}
              <Link href={`/proyectos/${savedProjectId}`} className="text-primary-text underline">
                {projectLabel}
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {/* 01 Medidas */}
          <section>
            <SectionHeading
              n="01"
              kicker="Configuración del techo"
              title="Medidas del techo"
              text="Define las dimensiones y la forma de la cubierta."
            />
            <div className={cardCls}>
              <label htmlFor="roof-mode" className={`${labelCls} mt-0`}>
                Forma del techo
              </label>
              <select
                id="roof-mode"
                value={input.mode}
                onChange={(e) => update("mode", e.target.value as RoofDraftInput["mode"])}
                className={inputCls}
              >
                <option value="rect">Rectangular (medidas)</option>
                <option value="grid">Dibujar en cuadrícula</option>
              </select>
              <div className="grid grid-cols-2 gap-3">
                {input.mode === "rect" ? (
                  <>
                    <NumberField
                      id="roof-width"
                      label="Ancho total (m)"
                      hint="a lo largo del alero"
                      value={input.width}
                      onChange={(n) => update("width", n)}
                    />
                    <NumberField
                      id="roof-run"
                      label="Caída horizontal (m)"
                      hint="por agua"
                      value={input.run}
                      onChange={(n) => update("run", n)}
                    />
                  </>
                ) : null}
                <NumberField
                  id="roof-slope"
                  label="Pendiente (%)"
                  step={1}
                  value={input.slopePercent}
                  onChange={(n) => update("slopePercent", n)}
                />
                <NumberField
                  id="roof-overhang"
                  label="Voladizo (m)"
                  hint="sobre el alero"
                  value={input.overhang}
                  onChange={(n) => update("overhang", n)}
                />
              </div>
              <label htmlFor="roof-waters" className={labelCls}>
                Número de aguas
              </label>
              <select
                id="roof-waters"
                value={input.waters}
                onChange={(e) => update("waters", e.target.value === "2" ? 2 : 1)}
                className={inputCls}
              >
                <option value={1}>1 agua (un solo plano)</option>
                <option value={2}>2 aguas (dos planos iguales)</option>
              </select>
            </div>
          </section>

          {/* 02 Materiales */}
          <section>
            <SectionHeading
              n="02"
              kicker="Configuración de compra"
              title="Materiales"
              text="Calibre, fijaciones y proveedor del detalle."
            />
            <div className={cardCls}>
              <label htmlFor="roof-gauge" className={`${labelCls} mt-0`}>
                Calibre del alveolar
              </label>
              <select
                id="roof-gauge"
                value={input.gauge}
                onChange={(e) => update("gauge", e.target.value as RoofDraftInput["gauge"])}
                className={inputCls}
              >
                <option value="6">6 mm</option>
                <option value="8">8 mm</option>
                <option value="10">10 mm</option>
              </select>
              <label htmlFor="roof-supplier" className={labelCls}>
                Proveedor para el detalle
              </label>
              <select
                id="roof-supplier"
                value={input.detailSupplierId ?? ""}
                onChange={(e) => update("detailSupplierId", e.target.value || null)}
                className={inputCls}
              >
                <option value="">El más barato</option>
                {sources
                  .filter((s) => s.supplierId)
                  .map((s) => (
                    <option key={s.supplierId} value={s.supplierId!}>
                      {s.name}
                    </option>
                  ))}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <NumberField
                  id="roof-overlap"
                  label="Traslape lateral (cm)"
                  step={1}
                  value={input.sideOverlapCm}
                  onChange={(n) => update("sideOverlapCm", n)}
                />
                <NumberField
                  id="roof-seal"
                  label="Sellador por plancha"
                  hint="un. de 580 ml"
                  step={0.5}
                  value={input.sealantPerSheet}
                  onChange={(n) => update("sealantPerSheet", n)}
                />
                <NumberField
                  id="roof-bpm"
                  label="Pernos por metro"
                  hint="en cada línea"
                  step={0.5}
                  value={input.boltsPerMeter}
                  onChange={(n) => update("boltsPerMeter", n)}
                />
                <NumberField
                  id="roof-bl"
                  label="Líneas de pernos"
                  hint="por plancha"
                  step={1}
                  min={1}
                  value={input.boltLines}
                  onChange={(n) => update("boltLines", n)}
                />
              </div>
              <p className="mt-3 text-xs text-muted">
                {usingListOnly
                  ? "Ningún proveedor tiene precios para estas piezas: se usa el precio de la lista de materiales. Agrega precios en Proveedores para comparar."
                  : `Precios de Proveedores (${sources.map((s) => s.name).join(", ")}). Para cambiarlos, entra a Proveedores › etiqueta de precios.`}
              </p>
              <button
                type="button"
                onClick={() => setSlotsOpen((v) => !v)}
                className="mt-3 text-xs font-medium text-primary-text underline"
              >
                {slotsOpen ? "Ocultar" : "Ver"} qué material de la lista se usa para cada pieza
                {missingSlots.length ? ` (${missingSlots.length} sin material)` : ""}
              </button>
              {slotsOpen ? (
                <div className="mt-3 space-y-2">
                  {slots.map((s) => {
                    const current = slotDraft[s.key] ?? slotMaterials[s.key] ?? "";
                    return (
                      <div key={s.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-2">
                        <span className="text-xs text-muted-strong">{s.label}</span>
                        <select
                          value={current}
                          onChange={(e) =>
                            setSlotDraft((prev) => ({ ...prev, [s.key]: e.target.value }))
                          }
                          aria-label={`Material para ${s.label}`}
                          className="rounded-lg border border-border bg-surface px-2 py-1 text-xs outline-none focus:border-primary"
                        >
                          <option value="">Sin material</option>
                          {materials.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={slotSaving || Object.keys(slotDraft).length === 0}
                      onClick={() => void saveSlots()}
                      className={btnSecondary}
                    >
                      {slotSaving ? "Guardando…" : "Guardar materiales"}
                    </button>
                  </div>
                  <p className="text-[11px] text-muted">
                    Se reconocen solos por el nombre (ej. &quot;Policarbonato 2,10 x 5,8 x 6mm&quot;). Elige a mano
                    los que no aparezcan; queda guardado para todos los borradores.
                  </p>
                </div>
              ) : null}
            </div>
          </section>
        </div>

        <div className="min-w-0 space-y-6">
          {input.mode === "grid" ? (
            <section className={gridFull ? "roof-grid-overlay fixed inset-x-0 top-0 h-dvh z-[95] overflow-auto bg-surface p-4" : ""}>
              <div className={cardCls}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="roof-step" className={`${labelCls} mt-0`}>
                      Medida de cada cuadro
                    </label>
                    <select
                      id="roof-step"
                      value={input.gridStep}
                      onChange={(e) => {
                        setInput((prev) => ({
                          ...prev,
                          gridStep: Number(e.target.value),
                          gridPoints: [],
                          gridLengths: [],
                          gridClosed: false,
                        }));
                        setDirty(true);
                      }}
                      className={inputCls}
                    >
                      <option value={0.1}>0,1 m (hasta 3 × 2 m)</option>
                      <option value={0.5}>0,5 m (hasta 15 × 10 m)</option>
                      <option value={1}>1 m (hasta 30 × 20 m)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="roof-dir" className={`${labelCls} mt-0`}>
                      Hacia dónde cae el agua
                    </label>
                    <select
                      id="roof-dir"
                      value={input.gridDirection}
                      onChange={(e) =>
                        update("gridDirection", e.target.value as RoofDraftInput["gridDirection"])
                      }
                      className={inputCls}
                    >
                      <option value="down">Hacia abajo</option>
                      <option value="up">Hacia arriba</option>
                      <option value="right">Hacia la derecha</option>
                      <option value="left">Hacia la izquierda</option>
                    </select>
                  </div>
                </div>
                <p className="my-3 text-xs text-muted">
                  Toca los puntos de la cuadrícula para marcar cada esquina del techo, en orden. Para terminar, toca
                  el primer punto o usa &quot;Cerrar forma&quot;. Al cerrar la forma, toca la medida de cada lado en
                  el dibujo (o usa la lista de abajo) y escribe la real: el cálculo usa esas medidas. Si cambias la
                  medida del cuadro se borra el dibujo.
                </p>
                {/* En celular, "Ampliar dibujo" agranda la cuadrícula y se desplaza con el dedo */}
                <div className="overflow-x-auto">{gridSvg}</div>
                <div
                  className={`mt-3 flex flex-wrap gap-2 ${
                    gridFull ? "sticky -bottom-4 z-10 -mx-4 border-t border-border bg-surface px-4 py-3 sm:static sm:mx-0 sm:border-0 sm:p-0" : ""
                  }`}
                >
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={() => input.gridPoints.length >= 3 && update("gridClosed", true)}
                  >
                    Cerrar forma
                  </button>
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={() => {
                      if (input.gridClosed) {
                        update("gridClosed", false);
                        return;
                      }
                      setInput((prev) => {
                        const pts = prev.gridPoints.slice(0, -1);
                        return {
                          ...prev,
                          gridPoints: pts,
                          gridLengths: (prev.gridLengths ?? []).slice(0, Math.max(pts.length - 1, 0)),
                        };
                      });
                      setDirty(true);
                    }}
                  >
                    Deshacer
                  </button>
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={() => {
                      setInput((prev) => ({ ...prev, gridPoints: [], gridLengths: [], gridClosed: false }));
                      setDirty(true);
                    }}
                  >
                    Borrar todo
                  </button>
                  <button type="button" className={btnSecondary} onClick={() => setGridFull((v) => !v)}>
                    {gridFull ? "Reducir dibujo" : "Ampliar dibujo"}
                  </button>
                </div>
                {input.gridClosed && input.gridPoints.length >= 3 ? (
                  <div className="mt-4">
                    <p className="text-xs font-medium text-muted-strong">
                      Medidas reales de cada lado (m){" "}
                      <span className="font-normal text-muted">corrige lo que no coincida con tu medición</span>
                    </p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {input.gridPoints.slice(0, -1).map((a, i) => {
                        const vb = gridV[i + 1];
                        const d = Math.hypot(gridV[i][0] - vb[0], gridV[i][1] - vb[1]);
                        return (
                          <label key={i} className="flex items-center justify-between gap-3 text-sm text-muted-strong">
                            Lado {i + 1}
                            <SideLengthInput
                              value={d}
                              onChange={(n) => setSideLength(i, n)}
                              ariaLabel={`Medida real del lado ${i + 1} (m)`}
                              className="w-28 rounded-lg border border-border bg-surface px-2 py-1.5 text-right text-sm tabular-nums outline-none focus:border-primary"
                            />
                          </label>
                        );
                      })}
                      <div className="flex items-center justify-between gap-3 text-sm text-muted-strong">
                        Lado {input.gridPoints.length} (cierra la forma)
                        <b className="tabular-nums text-foreground">{closing ? `${fmt(closing.length)} m` : "—"}</b>
                      </div>
                    </div>
                    {closing && closing.deviation > 2 ? (
                      <p className="mt-2 text-xs text-warning">
                        Con estas medidas el último lado cambia de dirección ({fmt(closing.deviation, 0)}°). Revisa
                        que las medidas de los lados correspondan a tu techo.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}

          {/* 03 Resultados */}
          <section id="roof-results" className="scroll-mt-4">
            <SectionHeading
              n="03"
              kicker="Optimización y resumen"
              title="Resultados"
              text="Distribución, materiales calculados y comparación de costos."
            />
            {!calc.ok ? (
              <div className={`${cardCls} text-sm text-danger`}>{calc.error}</div>
            ) : (
              <div className="space-y-4">
                {/* Costo por proveedor */}
                <div className={cardCls}>
                  <h3 className="mb-3 text-sm font-semibold text-foreground">Costo por proveedor</h3>
                  {/* Celular: una tarjeta por proveedor, la más conveniente primero */}
                  <ul className="space-y-2 md:hidden">
                    {calc.plans.map((p) =>
                      !isOkPlan(p) ? (
                        <li key={p.source.name} className="rounded-lg border border-border p-3">
                          <p className="text-sm font-medium text-foreground">{p.source.name}</p>
                          <p className="mt-0.5 text-xs text-muted">{p.err}</p>
                        </li>
                      ) : (
                        <li
                          key={p.source.name}
                          className={`rounded-lg border p-3 tabular-nums ${
                            p === calc.ranked[0] ? "border-primary/40 bg-primary-soft/60" : "border-border"
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-3">
                            <p className="min-w-0 truncate text-sm font-medium text-foreground">
                              {p.source.name}
                              {p === calc.ranked[0] && calc.ranked.length > 1 ? (
                                <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-[10px] font-semibold text-white">
                                  Conviene
                                </span>
                              ) : null}
                            </p>
                            <p className="shrink-0 text-base font-semibold text-foreground">{money(p.total)}</p>
                          </div>
                          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs">
                            <div className="col-span-2 flex justify-between gap-2">
                              <dt className="text-muted">
                                Planchas ({p.b.sheets} × {p.b.label})
                              </dt>
                              <dd className="text-muted-strong">{money(p.b.cost)}</dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted">Perfiles H</dt>
                              <dd className="text-muted-strong">{money(p.H.cost)}</dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted">Perfiles U</dt>
                              <dd className="text-muted-strong">{money(p.uCost)}</dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted">Pernos</dt>
                              <dd className="text-muted-strong">{money(p.bCost)}</dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted">Sellador</dt>
                              <dd className="text-muted-strong">{money(p.sCost)}</dd>
                            </div>
                          </dl>
                        </li>
                      ),
                    )}
                  </ul>
                  <div className="hidden overflow-x-auto rounded-lg border border-border md:block">
                    <table className="min-w-[560px] w-full text-sm">
                      <thead className="bg-surface-muted">
                        <tr>
                          <th className={`${thCls} text-left`}>Proveedor</th>
                          <th className={`${thCls} text-right`}>Planchas</th>
                          <th className={`${thCls} text-right`}>Perfiles H</th>
                          <th className={`${thCls} text-right`}>Perfiles U</th>
                          <th className={`${thCls} text-right`}>Pernos</th>
                          <th className={`${thCls} text-right`}>Sellador</th>
                          <th className={`${thCls} text-right`}>Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {calc.plans.map((p) =>
                          !isOkPlan(p) ? (
                            <tr key={p.source.name} className="border-t border-border">
                              <td className="px-3 py-2 font-medium">{p.source.name}</td>
                              <td colSpan={6} className="px-3 py-2 text-left text-xs text-muted">
                                {p.err}
                              </td>
                            </tr>
                          ) : (
                            <tr
                              key={p.source.name}
                              className={`border-t border-border tabular-nums ${p === calc.ranked[0] ? "bg-primary-soft/60 font-medium" : ""}`}
                            >
                              <td className="px-3 py-2 text-left">{p.source.name}</td>
                              <td className="px-3 py-2 text-right">
                                {p.b.sheets} × {p.b.label}
                                <br />
                                {money(p.b.cost)}
                              </td>
                              <td className="px-3 py-2 text-right">{money(p.H.cost)}</td>
                              <td className="px-3 py-2 text-right">{money(p.uCost)}</td>
                              <td className="px-3 py-2 text-right">{money(p.bCost)}</td>
                              <td className="px-3 py-2 text-right">{money(p.sCost)}</td>
                              <td className="px-3 py-2 text-right">{money(p.total)}</td>
                            </tr>
                          ),
                        )}
                      </tbody>
                    </table>
                  </div>
                  {calc.ranked.length > 1 ? (
                    <p className="mt-2 text-xs text-muted">
                      <b className="text-foreground">Conviene {calc.ranked[0].source.name}</b>: ahorras{" "}
                      {money(calc.ranked[1].total - calc.ranked[0].total)} (
                      {fmt(((calc.ranked[1].total - calc.ranked[0].total) / calc.ranked[1].total) * 100, 1)} %)
                      frente a {calc.ranked[1].source.name}.
                    </p>
                  ) : null}
                  {calc.ranked.some((p) => p.borrowed.length > 0) ? (
                    <p className="mt-1 text-xs text-muted">
                      {calc.ranked
                        .filter((p) => p.borrowed.length > 0)
                        .map((p) => `${p.source.name} no tiene precio de ${p.borrowed.join(", ")}`)
                        .join(". ")}
                      : para comparar se usó el precio más bajo de otro proveedor.
                    </p>
                  ) : null}
                </div>

                {/* Resumen de compra */}
                {calc.purchase.length > 0 ? (
                  <div className={cardCls}>
                    <h3 className="mb-3 text-sm font-semibold text-foreground">Resumen de compra</h3>
                    <div className="overflow-x-auto rounded-lg border border-border">
                      <table className="min-w-[520px] w-full text-sm">
                        <thead className="bg-surface-muted">
                          <tr>
                            <th className={`${thCls} text-left`}>Material</th>
                            <th className={`${thCls} text-right`}>Cantidad</th>
                            <th className={`${thCls} text-left`}>Proveedor</th>
                            <th className={`${thCls} text-right`}>Costo</th>
                          </tr>
                        </thead>
                        <tbody>
                          {calc.purchase.map((r) => (
                            <tr key={r.slot} className="border-t border-border tabular-nums">
                              <td className="px-3 py-2 text-left">
                                {r.description}
                                <span className="block text-[11px] text-muted">
                                  {r.materialId
                                    ? `Lista: ${materialName.get(r.materialId) ?? "—"}`
                                    : "Sin material en la lista: no se agregará a la cotización"}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right">{fmt(r.quantity, 0)} un.</td>
                              <td className="px-3 py-2 text-left">{r.supplierName}</td>
                              <td className="px-3 py-2 text-right">{money(r.total)}</td>
                            </tr>
                          ))}
                          <tr className="border-t border-border bg-primary-soft/60 font-semibold tabular-nums">
                            <td className="px-3 py-2">Total</td>
                            <td />
                            <td />
                            <td className="px-3 py-2 text-right">{money(calc.purchaseTotal)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    <p className="mt-2 text-xs text-muted">
                      Cada material se asigna al proveedor más barato.{" "}
                      {calc.ranked[0] && calc.ranked[0].total - calc.purchaseTotal > 0
                        ? `Comprar así ahorra ${money(calc.ranked[0].total - calc.purchaseTotal)} frente a comprar todo en ${calc.ranked[0].source.name} (${money(calc.ranked[0].total)}).`
                        : calc.ranked[0]
                          ? `Sale igual que comprar todo en ${calc.ranked[0].source.name}.`
                          : ""}
                      {usingListOnly ? ` Precios de la ${LIST_SOURCE_NAME.toLowerCase()}.` : ""}
                    </p>
                  </div>
                ) : null}

                {detail && !okDetail ? (
                  <div className={`${cardCls} text-sm text-danger`}>{detail.err}</div>
                ) : null}

                {okDetail && calc.drawing ? (
                  <>
                    <div className="rounded-xl border border-primary/40 bg-primary-soft/50 p-5">
                      <p className="text-xs text-muted-strong">Detalle con {okDetail.source.name}</p>
                      <p className="text-2xl font-semibold text-primary-text">
                        {okDetail.b.sheets} planchas de {input.gauge} mm, 2,10 × {okDetail.b.label}
                      </p>
                      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
                        {[
                          ["Caída máxima", `${fmt(calc.S)} m`],
                          ["Superficie del techo", `${fmt(calc.area)} m²`],
                          ["Material comprado", `${fmt(okDetail.b.bought)} m²`],
                          ["Pérdida", `${fmt(okDetail.b.waste * 100, 1)} %`],
                          ["Costo de planchas", money(okDetail.b.cost)],
                          ["Hileras por agua", String(okDetail.b.rows)],
                          ["Pernos por plancha", okDetail.pp],
                          ["Pernos en total", String(okDetail.ptot)],
                          ["Sellador (580 ml)", `${okDetail.sU} un.`],
                          ["Total", money(okDetail.total)],
                        ].map(([k, v]) => (
                          <div key={k} className="flex gap-1">
                            <dt className="text-muted">{k}:</dt>
                            <dd className="font-medium tabular-nums text-foreground">{v}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>

                    <div className={cardCls}>
                      <h3 className="mb-3 text-sm font-semibold text-foreground">Esquema de una agua</h3>
                      <RoofDrawingSvg drawing={calc.drawing} />
                      <p className="mt-2 text-xs text-muted">
                        Cada columna es una plancha de punta a punta, unida a la siguiente con perfil a los lados.
                        Solo se consideran largos iguales o mayores que la caída, porque no se puede unir de punta.
                      </p>
                      {new Set(okDetail.b.Sr.map((v) => v.toFixed(3))).size > 1 ? (
                        <p className="mt-1 text-xs text-muted">
                          Largo de cada hilera (m): {okDetail.b.Sr.map((v) => fmt(v)).join(" · ")}
                        </p>
                      ) : null}
                    </div>

                    <div className={cardCls}>
                      <h3 className="mb-2 text-sm font-semibold text-foreground">Perfiles H clip</h3>
                      {!okDetail.H.J || !okDetail.H.t ? (
                        <p className="text-sm text-muted-strong">
                          Con una sola hilera de planchas no se necesitan perfiles de unión.
                        </p>
                      ) : (
                        <>
                          <p className="text-sm text-muted-strong">
                            <b className="text-foreground">
                              {okDetail.H.t.n} perfiles de {fmt(okDetail.H.t.l)} m
                            </b>{" "}
                            para {okDetail.H.J} uniones (la más larga mide {fmt(okDetail.H.S)} m). Costo{" "}
                            {money(okDetail.H.cost)}.
                          </p>
                          <div className="mt-2 overflow-x-auto rounded-lg border border-border">
                            <table className="min-w-[480px] w-full text-sm">
                              <thead className="bg-surface-muted">
                                <tr>
                                  <th className={`${thCls} text-left`}>Perfil</th>
                                  <th className={`${thCls} text-right`}>Unidades</th>
                                  <th className={`${thCls} text-right`}>Metros</th>
                                  <th className={`${thCls} text-right`}>Pérdida</th>
                                  <th className={`${thCls} text-right`}>Costo</th>
                                </tr>
                              </thead>
                              <tbody>
                                {okDetail.H.o.map((x, i) => (
                                  <tr
                                    key={`${x.l}-${i}`}
                                    className={`border-t border-border tabular-nums ${i === 0 ? "bg-primary-soft/60 font-medium" : ""}`}
                                  >
                                    <td className="px-3 py-2 text-left">{fmt(x.l)} m</td>
                                    <td className="px-3 py-2 text-right">{x.n}</td>
                                    <td className="px-3 py-2 text-right">{fmt(x.m)}</td>
                                    <td className="px-3 py-2 text-right">
                                      {fmt((1 - okDetail.H.all.reduce((q, v) => q + v, 0) / x.m) * 100, 1)} %
                                    </td>
                                    <td className="px-3 py-2 text-right">{money(x.cost)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )}
                      <p className="mt-2 text-xs text-muted">
                        Perfiles U: {okDetail.nU} de {input.gauge} mm × 2,10 m (uno por plancha instalada), costo{" "}
                        {money(okDetail.uCost)}. No incluye perfiles de borde ni de cierre.
                      </p>
                    </div>

                    <div className={cardCls}>
                      <h3 className="mb-3 text-sm font-semibold text-foreground">
                        Todas las combinaciones de planchas ({okDetail.source.name})
                      </h3>
                      <div className="overflow-x-auto rounded-lg border border-border">
                        <table className="min-w-[480px] w-full text-sm">
                          <thead className="bg-surface-muted">
                            <tr>
                              <th className={`${thCls} text-left`}>Plancha</th>
                              <th className={`${thCls} text-right`}>Planchas</th>
                              <th className={`${thCls} text-right`}>Material (m²)</th>
                              <th className={`${thCls} text-right`}>Pérdida</th>
                              <th className={`${thCls} text-right`}>Costo</th>
                            </tr>
                          </thead>
                          <tbody>
                            {okDetail.res.map((r, i) => (
                              <tr
                                key={`${r.label}-${i}`}
                                className={`border-t border-border tabular-nums ${i === 0 ? "bg-primary-soft/60 font-medium" : ""}`}
                              >
                                <td className="px-3 py-2 text-left">2,10 × {r.label}</td>
                                <td className="px-3 py-2 text-right">{r.sheets}</td>
                                <td className="px-3 py-2 text-right">{fmt(r.bought)}</td>
                                <td className="px-3 py-2 text-right">{fmt(r.waste * 100, 1)} %</td>
                                <td className="px-3 py-2 text-right">{money(r.cost)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <p className="mt-2 text-xs text-muted">
                        Es una estimación: confirma con tu proveedor y considera comprar una plancha extra por
                        seguridad.
                      </p>
                    </div>
                  </>
                ) : null}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Celular: costo y guardar siempre visibles mientras se mide */}
      <div className="sticky -bottom-4 z-20 -mx-4 -mb-4 flex items-center gap-2 border-t border-border bg-background/95 px-4 py-3 backdrop-blur md:hidden">
        <button
          type="button"
          onClick={() =>
            document.getElementById("roof-results")?.scrollIntoView({ behavior: "smooth", block: "start" })
          }
          className="min-w-0 flex-1 text-left"
        >
          <span className="block text-[11px] leading-tight text-muted">
            {!calc.ok ? "Revisa las medidas" : calc.purchaseTotal > 0 ? "Costo materiales · ver detalle" : "Faltan precios · ver detalle"}
            {dirty ? <span className="text-warning"> · sin guardar</span> : null}
          </span>
          <span className="block truncate text-base font-semibold tabular-nums text-foreground">
            {calc.ok && calc.purchaseTotal > 0 ? money(calc.purchaseTotal) : "—"}
          </span>
        </button>
        <button type="button" disabled={saving} onClick={() => void save()} className={`${btnPrimary} shrink-0 py-2.5`}>
          {saving ? "Guardando…" : "Guardar"}
        </button>
      </div>

      {leaveHref ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <button
            type="button"
            className="absolute inset-0 bg-black/35"
            aria-label="Cerrar"
            onClick={() => setLeaveHref(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-border bg-surface p-5 shadow-xl">
            <h3 className="text-base font-semibold text-foreground">Cambios sin guardar</h3>
            <p className="mt-2 text-sm text-muted-strong">¿Guardar el borrador antes de salir?</p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setLeaveHref(null)} className={btnSecondary}>
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const href = leaveHref;
                  allowLeaveRef.current = true;
                  setLeaveHref(null);
                  router.push(href);
                }}
                className={btnSecondary}
              >
                Salir sin guardar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const href = leaveHref;
                  void save().then((ok) => {
                    if (!ok) return;
                    allowLeaveRef.current = true;
                    setLeaveHref(null);
                    router.push(href);
                  });
                }}
                className={btnPrimary}
              >
                Guardar y salir
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
