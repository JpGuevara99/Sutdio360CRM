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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ supplierId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { supplierId } = await context.params;
  const existing = await db.getSupplierById(supplierId);
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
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
  if (input.rut) {
    const all = await db.listSuppliers();
    if (all.some((s) => s.id !== supplierId && s.rut === input.rut)) {
      return NextResponse.json(
        { error: "Ya existe un proveedor con ese RUT" },
        { status: 409 },
      );
    }
  }
  const supplier = await db.updateSupplier(supplierId, input);
  await recordAudit({
    action: "SUPPLIER_UPDATE",
    actorEmail: session.email,
    target: supplierId,
    detail: describeSupplier(supplier),
  });
  return NextResponse.json({ supplier: serializeSupplier(supplier) });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ supplierId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { supplierId } = await context.params;
  const existing = await db.getSupplierById(supplierId);
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  // Las órdenes ya emitidas guardan una copia de los datos del proveedor.
  await db.deleteSupplier(supplierId);
  await recordAudit({
    action: "SUPPLIER_DELETE",
    actorEmail: session.email,
    target: supplierId,
    detail: describeSupplier(existing),
  });
  return NextResponse.json({ ok: true });
}
