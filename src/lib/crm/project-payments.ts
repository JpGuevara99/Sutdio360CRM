import { formatInTimeZone } from "date-fns-tz";
import { PROJECT_PAYMENT_METHOD_LABELS, formatClp } from "@/lib/crm/labels";
import type { ProjectPayment, ProjectPaymentMethod } from "@/lib/crm/types";

const TZ = "America/Santiago";

export const PROJECT_PAYMENT_METHOD_VALUES = [
  "TRANSFERENCIA",
  "EFECTIVO",
  "CHEQUE",
  "TARJETA",
  "OTRO",
] as const satisfies readonly ProjectPaymentMethod[];

export type SerializedPayment = {
  id: string;
  projectId: string;
  amount: number;
  paymentDate: string;
  method: ProjectPaymentMethod;
  description: string;
  createdAt: string;
  updatedAt: string;
};

export function serializePayment(payment: ProjectPayment): SerializedPayment {
  return {
    id: payment.id,
    projectId: payment.projectId,
    amount: payment.amount,
    paymentDate: payment.paymentDate.toISOString(),
    method: payment.method,
    description: payment.description,
    createdAt: payment.createdAt.toISOString(),
    updatedAt: payment.updatedAt.toISOString(),
  };
}

/** "2026-12-19" → mediodía UTC (mismo día en Chile); otro formato → Date. */
export function parsePaymentDate(raw: string): Date | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return new Date(`${raw.trim()}T12:00:00.000Z`);
  }
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function day(date: Date): string {
  return formatInTimeZone(date, TZ, "dd/MM/yyyy");
}

/** "$300.000 · Transferencia · 05/12/2026 · Pie inicial" */
export function describePayment(
  payment: Pick<
    ProjectPayment,
    "amount" | "method" | "paymentDate" | "description"
  >,
): string {
  const parts = [
    formatClp(payment.amount),
    PROJECT_PAYMENT_METHOD_LABELS[payment.method],
    day(payment.paymentDate),
  ];
  if (payment.description.trim()) parts.push(payment.description.trim());
  return parts.join(" · ");
}

/** Qué cambió en un pago, o null si nada cambió. */
export function describePaymentChanges(
  before: ProjectPayment,
  after: ProjectPayment,
): string | null {
  const changes: string[] = [];
  if (before.amount !== after.amount) {
    changes.push(
      `monto ${formatClp(before.amount)} → ${formatClp(after.amount)}`,
    );
  }
  if (before.method !== after.method) {
    changes.push(
      `medio ${PROJECT_PAYMENT_METHOD_LABELS[before.method]} → ${PROJECT_PAYMENT_METHOD_LABELS[after.method]}`,
    );
  }
  if (day(before.paymentDate) !== day(after.paymentDate)) {
    changes.push(
      `fecha ${day(before.paymentDate)} → ${day(after.paymentDate)}`,
    );
  }
  if (before.description.trim() !== after.description.trim()) {
    changes.push(
      `concepto "${before.description.trim() || "—"}" → "${after.description.trim() || "—"}"`,
    );
  }
  if (changes.length === 0) return null;
  return `${describePayment(after)} (${changes.join("; ")})`;
}
