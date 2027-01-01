import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth/api-session";
import { recordAudit } from "@/lib/crm/audit";
import { executionUpdateSchema } from "@/lib/crm/work-execution-input";
import {
  pushExecution,
  removeExecutionEvent,
} from "@/lib/crm/work-execution-sync";
import {
  describeExecution,
  describeExecutionChanges,
  parseSchedule,
  serializeExecution,
} from "@/lib/crm/work-executions";
import { db } from "@/lib/db";

type Context = { params: Promise<{ executionId: string }> };

export async function PATCH(request: Request, context: Context) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;
  const { executionId } = await context.params;

  const parsed = executionUpdateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      { status: 400 },
    );
  }
  const { schedule, ...fields } = parsed.data;
  const when = schedule ? parseSchedule(schedule) : {};
  if ("error" in when) {
    return NextResponse.json({ error: when.error }, { status: 400 });
  }

  const before = await db.getWorkExecutionById(executionId);
  const project = before ? await db.getProjectById(before.projectId) : null;
  if (!before || !project || project.deletedAt) {
    return NextResponse.json({ error: "Visita o acción no encontrada" }, { status: 404 });
  }

  let execution = await db.updateWorkExecution(executionId, {
    ...fields,
    ...when,
  });
  const changes = describeExecutionChanges(before, execution);
  if (changes) {
    await recordAudit({
      action: "WORK_EXECUTION_UPDATE",
      actorEmail: auth.session.email,
      target: project.id,
      detail: `${project.publicCode}: ${changes}`,
    });
  }
  // Marcar como realizada una ejecución cuyo evento se borró en Google no lo
  // vuelve a crear; guardar el formulario sí.
  const onlyStatus = Object.keys(parsed.data).every((key) => key === "status");
  const keepRemoved = before.googleSync === "REMOVED" && onlyStatus;
  if (!keepRemoved && (changes || execution.googleSync !== "SYNCED")) {
    execution = await pushExecution(execution, project);
  }
  return NextResponse.json({ execution: serializeExecution(execution) });
}

export async function DELETE(request: Request, context: Context) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;
  const { executionId } = await context.params;

  const existing = await db.getWorkExecutionById(executionId);
  if (!existing) {
    return NextResponse.json({ error: "Visita o acción no encontrada" }, { status: 404 });
  }
  try {
    // Primero Google: si fallara después, quedaría un evento huérfano.
    await removeExecutionEvent(existing);
  } catch (error) {
    console.error("DELETE /api/executions failed in Google", error);
    return NextResponse.json(
      {
        error:
          "No se pudo borrar el evento en Google Calendar, así que sigue guardada en el CRM. Intenta de nuevo.",
      },
      { status: 502 },
    );
  }
  await db.deleteWorkExecution(executionId);
  const project = await db.getProjectById(existing.projectId);
  await recordAudit({
    action: "WORK_EXECUTION_DELETE",
    actorEmail: auth.session.email,
    target: existing.projectId,
    detail: `${project?.publicCode ?? "Proyecto"}: ${describeExecution(existing)}`,
  });
  return NextResponse.json({ ok: true });
}
