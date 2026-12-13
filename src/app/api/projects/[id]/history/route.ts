import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth/api-session";
import { PROJECT_HISTORY_LABELS } from "@/lib/crm/project-history";
import { db } from "@/lib/db";

/** Historial de cambios del proyecto (solo lectura). */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const logs = await db.listAuditLogsByTarget(id);
  const entries = logs
    .filter((log) => PROJECT_HISTORY_LABELS[log.action])
    .map((log) => ({
      id: log.id,
      action: log.action,
      label: PROJECT_HISTORY_LABELS[log.action] ?? log.action,
      detail: log.detail,
      actorEmail: log.actorEmail,
      createdAt: log.createdAt.toISOString(),
    }));
  return NextResponse.json({ entries });
}
