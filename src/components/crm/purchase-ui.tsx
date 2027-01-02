"use client";

import { useEffect } from "react";
import { formatClp } from "@/lib/crm/labels";
import {
  isCreditNote,
  purchaseAmount,
  purchaseDocLabel,
  type SerializedPurchase,
} from "@/lib/crm/purchases";

export const FIELD =
  "w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary";
export const PRIMARY_BUTTON =
  "rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60";
export const SECONDARY_BUTTON =
  "rounded-full border border-border px-4 py-2 text-sm text-muted-strong hover:bg-hover disabled:opacity-60";

/** La fecha se guarda a mediodía UTC: el día es el mismo en Chile. */
export function purchaseDay(purchase: Pick<SerializedPurchase, "issueDate">) {
  const [year, month, day] = purchase.issueDate.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

export function purchaseDocText(
  purchase: Pick<SerializedPurchase, "docType" | "folio">,
) {
  return [purchaseDocLabel(purchase.docType), purchase.folio && `N° ${purchase.folio}`]
    .filter(Boolean)
    .join(" ");
}

export function PurchaseTotal({
  purchase,
}: {
  purchase: Pick<SerializedPurchase, "docType" | "total">;
}) {
  return (
    <span
      className={`whitespace-nowrap font-medium tabular-nums ${
        isCreditNote(purchase.docType) ? "text-success" : "text-foreground"
      }`}
      title={isCreditNote(purchase.docType) ? "Resta del gasto" : undefined}
    >
      {formatClp(purchaseAmount(purchase))}
    </span>
  );
}

/**
 * Ventana del módulo Compras. Cierra con Escape o tocando fuera. Scrollea el
 * fondo y no la ventana (`max-h-none`), para no cortar el selector de proyecto.
 */
export function PurchaseModal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[95] flex items-start justify-center overflow-y-auto p-4 pt-[8vh]">
      <button
        type="button"
        className="fixed inset-0 bg-black/35"
        aria-label="Cerrar"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-label={title}
        className={`relative z-10 max-h-none w-full ${wide ? "max-w-2xl" : "max-w-lg"} rounded-xl border border-border bg-surface p-5 shadow-xl`}
      >
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        {children}
      </div>
    </div>
  );
}

export type AssignResponse = {
  error?: string;
  purchases?: SerializedPurchase[];
  conflicts?: Array<{ id: string; message: string }>;
};

/** Asigna en tandas: la API acepta 50 compras por llamada. */
export async function requestAssign(
  ids: string[],
  body: Record<string, unknown>,
): Promise<Required<Omit<AssignResponse, "error">> & { error: string | null }> {
  const purchases: SerializedPurchase[] = [];
  const conflicts: Array<{ id: string; message: string }> = [];
  for (let i = 0; i < ids.length; i += 50) {
    try {
      const res = await fetch("/api/purchases/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, ids: ids.slice(i, i + 50) }),
      });
      const json = (await res.json().catch(() => ({}))) as AssignResponse;
      if (!res.ok) {
        return {
          purchases,
          conflicts,
          error: json.error ?? "No se pudo asignar la compra",
        };
      }
      purchases.push(...(json.purchases ?? []));
      conflicts.push(...(json.conflicts ?? []));
    } catch {
      return { purchases, conflicts, error: "Error de red" };
    }
  }
  return { purchases, conflicts, error: null };
}
