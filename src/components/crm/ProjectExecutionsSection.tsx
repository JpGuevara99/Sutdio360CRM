"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ExecutionFormModal } from "@/components/crm/ExecutionFormModal";
import { ExecutionRow } from "@/components/crm/ExecutionRow";
import { PlusIcon } from "@/components/crm/LineIcons";
import { dayInChile, type SerializedExecution } from "@/lib/crm/work-executions";

/** En el panel lateral se muestran solo las primeras. */
const COMPACT_LIMIT = 4;

/**
 * Visitas y acciones agendadas del proyecto. Se usa en la ficha y en el panel
 * lateral de Proyectos; son las mismas del Calendario.
 */
export function ProjectExecutionsSection({
  projectId,
  projectAddress,
  compact = false,
}: {
  projectId: string;
  projectAddress: string | null;
  compact?: boolean;
}) {
  const [executions, setExecutions] = useState<SerializedExecution[] | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{
    execution: SerializedExecution | null;
  } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const closeForm = useCallback(() => setForm(null), []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/executions?projectId=${encodeURIComponent(projectId)}`,
        );
        const json = (await res.json().catch(() => ({}))) as {
          executions?: SerializedExecution[];
        };
        if (cancelled) return;
        if (!res.ok) setError("No se pudo cargar la agenda del proyecto");
        else setExecutions(json.executions ?? []);
      } catch {
        if (!cancelled) setError("Error de red");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  function upsert(saved: SerializedExecution) {
    setExecutions((list) => [
      ...(list ?? []).filter((e) => e.id !== saved.id),
      saved,
    ]);
  }

  // Lo que falta primero (lo más próximo arriba); lo realizado después, de lo
  // más reciente a lo más antiguo.
  const sorted = [...(executions ?? [])].sort((a, b) => {
    if (a.status !== b.status) return a.status === "PENDIENTE" ? -1 : 1;
    const diff = a.startAt.localeCompare(b.startAt);
    return a.status === "PENDIENTE" ? diff : -diff;
  });
  const visible = compact && !showAll ? sorted.slice(0, COMPACT_LIMIT) : sorted;
  const hidden = sorted.length - visible.length;

  return (
    <section
      className={
        compact
          ? "space-y-2"
          : "rounded-xl border border-border bg-surface p-5"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-foreground">
          Visitas y acciones{" "}
          {executions ? (
            <span className="text-xs font-normal text-muted">
              ({executions.length})
            </span>
          ) : null}
        </h3>
        <div className="flex items-center gap-3">
          <Link
            href="/calendario"
            className="text-xs text-primary-text hover:underline"
          >
            Ver calendario
          </Link>
          <button
            type="button"
            onClick={() => setForm({ execution: null })}
            className="inline-flex items-center gap-1 rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover"
          >
            <PlusIcon size={14} />
            Agendar visita/acción
          </button>
        </div>
      </div>

      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
      {executions === null ? (
        error ? null : <p className="mt-2 text-sm text-muted">Cargando…</p>
      ) : sorted.length === 0 ? (
        <p className="mt-2 text-sm text-muted">
          Aún no hay visitas ni acciones agendadas para este proyecto.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {visible.map((execution) => (
            <ExecutionRow
              key={execution.id}
              execution={execution}
              onEdit={() => setForm({ execution })}
              onSaved={upsert}
            />
          ))}
        </ul>
      )}
      {compact && (hidden > 0 || showAll) ? (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="text-xs text-primary-text hover:underline"
        >
          {showAll ? "Ver menos" : `Ver ${hidden} más`}
        </button>
      ) : null}

      {form ? (
        <ExecutionFormModal
          execution={form.execution}
          projectId={projectId}
          projectAddress={projectAddress}
          initialDay={dayInChile(new Date())}
          onClose={closeForm}
          onSaved={(saved) => {
            upsert(saved);
            closeForm();
          }}
          onDeleted={(id) => {
            setExecutions((list) => (list ?? []).filter((e) => e.id !== id));
            closeForm();
          }}
        />
      ) : null}
    </section>
  );
}
