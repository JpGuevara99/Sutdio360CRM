import { db } from "@/lib/db";
import { recordAudit } from "@/lib/crm/audit";
import { formatClp, roundMoney } from "@/lib/crm/labels";
import type { ProjectWithRelations } from "@/lib/crm/types";

export type UpdateClosedAmountInput = {
  projectId: string;
  amount: number;
  /** Por qué se corrige (queda en el historial) */
  reason: string;
  actorEmail: string;
};

/**
 * Corrige el monto confirmado al cerrar un proyecto. Deja constancia en dos
 * lugares: una nota en el historial del proyecto (visible en la ficha) y un
 * registro de auditoría con autor y fecha.
 */
export async function updateClosedAmount(
  input: UpdateClosedAmountInput,
): Promise<ProjectWithRelations> {
  const project = await db.getProjectById(input.projectId);
  if (!project || project.deletedAt) throw new Error("Proyecto no encontrado");
  if (!project.closedAt) {
    throw new Error("El proyecto aún no está cerrado");
  }
  if (!Number.isFinite(input.amount) || input.amount < 0) {
    throw new Error("Monto inválido");
  }

  const reason = input.reason.trim();
  const previous = project.closedAmount;
  const next = roundMoney(input.amount);
  if (previous != null && roundMoney(previous) === next) {
    throw new Error("El monto nuevo es igual al actual");
  }

  await db.updateProject(project.id, { closedAmount: next });

  const before = previous == null ? "sin monto" : formatClp(previous);
  const summary = `${before} → ${formatClp(next)}`;
  const body = [
    `Monto de cierre corregido: ${summary}.`,
    reason ? `Motivo: ${reason}` : null,
    `Por: ${input.actorEmail}`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    await db.createProjectNote({ projectId: project.id, body });
  } catch (error) {
    console.error("updateClosedAmount: note failed", error);
  }

  await recordAudit({
    action: "PROJECT_CLOSED_AMOUNT_UPDATE",
    actorEmail: input.actorEmail,
    target: project.id,
    detail: `${project.publicCode}: ${summary}${reason ? ` · ${reason}` : ""}`,
  });

  const refreshed = await db.getProjectById(project.id);
  if (!refreshed) throw new Error("Proyecto no encontrado tras actualizar");
  return refreshed;
}
