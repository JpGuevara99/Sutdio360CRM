import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import {
  describeExpense,
  describeExpenseChanges,
} from "@/lib/crm/project-expense-audit";
import { serializeExpense } from "@/lib/crm/project-expense-metrics";
import { UNASSIGNED_PURCHASE } from "@/lib/crm/purchases";
import { formatPurchaseOrderCode } from "@/lib/crm/purchase-orders";
import { db } from "@/lib/db";

const updateSchema = z.object({
  amount: z.number().finite().positive().optional(),
  description: z.string().trim().max(500).optional(),
  category: z
    .enum(["MATERIALES", "MANO_OBRA", "TRANSPORTE", "SUBCONTRATOS", "OTROS"])
    .optional(),
  expenseDate: z.string().min(1).optional(),
  invoiceNumber: z.string().trim().max(60).optional(),
});

function parseExpenseDate(raw: string): Date | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return new Date(`${raw.trim()}T12:00:00.000Z`);
  }
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; expenseId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, expenseId } = await context.params;
  const existing = await db.getProjectExpenseById(expenseId);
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
    description?: string;
    category?: typeof existing.category;
    expenseDate?: Date;
    invoiceNumber?: string;
  } = {};
  if (parsed.data.invoiceNumber !== undefined) {
    patch.invoiceNumber = parsed.data.invoiceNumber;
  }
  if (parsed.data.amount !== undefined) patch.amount = parsed.data.amount;
  if (parsed.data.description !== undefined) {
    patch.description = parsed.data.description;
  }
  if (parsed.data.category !== undefined) patch.category = parsed.data.category;
  if (parsed.data.expenseDate !== undefined) {
    const expenseDate = parseExpenseDate(parsed.data.expenseDate);
    if (!expenseDate) {
      return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
    }
    patch.expenseDate = expenseDate;
  }

  // Copia: el repositorio local puede modificar el objeto en su lugar.
  const before = { ...existing, attachments: [...existing.attachments] };
  const expense = await db.updateProjectExpense(expenseId, patch);
  if (
    (patch.amount !== undefined && patch.amount !== before.amount) ||
    (patch.invoiceNumber !== undefined &&
      patch.invoiceNumber !== before.invoiceNumber)
  ) {
    const linkedOrder = await db.findPurchaseOrderByExpenseId(expenseId);
    if (linkedOrder) {
      await db.updatePurchaseOrder(linkedOrder.id, {
        actualAmount: expense.amount,
        invoiceNumber: expense.invoiceNumber,
      });
    }
  }
  if (patch.category !== undefined && patch.category !== before.category) {
    const purchase = await db.findPurchaseByExpenseId(expenseId);
    if (purchase) {
      await db.updatePurchase(purchase.id, { projectCategory: patch.category });
    }
  }
  const changes = describeExpenseChanges(before, expense);
  if (changes) {
    const project = await db.getProjectById(id);
    await recordAudit({
      action: "PROJECT_EXPENSE_UPDATE",
      actorEmail: session.email,
      target: id,
      detail: `${project?.publicCode ?? "Proyecto"}: ${changes}`,
    });
  }
  return NextResponse.json({ expense: serializeExpense(expense) });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; expenseId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, expenseId } = await context.params;
  const existing = await db.getProjectExpenseById(expenseId);
  if (!existing || existing.projectId !== id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await db.deleteProjectExpense(expenseId);
  // Si el gasto venía de una orden de compra, la orden vuelve a quedar pendiente.
  const linkedOrder = await db.findPurchaseOrderByExpenseId(expenseId);
  if (linkedOrder) {
    await db.updatePurchaseOrder(linkedOrder.id, {
      status: "PENDIENTE",
      expenseId: null,
      actualAmount: null,
      registeredAt: null,
    });
  }
  // Si venía de una compra, la compra vuelve a quedar por asignar.
  const linkedPurchase = await db.findPurchaseByExpenseId(expenseId);
  if (linkedPurchase) {
    await db.updatePurchase(linkedPurchase.id, UNASSIGNED_PURCHASE);
  }
  const project = await db.getProjectById(id);
  await recordAudit({
    action: "PROJECT_EXPENSE_DELETE",
    actorEmail: session.email,
    target: id,
    detail: `${project?.publicCode ?? "Proyecto"}: ${describeExpense(existing)}${
      linkedOrder
        ? ` (${formatPurchaseOrderCode(linkedOrder.number)} vuelve a pendiente)`
        : ""
    }${linkedPurchase ? " (la compra vuelve a estar por asignar)" : ""}`,
  });
  return NextResponse.json({ ok: true });
}
