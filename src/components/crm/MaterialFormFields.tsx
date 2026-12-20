"use client";

import { useState } from "react";
import { CheckIcon, CloseIcon, PlusIcon } from "@/components/crm/LineIcons";
import {
  MATERIAL_UNIT_LABELS,
  MATERIAL_UNITS,
} from "@/lib/crm/labels";
import type { MaterialCategory, MaterialUnit } from "@/lib/crm/types";

export type MaterialFormState = {
  name: string;
  categoryId: string;
  unit: MaterialUnit;
  costPrice: string;
};

export function emptyMaterialForm(
  categories: Pick<MaterialCategory, "id">[],
): MaterialFormState {
  return {
    name: "",
    categoryId: categories[0]?.id ?? "",
    unit: "UD",
    costPrice: "",
  };
}

export function MaterialFormFields({
  form,
  categories,
  onChange,
  onCategoryCreated,
}: {
  form: MaterialFormState;
  categories: Pick<MaterialCategory, "id" | "name">[];
  onChange: (form: MaterialFormState) => void;
  /** Si se pasa, aparece el botón "+" para crear una categoría al momento */
  onCategoryCreated?: (category: MaterialCategory) => void;
}) {
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  async function createCategory() {
    const name = categoryName.trim();
    if (!name || categoryBusy) return;
    setCategoryBusy(true);
    setCategoryError(null);
    try {
      const res = await fetch("/api/materials/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = (await res.json()) as {
        category?: MaterialCategory;
        error?: string;
      };
      if (!res.ok || !data.category) {
        setCategoryError(data.error ?? "No se pudo crear la categoría");
        return;
      }
      const category: MaterialCategory = {
        ...data.category,
        createdAt: new Date(data.category.createdAt),
        updatedAt: new Date(data.category.updatedAt),
      };
      onCategoryCreated?.(category);
      onChange({ ...form, categoryId: category.id });
      setCategoryName("");
      setCreatingCategory(false);
    } catch {
      setCategoryError("Error de red al crear la categoría");
    } finally {
      setCategoryBusy(false);
    }
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block text-sm sm:col-span-2">
        <span className="mb-1 block text-muted">Nombre del material</span>
        <input
          required
          value={form.name}
          onChange={(e) => onChange({ ...form, name: e.target.value })}
          placeholder="Ej. Perfil aluminio 20x40"
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 outline-none focus:border-primary"
        />
      </label>

      <div className="block text-sm">
        <span className="mb-1 block text-muted">Categoría</span>
        {creatingCategory ? (
          <div className="flex gap-1.5">
            <input
              autoFocus
              value={categoryName}
              maxLength={120}
              onChange={(e) => setCategoryName(e.target.value)}
              onKeyDown={(e) => {
                // Enter crea la categoría sin enviar el formulario del material.
                if (e.key === "Enter") {
                  e.preventDefault();
                  void createCategory();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setCreatingCategory(false);
                }
              }}
              placeholder="Nueva categoría"
              aria-label="Nombre de la nueva categoría"
              className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-2 outline-none focus:border-primary"
            />
            <button
              type="button"
              onClick={() => void createCategory()}
              disabled={categoryBusy || !categoryName.trim()}
              title="Crear categoría"
              aria-label="Crear categoría"
              className="shrink-0 rounded-lg bg-brand px-2.5 text-white hover:bg-brand-hover disabled:opacity-60"
            >
              <CheckIcon />
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatingCategory(false);
                setCategoryError(null);
              }}
              disabled={categoryBusy}
              title="Cancelar"
              aria-label="Cancelar nueva categoría"
              className="shrink-0 rounded-lg border border-border px-2.5 text-muted hover:bg-hover"
            >
              <CloseIcon />
            </button>
          </div>
        ) : (
          <div className="flex gap-1.5">
            <select
              value={form.categoryId}
              onChange={(e) => onChange({ ...form, categoryId: e.target.value })}
              aria-label="Categoría"
              className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-2 outline-none focus:border-primary"
            >
              <option value="">Sin categoría</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            {onCategoryCreated ? (
              <button
                type="button"
                onClick={() => {
                  setCreatingCategory(true);
                  setCategoryError(null);
                }}
                title="Nueva categoría"
                aria-label="Nueva categoría"
                className="shrink-0 rounded-lg border border-border px-2.5 text-primary-text hover:bg-hover"
              >
                <PlusIcon />
              </button>
            ) : null}
          </div>
        )}
        {categoryError ? (
          <p className="mt-1 text-xs text-danger">{categoryError}</p>
        ) : null}
      </div>

      <label className="block text-sm">
        <span className="mb-1 block text-muted">Unidad de medida</span>
        <select
          value={form.unit}
          onChange={(e) =>
            onChange({ ...form, unit: e.target.value as MaterialUnit })
          }
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 outline-none focus:border-primary"
        >
          {MATERIAL_UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {MATERIAL_UNIT_LABELS[unit]}
            </option>
          ))}
        </select>
      </label>

      <label className="block text-sm sm:col-span-2">
        <span className="mb-1 block text-muted">Precio de costo</span>
        <input
          required
          inputMode="decimal"
          value={form.costPrice}
          onChange={(e) => onChange({ ...form, costPrice: e.target.value })}
          placeholder="0"
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 outline-none focus:border-primary"
        />
      </label>
    </div>
  );
}

