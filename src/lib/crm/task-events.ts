/** Avisos entre la barra general y las vistas de tareas (misma pestaña). */

/** Una tarea se creó, editó o eliminó desde el CRM. */
export const TASKS_CHANGED_EVENT = "crm:tasks-changed";

/**
 * Cancelable: pide abrir una tarea. La página Tareas lo cancela si la abrió
 * ella misma; si nadie lo hace, se navega a `/tareas?tarea=…`.
 */
export const OPEN_TASK_EVENT = "crm:open-task";

export function notifyTasksChanged() {
  window.dispatchEvent(new Event(TASKS_CHANGED_EVENT));
}

/** true si la página actual abrió la tarea. */
export function openTaskHere(taskId: string): boolean {
  return !window.dispatchEvent(
    new CustomEvent<string>(OPEN_TASK_EVENT, {
      detail: taskId,
      cancelable: true,
    }),
  );
}

/** Pide a la vista de tareas abierta que las traiga de Google ahora. */
export const SYNC_TASKS_EVENT = "crm:sync-tasks";

export function requestTasksSync() {
  window.dispatchEvent(new Event(SYNC_TASKS_EVENT));
}
