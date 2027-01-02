"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EntityCode } from "@/components/crm/EntityCode";
import { StatusBadge } from "@/components/crm/StatusBadge";
import { PROJECT_STATUS_LABELS } from "@/lib/crm/labels";
import type { ProjectStatus } from "@/lib/crm/types";

export type OptimizerProjectOption = {
  id: string;
  label: string;
  clientName: string;
  title: string;
  publicCode: string;
  status: ProjectStatus;
  address: string;
  createdAt: string;
};

/** Estados que ya no reciben visitas ni cotizaciones nuevas. */
const FINISHED: ProjectStatus[] = ["RECHAZADO", "CERRADO"];

type StatusFilter = "active" | "all" | ProjectStatus;
type SortOrder = "recent" | "oldest" | "name";

const PAGE = 30;

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * Selector de proyecto con búsqueda, filtro por estado y orden. Por defecto
 * muestra los proyectos activos, del más reciente al más antiguo.
 */
export function ProjectPicker({
  projects,
  value,
  onChange,
  labelledBy,
  required = false,
  initialStatus = "active",
}: {
  projects: OptimizerProjectOption[];
  value: string | null;
  onChange: (id: string | null) => void;
  labelledBy?: string;
  /** Sin la opción "Sin proyecto" */
  required?: boolean;
  /** Filtro de estado con que parte la lista */
  initialStatus?: "active" | "all";
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>(initialStatus);
  const [sort, setSort] = useState<SortOrder>("recent");
  const [limit, setLimit] = useState(PAGE);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const selected = projects.find((p) => p.id === value) ?? null;

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    function onDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    const list = projects.filter((p) => {
      if (status === "active" && FINISHED.includes(p.status)) return false;
      if (status !== "active" && status !== "all" && p.status !== status) return false;
      if (!words.length) return true;
      const hay = normalize(`${p.clientName} ${p.title} ${p.publicCode} ${p.address}`);
      return words.every((w) => hay.includes(w));
    });
    return list.sort((a, b) => {
      if (sort === "name") return a.clientName.localeCompare(b.clientName, "es");
      const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return sort === "recent" ? diff : -diff;
    });
  }, [projects, query, status, sort]);

  function choose(id: string | null) {
    onChange(id);
    setOpen(false);
    setQuery("");
    setLimit(PAGE);
  }

  const controlCls =
    "rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-foreground outline-none focus:border-primary";

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={labelledBy}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full min-w-0 items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-left text-sm text-foreground outline-none hover:border-primary focus:border-primary"
      >
        {selected ? (
          <>
            <span className="min-w-0 flex-1 truncate">
              {selected.clientName}
              {selected.title ? <span className="text-muted"> · {selected.title}</span> : null}
            </span>
            <EntityCode code={selected.publicCode} />
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-muted">
            {required ? "Elegir proyecto…" : "Sin proyecto (vincular después)"}
          </span>
        )}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 text-muted">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Elegir proyecto"
          className="absolute left-0 right-0 z-40 mt-1 flex max-h-[min(70vh,520px)] min-w-[min(100%,320px)] flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xl sm:min-w-[420px]"
        >
          <div className="space-y-2 border-b border-border p-3">
            <div className="relative">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(PAGE);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && filtered[0]) {
                    e.preventDefault();
                    choose(filtered[0].id);
                  }
                }}
                placeholder="Buscar cliente, proyecto, código o dirección…"
                aria-label="Buscar proyecto"
                className="w-full rounded-lg border border-border bg-surface py-2 pl-9 pr-3 text-sm outline-none focus:border-primary"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as StatusFilter);
                  setLimit(PAGE);
                }}
                aria-label="Filtrar por estado"
                className={controlCls}
              >
                <option value="active">Activos</option>
                <option value="all">Todos los estados</option>
                {(Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {PROJECT_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortOrder)}
                aria-label="Ordenar"
                className={controlCls}
              >
                <option value="recent">Más recientes</option>
                <option value="oldest">Más antiguos</option>
                <option value="name">Cliente A–Z</option>
              </select>
              <span className="ml-auto text-[11px] text-muted">
                {filtered.length} proyecto{filtered.length === 1 ? "" : "s"}
              </span>
            </div>
          </div>

          <ul className="flex-1 overflow-y-auto py-1">
            {!required ? (
              <li>
                <button
                  type="button"
                  onClick={() => choose(null)}
                  className={`w-full px-3 py-2 text-left text-sm hover:bg-hover ${value === null ? "bg-primary-soft text-primary-text" : "text-muted-strong"}`}
                >
                  Sin proyecto (vincular después)
                </button>
              </li>
            ) : null}
            {filtered.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-muted">
                Ningún proyecto coincide.
                {status === "active" ? (
                  <button
                    type="button"
                    onClick={() => setStatus("all")}
                    className="ml-1 font-medium text-primary-text underline"
                  >
                    Buscar en todos los estados
                  </button>
                ) : null}
              </li>
            ) : null}
            {filtered.slice(0, limit).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => choose(p.id)}
                  className={`flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-hover ${p.id === value ? "bg-primary-soft" : ""}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">{p.clientName}</span>
                      <EntityCode code={p.publicCode} />
                    </span>
                    <span className="block truncate text-xs text-muted">
                      {[p.title, p.address].filter(Boolean).join(" · ") || "Sin título"}
                      {" · "}
                      {new Date(p.createdAt).toLocaleDateString("es-CL", { timeZone: "America/Santiago" })}
                    </span>
                  </span>
                  <StatusBadge status={p.status} />
                </button>
              </li>
            ))}
            {filtered.length > limit ? (
              <li className="px-3 py-2">
                <button
                  type="button"
                  onClick={() => setLimit((n) => n + PAGE)}
                  className="w-full rounded-lg border border-border py-1.5 text-xs font-medium text-muted-strong hover:bg-hover"
                >
                  Ver {Math.min(PAGE, filtered.length - limit)} más
                </button>
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
