"use client";

import Link from "next/link";
import { useState } from "react";
import { EntityCode } from "@/components/crm/EntityCode";
import { CheckIcon, PencilIcon } from "@/components/crm/LineIcons";
import { notifyProjectHistoryChanged } from "@/components/crm/ProjectHistoryPanel";
import {
  dayInChile,
  describeWhen,
  EXECUTION_TYPE_LABELS,
  spanDays,
  type SerializedExecution,
} from "@/lib/crm/work-executions";

/** Fila de una ejecución: marcar como realizada y editar con el lápiz. */
export function ExecutionRow({
  execution,
  project,
  onEdit,
  onSaved,
}: {
  execution: SerializedExecution;
  /** En el calendario, el proyecto al que pertenece */
  project?: { id: string; name: string; publicCode: string };
  onEdit: () => void;
  onSaved: (execution: SerializedExecution) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = execution.status === "REALIZADA";
  const overdue = !done && spanDays(execution).last < dayInChile(new Date());

  async function toggleDone() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/executions/${execution.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: done ? "PENDIENTE" : "REALIZADA" }),
      });
      const json = (await res.json()) as {
        execution?: SerializedExecution;
        error?: string;
      };
      if (!res.ok || !json.execution) {
        setError(json.error ?? "No se pudo guardar");
        return;
      }
      notifyProjectHistoryChanged(json.execution.projectId);
      onSaved(json.execution);
    } catch {
      setError("Error de red");
    } finally {
      setSaving(false);
    }
  }

  const toggleLabel = done ? "Volver a pendiente" : "Marcar como realizada";

  return (
    <li className="flex items-start gap-3 py-3">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`${toggleLabel}: ${execution.title}`}
        title={toggleLabel}
        disabled={saving}
        onClick={() => void toggleDone()}
        className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition disabled:opacity-50 ${
          done
            ? "border-success-solid bg-success-solid text-white"
            : "border-muted text-transparent hover:border-success-solid hover:text-success"
        }`}
      >
        <CheckIcon size={13} />
      </button>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-medium text-foreground">
          {execution.title}
        </p>
        {project ? (
          <p className="flex min-w-0 items-center gap-1.5 text-xs">
            <Link
              href={`/proyectos/${project.id}`}
              className="truncate text-primary-text hover:underline"
            >
              {project.name}
            </Link>
            <EntityCode code={project.publicCode} />
          </p>
        ) : null}
        <p className="text-xs text-muted">
          {EXECUTION_TYPE_LABELS[execution.type]} · {describeWhen(execution)}
          {execution.responsible ? ` · ${execution.responsible}` : ""}
        </p>
        {execution.notes ? (
          <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-words text-xs text-muted-strong">
            {execution.notes}
          </p>
        ) : null}
        {overdue ? (
          <p className="text-xs font-medium text-warning">
            Ya pasó la fecha y sigue pendiente
          </p>
        ) : null}
        {error ? <p className="text-xs text-danger">{error}</p> : null}
      </div>
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Editar ${execution.title}`}
        title={`Editar ${EXECUTION_TYPE_LABELS[execution.type].toLowerCase()}`}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text"
      >
        <PencilIcon />
      </button>
    </li>
  );
}
