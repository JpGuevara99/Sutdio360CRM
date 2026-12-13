"use client";

import { useEffect, useMemo, useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import {
  MATERIAL_UNITS,
  MATERIAL_UNIT_LABELS,
  formatDecimalInput,
  formatQty,
  parseDecimalNumber,
} from "@/lib/crm/labels";
import {
  shortUnitLabel,
  type SerializedPurchaseOrder,
} from "@/lib/crm/purchase-orders";
import { SupplierFormModal } from "@/components/crm/SupplierFormModal";
import type { SerializedSupplier } from "@/lib/crm/supplier-input";
import type {
  Material,
  MaterialCategory,
  MaterialUnit,
  PurchaseOrderLine,
} from "@/lib/crm/types";

const TZ = "America/Santiago";
const SEARCH_LIMIT = 8;

type EditableLine = {
  key: string;
  materialId: string | null;
  name: string;
  categoryName: string;
  unit: MaterialUnit;
  quantity: string;
};

export type PurchaseOrderContext = {
  canAdd: boolean;
  sourceQuote: {
    id: string;
    label: string;
    lines: PurchaseOrderLine[];
  } | null;
  defaults: { deliveryAddress: string; requestedBy: string };
};

let keySeq = 0;
function nextKey() {
  keySeq += 1;
  return `l${keySeq}`;
}

function toDayInput(iso: string | null | undefined): string {
  if (!iso) return "";
  return formatInTimeZone(new Date(iso), TZ, "yyyy-MM-dd");
}

function toEditable(line: PurchaseOrderLine): EditableLine {
  return {
    key: nextKey(),
    materialId: line.materialId,
    name: line.name,
    categoryName: line.categoryName,
    unit: line.unit,
    quantity: formatDecimalInput(line.quantity, 4),
  };
}

/**
 * Crear o editar una orden de compra: materiales del catálogo (o de la
 * cotización aprobada) con sus cantidades. Sin precios.
 */
export function PurchaseOrderEditorModal({
  projectId,
  projectLabel,
  order,
  context,
  onClose,
  onSaved,
}: {
  projectId: string;
  projectLabel?: string;
  order: SerializedPurchaseOrder | null;
  context: PurchaseOrderContext | null;
  onClose: () => void;
  onSaved: (order: SerializedPurchaseOrder) => void;
}) {
  const [orderDate, setOrderDate] = useState(
    order
      ? toDayInput(order.orderDate)
      : formatInTimeZone(new Date(), TZ, "yyyy-MM-dd"),
  );
  const [deliveryDate, setDeliveryDate] = useState(
    toDayInput(order?.deliveryDate),
  );
  const [supplierId, setSupplierId] = useState<string | null>(
    order?.supplierId ?? null,
  );
  const [supplierName, setSupplierName] = useState(order?.supplierName ?? "");
  const [supplierRut, setSupplierRut] = useState(order?.supplierRut ?? "");
  const [supplierAddress, setSupplierAddress] = useState(
    order?.supplierAddress ?? "",
  );
  const [suppliers, setSuppliers] = useState<SerializedSupplier[]>([]);
  const [supplierFormOpen, setSupplierFormOpen] = useState(false);
  const [supplierDetails, setSupplierDetails] = useState(
    order?.supplierDetails ?? "",
  );
  const [deliveryAddress, setDeliveryAddress] = useState(
    order?.deliveryAddress ?? context?.defaults.deliveryAddress ?? "",
  );
  const [deliveryMode, setDeliveryMode] = useState<"DESPACHO" | "RETIRO">(
    order?.deliveryMode ?? "DESPACHO",
  );
  const [requestedBy, setRequestedBy] = useState(
    order?.requestedBy ?? context?.defaults.requestedBy ?? "",
  );
  const [notes, setNotes] = useState(order?.notes ?? "");
  const [lines, setLines] = useState<EditableLine[]>(
    () => order?.lines.map(toEditable) ?? [],
  );
  const [materials, setMaterials] = useState<Material[] | null>(null);
  const [categories, setCategories] = useState<MaterialCategory[]>([]);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Los defaults pueden llegar después de abrir el formulario.
  useEffect(() => {
    if (order || !context) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDeliveryAddress((v) => v || context.defaults.deliveryAddress);
    setRequestedBy((v) => v || context.defaults.requestedBy);
  }, [context, order]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetch("/api/materials").then((r) => r.json()),
      fetch("/api/materials/categories").then((r) => r.json()),
      fetch("/api/suppliers").then((r) => r.json()),
    ])
      .then(([m, c, s]) => {
        if (cancelled) return;
        setSuppliers(
          (s as { suppliers?: SerializedSupplier[] }).suppliers ?? [],
        );
        setMaterials((m as { materials?: Material[] }).materials ?? []);
        setCategories(
          (c as { categories?: MaterialCategory[] }).categories ?? [],
        );
      })
      .catch(() => {
        if (!cancelled) setMaterials([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const categoryName = useMemo(() => {
    const map = new Map(categories.map((c) => [c.id, c.name]));
    return (id: string | null) => (id && map.get(id)) || "Sin categoría";
  }, [categories]);

  const selectedIds = useMemo(
    () => new Set(lines.map((l) => l.materialId).filter(Boolean)),
    [lines],
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !materials) return [];
    return materials
      .filter((m) =>
        `${m.name} ${categoryName(m.categoryId)}`.toLowerCase().includes(q),
      )
      .slice(0, SEARCH_LIMIT);
  }, [materials, query, categoryName]);

  function applySupplier(supplier: SerializedSupplier | null) {
    setSupplierId(supplier?.id ?? null);
    if (!supplier) return;
    setSupplierName(supplier.name);
    setSupplierRut(supplier.rut);
    setSupplierAddress(supplier.address);
    setSupplierDetails(
      [supplier.contactName, supplier.phone, supplier.email]
        .filter((v) => v.trim())
        .join("\n"),
    );
  }

  function addMaterial(material: Material) {
    setLines((prev) => {
      const existing = prev.find((l) => l.materialId === material.id);
      if (existing) {
        const qty = parseDecimalNumber(existing.quantity, 4) ?? 0;
        return prev.map((l) =>
          l === existing
            ? { ...l, quantity: formatDecimalInput(qty + 1, 4) }
            : l,
        );
      }
      return [
        ...prev,
        {
          key: nextKey(),
          materialId: material.id,
          name: material.name,
          categoryName: categoryName(material.categoryId),
          unit: material.unit,
          quantity: "1",
        },
      ];
    });
    setQuery("");
  }

  function addFromQuote() {
    const source = context?.sourceQuote;
    if (!source) return;
    setLines((prev) => {
      const next = [...prev];
      for (const line of source.lines) {
        const existing = line.materialId
          ? next.find((l) => l.materialId === line.materialId)
          : null;
        if (existing) continue;
        next.push(toEditable(line));
      }
      return next;
    });
  }

  function addFreeLine() {
    setLines((prev) => [
      ...prev,
      {
        key: nextKey(),
        materialId: null,
        name: "",
        categoryName: "Otros",
        unit: "UD",
        quantity: "1",
      },
    ]);
  }

  function updateLine(key: string, patch: Partial<EditableLine>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (lines.length === 0) {
      setError("Agrega al menos un material");
      return;
    }
    const payloadLines: PurchaseOrderLine[] = [];
    for (const line of lines) {
      const quantity = parseDecimalNumber(line.quantity, 4);
      if (!line.name.trim()) {
        setError("Hay un ítem sin descripción");
        return;
      }
      if (quantity == null || quantity <= 0) {
        setError(`Revisa la cantidad de "${line.name}"`);
        return;
      }
      payloadLines.push({
        materialId: line.materialId,
        name: line.name.trim(),
        categoryName: line.categoryName,
        unit: line.unit,
        quantity,
      });
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        order
          ? `/api/projects/${projectId}/purchase-orders/${order.id}`
          : `/api/projects/${projectId}/purchase-orders`,
        {
          method: order ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderDate,
            deliveryDate: deliveryDate || null,
            supplierId,
            supplierName,
            supplierRut,
            supplierAddress,
            supplierDetails,
            deliveryAddress,
            deliveryMode,
            requestedBy,
            notes,
            lines: payloadLines,
          }),
        },
      );
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        order?: SerializedPurchaseOrder;
      };
      if (!res.ok || !json.order) {
        setError(json.error ?? "No se pudo guardar la orden de compra");
        return;
      }
      onSaved(json.order);
    } catch {
      setError("Error de red");
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary";

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/35"
        aria-label="Cerrar"
        onClick={onClose}
      />
      <form
        onSubmit={(e) => void submit(e)}
        className="relative z-10 flex max-h-[92vh] w-full max-w-3xl flex-col rounded-xl border border-border bg-surface shadow-xl"
      >
        <div className="border-b border-border px-5 py-4">
          <h3 className="text-base font-semibold text-foreground">
            {order ? `Editar orden ${order.code}` : "Nueva orden de compra"}
          </h3>
          <p className="text-xs text-muted">
            {projectLabel ? `${projectLabel} · ` : ""}Solo materiales y
            cantidades. El monto real se registra cuando llegue la factura.
          </p>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
            <label className="block text-sm">
              <span className="mb-1 block text-muted">Fecha de la orden</span>
              <input
                type="date"
                required
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-muted">
                Entrega solicitada (opcional)
              </span>
              <input
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-muted">Solicitante</span>
              <input
                value={requestedBy}
                onChange={(e) => setRequestedBy(e.target.value)}
                maxLength={200}
                className={inputClass}
              />
            </label>
            </div>
            <div className="block text-sm sm:col-span-2">
              <span className="mb-1 block text-muted">Proveedor</span>
              <div className="flex gap-2">
                <select
                  value={supplierId ?? ""}
                  onChange={(e) =>
                    applySupplier(
                      suppliers.find((s) => s.id === e.target.value) ?? null,
                    )
                  }
                  aria-label="Proveedor de la lista"
                  className={inputClass}
                >
                  <option value="">
                    {suppliers.length === 0
                      ? "Sin proveedores guardados: escribe los datos abajo"
                      : "Elegir de la lista de proveedores…"}
                  </option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.rut ? ` · ${s.rut}` : ""}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setSupplierFormOpen(true)}
                  className="shrink-0 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-primary-text hover:bg-primary-soft"
                >
                  + Nuevo proveedor
                </button>
              </div>
            </div>
            <label className="block text-sm">
              <span className="mb-1 block text-muted">
                Nombre de la empresa
              </span>
              <input
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Razón social del proveedor"
                maxLength={200}
                className={inputClass}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-muted">RUT</span>
              <input
                value={supplierRut}
                onChange={(e) => setSupplierRut(e.target.value)}
                placeholder="76.123.456-7"
                maxLength={20}
                className={inputClass}
              />
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="mb-1 block text-muted">
                Dirección del proveedor
              </span>
              <input
                value={supplierAddress}
                onChange={(e) => setSupplierAddress(e.target.value)}
                maxLength={400}
                className={inputClass}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-muted">
                Contacto del proveedor
              </span>
              <textarea
                value={supplierDetails}
                onChange={(e) => setSupplierDetails(e.target.value)}
                placeholder="Contacto, teléfono, correo…"
                rows={3}
                maxLength={1000}
                className={inputClass}
              />
            </label>
            <div className="block text-sm">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-muted">Enviar a</span>
                <div
                  role="radiogroup"
                  aria-label="Tipo de entrega"
                  className="inline-flex rounded-full border border-border p-0.5 text-xs"
                >
                  {(
                    [
                      ["DESPACHO", "Despacho"],
                      ["RETIRO", "Retiro personal"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={deliveryMode === value}
                      onClick={() => setDeliveryMode(value)}
                      className={`rounded-full px-2.5 py-0.5 ${
                        deliveryMode === value
                          ? "bg-primary-soft font-medium text-primary-text"
                          : "text-muted-strong hover:bg-hover"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {deliveryMode === "DESPACHO" ? (
                <textarea
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Dirección de la obra o de entrega"
                  aria-label="Dirección de entrega"
                  rows={3}
                  maxLength={1000}
                  className={inputClass}
                />
              ) : (
                <p className="rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted-strong">
                  Retiro personal: en la orden aparecerá &quot;Retiro
                  personal&quot; en lugar de una dirección.
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-medium text-foreground">
                Materiales ({lines.length})
              </h4>
              <div className="flex flex-wrap gap-2">
                {context?.sourceQuote && context.sourceQuote.lines.length > 0 ? (
                  <button
                    type="button"
                    onClick={addFromQuote}
                    className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-primary-text hover:bg-primary-soft"
                    title="Agrega los materiales de la cotización aprobada con sus cantidades"
                  >
                    + Desde {context.sourceQuote.label}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={addFreeLine}
                  className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-strong hover:bg-hover"
                >
                  + Ítem libre
                </button>
              </div>
            </div>

            <div className="relative">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  materials == null
                    ? "Cargando lista de materiales…"
                    : "Buscar en la lista de materiales…"
                }
                disabled={materials == null}
                className={inputClass}
              />
              {results.length > 0 ? (
                <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-border bg-surface shadow-lg">
                  {results.map((material) => (
                    <li key={material.id}>
                      <button
                        type="button"
                        onClick={() => addMaterial(material)}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-hover"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-foreground">
                            {material.name}
                          </span>
                          <span className="block text-xs text-muted">
                            {categoryName(material.categoryId)} ·{" "}
                            {MATERIAL_UNIT_LABELS[material.unit]}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs font-medium text-primary-text">
                          {selectedIds.has(material.id) ? "+1" : "Agregar"}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : query.trim() && materials ? (
                <p className="mt-1 text-xs text-muted">
                  Ningún material coincide. Puedes agregarlo como ítem libre.
                </p>
              ) : null}
            </div>

            {lines.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted">
                Busca materiales en la lista
                {context?.sourceQuote ? " o agrégalos desde la cotización" : ""}
                .
              </p>
            ) : (
              <div className="overflow-hidden rounded-lg border border-border">
                <table className="w-full table-fixed text-sm">
                  <thead className="bg-surface-muted text-left text-xs text-muted">
                    <tr>
                      <th className="px-3 py-2 font-medium">Material</th>
                      <th className="w-24 px-2 py-2 font-medium">Unidad</th>
                      <th className="w-28 px-2 py-2 text-right font-medium">
                        Cantidad
                      </th>
                      <th className="w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {lines.map((line) => (
                      <tr key={line.key}>
                        <td className="px-3 py-1.5">
                          {line.materialId ? (
                            <>
                              <p className="truncate text-foreground">
                                {line.name}
                              </p>
                              <p className="truncate text-xs text-muted">
                                {line.categoryName}
                              </p>
                            </>
                          ) : (
                            <input
                              value={line.name}
                              onChange={(e) =>
                                updateLine(line.key, { name: e.target.value })
                              }
                              placeholder="Descripción del ítem"
                              maxLength={200}
                              className="w-full rounded border border-border bg-surface px-2 py-1 text-foreground outline-none focus:border-primary"
                            />
                          )}
                        </td>
                        <td className="px-2 py-1.5">
                          {line.materialId ? (
                            <span className="text-muted-strong">
                              {shortUnitLabel(line.unit)}
                            </span>
                          ) : (
                            <select
                              value={line.unit}
                              onChange={(e) =>
                                updateLine(line.key, {
                                  unit: e.target.value as MaterialUnit,
                                })
                              }
                              className="w-full rounded border border-border bg-surface px-1 py-1 text-foreground"
                            >
                              {MATERIAL_UNITS.map((unit) => (
                                <option key={unit} value={unit}>
                                  {shortUnitLabel(unit)}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            inputMode="decimal"
                            value={line.quantity}
                            onChange={(e) =>
                              updateLine(line.key, { quantity: e.target.value })
                            }
                            onBlur={() => {
                              const qty = parseDecimalNumber(line.quantity, 4);
                              if (qty != null && qty > 0) {
                                updateLine(line.key, {
                                  quantity: formatDecimalInput(qty, 4),
                                });
                              }
                            }}
                            aria-label={`Cantidad de ${line.name || "ítem"}`}
                            className="w-full rounded border border-border bg-surface px-2 py-1 text-right tabular-nums text-foreground outline-none focus:border-primary"
                          />
                        </td>
                        <td className="px-1 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setLines((prev) =>
                                prev.filter((l) => l.key !== line.key),
                              )
                            }
                            className="rounded-full p-1.5 text-danger hover:bg-danger-soft"
                            aria-label={`Quitar ${line.name || "ítem"}`}
                            title="Quitar"
                          >
                            <svg
                              width="14"
                              height="14"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              aria-hidden
                            >
                              <path d="M18 6 6 18M6 6l12 12" />
                            </svg>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {lines.length > 0 ? (
              <p className="text-xs text-muted">
                Total de ítems: {lines.length} · Cantidad total:{" "}
                {formatQty(
                  lines.reduce(
                    (sum, l) => sum + (parseDecimalNumber(l.quantity, 4) ?? 0),
                    0,
                  ),
                )}
              </p>
            ) : null}
          </div>

          <label className="block text-sm">
            <span className="mb-1 block text-muted">Observaciones</span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Opcional: condiciones, horario de entrega…"
              rows={2}
              maxLength={2000}
              className={inputClass}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3">
          <p className="text-xs text-muted">
            {error ? (
              <span className="text-sm text-danger">{error}</span>
            ) : (
              "Queda registrado en el historial de cambios del proyecto."
            )}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-border px-4 py-2 text-sm text-muted-strong hover:bg-hover"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-[#1a73e8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1765cc] disabled:opacity-60"
            >
              {saving ? "Guardando…" : order ? "Guardar cambios" : "Crear orden"}
            </button>
          </div>
        </div>
      </form>
      {supplierFormOpen ? (
        <SupplierFormModal
          supplier={null}
          onClose={() => setSupplierFormOpen(false)}
          onSaved={(supplier) => {
            setSuppliers((prev) =>
              [...prev, supplier].sort((a, b) =>
                a.name.localeCompare(b.name, "es"),
              ),
            );
            applySupplier(supplier);
            setSupplierFormOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
