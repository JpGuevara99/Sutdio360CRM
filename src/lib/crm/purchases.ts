import { cleanRut } from "@/lib/crm/rut";
import type {
  GeneralExpenseCategory,
  Purchase,
  PurchaseAssignment,
} from "@/lib/crm/types";

/** Compras de la empresa: módulo sin servidor, lo usan la API y la vista. */

export type PurchaseInput = Omit<Purchase, "createdAt" | "updatedAt">;
export type PurchasePatch = Partial<Omit<PurchaseInput, "id" | "source">>;

export type SerializedPurchase = Omit<
  Purchase,
  "issueDate" | "createdAt" | "updatedAt"
> & { issueDate: string; createdAt: string; updatedAt: string };

/** Estado de una compra que todavía no tiene destino. */
export const UNASSIGNED_PURCHASE = {
  assignment: "PENDIENTE",
  projectId: null,
  expenseId: null,
  expenseCreated: false,
  projectCategory: null,
  generalCategory: null,
} as const satisfies PurchasePatch;

export const PURCHASE_ASSIGNMENT_LABELS: Record<PurchaseAssignment, string> = {
  PENDIENTE: "Por asignar",
  PROYECTO: "En proyectos",
  GENERAL: "Gasto general",
  DESCARTADA: "Descartadas",
};

export const GENERAL_EXPENSE_CATEGORY_LABELS: Record<
  GeneralExpenseCategory,
  string
> = {
  ARRIENDO_SERVICIOS: "Arriendo y servicios básicos",
  HERRAMIENTAS: "Herramientas y equipos",
  VEHICULOS: "Vehículos y combustible",
  OFICINA: "Oficina e insumos",
  SOFTWARE: "Software y suscripciones",
  MARKETING: "Publicidad y marketing",
  SERVICIOS_PROFESIONALES: "Servicios profesionales",
  OTROS: "Otros",
};

export const GENERAL_EXPENSE_CATEGORIES = Object.keys(
  GENERAL_EXPENSE_CATEGORY_LABELS,
) as [GeneralExpenseCategory, ...GeneralExpenseCategory[]];

const DOC_TYPE_LABELS: Record<string, string> = {
  "29": "Factura de inicio",
  "30": "Factura",
  "32": "Factura exenta",
  "33": "Factura",
  "34": "Factura exenta",
  "39": "Boleta",
  "40": "Liquidación factura",
  "41": "Boleta exenta",
  "43": "Liquidación factura",
  "45": "Factura de compra",
  "46": "Factura de compra",
  "55": "Nota de débito",
  "56": "Nota de débito",
  "60": "Nota de crédito",
  "61": "Nota de crédito",
  "914": "Importación (DIN)",
  BHE: "Boleta de honorarios",
  OTRO: "Otro comprobante",
};

/** Tipos que se pueden elegir al anotar una compra a mano. */
export const MANUAL_DOC_TYPES = ["39", "33", "BHE", "OTRO"] as const;

export function purchaseDocLabel(docType: string): string {
  return DOC_TYPE_LABELS[docType] ?? `Documento ${docType}`;
}

export function isCreditNote(docType: string): boolean {
  return docType === "60" || docType === "61";
}

/** Lo que la compra suma al gasto: las notas de crédito restan. */
export function purchaseAmount(
  purchase: Pick<Purchase, "docType" | "total">,
): number {
  return isCreditNote(purchase.docType) ? -purchase.total : purchase.total;
}

/** Identifica al documento tributario: mismo emisor, tipo y folio = misma compra. */
export function purchaseDocumentId(input: {
  supplierRut: string;
  docType: string;
  folio: string;
}): string | null {
  const rut = cleanRut(input.supplierRut).replace(/^0+/, "");
  const folio = normalizeFolio(input.folio);
  return rut && folio ? `doc_${rut}_${input.docType}_${folio}` : null;
}

/** "F-00123" y "123" son el mismo folio. */
export function normalizeFolio(raw: string): string {
  return raw.replace(/\D/g, "").replace(/^0+/, "");
}

/** "Ferretería Sur · Factura 1234" */
export function describePurchase(
  purchase: Pick<Purchase, "supplierName" | "docType" | "folio">,
): string {
  return `${purchase.supplierName} · ${[
    purchaseDocLabel(purchase.docType),
    purchase.folio,
  ]
    .filter(Boolean)
    .join(" ")}`;
}

export function serializePurchase(purchase: Purchase): SerializedPurchase {
  return {
    ...purchase,
    issueDate: purchase.issueDate.toISOString(),
    createdAt: purchase.createdAt.toISOString(),
    updatedAt: purchase.updatedAt.toISOString(),
  };
}
