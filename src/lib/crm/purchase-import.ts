import { recordAudit } from "@/lib/crm/audit";
import { linkExistingExpenses } from "@/lib/crm/purchase-assign";
import {
  serializePurchase,
  type PurchaseInput,
  type SerializedPurchase,
} from "@/lib/crm/purchases";
import { db } from "@/lib/db";

export type PurchaseImportResult = {
  purchases: SerializedPurchase[];
  alreadyThere: number;
  linked: number;
  errors: string[];
};

/** Guarda las compras nuevas del SII. Repetirlo no duplica ni cambia lo asignado. */
export async function importPurchases(
  input: PurchaseInput[],
  options: { actorEmail: string; origin: string; errors: string[] },
): Promise<PurchaseImportResult> {
  const created = await db.createPurchases(input);
  const linked = await linkExistingExpenses(created, options.actorEmail);
  const linkedById = new Map(linked.map((p) => [p.id, p]));
  if (created.length > 0) {
    await recordAudit({
      action: "PURCHASE_IMPORT",
      actorEmail: options.actorEmail,
      target: null,
      detail: `${created.length} compras nuevas${options.origin ? ` desde ${options.origin}` : ""}`,
    });
  }
  return {
    purchases: created.map((p) => serializePurchase(linkedById.get(p.id) ?? p)),
    alreadyThere: input.length - created.length,
    linked: linked.length,
    errors: options.errors,
  };
}
