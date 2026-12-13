import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import {
  EXPENSE_NOT_ALLOWED_ERROR,
  canAddProjectExpenses,
} from "@/lib/crm/project-expense-eligibility";
import { latestAcceptedQuote } from "@/lib/crm/project-expense-summary";
import {
  parseDay,
  purchaseOrderBodySchema,
} from "@/lib/crm/purchase-order-input";
import {
  describePurchaseOrder,
  serializePurchaseOrder,
} from "@/lib/crm/purchase-orders";
import { clientFullName } from "@/lib/crm/labels";
import {
  isLaborCategory,
  isLogisticsCategory,
} from "@/lib/crm/quote-summary";
import { db } from "@/lib/db";
import type { PurchaseOrderLine } from "@/lib/crm/types";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const project = await db.getProjectById(id);
  if (!project) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const [orders, quotes, canAdd] = await Promise.all([
    db.listPurchaseOrdersByProject(id),
    db.listQuotesByProject(id),
    canAddProjectExpenses(project),
  ]);

  // Materiales de la cotización con la que se cerró (o la aceptada) para
  // armar la orden con un clic.
  const sourceQuoteMeta =
    (project.closedQuoteId
      ? quotes.find((q) => q.id === project.closedQuoteId)
      : null) ?? latestAcceptedQuote(quotes);
  let sourceQuote: {
    id: string;
    label: string;
    lines: PurchaseOrderLine[];
  } | null = null;
  if (sourceQuoteMeta) {
    const full = await db.getQuoteById(sourceQuoteMeta.id);
    if (full) {
      sourceQuote = {
        id: full.id,
        label: full.quoteCode ? `Cotización #${full.quoteCode}` : full.title,
        lines: full.lines
          // Solo materiales: fuera mano de obra, logística y días.
          .filter(
            (line) =>
              line.unit !== "D" &&
              line.quantity > 0 &&
              !isLaborCategory(line.categoryName) &&
              !isLogisticsCategory(line.categoryName),
          )
          .map((line) => ({
            materialId: line.materialId,
            name: line.name,
            categoryName: line.categoryName,
            unit: line.unit,
            quantity: line.quantity,
          })),
      };
    }
  }

  const client = project.client;
  return NextResponse.json({
    orders: orders.map(serializePurchaseOrder),
    canAdd,
    sourceQuote,
    defaults: {
      deliveryAddress: [clientFullName(client), client.address ?? ""]
        .filter((part) => part.trim())
        .join("\n"),
      requestedBy: session.displayName?.trim() || session.email,
    },
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const project = await db.getProjectById(id);
  if (!project) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (!(await canAddProjectExpenses(project))) {
    return NextResponse.json(
      { error: EXPENSE_NOT_ALLOWED_ERROR },
      { status: 400 },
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

  const order = await db.createPurchaseOrder({
    projectId: id,
    orderDate,
    supplierId: parsed.data.supplierId ?? null,
    supplierName: parsed.data.supplierName,
    supplierRut: parsed.data.supplierRut,
    supplierAddress: parsed.data.supplierAddress,
    supplierDetails: parsed.data.supplierDetails,
    deliveryAddress: parsed.data.deliveryAddress,
    requestedBy:
      parsed.data.requestedBy ||
      session.displayName?.trim() ||
      session.email,
    deliveryDate: parseDay(parsed.data.deliveryDate),
    notes: parsed.data.notes,
    lines: parsed.data.lines,
  });
  await recordAudit({
    action: "PURCHASE_ORDER_CREATE",
    actorEmail: session.email,
    target: id,
    detail: `${project.publicCode}: ${describePurchaseOrder(order)}`,
  });
  return NextResponse.json(
    { order: serializePurchaseOrder(order) },
    { status: 201 },
  );
}
