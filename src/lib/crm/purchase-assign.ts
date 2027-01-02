import { recordAudit } from "@/lib/crm/audit";
import { formatClp } from "@/lib/crm/labels";
import {
  canTrackExecutionProjectExpenses,
  isConcretedProject,
  isExecutionStageName,
} from "@/lib/crm/project-expense-metrics";
import { formatPurchaseOrderCode } from "@/lib/crm/purchase-orders";
import {
  GENERAL_EXPENSE_CATEGORY_LABELS,
  UNASSIGNED_PURCHASE,
  describePurchase,
  normalizeFolio,
  purchaseAmount,
  purchaseDocLabel,
} from "@/lib/crm/purchases";
import { db } from "@/lib/db";
import type {
  GeneralExpenseCategory,
  Project,
  ProjectExpense,
  ProjectExpenseCategory,
  ProjectWithRelations,
  Purchase,
  PurchaseOrder,
} from "@/lib/crm/types";

/** Proyectos que admiten gastos: aprobados, o en ejecución con presupuesto aceptado. */
export async function listExpenseProjects(): Promise<ProjectWithRelations[]> {
  const [projects, stages] = await Promise.all([
    db.listProjects(),
    db.listPipelineStages(),
  ]);
  const executionStage = stages.find((s) => isExecutionStageName(s.name));
  const candidates = executionStage
    ? projects.filter((p) => p.stageId === executionStage.id)
    : [];
  const quotes = await db.listQuotesByProjectIds(candidates.map((p) => p.id));
  const inExecution = new Set(
    candidates
      .filter((project) =>
        canTrackExecutionProjectExpenses({ project, stages, quotes }),
      )
      .map((p) => p.id),
  );
  return projects.filter((p) => isConcretedProject(p) || inExecution.has(p.id));
}

function sameFolio(expense: ProjectExpense, purchase: Purchase): boolean {
  const folio = normalizeFolio(purchase.folio);
  return folio !== "" && normalizeFolio(expense.invoiceNumber) === folio;
}

function sameAmount(expense: ProjectExpense, purchase: Purchase): boolean {
  return Math.abs(expense.amount - purchaseAmount(purchase)) <= 1;
}

/**
 * Compras recién importadas que alguien ya había anotado como gasto de un
 * proyecto (mismo N° de factura y mismo monto): se enlazan para no contarlas
 * dos veces. Si hay más de un gasto posible, se deja para decidir a mano.
 */
export async function linkExistingExpenses(
  purchases: Purchase[],
  actorEmail: string,
): Promise<Purchase[]> {
  if (purchases.length === 0) return [];
  const [expenses, all] = await Promise.all([
    db.listAllProjectExpenses(),
    db.listPurchases(),
  ]);
  const taken = new Set(all.flatMap((p) => (p.expenseId ? [p.expenseId] : [])));
  const linked: Purchase[] = [];
  for (const purchase of purchases) {
    const matches = expenses.filter(
      (e) => !taken.has(e.id) && sameFolio(e, purchase) && sameAmount(e, purchase),
    );
    if (matches.length !== 1) continue;
    const expense = matches[0];
    taken.add(expense.id);
    linked.push(await linkExpense(purchase, expense, actorEmail));
  }
  return linked;
}

async function linkExpense(
  purchase: Purchase,
  expense: ProjectExpense,
  actorEmail: string,
): Promise<Purchase> {
  const updated = await db.updatePurchase(purchase.id, {
    ...UNASSIGNED_PURCHASE,
    assignment: "PROYECTO",
    projectId: expense.projectId,
    expenseId: expense.id,
    projectCategory: expense.category,
  });
  await recordAudit({
    action: "PURCHASE_ASSIGN",
    actorEmail,
    target: expense.projectId,
    detail: `${describePurchase(purchase)} · ${formatClp(purchaseAmount(purchase))} (ya estaba anotada como gasto)`,
  });
  return updated;
}

/**
 * Deja la compra por asignar. Borra el gasto si lo creó la asignación; si el
 * gasto ya existía, solo quita el enlace.
 */
export async function unassignPurchase(
  purchase: Purchase,
  actorEmail: string,
): Promise<Purchase> {
  if (purchase.assignment === "PENDIENTE") return purchase;
  const updated = await db.updatePurchase(purchase.id, UNASSIGNED_PURCHASE);
  if (purchase.expenseId && purchase.expenseCreated) {
    await db.deleteProjectExpense(purchase.expenseId);
    const order = await db.findPurchaseOrderByExpenseId(purchase.expenseId);
    if (order) {
      await db.updatePurchaseOrder(order.id, {
        status: "PENDIENTE",
        expenseId: null,
        actualAmount: null,
        registeredAt: null,
      });
    }
  }
  await recordAudit({
    action: "PURCHASE_UNASSIGN",
    actorEmail,
    target: purchase.projectId ?? purchase.id,
    detail: `${describePurchase(purchase)} · ${formatClp(purchaseAmount(purchase))}`,
  });
  return updated;
}

/** Motivo para detenerse y preguntar, o null si se puede asignar. */
export async function projectConflict(
  purchase: Purchase,
  project: Project,
): Promise<string | null> {
  const expenses = await db.listProjectExpenses(project.id);
  const other = expenses.find(
    (e) =>
      e.id !== purchase.expenseId &&
      sameFolio(e, purchase) &&
      !sameAmount(e, purchase),
  );
  return other
    ? `${describePurchase(purchase)}: el proyecto ya tiene un gasto con ese número por ${formatClp(other.amount)}. Si es la misma compra, quedaría contada dos veces.`
    : null;
}

export async function assignPurchaseToProject(
  purchase: Purchase,
  input: {
    project: Project;
    category: ProjectExpenseCategory;
    order?: PurchaseOrder | null;
    actorEmail: string;
  },
): Promise<Purchase> {
  const { project, category, order, actorEmail } = input;
  const current = await unassignPurchase(purchase, actorEmail);

  // Si ya estaba anotada en el proyecto, se enlaza en vez de duplicarla.
  const existing = (await db.listProjectExpenses(project.id)).filter(
    (e) => sameFolio(e, current) && sameAmount(e, current),
  );
  for (const expense of existing) {
    if (!(await db.findPurchaseByExpenseId(expense.id))) {
      return linkExpense(current, expense, actorEmail);
    }
  }

  // El gasto muestra su número como "Factura N°": en las demás va en el texto.
  const isInvoice = purchaseDocLabel(current.docType) === "Factura";
  const code = order ? formatPurchaseOrderCode(order.number) : null;
  const expense = await db.createProjectExpense({
    projectId: project.id,
    amount: purchaseAmount(current),
    description: [
      code,
      isInvoice ? current.supplierName : describePurchase(current),
      current.note,
    ]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 500),
    category,
    expenseDate: current.issueDate,
    invoiceNumber: isInvoice ? current.folio : "",
  });
  const updated = await db.updatePurchase(current.id, {
    ...UNASSIGNED_PURCHASE,
    assignment: "PROYECTO",
    projectId: project.id,
    expenseId: expense.id,
    expenseCreated: true,
    projectCategory: category,
  });
  if (order) {
    await db.updatePurchaseOrder(order.id, {
      status: "REGISTRADA",
      expenseId: expense.id,
      actualAmount: expense.amount,
      invoiceNumber: expense.invoiceNumber,
      registeredAt: new Date(),
    });
  }
  await recordAudit({
    action: "PURCHASE_ASSIGN",
    actorEmail,
    target: project.id,
    detail: `${project.publicCode}: ${describePurchase(current)} · ${formatClp(expense.amount)}${code ? ` · registra ${code}` : ""}`,
  });
  return updated;
}

export async function assignPurchaseToCompany(
  purchase: Purchase,
  input: {
    category: GeneralExpenseCategory | null;
    actorEmail: string;
  },
): Promise<Purchase> {
  const current = await unassignPurchase(purchase, input.actorEmail);
  const updated = await db.updatePurchase(current.id, {
    ...UNASSIGNED_PURCHASE,
    assignment: input.category ? "GENERAL" : "DESCARTADA",
    generalCategory: input.category,
  });
  await recordAudit({
    action: "PURCHASE_ASSIGN",
    actorEmail: input.actorEmail,
    target: current.id,
    detail: `${describePurchase(current)} · ${formatClp(purchaseAmount(current))} → ${
      input.category
        ? `gasto general (${GENERAL_EXPENSE_CATEGORY_LABELS[input.category]})`
        : "descartada"
    }`,
  });
  return updated;
}
