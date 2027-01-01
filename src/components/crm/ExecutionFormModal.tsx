"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { notifyProjectHistoryChanged } from "@/components/crm/ProjectHistoryPanel";
import {
  ProjectPicker,
  type OptimizerProjectOption,
} from "@/components/crm/ProjectPicker";
import { TrashIcon } from "@/components/crm/LineIcons";
import type { WorkExecutionStatus, WorkExecutionType } from "@/lib/crm/types";
import {
  addDaysToDay,
  EXECUTION_TYPE_LABELS,
  scheduleOf,
  type ExecutionSchedule,
  type SerializedExecution,
} from "@/lib/crm/work-executions";

const INPUT =
  "w-full min-w-0 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-primary";

const TITLE_SUGGESTIONS: Record<WorkExecutionType, string[]> = {
  VISITA: ["Visita técnica", "Medición", "Reunión con el cliente", "Revisión de obra"],
  ACCION: [
    "Instalación",
    "Fabricación",
    "Despacho de materiales",
    "Terminaciones",
    "Entrega de obra",
  ],
};

/** Crear o editar una visita o acción. Se monta al abrir y se desmonta al cerrar. */
export function ExecutionFormModal({
  execution,
  projectId: fixedProjectId,
  projectAddress,
  projects,
  initialDay,
  onSaved,
  onDeleted,
  onClose,
}: {
  /** null = nueva */
  execution: SerializedExecution | null;
  /** Proyecto fijo (ficha y panel lateral). En el calendario se elige. */
  projectId?: string;
  projectAddress?: string | null;
  projects?: OptimizerProjectOption[];
  initialDay: string;
  onSaved: (execution: SerializedExecution) => void;
  onDeleted: (id: string) => void;
  onClose: () => void;
}) {
  const [projectId, setProjectId] = useState<string | null>(
    execution?.projectId ?? fixedProjectId ?? null,
  );
  const [type, setType] = useState<WorkExecutionType>(
    execution?.type ?? "VISITA",
  );
  const [title, setTitle] = useState(execution?.title ?? "");
  const [schedule, setSchedule] = useState<ExecutionSchedule>(
    execution
      ? scheduleOf(execution)
      : {
          allDay: false,
          startDate: initialDay,
          startTime: "09:00",
          endDate: initialDay,
          endTime: "10:00",
        },
  );
  const [status, setStatus] = useState<WorkExecutionStatus>(
    execution?.status ?? "PENDIENTE",
  );
  const [responsible, setResponsible] = useState(execution?.responsible ?? "");
  const [address, setAddress] = useState(
    execution?.address ?? projectAddress ?? "",
  );
  const [notes, setNotes] = useState(execution?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      // El buscador de proyectos se cierra solo con Escape.
      if ((event.target as HTMLElement | null)?.closest?.('[role="dialog"] [role="dialog"]')) return;
      // En captura: así no se cierra también el panel lateral del proyecto.
      event.stopImmediatePropagation();
      onClose();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  function chooseProject(id: string | null) {
    const addressOf = (pid: string | null) =>
      projects?.find((p) => p.id === pid)?.address ?? "";
    // Solo se reemplaza la dirección si era la del proyecto anterior.
    if (!address.trim() || address === addressOf(projectId)) {
      setAddress(addressOf(id));
    }
    setProjectId(id);
  }

  function setStartDate(startDate: string) {
    setSchedule((s) => {
      if (!startDate || !s.startDate || !s.endDate) return { ...s, startDate };
      // Mover el inicio mueve el término: se conserva la duración.
      const length = Math.round(
        (Date.parse(s.endDate) - Date.parse(s.startDate)) / 86_400_000,
      );
      return {
        ...s,
        startDate,
        endDate: addDaysToDay(startDate, Math.max(0, length)),
      };
    });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!projectId) {
      setError("Elige el proyecto");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body = { type, title, schedule, status, responsible, address, notes };
      const res = await fetch(
        execution ? `/api/executions/${execution.id}` : "/api/executions",
        {
          method: execution ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(execution ? body : { ...body, projectId }),
        },
      );
      const json = (await res.json()) as {
        execution?: SerializedExecution;
        error?: string;
      };
      if (!res.ok || !json.execution) {
        setError(json.error ?? "No se pudo guardar");
        setSaving(false);
        return;
      }
      notifyProjectHistoryChanged(json.execution.projectId);
      onSaved(json.execution);
    } catch {
      setError("Error de red");
      setSaving(false);
    }
  }

  async function remove() {
    if (!execution) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/executions/${execution.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        setError(json.error ?? "No se pudo eliminar");
        setSaving(false);
        return;
      }
      notifyProjectHistoryChanged(execution.projectId);
      onDeleted(execution.id);
    } catch {
      setError("Error de red");
      setSaving(false);
    }
  }

  const heading = execution
    ? `Editar ${type === "VISITA" ? "visita" : "acción"}`
    : "Agendar visita/acción";
  const project = projects?.find((p) => p.id === projectId);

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
          <h3 className="text-base font-semibold text-foreground">
            {heading}
          </h3>

          <div className="mt-4 space-y-3">
            <div
              role="radiogroup"
              aria-label="Tipo"
              className="flex w-fit rounded-full border border-border p-0.5"
            >
              {(["VISITA", "ACCION"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={type === value}
                  onClick={() => setType(value)}
                  className={`rounded-full px-4 py-1.5 text-sm font-medium ${
                    type === value
                      ? "bg-primary-soft text-primary-text"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {EXECUTION_TYPE_LABELS[value]}
                </button>
              ))}
            </div>
            {execution && project ? (
              <p className="text-sm text-muted">
                <Link
                  href={`/proyectos/${project.id}`}
                  className="font-medium text-primary-text hover:underline"
                >
                  {project.label}
                </Link>
              </p>
            ) : null}
            {!execution && projects ? (
              <div className="text-sm">
                <span id="execution-project" className="mb-1 block text-muted">
                  Proyecto
                </span>
                <ProjectPicker
                  projects={projects}
                  value={projectId}
                  onChange={chooseProject}
                  labelledBy="execution-project"
                  required
                />
              </div>
            ) : null}

            <label className="block text-sm">
              <span className="mb-1 block text-muted">{type === "VISITA" ? "Motivo de la visita" : "Qué se hace"}</span>
              <input
                required
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                list="execution-titles"
                placeholder={
                  type === "VISITA"
                    ? "Visita técnica, medición, reunión…"
                    : "Instalación, fabricación, despacho…"
                }
                className={INPUT}
              />
              <datalist id="execution-titles">
                {TITLE_SUGGESTIONS[type].map((value) => (
                  <option key={value} value={value} />
                ))}
              </datalist>
            </label>

            <label className="flex w-fit items-center gap-2 text-sm text-muted-strong">
              <input
                type="checkbox"
                checked={schedule.allDay}
                onChange={(e) =>
                  setSchedule((s) => ({ ...s, allDay: e.target.checked }))
                }
                className="accent-brand"
              />
              Todo el día
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <fieldset className="min-w-0 text-sm">
                <legend className="mb-1 text-muted">Inicio</legend>
                <div className="flex gap-2">
                  <input
                    type="date"
                    required
                    aria-label="Fecha de inicio"
                    value={schedule.startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className={INPUT}
                  />
                  {!schedule.allDay ? (
                    <input
                      type="time"
                      required
                      aria-label="Hora de inicio"
                      value={schedule.startTime}
                      onChange={(e) =>
                        setSchedule((s) => ({ ...s, startTime: e.target.value }))
                      }
                      className={`${INPUT} max-w-[9rem] sm:max-w-[7.5rem]`}
                    />
                  ) : null}
                </div>
              </fieldset>
              <fieldset className="min-w-0 text-sm">
                <legend className="mb-1 text-muted">Término</legend>
                <div className="flex gap-2">
                  <input
                    type="date"
                    required
                    aria-label="Fecha de término"
                    min={schedule.startDate}
                    value={schedule.endDate}
                    onChange={(e) =>
                      setSchedule((s) => ({ ...s, endDate: e.target.value }))
                    }
                    className={INPUT}
                  />
                  {!schedule.allDay ? (
                    <input
                      type="time"
                      required
                      aria-label="Hora de término"
                      value={schedule.endTime}
                      onChange={(e) =>
                        setSchedule((s) => ({ ...s, endTime: e.target.value }))
                      }
                      className={`${INPUT} max-w-[9rem] sm:max-w-[7.5rem]`}
                    />
                  ) : null}
                </div>
              </fieldset>

              <label className="block text-sm">
                <span className="mb-1 block text-muted">Responsable</span>
                <input
                  maxLength={160}
                  value={responsible}
                  onChange={(e) => setResponsible(e.target.value)}
                  placeholder="Persona o cuadrilla"
                  className={INPUT}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-muted">Estado</span>
                <select
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as WorkExecutionStatus)
                  }
                  className={INPUT}
                >
                  <option value="PENDIENTE">Pendiente</option>
                  <option value="REALIZADA">Realizada</option>
                </select>
              </label>
            </div>

            <label className="block text-sm">
              <span className="mb-1 block text-muted">Dirección</span>
              <input
                maxLength={300}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className={INPUT}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-muted">Notas</span>
              <textarea
                rows={3}
                maxLength={2000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Herramientas, accesos, pendientes…"
                className={INPUT}
              />
            </label>

            {execution ? <GoogleStatus execution={execution} /> : null}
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
                ¿Eliminarla también de Google Calendar?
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
              {execution ? (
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

function GoogleStatus({ execution }: { execution: SerializedExecution }) {
  if (execution.googleSync === "SYNCED") {
    return execution.googleHtmlLink ? (
      <a
        href={execution.googleHtmlLink}
        target="_blank"
        rel="noreferrer"
        className="inline-block text-xs text-primary-text hover:underline"
      >
        Abrir en Google Calendar
      </a>
    ) : null;
  }
  return (
    <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
      {execution.googleSync === "REMOVED"
        ? "El evento se borró en Google Calendar. Si guardas, se crea de nuevo."
        : "Aún no está en Google Calendar. Se envía solo al abrir el calendario."}
    </p>
  );
}
