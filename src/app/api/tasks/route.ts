import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth/api-session";
import { taskCreateSchema } from "@/lib/crm/task-input";
import {
  isTaskVisible,
  loadTaskContext,
  loadTaskItems,
  toTaskItem,
} from "@/lib/crm/task-items";
import { auditTask, pushTask } from "@/lib/crm/task-sync";
import { describeTask } from "@/lib/crm/tasks";
import { db } from "@/lib/db";

export async function GET(request: Request) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;
  const params = new URL(request.url).searchParams;
  return NextResponse.json({
    tasks: await loadTaskItems({
      projectId: params.get("projectId"),
      clientId: params.get("clientId"),
    }),
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;

  const parsed = taskCreateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      { status: 400 },
    );
  }
  const input = parsed.data;
  const draft = {
    ...input,
    // Con proyecto, el cliente es el del proyecto.
    clientId: input.projectId ? null : input.clientId,
    completedAt: input.status === "COMPLETADA" ? new Date() : null,
    googleTaskId: null,
    googleTaskListId: null,
    googleHtmlLink: null,
    googleVersion: null,
    googleSync: "PENDING" as const,
  };
  const context = await loadTaskContext();
  const now = new Date();
  if (!isTaskVisible({ ...draft, id: "", createdAt: now, updatedAt: now }, context)) {
    return NextResponse.json(
      { error: "Proyecto o cliente no encontrado" },
      { status: 404 },
    );
  }

  const created = await db.createTask(draft);
  await auditTask(
    "TASK_CREATE",
    auth.session.email,
    created,
    describeTask(created),
    context,
  );
  const task = await pushTask(created, context);
  return NextResponse.json({ task: toTaskItem(task, context) }, { status: 201 });
}
