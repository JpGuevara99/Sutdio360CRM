import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import { formatClp } from "@/lib/crm/labels";
import {
  manualPurchaseFields,
  manualPurchaseSchema,
} from "@/lib/crm/purchase-input";
import {
  UNASSIGNED_PURCHASE,
  describePurchase,
  purchaseDocumentId,
  serializePurchase,
} from "@/lib/crm/purchases";
import { createId } from "@/lib/db/serialize";
import { db } from "@/lib/db";

/** Compras por asignar, para elegirlas desde un proyecto. */
export async function GET(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const purchases = await db.listPurchases();
  return NextResponse.json({
    purchases: purchases
      .filter((p) => p.assignment === "PENDIENTE")
      .map(serializePurchase),
  });
}

/** Anota a mano una compra que no viene en el archivo del SII. */
export async function POST(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = manualPurchaseSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      { status: 400 },
    );
  }
  const fields = manualPurchaseFields(parsed.data);
  const [purchase] = await db.createPurchases([
    {
      ...UNASSIGNED_PURCHASE,
      ...fields,
      id: purchaseDocumentId(fields) ?? createId("pur"),
      source: "MANUAL",
      exemptAmount: 0,
      netAmount: 0,
      vatAmount: 0,
    },
  ]);
  if (!purchase) {
    return NextResponse.json(
      { error: "Ya existe una compra de ese proveedor con el mismo número" },
      { status: 409 },
    );
  }
  await recordAudit({
    action: "PURCHASE_CREATE",
    actorEmail: session.email,
    target: purchase.id,
    detail: `${describePurchase(purchase)} · ${formatClp(purchase.total)}`,
  });
  return NextResponse.json(
    { purchase: serializePurchase(purchase) },
    { status: 201 },
  );
}
