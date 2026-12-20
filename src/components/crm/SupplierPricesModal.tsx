"use client";

import { useMemo, useState } from "react";
import {
  CheckIcon,
  CloseIcon,
  PencilIcon,
  TrashIcon,
} from "@/components/crm/LineIcons";
import {
  ListPagination,
  ListSearchInput,
  usePagination,
} from "@/components/crm/ListPagination";
import { MATERIAL_UNIT_LABELS, formatClp, parseDecimalNumber } from "@/lib/crm/labels";
import type { SerializedSupplier } from "@/lib/crm/supplier-input";
import type { SerializedSupplierPrice } from "@/lib/crm/supplier-prices";
import type { Material } from "@/lib/crm/types";

type PickerMaterial = Pick<Material, "id" | "name" | "unit" | "costPrice">;

function shortUnit(unit: Material["unit"]): string {
  return MATERIAL_UNIT_LABELS[unit].match(/\(([^)]+)\)/)?.[1] ?? unit;
}

/**
 * Precios que un proveedor ofrece por los materiales de la lista. El precio de
 * la lista de materiales no cambia: este es un precio aparte, por proveedor.
 */
export function SupplierPricesModal({
  supplier,
  materials,
  prices,
  onClose,
  onChange,
}: {
  supplier: SerializedSupplier;
  materials: PickerMaterial[];
  /** Todos los precios (se filtran por proveedor aquí) */
  prices: SerializedSupplierPrice[];
  onClose: () => void;
  onChange: (prices: SerializedSupplierPrice[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [materialText, setMaterialText] = useState("");
  const [priceText, setPriceText] = useState("");
  const [noteText, setNoteText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState("");
  const [editNote, setEditNote] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const materialById = useMemo(
    () => new Map(materials.map((m) => [m.id, m])),
    [materials],
  );
  const materialByName = useMemo(() => {
    const map = new Map<string, PickerMaterial>();
    for (const m of materials) {
      const key = m.name.trim().toLowerCase();
      if (!map.has(key)) map.set(key, m);
    }
    return map;
  }, [materials]);

  const own = useMemo(
    () =>
      prices
        .filter((p) => p.supplierId === supplier.id)
        .map((p) => ({ ...p, material: materialById.get(p.materialId) ?? null }))
        .sort((a, b) =>
          (a.material?.name ?? "").localeCompare(b.material?.name ?? "", "es"),
        ),
    [prices, supplier.id, materialById],
  );
  const usedMaterialIds = useMemo(
    () => new Set(own.map((p) => p.materialId)),
    [own],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return own;
    return own.filter((p) =>
      `${p.material?.name ?? ""} ${p.note}`.toLowerCase().includes(q),
    );
  }, [own, query]);
  const pagination = usePagination(filtered, { resetKey: query });

  const selectedMaterial =
    materialByName.get(materialText.trim().toLowerCase()) ?? null;

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!selectedMaterial) {
      setError("Elige un material de la lista (escribe y selecciónalo)");
      return;
    }
    const price = parseDecimalNumber(priceText);
    if (price === null || price <= 0) {
      setError("Ingresa un precio mayor que cero");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/supplier-prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: supplier.id,
          materialId: selectedMaterial.id,
          price,
          note: noteText,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        price?: SerializedSupplierPrice;
        error?: string;
      };
      if (!res.ok || !json.price) {
        setError(json.error ?? "No se pudo guardar el precio");
        return;
      }
      onChange([...prices, json.price]);
      setMaterialText("");
      setPriceText("");
      setNoteText("");
    } catch {
      setError("Error de red");
    } finally {
      setBusy(false);
    }
  }

  function startEdit(p: SerializedSupplierPrice) {
    setEditingId(p.id);
    setEditPrice(String(p.price).replace(".", ","));
    setEditNote(p.note);
    setError(null);
  }

  async function saveEdit(id: string) {
    const price = parseDecimalNumber(editPrice);
    if (price === null || price <= 0) {
      setError("Ingresa un precio mayor que cero");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/supplier-prices/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price, note: editNote }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        price?: SerializedSupplierPrice;
        error?: string;
      };
      if (!res.ok || !json.price) {
        setError(json.error ?? "No se pudo guardar el precio");
        return;
      }
      const updated = json.price;
      onChange(prices.map((p) => (p.id === id ? updated : p)));
      setEditingId(null);
    } catch {
      setError("Error de red");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete(id: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/supplier-prices/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setError(json.error ?? "No se pudo eliminar el precio");
        return;
      }
      onChange(prices.filter((p) => p.id !== id));
    } catch {
      setError("Error de red");
    } finally {
      setBusy(false);
      setDeletingId(null);
    }
  }

  const iconBtn =
    "inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text disabled:opacity-50";

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/35"
        aria-label="Cerrar"
        onClick={onClose}
      />
      <div className="relative z-10 flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-border bg-surface shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-foreground">
              Precios de {supplier.name}
            </h3>
            <p className="text-xs text-muted">
              Lo que este proveedor cobra por cada material. El precio de la
              lista de materiales se mantiene aparte.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={iconBtn}
            aria-label="Cerrar"
            title="Cerrar"
          >
            <CloseIcon />
          </button>
        </div>

        <form
          onSubmit={add}
          className="grid gap-2 border-b border-border px-5 py-3 sm:grid-cols-[minmax(0,1fr)_130px_minmax(0,160px)_auto]"
        >
          <div>
            <input
              list={`materials-${supplier.id}`}
              value={materialText}
              onChange={(e) => setMaterialText(e.target.value)}
              placeholder="Buscar material de la lista…"
              aria-label="Material"
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <datalist id={`materials-${supplier.id}`}>
              {materials
                .filter((m) => !usedMaterialIds.has(m.id))
                .map((m) => (
                  <option key={m.id} value={m.name}>
                    {`${shortUnit(m.unit)} · lista ${formatClp(m.costPrice)}`}
                  </option>
                ))}
            </datalist>
            {selectedMaterial ? (
              <p className="mt-1 text-[11px] text-muted">
                Por {MATERIAL_UNIT_LABELS[selectedMaterial.unit].toLowerCase()} ·
                lista {formatClp(selectedMaterial.costPrice)}
              </p>
            ) : null}
          </div>
          <input
            value={priceText}
            onChange={(e) => setPriceText(e.target.value)}
            inputMode="decimal"
            placeholder="Precio $"
            aria-label="Precio del proveedor"
            className="rounded-lg border border-border bg-surface px-3 py-2 text-sm tabular-nums outline-none focus:border-primary"
          />
          <input
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Nota (opcional)"
            aria-label="Nota"
            className="rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={busy}
            className="h-fit rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
          >
            Agregar
          </button>
        </form>

        {error ? <p className="px-5 pt-3 text-sm text-danger">{error}</p> : null}

        <div className="flex items-center justify-between gap-3 px-5 pt-3">
          <p className="text-xs text-muted">
            {own.length} material{own.length === 1 ? "" : "es"} con precio
          </p>
          {own.length > 8 ? (
            <ListSearchInput
              value={query}
              onChange={setQuery}
              label="Buscar en los precios"
              placeholder="Buscar…"
              className="w-48"
            />
          ) : null}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3">
          {own.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">
              Aún no hay precios. Busca un material arriba y agrega lo que
              cobra este proveedor.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-muted">
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    <th className="px-3 py-2">Material</th>
                    <th className="px-3 py-2 text-right">Lista</th>
                    <th className="px-3 py-2 text-right">Proveedor</th>
                    <th className="px-3 py-2">Nota</th>
                    <th className="px-3 py-2 text-right">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pagination.pageItems.map((p) => {
                    const editing = editingId === p.id;
                    return (
                      <tr key={p.id} className="border-b border-border/70 last:border-b-0">
                        <td className="px-3 py-2">
                          <span className="block font-medium text-foreground">
                            {p.material?.name ?? "Material eliminado de la lista"}
                          </span>
                          {p.material ? (
                            <span className="text-xs text-muted">
                              {MATERIAL_UNIT_LABELS[p.material.unit]}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted">
                          {p.material ? formatClp(p.material.costPrice) : "—"}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {editing ? (
                            <input
                              value={editPrice}
                              onChange={(e) => setEditPrice(e.target.value)}
                              inputMode="decimal"
                              aria-label="Precio del proveedor"
                              autoFocus
                              className="w-28 rounded-lg border border-border bg-surface px-2 py-1 text-right text-sm tabular-nums outline-none focus:border-primary"
                            />
                          ) : (
                            <span className="font-medium text-foreground">
                              {formatClp(p.price)}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-muted-strong">
                          {editing ? (
                            <input
                              value={editNote}
                              onChange={(e) => setEditNote(e.target.value)}
                              aria-label="Nota"
                              className="w-full min-w-[120px] rounded-lg border border-border bg-surface px-2 py-1 text-sm outline-none focus:border-primary"
                            />
                          ) : (
                            p.note || "—"
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex gap-0.5">
                            {editing ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void saveEdit(p.id)}
                                  className={iconBtn}
                                  aria-label="Guardar precio"
                                  title="Guardar"
                                >
                                  <CheckIcon />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className={iconBtn}
                                  aria-label="Cancelar"
                                  title="Cancelar"
                                >
                                  <CloseIcon />
                                </button>
                              </>
                            ) : deletingId === p.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void confirmDelete(p.id)}
                                  className="rounded-full bg-danger-solid px-3 py-1 text-xs font-medium text-white hover:bg-danger-solid-hover disabled:opacity-60"
                                >
                                  Eliminar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingId(null)}
                                  className={iconBtn}
                                  aria-label="Cancelar"
                                  title="Cancelar"
                                >
                                  <CloseIcon />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => startEdit(p)}
                                  className={iconBtn}
                                  aria-label={`Editar precio de ${p.material?.name ?? "material"}`}
                                  title="Editar precio"
                                >
                                  <PencilIcon />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingId(p.id)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-danger hover:bg-danger-soft"
                                  aria-label={`Eliminar precio de ${p.material?.name ?? "material"}`}
                                  title="Eliminar precio"
                                >
                                  <TrashIcon />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {own.length > 0 ? (
            <ListPagination pagination={pagination} itemLabel="precios" />
          ) : null}
        </div>
      </div>
    </div>
  );
}
