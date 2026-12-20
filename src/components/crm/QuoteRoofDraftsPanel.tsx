"use client";

import Link from "next/link";
import { useState } from "react";
import { fmt } from "@/lib/crm/roof-optimizer";

export type QuoteRoofDraftSummary = {
  id: string;
  title: string;
  headline: string;
  total: number;
  showInQuote: boolean;
  showCostsInQuote: boolean;
};

/**
 * Borradores del Smart Optimizer vinculados a la cotización. Cada uno se puede
 * mostrar (esquema + resumen de compra) o no en la vista previa y el PDF.
 */
export function QuoteRoofDraftsPanel({ drafts: initial }: { drafts: QuoteRoofDraftSummary[] }) {
  const [drafts, setDrafts] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  if (drafts.length === 0) return null;

  async function patch(id: string, data: Partial<Pick<QuoteRoofDraftSummary, "showInQuote" | "showCostsInQuote">>) {
    setError(null);
    const before = drafts;
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...data } : d)));
    try {
      const res = await fetch(`/api/roof-drafts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error();
    } catch {
      setDrafts(before);
      setError("No se pudo guardar el cambio");
    }
  }

  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <h3 className="text-sm font-medium text-foreground">Medición del techo (Smart Optimizer)</h3>
      <p className="mt-1 text-xs text-muted">
        Agrega el esquema de planchas y el resumen de compra a la vista previa y al PDF. Es opcional.
      </p>
      {error ? <p className="mt-2 text-xs text-danger">{error}</p> : null}
      <ul className="mt-3 divide-y divide-border">
        {drafts.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <Link
                href={`/optimizador/${d.id}`}
                className="block text-sm font-medium text-foreground hover:text-primary-text hover:underline"
              >
                {d.title}
              </Link>
              <span className="text-xs text-muted">
                {d.headline} · materiales ${fmt(d.total, 0)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={d.showInQuote}
                  onChange={(e) => void patch(d.id, { showInQuote: e.target.checked })}
                  className="h-4 w-4 rounded border-border accent-brand"
                />
                Mostrar esquema y resumen
              </label>
              <label
                className={`flex cursor-pointer items-center gap-2 text-sm ${d.showInQuote ? "text-foreground" : "text-muted"}`}
                title="Si lo marcas, el cliente verá a qué proveedor se compra y el costo de cada material"
              >
                <input
                  type="checkbox"
                  checked={d.showCostsInQuote}
                  disabled={!d.showInQuote}
                  onChange={(e) => void patch(d.id, { showCostsInQuote: e.target.checked })}
                  className="h-4 w-4 rounded border-border accent-brand"
                />
                Con proveedores y costos
              </label>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
