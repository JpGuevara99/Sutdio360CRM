import type { tasks_v1 } from "googleapis";
import type { CrmTask } from "@/lib/crm/types";
import { getAuthorizedTasksClient, resolveTasksListId } from "@/lib/google/tasks";

/**
 * Tareas del CRM en Google Tasks. Google solo conoce nombre, notas, fecha y si
 * está completada; lo demás (prioridad, responsable, enlace) vive en el CRM.
 */

/** Separa las notas de la persona del enlace que agrega el CRM. */
const FOOTER_MARK = "— 360 Studio CRM —";
const FOOTER =
  /\s*— 360 Studio CRM —(?:\n(?:Proyecto|Cliente): [^\n]*)?(?:\nhttps?:\/\/\S+)?/;
const FOOTER_TASK_ID = /\/tareas\?tarea=([A-Za-z0-9_-]+)/;

type GoogleTask = tasks_v1.Schema$Task;

export type TaskFooter = {
  /** "Proyecto: Terraza (P12)"; null en una tarea general */
  linkLine: string | null;
  url: string;
};

function isGone(error: unknown): boolean {
  const e = error as { code?: number | string; response?: { status?: number } };
  const status = e?.response?.status ?? Number(e?.code);
  return status === 404 || status === 410;
}

function toBody(task: CrmTask, footer: TaskFooter): GoogleTask {
  const done = task.status === "COMPLETADA";
  return {
    title: task.title,
    notes: [
      ...(task.notes ? [task.notes, ""] : []),
      FOOTER_MARK,
      ...(footer.linkLine ? [footer.linkLine] : []),
      footer.url,
    ].join("\n"),
    due: task.dueDate ? `${task.dueDate}T00:00:00.000Z` : null,
    status: done ? "completed" : "needsAction",
    // Al reabrir hay que borrar la fecha en que se completó.
    ...(done ? {} : { completed: null }),
  };
}

/** Lo que Google sabe de una tarea. `title` vacío = sin nombre en Google. */
export function readGoogleTask(google: GoogleTask) {
  return {
    title: google.title?.trim() ?? "",
    notes: (google.notes ?? "").replace(FOOTER, "").trim(),
    dueDate: google.due?.slice(0, 10) ?? null,
    completed: google.status === "completed",
  };
}

/** Id de la tarea del CRM escrita en las notas, si la creó el CRM. */
export function crmTaskIdOf(google: GoogleTask): string | null {
  const footer = google.notes?.match(FOOTER)?.[0];
  return footer?.match(FOOTER_TASK_ID)?.[1] ?? null;
}

/** Crea o actualiza. Si en Google ya no existe, la crea de nuevo. */
export async function saveGoogleTask(
  task: CrmTask,
  footer: TaskFooter,
): Promise<{ listId: string; task: GoogleTask }> {
  const client = await getAuthorizedTasksClient();
  const requestBody = toBody(task, footer);
  if (task.googleTaskId && task.googleTaskListId) {
    try {
      const res = await client.tasks.patch({
        tasklist: task.googleTaskListId,
        task: task.googleTaskId,
        requestBody,
      });
      // Google puede aceptar cambios en una tarea ya borrada, sin revivirla.
      if (!res.data.deleted) {
        return { listId: task.googleTaskListId, task: res.data };
      }
    } catch (error) {
      if (!isGone(error)) throw error;
    }
  }
  const listId = await resolveTasksListId();
  const res = await client.tasks.insert({ tasklist: listId, requestBody });
  if (!res.data.id) throw new Error("Google Tasks no devolvió un id de tarea");
  return { listId, task: res.data };
}

export async function removeGoogleTask(
  taskId: string,
  listId: string,
): Promise<void> {
  const client = await getAuthorizedTasksClient();
  try {
    await client.tasks.delete({ tasklist: listId, task: taskId });
  } catch (error) {
    if (!isGone(error)) throw error;
  }
}

/** null si Google no la encuentra. Una borrada puede venir con `deleted`. */
export async function getGoogleTask(
  taskId: string,
  listId: string,
): Promise<GoogleTask | null> {
  const client = await getAuthorizedTasksClient();
  try {
    return (await client.tasks.get({ tasklist: listId, task: taskId })).data;
  } catch (error) {
    if (isGone(error)) return null;
    throw error;
  }
}

/** Tareas sin completar de la lista que usa el CRM. */
export async function listOpenGoogleTasks(): Promise<{
  listId: string;
  tasks: GoogleTask[];
}> {
  const client = await getAuthorizedTasksClient();
  const listId = await resolveTasksListId();
  const tasks: GoogleTask[] = [];
  let pageToken: string | undefined;
  do {
    const { data }: { data: tasks_v1.Schema$Tasks } = await client.tasks.list({
      tasklist: listId,
      maxResults: 100,
      showCompleted: false,
      pageToken,
    });
    tasks.push(...(data.items ?? []));
    pageToken = data.nextPageToken ?? undefined;
  } while (pageToken);
  return { listId, tasks };
}
