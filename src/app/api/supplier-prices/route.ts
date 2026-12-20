import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import { formatClp } from "@/lib/crm/labels";
import {
  serializeSupplierPrice,
  supplierPriceCreateSchema,
} from "@/lib/crm/supplier-prices";
import { db } from "@/lib/db";

export async function GET(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(request.url);
  const supplierId = url.searchParams.get("supplierId");
  const prices = await db.listSupplierPrices();
  return NextResponse.json({
    prices: prices
      .filter((p) => !supplierId || p.supplierId === supplierId)
      .map(serializeSupplierPrice),
  });
}

export async function POST(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = supplierPriceCreateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      { status: 400 },
    );
  }
  const input = parsed.data;
  const [supplier, materials, prices] = await Promise.all([
    db.getSupplierById(input.supplierId),
    db.listMaterials(),
    db.listSupplierPrices(),
  ]);
  if (!supplier) {
    return NextResponse.json({ error: "Proveedor no encontrado" }, { status: 404 });
  }
  const material = materials.find((m) => m.id === input.materialId);
  if (!material) {
    return NextResponse.json(
      { error: "Ese material no está en la lista de materiales" },
      { status: 400 },
    );
  }
  if (
    prices.some(
      (p) => p.supplierId === input.supplierId && p.materialId === input.materialId,
    )
  ) {
    return NextResponse.json(
      { error: "Este proveedor ya tiene un precio para ese material. Edítalo con el lápiz." },
      { status: 409 },
    );
  }
  const price = await db.createSupplierPrice(input);
  await recordAudit({
    action: "SUPPLIER_PRICE_CREATE",
    actorEmail: session.email,
    target: supplier.id,
    detail: `${supplier.name}: ${material.name} a ${formatClp(price.price)}`,
  });
  return NextResponse.json(
    { price: serializeSupplierPrice(price) },
    { status: 201 },
  );
}
