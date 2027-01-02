import { z } from "zod";
import { parseDay } from "@/lib/crm/purchase-order-input";
import { MANUAL_DOC_TYPES, type PurchaseInput } from "@/lib/crm/purchases";
import { formatRut, isValidRut } from "@/lib/crm/rut";

/** Compra anotada a mano (boletas y otros comprobantes). */
export const manualPurchaseSchema = z.object({
  docType: z.enum(MANUAL_DOC_TYPES),
  supplierName: z.string().trim().min(1, "Falta el proveedor").max(200),
  supplierRut: z
    .string()
    .trim()
    .max(20)
    .default("")
    .refine((v) => !v || isValidRut(v), "RUT inválido"),
  folio: z.string().trim().max(60).default(""),
  issueDate: z
    .string()
    .refine((v) => parseDay(v) != null, "Fecha inválida"),
  total: z.number().finite().positive("Ingresa un monto válido"),
  note: z.string().trim().max(500).default(""),
});

export function manualPurchaseFields(
  data: z.infer<typeof manualPurchaseSchema>,
): Pick<
  PurchaseInput,
  | "docType"
  | "supplierName"
  | "supplierRut"
  | "folio"
  | "issueDate"
  | "total"
  | "note"
> {
  return {
    ...data,
    supplierRut: data.supplierRut ? formatRut(data.supplierRut) : "",
    issueDate: parseDay(data.issueDate)!,
  };
}
