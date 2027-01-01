import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth/api-session";
import { taskUpdateSchema } from "@/lib/crm/task-input";
import {
  isTaskVisible,
  loadTaskContext,
  taskLink,
  toTaskItem,
} from "@/lib/crm/task-items";
import {
  auditTask,
  pushTask,
  removeTaskFromGoogle,
} from "@/lib/crm/task-sync";
import { describeTask, describeTaskChanges } from "@/lib/crm/tasks";
import { db } from "@/lib/db";

type Context = { params: Promise<{ taskId: string }> };

const notFound = () =>
  NextResponse.json({ error: "Tarea no encontrada" }, { status: 404 });

export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;
  const { taskId } = await params;

  const parsed = taskUpdateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      { status: 400 },
    );
  }

  const [before, context] = await Promise.all([
    db.getTaskById(taskId),
    loadTaskContext(),
  ]);
  if (!before || !isTaskVisible(before, context)) return notFound();

  const changes = { ...parsed.data };
  if (changes.projectId) changes.clientId = null;
  else if (changes.clientId) changes.projectId = null;
  if (!isTaskVisible({ ...before, ...changes }, context)) {
    return NextResponse.json(
      { error: "Proyecto o cliente no encontrado" },
      { status: 404 },
    );
  }

  const status = changes.status ?? before.status;
  let task = await db.updateTask(taskId, {
    ...changes,
    completedAt:
      status === "COMPLETADA" ? (before.completedAt ?? new Date()) : null,
  });

  const email = auth.session.email;
  const moved =
    before.projectId !== task.projectId || before.clientId !== task.clientId;
  const detail = describeTaskChanges(before, task);
  if (moved) {
    // Queda en el historial de los dos: de dónde salió y a dónde llegó.
    const from = taskLink(before, context)?.name ?? "tareas generales";
    const to = taskLink(task, context)?.name ?? "tareas generales";
    const text = `${detail ?? task.title}; pasa de "${from}" a "${to}"`;
    await auditTask("TASK_UPDATE", email, before, text, context);
    await auditTask("TASK_UPDATE", email, task, text, context);
  } else if (detail) {
    await auditTask("TASK_UPDATE", email, task, detail, context);
  }

  // Una tarea completada que se borró en Google no se vuelve a crear allá.
  const keepRemoved =
    before.googleSync === "REMOVED" && task.status === "COMPLETADA";
  if (!keepRemoved && (moved || detail || task.googleSync !== "SYNCED")) {
    task = await pushTask(task, context);
  }
  return NextResponse.json({ task: toTaskItem(task, context) });
}

export async function DELETE(request: Request, { params }: Context) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;
  const { taskId } = await params;

  const task = await db.getTaskById(taskId);
  if (!task) return notFound();
  try {
    // Primero Google: si fallara después, volvería a entrar como tarea nueva.
    await removeTaskFromGoogle(task);
  } catch (error) {
    console.error("DELETE /api/tasks failed in Google", error);
    return NextResponse.json(
      {
        error:
          "No se pudo borrar en Google Tasks, así que sigue guardada en el CRM. Intenta de nuevo.",
      },
      { status: 502 },
    );
  }
  await db.deleteTask(taskId);
  await auditTask(
    "TASK_DELETE",
    auth.session.email,
    task,
    describeTask(task),
    await loadTaskContext(),
  );
  return NextResponse.json({ ok: true });
}
