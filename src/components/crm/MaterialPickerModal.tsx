"use client";

import { useMemo, useState } from "react";
import { MaterialQuickEditorModal } from "@/components/crm/MaterialQuickEditorModal";
import { PencilIcon } from "@/components/crm/LineIcons";
import type { Material, MaterialCategory } from "@/lib/crm/types";
import type { MaterialPriceOption } from "@/lib/crm/supplier-prices";
import { MATERIAL_UNIT_LABELS, formatClp } from "@/lib/crm/labels";

export function MaterialPickerModal({
  materials,
  categories: initialCategories,
  excludeIds,
  onClose,
  onAccept,
  onMaterialSaved,
  onCategoryCreated,
  priceOptions,
}: {
  materials: Material[];
  categories: MaterialCategory[];
  excludeIds: Set<string>;
  onClose: () => void;
  /** Segundo argumento: precio elegido por material (si se eligió otro) */
  onAccept: (
    materialIds: string[],
    unitCosts: Record<string, number>,
  ) => Promise<void> | void;
  onMaterialSaved?: (material: Material) => void;
  onCategoryCreated?: (category: MaterialCategory) => void;
  /** Precios por proveedor de cada material (además del de la lista) */
  priceOptions?: Record<string, MaterialPriceOption[]>;
}) {
  /** Opción de precio elegida por material ("list" o id del precio) */
  /** Incluye las categorías creadas desde "Nuevo material" */
  const [categories, setCategories] = useState(initialCategories);
  const [priceChoice, setPriceChoice] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState<string>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editorMaterial, setEditorMaterial] = useState<Material | null | "new">(
    null,
  );

  const catName = useMemo(() => {
    const map = new Map(categories.map((c) => [c.id, c.name]));
    return (id: string | null) =>
      (id && map.get(id)) || "Sin categoría";
  }, [categories]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return materials.filter((m) => {
      if (excludeIds.has(m.id)) return false;
      if (categoryId !== "all" && m.categoryId !== categoryId) return false;
      if (!q) return true;
      const hay = `${m.name} ${catName(m.categoryId)} ${MATERIAL_UNIT_LABELS[m.unit]} ${m.costPrice}`.toLowerCase();
      return hay.includes(q);
    });
  }, [materials, excludeIds, categoryId, query, catName]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleMaterialSaved(material: Material) {
    onMaterialSaved?.(material);
    setSelected((prev) => new Set(prev).add(material.id));
    setEditorMaterial(null);
  }

  async function accept() {
    if (selected.size === 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const unitCosts: Record<string, number> = {};
      for (const id of selected) {
        const key = priceChoice[id];
        const option = key
          ? priceOptions?.[id]?.find((o) => o.key === key)
          : undefined;
        if (option && option.key !== "list") unitCosts[id] = option.price;
      }
      await onAccept([...selected], unitCosts);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron agregar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4">
        <button
          type="button"
          className="absolute inset-0 bg-black/35"
          aria-label="Cerrar"
          onClick={onClose}
        />
        <div className="modal-sheet relative z-10 flex h-[92dvh] w-full max-w-2xl flex-col rounded-t-2xl border border-border bg-surface shadow-xl sm:h-auto sm:max-h-[85vh] sm:rounded-xl">
          <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-4 sm:px-5">
            <div>
              <h3 className="text-base font-semibold text-foreground">
                Añadir materiales
              </h3>
              <p className="text-xs text-muted">
                Busca, selecciona varios y acepta
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="-mr-1 inline-flex h-9 w-9 items-center justify-center rounded-full text-lg text-muted hover:bg-hover"
            >
              ×
            </button>
          </div>

          <div className="flex flex-wrap gap-2 border-b border-border px-4 py-3 sm:px-5">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar material…"
              className="min-w-0 basis-full rounded-lg border border-border px-3 py-2 text-sm outline-none focus:border-primary sm:min-w-[180px] sm:flex-1 sm:basis-auto"
            />
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-border px-3 py-2 text-sm outline-none focus:border-primary sm:flex-none"
            >
              <option value="all">Todas las categorías</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setEditorMaterial("new")}
              className="rounded-full border border-border bg-surface px-3 py-2 text-sm font-medium text-foreground transition hover:border-primary hover:bg-primary-soft/30"
            >
              + Nuevo material
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-2">
            {filtered.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-muted">
                Sin resultados
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {filtered.map((m) => {
                  const checked = selected.has(m.id);
                  return (
                    <li key={m.id}>
                      <div className="flex flex-wrap items-start gap-2 px-3 py-2.5 hover:bg-surface-muted sm:flex-nowrap">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggle(m.id)}
                            className="mt-1 accent-brand"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium text-foreground">
                              {m.name}
                            </span>
                            <span className="block text-xs text-muted">
                              {catName(m.categoryId)} ·{" "}
                              {MATERIAL_UNIT_LABELS[m.unit]} ·{" "}
                              {formatClp(m.costPrice)}
                              {(priceOptions?.[m.id]?.length ?? 0) > 1
                                ? ` · ${(priceOptions?.[m.id]?.length ?? 1) - 1} precio${(priceOptions?.[m.id]?.length ?? 1) - 1 === 1 ? "" : "s"} de proveedor`
                                : ""}
                            </span>
                          </span>
                        </label>
                        {checked && (priceOptions?.[m.id]?.length ?? 0) > 1 ? (
                          <select
                            value={priceChoice[m.id] ?? "list"}
                            onChange={(e) =>
                              setPriceChoice((prev) => ({
                                ...prev,
                                [m.id]: e.target.value,
                              }))
                            }
                            aria-label={`Precio para ${m.name}`}
                            title="Precio a usar en la cotización"
                            className="order-last ml-8 w-[calc(100%-2rem)] rounded-lg border border-border bg-surface px-2 py-1 text-xs outline-none focus:border-primary sm:order-none sm:ml-0 sm:w-auto sm:max-w-[210px] sm:shrink-0"
                          >
                            {priceOptions?.[m.id]?.map((o) => (
                              <option key={o.key} value={o.key}>
                                {o.label}: {formatClp(o.price)}
                              </option>
                            ))}
                          </select>
                        ) : null}
                        <button
                          type="button"
                          title="Editar material"
                          aria-label={`Editar ${m.name}`}
                          onClick={() => setEditorMaterial(m)}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border text-muted-strong hover:border-primary hover:bg-primary-soft/30 hover:text-foreground"
                        >
                          <PencilIcon size={14} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {error ? (
            <p className="px-5 text-xs text-danger">{error}</p>
          ) : null}

          <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-5 sm:py-4">
            <p className="text-xs text-muted">
              {selected.size} seleccionado{selected.size === 1 ? "" : "s"}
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
                type="button"
                disabled={busy || selected.size === 0}
                onClick={() => void accept()}
                className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
              >
                {busy ? "Agregando…" : "Aceptar"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {editorMaterial !== null ? (
        <MaterialQuickEditorModal
          material={editorMaterial === "new" ? null : editorMaterial}
          categories={categories}
          onClose={() => setEditorMaterial(null)}
          onSaved={handleMaterialSaved}
          onCategoryCreated={(category) => {
            setCategories((list) =>
              list.some((c) => c.id === category.id) ? list : [...list, category],
            );
            onCategoryCreated?.(category);
          }}
        />
      ) : null}
    </>
  );
}
