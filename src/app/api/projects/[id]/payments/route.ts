import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import {
  PROJECT_PAYMENT_METHOD_VALUES,
  describePayment,
  parsePaymentDate,
  serializePayment,
} from "@/lib/crm/project-payments";
import { canAddProjectExpenses } from "@/lib/crm/project-expense-eligibility";
import { db } from "@/lib/db";

const PAYMENT_NOT_ALLOWED_ERROR =
  "Solo se registran pagos en proyectos aprobados o en ejecución con presupuesto aprobado";

const createSchema = z.object({
  amount: z.number().finite().positive(),
  paymentDate: z.string().min(1),
  method: z.enum(PROJECT_PAYMENT_METHOD_VALUES),
  description: z.string().trim().max(300).optional().default(""),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const payments = await db.listProjectPayments(id);
  return NextResponse.json({ payments: payments.map(serializePayment) });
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
      { error: PAYMENT_NOT_ALLOWED_ERROR },
      { status: 400 },
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = createSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Datos inválidos", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const paymentDate = parsePaymentDate(parsed.data.paymentDate);
  if (!paymentDate) {
    return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
  }

  const payment = await db.createProjectPayment({
    projectId: id,
    amount: parsed.data.amount,
    paymentDate,
    method: parsed.data.method,
    description: parsed.data.description,
  });
  await recordAudit({
    action: "PROJECT_PAYMENT_CREATE",
    actorEmail: session.email,
    target: id,
    detail: `${project.publicCode}: ${describePayment(payment)}`,
  });
  return NextResponse.json(
    { payment: serializePayment(payment) },
    { status: 201 },
  );
}
