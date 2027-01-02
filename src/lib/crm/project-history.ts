import { recordAudit } from "@/lib/crm/audit";
import type { AuditAction, Client, PipelineStage } from "@/lib/crm/types";

/** Acciones que se muestran en el historial de cambios del proyecto. */
export const PROJECT_HISTORY_LABELS: Partial<Record<AuditAction, string>> = {
  PROJECT_RENAME: "Nombre del proyecto",
  CLIENT_UPDATE: "Datos del cliente",
  PROJECT_CLOSE: "Cierre",
  PROJECT_CLOSED_AMOUNT_UPDATE: "Monto de cierre",
  PROJECT_STAGE_CHANGE: "Cambio de etapa",
  PROJECT_EXPENSE_CREATE: "Gasto agregado",
  PROJECT_EXPENSE_UPDATE: "Gasto editado",
  PROJECT_EXPENSE_DELETE: "Gasto eliminado",
  PROJECT_PAYMENT_CREATE: "Pago del cliente registrado",
  PROJECT_PAYMENT_UPDATE: "Pago del cliente editado",
  PROJECT_PAYMENT_DELETE: "Pago del cliente eliminado",
  PURCHASE_ORDER_CREATE: "Orden de compra creada",
  PURCHASE_ORDER_UPDATE: "Orden de compra editada",
  PURCHASE_ORDER_DELETE: "Orden de compra eliminada",
  PURCHASE_ORDER_REGISTER: "Orden de compra registrada como gasto",
  PROJECT_EXPENSE_ATTACHMENT_ADD: "Comprobante adjuntado",
  PROJECT_EXPENSE_ATTACHMENT_DELETE: "Comprobante quitado",
  ROOF_DRAFT_CREATE: "Medición de techo creada",
  ROOF_DRAFT_UPDATE: "Medición de techo editada",
  ROOF_DRAFT_DELETE: "Medición de techo eliminada",
  ROOF_DRAFT_LINK: "Medición de techo vinculada",
  ROOF_DRAFT_QUOTE: "Medición pasada a cotización",
  QUOTE_IMAGE_ADD: "Imagen agregada a cotización",
  QUOTE_IMAGE_UPDATE: "Imagen de cotización editada",
  QUOTE_IMAGE_DELETE: "Imagen quitada de cotización",
  WORK_EXECUTION_CREATE: "Visita/acción agendada",
  WORK_EXECUTION_UPDATE: "Visita/acción editada",
  WORK_EXECUTION_DELETE: "Visita/acción eliminada",
  TASK_CREATE: "Tarea creada",
  TASK_UPDATE: "Tarea editada",
  TASK_DELETE: "Tarea eliminada",
  PURCHASE_ASSIGN: "Compra asignada",
  PURCHASE_UNASSIGN: "Compra quitada",
  PROJECT_TRASH: "Enviado a la papelera",
  TRASH_RESTORE: "Restaurado de la papelera",
};

function stageName(
  stages: Array<Pick<PipelineStage, "id" | "name">>,
  id: string | null,
): string {
  if (!id) return "sin etapa";
  return stages.find((stage) => stage.id === id)?.name ?? "etapa eliminada";
}

/** Deja en el historial los proyectos que cambiaron de etapa. Nunca lanza. */
export async function recordStageChanges(input: {
  actorEmail: string;
  stages: Array<Pick<PipelineStage, "id" | "name">>;
  changes: Array<{
    projectId: string;
    publicCode: string;
    from: string | null;
    to: string | null;
  }>;
}): Promise<void> {
  await Promise.all(
    input.changes
      .filter((change) => change.from !== change.to)
      .map((change) =>
        recordAudit({
          action: "PROJECT_STAGE_CHANGE",
          actorEmail: input.actorEmail,
          target: change.projectId,
          detail: `${change.publicCode}: ${stageName(input.stages, change.from)} → ${stageName(input.stages, change.to)}`,
        }),
      ),
  );
}

type ClientData = Pick<
  Client,
  "firstName" | "lastName" | "email" | "phone" | "address"
>;

/**
 * Deja los cambios de datos del cliente en el historial de cada uno de sus
 * proyectos, porque la dirección y el contacto son los mismos. Nunca lanza.
 */
export async function recordClientChanges(input: {
  actorEmail: string;
  before: ClientData;
  after: ClientData;
  projects: Array<{ id: string; publicCode: string }>;
}): Promise<void> {
  const fields: Array<[string, (client: ClientData) => string]> = [
    ["Nombre", (c) => `${c.firstName} ${c.lastName}`.trim()],
    ["Email", (c) => c.email ?? ""],
    ["Teléfono", (c) => c.phone ?? ""],
    ["Dirección", (c) => c.address ?? ""],
  ];
  const quoted = (value: string) => (value ? `“${value}”` : "vacío");
  const detail = fields
    .filter(([, read]) => read(input.before) !== read(input.after))
    .map(
      ([label, read]) =>
        `${label}: ${quoted(read(input.before))} → ${quoted(read(input.after))}`,
    )
    .join(" · ");
  if (!detail) return;
  await Promise.all(
    input.projects.map((project) =>
      recordAudit({
        action: "CLIENT_UPDATE",
        actorEmail: input.actorEmail,
        target: project.id,
        detail: `${project.publicCode}: ${detail}`,
      }),
    ),
  );
}
