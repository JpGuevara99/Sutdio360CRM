import { z } from "zod";
import type { Material, Supplier, SupplierPrice } from "@/lib/crm/types";

export const supplierPriceCreateSchema = z.object({
  supplierId: z.string().trim().min(1, "Falta el proveedor"),
  materialId: z.string().trim().min(1, "Elige un material de la lista"),
  price: z.number().finite().min(0, "El precio no puede ser negativo"),
  note: z.string().trim().max(200).default(""),
});

export const supplierPriceUpdateSchema = z.object({
  price: z.number().finite().min(0, "El precio no puede ser negativo"),
  note: z.string().trim().max(200).default(""),
});

export type SerializedSupplierPrice = Omit<
  SupplierPrice,
  "createdAt" | "updatedAt"
> & {
  createdAt: string;
  updatedAt: string;
};

export function serializeSupplierPrice(
  p: SupplierPrice,
): SerializedSupplierPrice {
  return {
    ...p,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

/** Una opción de precio para un material: la lista o un proveedor. */
export type MaterialPriceOption = {
  /** "list" = precio de la lista de materiales; si no, id del precio */
  key: string;
  label: string;
  supplierId: string | null;
  price: number;
};

/**
 * Opciones de precio de cada material: primero el de la lista de materiales y
 * luego los de cada proveedor, del más barato al más caro.
 */
export function buildMaterialPriceOptions(
  materials: Array<Pick<Material, "id" | "costPrice">>,
  prices: Array<Pick<SupplierPrice, "id" | "supplierId" | "materialId" | "price">>,
  suppliers: Array<Pick<Supplier, "id" | "name">>,
): Map<string, MaterialPriceOption[]> {
  const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));
  const byMaterial = new Map<string, MaterialPriceOption[]>();
  for (const m of materials) {
    byMaterial.set(m.id, [
      {
        key: "list",
        label: "Lista de materiales",
        supplierId: null,
        price: m.costPrice,
      },
    ]);
  }
  const sorted = [...prices].sort((a, b) => a.price - b.price);
  for (const p of sorted) {
    const list = byMaterial.get(p.materialId);
    const name = supplierName.get(p.supplierId);
    if (!list || !name) continue;
    list.push({ key: p.id, label: name, supplierId: p.supplierId, price: p.price });
  }
  return byMaterial;
}
