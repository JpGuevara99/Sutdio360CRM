import { formatInTimeZone } from "date-fns-tz";
import { PROJECT_EXPENSE_CATEGORY_LABELS, formatClp } from "@/lib/crm/labels";
import type { ProjectExpense } from "@/lib/crm/types";

const TZ = "America/Santiago";

function day(date: Date): string {
  return formatInTimeZone(date, TZ, "dd/MM/yyyy");
}

/** "Materiales · $120.000 · 05/12/2026 · Cerámica baño" */
export function describeExpense(
  expense: Pick<
    ProjectExpense,
    "amount" | "category" | "expenseDate" | "description"
  > & { invoiceNumber?: string },
): string {
  const parts = [
    PROJECT_EXPENSE_CATEGORY_LABELS[expense.category],
    formatClp(expense.amount),
    day(expense.expenseDate),
  ];
  if (expense.invoiceNumber?.trim()) {
    parts.push(`Factura ${expense.invoiceNumber.trim()}`);
  }
  if (expense.description.trim()) parts.push(expense.description.trim());
  return parts.join(" · ");
}

/** Qué cambió en un gasto, o null si nada cambió. */
export function describeExpenseChanges(
  before: ProjectExpense,
  after: ProjectExpense,
): string | null {
  const changes: string[] = [];
  if (before.amount !== after.amount) {
    changes.push(
      `monto ${formatClp(before.amount)} → ${formatClp(after.amount)}`,
    );
  }
  if (before.category !== after.category) {
    changes.push(
      `tipo ${PROJECT_EXPENSE_CATEGORY_LABELS[before.category]} → ${PROJECT_EXPENSE_CATEGORY_LABELS[after.category]}`,
    );
  }
  if (day(before.expenseDate) !== day(after.expenseDate)) {
    changes.push(
      `fecha ${day(before.expenseDate)} → ${day(after.expenseDate)}`,
    );
  }
  if ((before.invoiceNumber ?? "").trim() !== (after.invoiceNumber ?? "").trim()) {
    changes.push(
      `factura "${before.invoiceNumber?.trim() || "—"}" → "${after.invoiceNumber?.trim() || "—"}"`,
    );
  }
  if (before.description.trim() !== after.description.trim()) {
    changes.push(
      `descripción "${before.description.trim() || "—"}" → "${after.description.trim() || "—"}"`,
    );
  }
  if (changes.length === 0) return null;
  return `${describeExpense(after)} (${changes.join("; ")})`;
}
