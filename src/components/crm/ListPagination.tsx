"use client";

import { useEffect, useState } from "react";

/**
 * Paginación en el cliente para listas largas (Gastos, Cotizador, etc.).
 * Vuelve a la página 1 cuando cambia `resetKey` (por ejemplo, la búsqueda)
 * o el tamaño de página, y se ajusta si la lista se acorta.
 */
export function usePagination<T>(
  items: T[],
  options: { initialPageSize?: number; resetKey?: unknown } = {},
) {
  const { initialPageSize = 10, resetKey } = options;
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const pageItems = items.slice(pageStart, pageStart + pageSize);

  useEffect(() => {
    // Una búsqueda nueva o un tamaño de página distinto parten de la página 1.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPage(1);
  }, [resetKey, pageSize]);

  return {
    page: currentPage,
    setPage,
    pageSize,
    setPageSize,
    totalPages,
    pageStart,
    pageItems,
    total: items.length,
  };
}

type PaginationState = ReturnType<typeof usePagination<unknown>>;

export function ListPagination({
  pagination,
  pageSizes = [10, 20, 50],
  itemLabel = "ítems",
  className = "",
}: {
  pagination: Pick<
    PaginationState,
    | "page"
    | "setPage"
    | "pageSize"
    | "setPageSize"
    | "totalPages"
    | "pageStart"
    | "total"
  >;
  pageSizes?: number[];
  itemLabel?: string;
  className?: string;
}) {
  const { page, setPage, pageSize, setPageSize, totalPages, pageStart, total } =
    pagination;
  const [pageInput, setPageInput] = useState(String(page));

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPageInput(String(page));
  }, [page]);

  if (total === 0) return null;

  function goToPage(raw: string) {
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed)) {
      setPageInput(String(page));
      return;
    }
    const next = Math.min(totalPages, Math.max(1, parsed));
    setPage(next);
    setPageInput(String(next));
  }

  const rangeEnd = Math.min(pageStart + pageSize, total);

  return (
    <div
      className={`flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-sm text-muted ${className}`}
    >
      <div className="flex items-center gap-3">
        <span className="tabular-nums">
          {pageStart + 1}–{rangeEnd} de {total} {itemLabel}
        </span>
        <label className="flex items-center gap-1.5">
          <span className="hidden sm:inline">Por página</span>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="rounded-lg border border-border bg-surface px-2 py-1 text-sm text-foreground outline-none focus:border-primary"
            aria-label="Cantidad de ítems por página"
          >
            {pageSizes.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      </div>

      {totalPages > 1 ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage(Math.max(1, page - 1))}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted-strong hover:bg-hover disabled:opacity-40"
            aria-label="Página anterior"
            title="Página anterior"
          >
            <ChevronIcon direction="left" />
          </button>
          <label className="flex items-center gap-1.5">
            <span className="sr-only">Ir a página</span>
            <input
              type="text"
              inputMode="numeric"
              value={pageInput}
              onChange={(e) =>
                setPageInput(e.target.value.replace(/[^\d]/g, ""))
              }
              onBlur={() => goToPage(pageInput)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  goToPage(pageInput);
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className="w-10 rounded-lg border border-border bg-surface px-1.5 py-1 text-center text-sm text-foreground outline-none focus:border-primary"
              aria-label="Ir a página"
            />
            <span className="tabular-nums">de {totalPages}</span>
          </label>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage(Math.min(totalPages, page + 1))}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted-strong hover:bg-hover disabled:opacity-40"
            aria-label="Página siguiente"
            title="Página siguiente"
          >
            <ChevronIcon direction="right" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Campo de búsqueda compacto con lupa, para el encabezado de una lista. */
export function ListSearchInput({
  value,
  onChange,
  placeholder,
  label,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
  className?: string;
}) {
  return (
    <label className={`relative block min-w-0 ${className}`}>
      <span className="sr-only">{label}</span>
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden
        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-3.5-3.5" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-8 w-full rounded-lg border border-border bg-surface pl-8 pr-3 text-sm text-foreground outline-none focus:border-primary"
      />
    </label>
  );
}

function ChevronIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {direction === "left" ? (
        <path d="M15 18l-6-6 6-6" />
      ) : (
        <path d="M9 18l6-6-6-6" />
      )}
    </svg>
  );
}
