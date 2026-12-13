import { canTrackExecutionProjectExpenses } from "@/lib/crm/project-expense-metrics";
import { db } from "@/lib/db";
import type { Project } from "@/lib/crm/types";

export const EXPENSE_NOT_ALLOWED_ERROR =
  "Solo se registran gastos en proyectos aprobados o en ejecución con presupuesto aprobado";

/** Gastos y órdenes de compra: proyecto aprobado o en ejecución con presupuesto aceptado. */
export async function canAddProjectExpenses(project: Project): Promise<boolean> {
  if (project.closingOutcome === "APROBADO" && project.closedAt != null) {
    return true;
  }
  const [stages, quotes] = await Promise.all([
    db.listPipelineStages(),
    db.listQuotesByProject(project.id),
  ]);
  return canTrackExecutionProjectExpenses({ project, stages, quotes });
}
