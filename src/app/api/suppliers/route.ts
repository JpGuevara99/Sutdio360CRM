import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import {
  describeSupplier,
  normalizeSupplierInput,
  serializeSupplier,
  supplierSchema,
} from "@/lib/crm/supplier-input";
import { db } from "@/lib/db";

export async function GET(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const suppliers = await db.listSuppliers();
  return NextResponse.json({ suppliers: suppliers.map(serializeSupplier) });
}

export async function POST(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = supplierSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Datos inválidos",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }
  const input = normalizeSupplierInput(parsed.data);
  const existing = await db.listSuppliers();
  if (
    input.rut &&
    existing.some((s) => s.rut && s.rut === input.rut)
  ) {
    return NextResponse.json(
      { error: "Ya existe un proveedor con ese RUT" },
      { status: 409 },
    );
  }
  const supplier = await db.createSupplier(input);
  await recordAudit({
    action: "SUPPLIER_CREATE",
    actorEmail: session.email,
    target: supplier.id,
    detail: describeSupplier(supplier),
  });
  return NextResponse.json(
    { supplier: serializeSupplier(supplier) },
    { status: 201 },
  );
}
