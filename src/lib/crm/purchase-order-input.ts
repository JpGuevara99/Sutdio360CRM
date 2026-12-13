import { z } from "zod";

export const purchaseOrderLineSchema = z.object({
  materialId: z.string().min(1).nullable(),
  name: z.string().trim().min(1).max(200),
  categoryName: z.string().trim().max(120).default(""),
  unit: z.enum(["ML", "M2", "M3", "UD", "D"]),
  quantity: z.number().finite().positive(),
});

export const purchaseOrderBodySchema = z.object({
  orderDate: z.string().min(1),
  supplierId: z.string().min(1).nullable().optional(),
  supplierName: z.string().trim().max(200).default(""),
  supplierRut: z.string().trim().max(20).default(""),
  supplierAddress: z.string().trim().max(400).default(""),
  supplierDetails: z.string().trim().max(1000).default(""),
  deliveryAddress: z.string().trim().max(1000).default(""),
  deliveryMode: z.enum(["DESPACHO", "RETIRO"]).default("DESPACHO"),
  requestedBy: z.string().trim().max(200).default(""),
  deliveryDate: z.string().nullable().optional(),
  notes: z.string().trim().max(2000).default(""),
  lines: z.array(purchaseOrderLineSchema).min(1).max(300),
});

export function parseDay(raw: string | null | undefined): Date | null {
  if (!raw || !raw.trim()) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return new Date(`${raw.trim()}T12:00:00.000Z`);
  }
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}
