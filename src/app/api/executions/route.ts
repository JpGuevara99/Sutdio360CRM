import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth/api-session";
import { recordAudit } from "@/lib/crm/audit";
import { executionCreateSchema } from "@/lib/crm/work-execution-input";
import { pushExecution } from "@/lib/crm/work-execution-sync";
import {
  describeExecution,
  parseSchedule,
  serializeExecution,
} from "@/lib/crm/work-executions";
import { db } from "@/lib/db";

export async function GET(request: Request) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;
  const projectId = new URL(request.url).searchParams.get("projectId");
  const executions = await db.listWorkExecutions();
  return NextResponse.json({
    executions: executions
      .filter((e) => !projectId || e.projectId === projectId)
      .map(serializeExecution),
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;

  const parsed = executionCreateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      { status: 400 },
    );
  }
  const { schedule, ...fields } = parsed.data;
  const when = parseSchedule(schedule);
  if ("error" in when) {
    return NextResponse.json({ error: when.error }, { status: 400 });
  }
  const project = await db.getProjectById(fields.projectId);
  if (!project || project.deletedAt) {
    return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
  }

  const created = await db.createWorkExecution({
    ...fields,
    ...when,
    googleEventId: null,
    googleHtmlLink: null,
    googleVersion: null,
    googleSync: "PENDING",
  });
  await recordAudit({
    action: "WORK_EXECUTION_CREATE",
    actorEmail: auth.session.email,
    target: project.id,
    detail: `${project.publicCode}: ${describeExecution(created)}`,
  });
  const execution = await pushExecution(created, project);
  return NextResponse.json(
    { execution: serializeExecution(execution) },
    { status: 201 },
  );
}
