import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import {
  parseDay,
  purchaseOrderBodySchema,
} from "@/lib/crm/purchase-order-input";
import {
  describePurchaseOrder,
  describePurchaseOrderChanges,
  serializePurchaseOrder,
} from "@/lib/crm/purchase-orders";
import { db } from "@/lib/db";

async function loadOrder(projectId: string, orderId: string) {
  const order = await db.getPurchaseOrderById(orderId);
  if (!order || order.projectId !== projectId) return null;
  return order;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; orderId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, orderId } = await context.params;
  const existing = await loadOrder(id, orderId);
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (existing.status !== "PENDIENTE") {
    return NextResponse.json(
      {
        error:
          "La orden ya está registrada como gasto. Elimina ese gasto para volver a editarla.",
      },
      { status: 409 },
    );
  }

  const parsed = purchaseOrderBodySchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Datos inválidos", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const orderDate = parseDay(parsed.data.orderDate);
  if (!orderDate) {
    return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
  }

  const before = { ...existing, lines: existing.lines.map((l) => ({ ...l })) };
  const order = await db.updatePurchaseOrder(orderId, {
    orderDate,
    supplierId: parsed.data.supplierId ?? null,
    supplierName: parsed.data.supplierName,
    supplierRut: parsed.data.supplierRut,
    supplierAddress: parsed.data.supplierAddress,
    supplierDetails: parsed.data.supplierDetails,
    deliveryAddress: parsed.data.deliveryAddress,
    deliveryMode: parsed.data.deliveryMode,
    requestedBy: parsed.data.requestedBy || existing.requestedBy,
    deliveryDate: parseDay(parsed.data.deliveryDate),
    notes: parsed.data.notes,
    lines: parsed.data.lines,
  });
  const changes = describePurchaseOrderChanges(before, order);
  if (changes) {
    const project = await db.getProjectById(id);
    await recordAudit({
      action: "PURCHASE_ORDER_UPDATE",
      actorEmail: session.email,
      target: id,
      detail: `${project?.publicCode ?? "Proyecto"}: ${changes}`,
    });
  }
  return NextResponse.json({ order: serializePurchaseOrder(order) });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; orderId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, orderId } = await context.params;
  const existing = await loadOrder(id, orderId);
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (existing.status !== "PENDIENTE") {
    return NextResponse.json(
      {
        error:
          "La orden ya está registrada como gasto. Elimina ese gasto primero.",
      },
      { status: 409 },
    );
  }

  await db.deletePurchaseOrder(orderId);
  const project = await db.getProjectById(id);
  await recordAudit({
    action: "PURCHASE_ORDER_DELETE",
    actorEmail: session.email,
    target: id,
    detail: `${project?.publicCode ?? "Proyecto"}: ${describePurchaseOrder(existing)}`,
  });
  return NextResponse.json({ ok: true });
}
