"use client";

import { useEffect, useMemo, useState } from "react";
import { ListSearchInput } from "@/components/crm/ListPagination";
import {
  FIELD,
  PRIMARY_BUTTON,
  PurchaseModal,
  PurchaseTotal,
  SECONDARY_BUTTON,
  purchaseDay,
  purchaseDocText,
  requestAssign,
} from "@/components/crm/purchase-ui";
import {
  PROJECT_EXPENSE_CATEGORIES,
  PROJECT_EXPENSE_CATEGORY_LABELS,
  formatClp,
} from "@/lib/crm/labels";
import { purchaseAmount, type SerializedPurchase } from "@/lib/crm/purchases";
import type { ProjectExpenseCategory } from "@/lib/crm/types";

/** Desde un proyecto: traer compras que están por asignar como gastos. */
export function ProjectPurchasePickerModal({
  projectId,
  onClose,
  onAssigned,
}: {
  projectId: string;
  onClose: () => void;
  onAssigned: () => void;
}) {
  const [purchases, setPurchases] = useState<SerializedPurchase[] | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [category, setCategory] = useState<ProjectExpenseCategory>("MATERIALES");
  const [conflicts, setConflicts] = useState<
    Array<{ id: string; message: string }>
  >([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/purchases");
      const json = (await res.json()) as { purchases?: SerializedPurchase[] };
      if (!res.ok || !json.purchases) throw new Error();
      setPurchases(json.purchases);
    })().catch(() => setError("No se pudieron cargar las compras"));
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (purchases ?? []).filter((p) =>
      `${p.supplierName} ${p.supplierRut} ${p.folio} ${p.note}`
        .toLowerCase()
        .includes(q),
    );
  }, [purchases, query]);
  const total = (purchases ?? [])
    .filter((p) => selected.has(p.id))
    .reduce((sum, p) => sum + purchaseAmount(p), 0);

  function toggle(id: string) {
    setConflicts([]);
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function submit() {
    const force = conflicts.length > 0;
    setSaving(true);
    setError(null);
    const result = await requestAssign(
      force ? conflicts.map((c) => c.id) : [...selected],
      { to: "PROYECTO", projectId, category, force },
    );
    setSaving(false);
    setError(result.error);
    setConflicts(result.conflicts);
    if (result.purchases.length > 0) {
      const done = new Set(result.purchases.map((p) => p.id));
      setPurchases((prev) => prev?.filter((p) => !done.has(p.id)) ?? null);
      setSelected(new Set(result.conflicts.map((c) => c.id)));
      onAssigned();
    }
    if (!result.error && result.conflicts.length === 0) onClose();
  }

  return (
    <PurchaseModal title="Traer desde Compras" onClose={onClose} wide>
      <ListSearchInput
        value={query}
        onChange={setQuery}
        label="Buscar compras por asignar"
        placeholder="Buscar proveedor, RUT o número…"
        className="mt-4"
      />
      <ul className="mt-3 max-h-[45vh] divide-y divide-border overflow-y-auto rounded-lg border border-border">
        {visible.length === 0 ? (
          <li className="px-3 py-8 text-center text-sm text-muted">
            {purchases == null
              ? error
                ? "Sin datos"
                : "Cargando…"
              : purchases.length === 0
                ? "No hay compras por asignar."
                : "Ninguna compra coincide."}
          </li>
        ) : (
          visible.map((p) => (
            <li key={p.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm hover:bg-hover">
                <input
                  type="checkbox"
                  checked={selected.has(p.id)}
                  onChange={() => toggle(p.id)}
                  className="h-4 w-4 accent-primary"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-foreground">
                    {p.supplierName}
                  </span>
                  <span className="block truncate text-xs text-muted">
                    {[purchaseDay(p), purchaseDocText(p), p.note]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <PurchaseTotal purchase={p} />
              </label>
            </li>
          ))
        )}
      </ul>
      <label className="mt-3 block text-sm">
        <span className="mb-1 block text-muted">Tipo de gasto</span>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as ProjectExpenseCategory)}
          className={FIELD}
        >
          {PROJECT_EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {PROJECT_EXPENSE_CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </label>
      {conflicts.length > 0 ? (
        <div className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
          {conflicts.map((c) => (
            <p key={c.id}>{c.message}</p>
          ))}
        </div>
      ) : null}
      {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
        {selected.size > 0 ? (
          <span className="mr-auto text-sm tabular-nums text-muted-strong">
            {selected.size} · {formatClp(total)}
          </span>
        ) : null}
        <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
          Cancelar
        </button>
        <button
          type="button"
          disabled={saving || selected.size === 0}
          onClick={() => void submit()}
          className={PRIMARY_BUTTON}
        >
          {saving
            ? "Guardando…"
            : conflicts.length > 0
              ? "Agregar igual"
              : "Agregar como gasto"}
        </button>
      </div>
    </PurchaseModal>
  );
}
