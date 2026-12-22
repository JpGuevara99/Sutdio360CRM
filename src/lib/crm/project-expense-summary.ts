import {
  canTrackExecutionProjectExpenses,
  serializeExpense,
  type SerializedExpense,
} from "@/lib/crm/project-expense-metrics";
import {
  serializePayment,
  type SerializedPayment,
} from "@/lib/crm/project-payments";
import { resolveQuoteCosts } from "@/lib/crm/quote-costs";
import { buildQuoteTotals, percentsFromQuote } from "@/lib/crm/quote-summary";
import { PROJECT_EXPENSE_CATEGORIES } from "@/lib/crm/labels";
import { db } from "@/lib/db";
import type {
  Project,
  ProjectExpenseCategory,
  Quote,
  QuoteCosts,
} from "@/lib/crm/types";

const ZERO_COSTS: QuoteCosts = { labor: 0, logistics: 0, materials: 0 };

/**
 * Gastos de obra de un proyecto, listos para la ficha y el panel del Kanban.
 * - closed: proyecto aprobado y cerrado; se compara contra el monto de cierre.
 * - execution: en ejecución con cotización aceptada; contra el presupuesto.
 * - null: todavía no admite gastos (se muestran los que ya existan).
 */
export type ProjectExpenseSummary = {
  kind: "closed" | "execution" | null;
  canAdd: boolean;
  /** Monto de cierre o presupuesto aprobado (con IVA si la cotización lo lleva) */
  referenceAmount: number | null;
  totalExpenses: number;
  /** Resultado proyectado: referenceAmount − gastos; null si no hay referencia */
  balance: number | null;
  /** Suma de los pagos que el cliente ya hizo */
  totalPaid: number;
  /** Deuda del cliente: referenceAmount − pagado (negativo = pagó de más) */
  pendingCollection: number | null;
  /** Lo realmente disponible: pagado − gastos */
  cashAvailable: number;
  /** Pagos del cliente, más recientes primero */
  payments: SerializedPayment[];
  byCategory: Array<{
    category: ProjectExpenseCategory;
    amount: number;
    count: number;
  }>;
  /** Más recientes primero */
  expenses: SerializedExpense[];
};

/** La cotización aceptada más reciente del proyecto, si hay. */
export function latestAcceptedQuote(quotes: Quote[]): Quote | null {
  let best: Quote | null = null;
  for (const quote of quotes) {
    if (quote.commercialStatus !== "ACCEPTED") continue;
    if (!best || quote.updatedAt > best.updatedAt) best = quote;
  }
  return best;
}

/** Total (con IVA si corresponde) de cada cotización, sin leer líneas si ya hay costos guardados. */
export async function quoteTotalsById(
  quotes: Quote[],
): Promise<Map<string, number>> {
  const costs = await resolveQuoteCosts(quotes);
  return new Map(
    quotes.map((quote) => [
      quote.id,
      buildQuoteTotals(
        costs.get(quote.id) ?? ZERO_COSTS,
        percentsFromQuote(quote),
      ).totalConIva,
    ]),
  );
}

export async function loadProjectExpenseSummary(
  project: Project,
  options?: { quotes?: Quote[]; quoteTotals?: Map<string, number> },
): Promise<ProjectExpenseSummary> {
  const [expenses, payments, stages, quotes] = await Promise.all([
    db.listProjectExpenses(project.id),
    db.listProjectPayments(project.id),
    db.listPipelineStages(),
    options?.quotes ?? db.listQuotesByProject(project.id),
  ]);

  const isClosedApproved =
    project.closingOutcome === "APROBADO" &&
    project.closedAt != null &&
    !project.deletedAt;
  const isExecution =
    !isClosedApproved &&
    canTrackExecutionProjectExpenses({ project, stages, quotes });

  let referenceAmount: number | null = null;
  if (isClosedApproved) {
    referenceAmount = project.closedAmount ?? null;
  } else if (isExecution) {
    const accepted = latestAcceptedQuote(quotes);
    if (accepted) {
      const totals =
        options?.quoteTotals ?? (await quoteTotalsById([accepted]));
      referenceAmount = totals.get(accepted.id) ?? null;
    }
  }

  const sorted = [...expenses].sort(
    (a, b) =>
      b.expenseDate.getTime() - a.expenseDate.getTime() ||
      b.createdAt.getTime() - a.createdAt.getTime(),
  );
  const totalExpenses = sorted.reduce((sum, item) => sum + item.amount, 0);

  const sortedPayments = [...payments].sort(
    (a, b) =>
      b.paymentDate.getTime() - a.paymentDate.getTime() ||
      b.createdAt.getTime() - a.createdAt.getTime(),
  );
  const totalPaid = sortedPayments.reduce((sum, item) => sum + item.amount, 0);

  const byCategory = PROJECT_EXPENSE_CATEGORIES.map((category) => {
    const items = sorted.filter((item) => item.category === category);
    return {
      category,
      amount: items.reduce((sum, item) => sum + item.amount, 0),
      count: items.length,
    };
  })
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.amount - a.amount);

  return {
    kind: isClosedApproved ? "closed" : isExecution ? "execution" : null,
    canAdd: isClosedApproved || isExecution,
    referenceAmount,
    totalExpenses,
    balance: referenceAmount == null ? null : referenceAmount - totalExpenses,
    totalPaid,
    pendingCollection:
      referenceAmount == null ? null : referenceAmount - totalPaid,
    cashAvailable: totalPaid - totalExpenses,
    payments: sortedPayments.map(serializePayment),
    byCategory,
    expenses: sorted.map(serializeExpense),
  };
}
