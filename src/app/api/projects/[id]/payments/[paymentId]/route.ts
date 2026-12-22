import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import {
  PROJECT_PAYMENT_METHOD_VALUES,
  describePayment,
  describePaymentChanges,
  parsePaymentDate,
  serializePayment,
} from "@/lib/crm/project-payments";
import { db } from "@/lib/db";
import type { ProjectPaymentMethod } from "@/lib/crm/types";

const updateSchema = z.object({
  amount: z.number().finite().positive().optional(),
  paymentDate: z.string().min(1).optional(),
  method: z.enum(PROJECT_PAYMENT_METHOD_VALUES).optional(),
  description: z.string().trim().max(300).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; paymentId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, paymentId } = await context.params;
  const existing = await db.getProjectPaymentById(paymentId);
  if (!existing || existing.projectId !== id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = updateSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Datos inválidos", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const patch: {
    amount?: number;
    paymentDate?: Date;
    method?: ProjectPaymentMethod;
    description?: string;
  } = {};
  if (parsed.data.amount !== undefined) patch.amount = parsed.data.amount;
  if (parsed.data.method !== undefined) patch.method = parsed.data.method;
  if (parsed.data.description !== undefined) {
    patch.description = parsed.data.description;
  }
  if (parsed.data.paymentDate !== undefined) {
    const paymentDate = parsePaymentDate(parsed.data.paymentDate);
    if (!paymentDate) {
      return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
    }
    patch.paymentDate = paymentDate;
  }

  // Copia: el repositorio local modifica el objeto en su lugar.
  const before = { ...existing };
  const payment = await db.updateProjectPayment(paymentId, patch);
  const changes = describePaymentChanges(before, payment);
  if (changes) {
    const project = await db.getProjectById(id);
    await recordAudit({
      action: "PROJECT_PAYMENT_UPDATE",
      actorEmail: session.email,
      target: id,
      detail: `${project?.publicCode ?? "Proyecto"}: ${changes}`,
    });
  }
  return NextResponse.json({ payment: serializePayment(payment) });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; paymentId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, paymentId } = await context.params;
  const existing = await db.getProjectPaymentById(paymentId);
  if (!existing || existing.projectId !== id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await db.deleteProjectPayment(paymentId);
  const project = await db.getProjectById(id);
  await recordAudit({
    action: "PROJECT_PAYMENT_DELETE",
    actorEmail: session.email,
    target: id,
    detail: `${project?.publicCode ?? "Proyecto"}: ${describePayment(existing)}`,
  });
  return NextResponse.json({ ok: true });
}
