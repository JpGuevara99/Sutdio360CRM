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
  /** Esquema visible en la cotización (ya combinado con showInQuote) */
  showSchemeInQuote: boolean;
  /** Lista de materiales visible en la cotización (ya combinado con showInQuote) */
  showMaterialsInQuote: boolean;
};

type VisibilityPatch = Partial<
  Pick<QuoteRoofDraftSummary, "showSchemeInQuote" | "showMaterialsInQuote" | "showCostsInQuote">
>;

/**
 * Borradores del Smart Optimizer vinculados a la cotización. Cada uno se puede
 * mostrar (esquema + resumen de compra) o no en la vista previa y el PDF.
 */
export function QuoteRoofDraftsPanel({ drafts: initial }: { drafts: QuoteRoofDraftSummary[] }) {
  const [drafts, setDrafts] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  if (drafts.length === 0) return null;

  async function patch(id: string, data: VisibilityPatch) {
    setError(null);
    const before = drafts;
    const current = drafts.find((d) => d.id === id);
    if (!current) return;
    // Se mandan siempre las dos partes para que el servidor no combine con un
    // valor guardado que el usuario no ve (p. ej. un anexo antes oculto).
    const body = {
      showSchemeInQuote: data.showSchemeInQuote ?? current.showSchemeInQuote,
      showMaterialsInQuote: data.showMaterialsInQuote ?? current.showMaterialsInQuote,
      ...(data.showCostsInQuote !== undefined ? { showCostsInQuote: data.showCostsInQuote } : {}),
    };
    const next = {
      ...body,
      showInQuote: body.showSchemeInQuote || body.showMaterialsInQuote,
    };
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...next } : d)));
    try {
      const res = await fetch(`/api/roof-drafts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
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
        Elige qué se ve en la vista previa y en el PDF final: el esquema de planchas, la lista de
        materiales, o ambos. Si desmarcas los dos, la medición no aparece en el PDF.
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
                  checked={d.showSchemeInQuote}
                  onChange={(e) => void patch(d.id, { showSchemeInQuote: e.target.checked })}
                  className="h-4 w-4 rounded border-border accent-brand"
                />
                Esquema
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={d.showMaterialsInQuote}
                  onChange={(e) => void patch(d.id, { showMaterialsInQuote: e.target.checked })}
                  className="h-4 w-4 rounded border-border accent-brand"
                />
                Materiales
              </label>
              <label
                className={`flex cursor-pointer items-center gap-2 text-sm ${d.showMaterialsInQuote ? "text-foreground" : "text-muted"}`}
                title="Si lo marcas, el cliente verá a qué proveedor se compra y el costo de cada material"
              >
                <input
                  type="checkbox"
                  checked={d.showCostsInQuote}
                  disabled={!d.showMaterialsInQuote}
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
