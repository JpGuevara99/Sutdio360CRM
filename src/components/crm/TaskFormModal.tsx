"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ClientPicker, type ClientOption } from "@/components/crm/ClientPicker";
import { TrashIcon } from "@/components/crm/LineIcons";
import {
  ProjectPicker,
  type OptimizerProjectOption,
} from "@/components/crm/ProjectPicker";
import { errorText, requestTask, TaskLinkLabel } from "@/components/crm/task-ui";
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
  type TaskItem,
} from "@/lib/crm/tasks";
import type { TaskPriority, TaskStatus } from "@/lib/crm/types";

const INPUT =
  "w-full min-w-0 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-primary";

type LinkKind = "general" | "project" | "client";
const LINK_LABELS: Record<LinkKind, string> = {
  general: "General",
  project: "Proyecto",
  client: "Cliente",
};

/** Crear o editar una tarea. Se monta al abrir y se desmonta al cerrar. */
export function TaskFormModal({
  task,
  initialDay = "",
  projects,
  clients,
  fixedProjectId,
  fixedClientId,
  responsibles = [],
  onSaved,
  onDeleted,
  onClose,
}: {
  /** null = nueva */
  task: TaskItem | null;
  /** yyyy-MM-dd */
  initialDay?: string;
  /** Sin proyectos ni clientes no se ofrece cambiar el enlace (fichas). */
  projects?: OptimizerProjectOption[];
  clients?: ClientOption[];
  fixedProjectId?: string;
  fixedClientId?: string;
  responsibles?: string[];
  onSaved: (task: TaskItem) => void;
  onDeleted: (id: string) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(task?.title ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [dueDate, setDueDate] = useState(task?.dueDate ?? initialDay);
  const [status, setStatus] = useState<TaskStatus>(
    task?.status ?? "POR_REALIZAR",
  );
  const [priority, setPriority] = useState<TaskPriority>(
    task?.priority ?? "MEDIA",
  );
  const [responsible, setResponsible] = useState(task?.responsible ?? "");
  const [linkKind, setLinkKind] = useState<LinkKind>(
    task?.link?.kind ?? "general",
  );
  const [projectId, setProjectId] = useState<string | null>(
    task?.link?.kind === "project" ? task.link.id : (fixedProjectId ?? null),
  );
  const [clientId, setClientId] = useState<string | null>(
    task?.link?.kind === "client" ? task.link.id : (fixedClientId ?? null),
  );
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canRelink = Boolean(projects && clients);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      // Los buscadores de proyecto y cliente se cierran solos con Escape.
      if ((event.target as HTMLElement | null)?.closest?.('[role="dialog"] [role="dialog"]')) return;
      // En captura: así no se cierra también el panel lateral del proyecto.
      event.stopImmediatePropagation();
      onClose();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  function linkFields() {
    if (canRelink) {
      return {
        projectId: linkKind === "project" ? projectId : null,
        clientId: linkKind === "client" ? clientId : null,
      };
    }
    return task ? {} : { projectId, clientId };
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (canRelink && linkKind === "project" && !projectId) {
      setError("Elige el proyecto");
      return;
    }
    if (canRelink && linkKind === "client" && !clientId) {
      setError("Elige el cliente");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await requestTask(task ? "PATCH" : "POST", task, {
        title,
        notes,
        dueDate: dueDate || null,
        status,
        priority,
        responsible,
        ...linkFields(),
      });
      onSaved(saved!);
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  }

  async function remove() {
    if (!task) return;
    setSaving(true);
    setError(null);
    try {
      await requestTask("DELETE", task);
      onDeleted(task.id);
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  }

  const heading = task ? "Editar tarea" : "Nueva tarea";

  // Portal: dentro del panel lateral (que usa transform) un `fixed` quedaría
  // encerrado en el ancho del panel.
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/35"
        aria-label="Cerrar"
        onClick={onClose}
      />
      <form
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onSubmit={(e) => void submit(e)}
        className="modal-sheet relative z-10 max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-xl border border-border bg-surface shadow-xl sm:rounded-xl"
      >
        <div className="p-5 pb-3">
          <h3 className="text-base font-semibold text-foreground">{heading}</h3>

          <div className="mt-4 space-y-3">
            <label className="block text-sm">
              <span className="mb-1 block text-muted">Tarea</span>
              <input
                required
                autoFocus={!task}
                maxLength={1000}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Qué hay que hacer"
                className={INPUT}
              />
            </label>

            {canRelink ? (
              <div className="space-y-2 text-sm">
                <span id="task-link" className="block text-muted">
                  Enlazar con
                </span>
                <div
                  role="radiogroup"
                  aria-labelledby="task-link"
                  className="flex w-fit rounded-full border border-border p-0.5"
                >
                  {(["general", "project", "client"] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      role="radio"
                      aria-checked={linkKind === kind}
                      onClick={() => setLinkKind(kind)}
                      className={`rounded-full px-4 py-1.5 text-sm font-medium ${
                        linkKind === kind
                          ? "bg-primary-soft text-primary-text"
                          : "text-muted hover:text-foreground"
                      }`}
                    >
                      {LINK_LABELS[kind]}
                    </button>
                  ))}
                </div>
                {linkKind === "project" ? (
                  <ProjectPicker
                    projects={projects!}
                    value={projectId}
                    onChange={setProjectId}
                    labelledBy="task-link"
                    required
                  />
                ) : linkKind === "client" ? (
                  <ClientPicker
                    clients={clients!}
                    value={clientId}
                    onChange={setClientId}
                    labelledBy="task-link"
                  />
                ) : null}
              </div>
            ) : task?.link ? (
              <p className="text-sm">
                <TaskLinkLabel task={task} />
              </p>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1 block text-muted">Vence</span>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className={INPUT}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-muted">Prioridad</span>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className={INPUT}
                >
                  {TASK_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {TASK_PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-muted">Responsable</span>
                <input
                  maxLength={160}
                  value={responsible}
                  onChange={(e) => setResponsible(e.target.value)}
                  list="task-responsibles"
                  className={INPUT}
                />
                <datalist id="task-responsibles">
                  {responsibles.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-muted">Estado</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TaskStatus)}
                  className={INPUT}
                >
                  {TASK_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {TASK_STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-sm">
              <span className="mb-1 block text-muted">Notas</span>
              <textarea
                rows={4}
                maxLength={7500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={INPUT}
              />
            </label>

            {task ? <GoogleStatus task={task} /> : null}
          </div>
        </div>

        <div className="sticky bottom-0 border-t border-border bg-surface px-5 py-3">
          {error ? (
            <p role="alert" className="mb-2 text-sm text-danger">
              {error}
            </p>
          ) : null}
          {confirmingDelete ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <p className="mr-auto text-sm text-muted-strong">
                ¿Eliminarla también de Google Tasks?
              </p>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="rounded-full border border-border px-4 py-2 text-sm text-muted-strong hover:bg-hover"
              >
                No
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void remove()}
                className="rounded-full bg-danger-solid px-4 py-2 text-sm font-medium text-white hover:bg-danger-solid-hover disabled:opacity-60"
              >
                {saving ? "Eliminando…" : "Sí, eliminar"}
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-end gap-2">
              {task ? (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  aria-label="Eliminar"
                  title="Eliminar"
                  className="mr-auto inline-flex h-9 w-9 items-center justify-center rounded-lg text-danger hover:bg-danger-soft"
                >
                  <TrashIcon size={17} />
                </button>
              ) : null}
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-border px-4 py-2 text-sm text-muted-strong hover:bg-hover"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
              >
                {saving ? "Guardando…" : "Guardar"}
              </button>
            </div>
          )}
        </div>
      </form>
    </div>,
    document.body,
  );
}

function GoogleStatus({ task }: { task: TaskItem }) {
  if (task.googleSync === "SYNCED") {
    return task.googleHtmlLink ? (
      <a
        href={task.googleHtmlLink}
        target="_blank"
        rel="noreferrer"
        className="inline-block text-xs text-primary-text hover:underline"
      >
        Abrir en Google Tasks
      </a>
    ) : null;
  }
  return (
    <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
      {task.googleSync === "PENDING"
        ? "Aún no está en Google Tasks. Se envía sola al abrir Tareas."
        : task.status === "COMPLETADA"
          ? "Ya no está en Google Tasks. Queda guardada aquí."
          : "Ya no está en Google Tasks. Si guardas, se crea de nuevo."}
    </p>
  );
}
