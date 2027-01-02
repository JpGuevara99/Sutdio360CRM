import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import { formatClp } from "@/lib/crm/labels";
import {
  manualPurchaseFields,
  manualPurchaseSchema,
} from "@/lib/crm/purchase-input";
import { describePurchase, serializePurchase } from "@/lib/crm/purchases";
import { db } from "@/lib/db";

type Context = { params: Promise<{ purchaseId: string }> };

/** Solo se cambian las anotadas a mano y sin asignar: lo del SII no se toca. */
async function editablePurchase(id: string) {
  const purchase = await db.getPurchaseById(id);
  if (!purchase) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (purchase.source !== "MANUAL") {
    return NextResponse.json(
      { error: "Las compras del SII no se editan ni se eliminan" },
      { status: 400 },
    );
  }
  if (purchase.assignment !== "PENDIENTE") {
    return NextResponse.json(
      { error: "Devuélvela primero a Por asignar" },
      { status: 409 },
    );
  }
  return purchase;
}

export async function PATCH(request: Request, context: Context) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { purchaseId } = await context.params;
  const existing = await editablePurchase(purchaseId);
  if (existing instanceof NextResponse) return existing;

  const parsed = manualPurchaseSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      { status: 400 },
    );
  }
  const purchase = await db.updatePurchase(
    purchaseId,
    manualPurchaseFields(parsed.data),
  );
  await recordAudit({
    action: "PURCHASE_UPDATE",
    actorEmail: session.email,
    target: purchaseId,
    detail: `${describePurchase(purchase)} · ${formatClp(purchase.total)}`,
  });
  return NextResponse.json({ purchase: serializePurchase(purchase) });
}

export async function DELETE(request: Request, context: Context) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { purchaseId } = await context.params;
  const existing = await editablePurchase(purchaseId);
  if (existing instanceof NextResponse) return existing;

  await db.deletePurchase(purchaseId);
  await recordAudit({
    action: "PURCHASE_DELETE",
    actorEmail: session.email,
    target: purchaseId,
    detail: `${describePurchase(existing)} · ${formatClp(existing.total)}`,
  });
  return NextResponse.json({ ok: true });
}
