import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import {
  EXPENSE_NOT_ALLOWED_ERROR,
  canAddProjectExpenses,
} from "@/lib/crm/project-expense-eligibility";
import { serializeExpense } from "@/lib/crm/project-expense-metrics";
import { parseDay } from "@/lib/crm/purchase-order-input";
import {
  describePurchaseOrderRegistration,
  formatPurchaseOrderCode,
  serializePurchaseOrder,
} from "@/lib/crm/purchase-orders";
import { db } from "@/lib/db";

const bodySchema = z.object({
  amount: z.number().finite().positive(),
  expenseDate: z.string().min(1),
  description: z.string().trim().max(400).optional().default(""),
  invoiceNumber: z.string().trim().max(60).optional().default(""),
});

/** Registra el monto real de la orden: crea un gasto de Materiales enlazado. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; orderId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, orderId } = await context.params;
  const [project, order] = await Promise.all([
    db.getProjectById(id),
    db.getPurchaseOrderById(orderId),
  ]);
  if (!project || !order || order.projectId !== id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (order.status !== "PENDIENTE") {
    return NextResponse.json(
      { error: "La orden ya tiene su monto registrado" },
      { status: 409 },
    );
  }
  if (!(await canAddProjectExpenses(project))) {
    return NextResponse.json(
      { error: EXPENSE_NOT_ALLOWED_ERROR },
      { status: 400 },
    );
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Datos inválidos", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const expenseDate = parseDay(parsed.data.expenseDate);
  if (!expenseDate) {
    return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
  }

  const code = formatPurchaseOrderCode(order.number);
  const description = [
    code,
    order.supplierName.trim(),
    parsed.data.description,
  ]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 500);

  const expense = await db.createProjectExpense({
    projectId: id,
    amount: parsed.data.amount,
    description,
    category: "MATERIALES",
    expenseDate,
    invoiceNumber: parsed.data.invoiceNumber,
  });
  const updated = await db.updatePurchaseOrder(orderId, {
    status: "REGISTRADA",
    expenseId: expense.id,
    actualAmount: expense.amount,
    invoiceNumber: expense.invoiceNumber,
    registeredAt: new Date(),
  });
  await recordAudit({
    action: "PURCHASE_ORDER_REGISTER",
    actorEmail: session.email,
    target: id,
    detail: `${project.publicCode}: ${describePurchaseOrderRegistration(updated, expense.amount)}`,
  });
  return NextResponse.json({
    order: serializePurchaseOrder(updated),
    expense: serializeExpense(expense),
  });
}
