import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import { formatClp } from "@/lib/crm/labels";
import {
  serializeSupplierPrice,
  supplierPriceUpdateSchema,
} from "@/lib/crm/supplier-prices";
import { db } from "@/lib/db";

async function describe(supplierId: string, materialId: string) {
  const [supplier, materials] = await Promise.all([
    db.getSupplierById(supplierId),
    db.listMaterials(),
  ]);
  const material = materials.find((m) => m.id === materialId);
  return `${supplier?.name ?? "Proveedor"}: ${material?.name ?? "material eliminado"}`;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ priceId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { priceId } = await context.params;
  const existing = await db.getSupplierPriceById(priceId);
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const parsed = supplierPriceUpdateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      { status: 400 },
    );
  }
  const price = await db.updateSupplierPrice(priceId, parsed.data);
  await recordAudit({
    action: "SUPPLIER_PRICE_UPDATE",
    actorEmail: session.email,
    target: existing.supplierId,
    detail: `${await describe(existing.supplierId, existing.materialId)} ${formatClp(existing.price)} → ${formatClp(price.price)}`,
  });
  return NextResponse.json({ price: serializeSupplierPrice(price) });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ priceId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { priceId } = await context.params;
  const existing = await db.getSupplierPriceById(priceId);
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  await db.deleteSupplierPrice(priceId);
  await recordAudit({
    action: "SUPPLIER_PRICE_DELETE",
    actorEmail: session.email,
    target: existing.supplierId,
    detail: `${await describe(existing.supplierId, existing.materialId)} (${formatClp(existing.price)})`,
  });
  return NextResponse.json({ ok: true });
}
