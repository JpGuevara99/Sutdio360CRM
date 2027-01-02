"use client";

import { useState } from "react";
import {
  FIELD,
  PRIMARY_BUTTON,
  PurchaseModal,
  SECONDARY_BUTTON,
} from "@/components/crm/purchase-ui";
import { formatDecimalInput, parseDecimalNumber } from "@/lib/crm/labels";
import {
  MANUAL_DOC_TYPES,
  purchaseDocLabel,
  type SerializedPurchase,
} from "@/lib/crm/purchases";

/** Anotar o corregir una compra que no viene del SII (boletas, sobre todo). */
export function PurchaseFormModal({
  purchase,
  today,
  onClose,
  onSaved,
}: {
  purchase: SerializedPurchase | null;
  today: string;
  onClose: () => void;
  onSaved: (purchase: SerializedPurchase) => void;
}) {
  const [form, setForm] = useState({
    docType: purchase?.docType ?? "39",
    supplierName: purchase?.supplierName ?? "",
    supplierRut: purchase?.supplierRut ?? "",
    folio: purchase?.folio ?? "",
    issueDate: purchase?.issueDate.slice(0, 10) ?? today,
    total: purchase ? formatDecimalInput(purchase.total) : "",
    note: purchase?.note ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set =
    (key: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const total = parseDecimalNumber(form.total);
    if (!total) {
      setError("Ingresa un monto válido");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        purchase ? `/api/purchases/${purchase.id}` : "/api/purchases",
        {
          method: purchase ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...form, total }),
        },
      );
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        purchase?: SerializedPurchase;
      };
      if (!res.ok || !json.purchase) {
        setError(json.error ?? "No se pudo guardar la compra");
        return;
      }
      onSaved(json.purchase);
    } catch {
      setError("Error de red");
    } finally {
      setSaving(false);
    }
  }

  return (
    <PurchaseModal
      title={purchase ? "Editar compra" : "Agregar compra"}
      onClose={onClose}
    >
      <form onSubmit={(e) => void submit(e)}>
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-muted">Dónde se compró</span>
            <input
              required
              autoFocus
              value={form.supplierName}
              onChange={set("supplierName")}
              maxLength={200}
              placeholder="Nombre del local o proveedor"
              className={FIELD}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-muted">Documento</span>
            <select
              value={form.docType}
              onChange={set("docType")}
              className={FIELD}
            >
              {MANUAL_DOC_TYPES.map((type) => (
                <option key={type} value={type}>
                  {purchaseDocLabel(type)}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-muted">Número (opcional)</span>
            <input
              value={form.folio}
              onChange={set("folio")}
              maxLength={60}
              className={FIELD}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-muted">Fecha</span>
            <input
              type="date"
              required
              value={form.issueDate}
              onChange={set("issueDate")}
              className={FIELD}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-muted">Total pagado</span>
            <input
              required
              inputMode="decimal"
              value={form.total}
              onChange={set("total")}
              placeholder="0"
              className={FIELD}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-muted">RUT (opcional)</span>
            <input
              value={form.supplierRut}
              onChange={set("supplierRut")}
              maxLength={20}
              placeholder="76.123.456-7"
              className={FIELD}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-muted">Detalle (opcional)</span>
            <input
              value={form.note}
              onChange={set("note")}
              maxLength={500}
              placeholder="Qué se compró"
              className={FIELD}
            />
          </label>
        </div>
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
            Cancelar
          </button>
          <button type="submit" disabled={saving} className={PRIMARY_BUTTON}>
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </PurchaseModal>
  );
}
