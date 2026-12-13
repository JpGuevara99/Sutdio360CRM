"use client";

import { useState } from "react";
import {
  formatClp,
  formatDecimalInput,
  parseDecimalNumber,
} from "@/lib/crm/labels";
import { formatQuoteCodeLabel } from "@/lib/crm/quote-codes";
import { notifyProjectHistoryChanged } from "@/components/crm/ProjectHistoryPanel";

type ReferenceQuote = {
  id: string;
  label: string;
  totalNeto: number;
  includeIva: boolean;
  totalConIva: number;
};

/**
 * Monto de cierre con opción de corregirlo. El cambio exige un motivo y queda
 * en el historial del proyecto. Muestra la cotización de cierre (o la
 * aceptada) como referencia para tomar su total con un clic.
 */
export function ClosedAmountEditor({
  projectId,
  closedAmount,
  closedQuoteId,
  onSaved,
  label = "Monto de cierre",
  gridClassName,
}: {
  projectId: string;
  closedAmount: number | null;
  closedQuoteId: string | null;
  /** Se llama con el monto nuevo después de guardar. */
  onSaved?: (amount: number) => void;
  label?: string;
  /** Con columnas fijas (p. ej. `grid-cols-[120px_1fr]`) se alinea con una lista dt/dd. */
  gridClassName?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState<ReferenceQuote | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const parsedAmount = amount.trim() ? parseDecimalNumber(amount, 2) : null;

  async function open() {
    setEditing(true);
    setAmount(
      closedAmount == null ? "" : formatDecimalInput(closedAmount, 2),
    );
    setReason("");
    setError(null);
    setSavedNote(null);
    setLoadingQuote(true);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/quotes?withTotals=1`,
      );
      const json = (await res.json()) as {
        quotes?: Array<{
          id: string;
          title: string;
          quoteCode?: string | null;
          commercialStatus?: string | null;
          totalNeto?: number;
          includeIva?: boolean;
          totalConIva?: number;
        }>;
      };
      const list = json.quotes ?? [];
      const quote =
        (closedQuoteId
          ? list.find((q) => q.id === closedQuoteId)
          : undefined) ?? list.find((q) => q.commercialStatus === "ACCEPTED");
      setReference(
        quote
          ? {
              id: quote.id,
              label: quote.quoteCode
                ? formatQuoteCodeLabel(quote.quoteCode)
                : quote.title,
              totalNeto: quote.totalNeto ?? 0,
              includeIva: Boolean(quote.includeIva),
              totalConIva: quote.totalConIva ?? quote.totalNeto ?? 0,
            }
          : null,
      );
    } catch {
      setReference(null);
    } finally {
      setLoadingQuote(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (parsedAmount == null) {
      setError("Ingresa un monto válido");
      return;
    }
    if (reason.trim().length < 3) {
      setError("Indica el motivo del cambio");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/closed-amount`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: parsedAmount, reason: reason.trim() }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "No se pudo actualizar el monto");
        return;
      }
      setEditing(false);
      setSavedNote("Monto actualizado. El cambio quedó en el historial.");
      notifyProjectHistoryChanged(projectId);
      onSaved?.(parsedAmount);
    } catch {
      setError("Error de red");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <div className="space-y-1">
        <div
          className={
            gridClassName
              ? `grid items-center gap-2 ${gridClassName}`
              : "flex items-center justify-between gap-3"
          }
        >
          <span className="text-muted">{label}</span>
          <span className="flex items-center gap-1.5 text-foreground">
            <span className="tabular-nums">
              {closedAmount != null ? formatClp(closedAmount) : "—"}
            </span>
            <button
              type="button"
              onClick={() => void open()}
              title="Editar monto de cierre"
              aria-label="Editar monto de cierre"
              className="rounded-full p-1 text-muted hover:bg-primary-soft hover:text-primary-text"
            >
              <PencilIcon />
            </button>
          </span>
        </div>
        {savedNote ? (
          <p className="text-xs text-emerald-600">{savedNote}</p>
        ) : null}
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void save(e)}
      className="max-w-xl space-y-3 rounded-lg border border-border bg-surface-muted/60 p-3"
    >
      <p className="text-xs font-medium uppercase tracking-wide text-muted">
        Editar monto de cierre
      </p>
      <p className="text-xs text-muted">
        Actual:{" "}
        <span className="tabular-nums">
          {closedAmount != null ? formatClp(closedAmount) : "sin monto"}
        </span>
      </p>
      {loadingQuote ? (
        <p className="text-xs text-muted">Buscando cotización de cierre…</p>
      ) : reference ? (
        <div className="space-y-1.5 rounded-md border border-border bg-surface px-2.5 py-2 text-xs">
          <p className="text-muted-strong">
            Cotización {reference.label}
          </p>
          <button
            type="button"
            onClick={() =>
              setAmount(
                formatDecimalInput(
                  reference.includeIva
                    ? reference.totalConIva
                    : reference.totalNeto,
                  2,
                ),
              )
            }
            className="rounded-full border border-border px-2.5 py-1 tabular-nums hover:border-primary"
          >
            Usar total{" "}
            {reference.includeIva ? "con IVA" : "neto"}{" "}
            {formatClp(
              reference.includeIva
                ? reference.totalConIva
                : reference.totalNeto,
            )}
          </button>
        </div>
      ) : (
        <p className="text-xs text-muted">
          Este proyecto no tiene una cotización de cierre asociada.
        </p>
      )}
      <label className="block text-sm">
        <span className="mb-1 block text-muted">Monto correcto</span>
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 tabular-nums text-foreground outline-none focus:border-primary"
        />
        <span className="mt-1 block text-xs text-muted">
          {parsedAmount != null ? formatClp(parsedAmount) : "Monto no válido"}
        </span>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-muted">Motivo del cambio</span>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          maxLength={500}
          placeholder="Ej.: error de tipeo al cerrar la tarjeta"
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
        />
      </label>
      {error ? <p className="text-xs text-danger">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => setEditing(false)}
          className="rounded-full border border-border px-3 py-1.5 text-xs text-muted-strong hover:bg-hover"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={saving}
          className="rounded-full bg-[#1a73e8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1765cc] disabled:opacity-60"
        >
          {saving ? "Guardando…" : "Guardar cambio"}
        </button>
      </div>
    </form>
  );
}

function PencilIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}
