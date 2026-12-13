"use client";

import { useCallback, useEffect, useState } from "react";
import { formatInTimeZone } from "date-fns-tz";

const TZ = "America/Santiago";

/** Evento que avisa que el historial de un proyecto cambió. */
export const PROJECT_HISTORY_EVENT = "crm:project-history-changed";

export function notifyProjectHistoryChanged(projectId: string) {
  window.dispatchEvent(
    new CustomEvent(PROJECT_HISTORY_EVENT, { detail: { projectId } }),
  );
}

type Entry = {
  id: string;
  label: string;
  detail: string | null;
  actorEmail: string;
  createdAt: string;
};

/** Quita el "P-55: " inicial: ya estamos dentro del proyecto. */
function cleanDetail(detail: string | null, publicCode: string): string {
  if (!detail) return "";
  const prefix = `${publicCode}: `;
  return detail.startsWith(prefix) ? detail.slice(prefix.length) : detail;
}

/**
 * Historial de cambios del proyecto, de solo lectura: sale del registro de
 * auditoría, que nadie puede editar ni borrar desde el CRM.
 */
export function ProjectHistoryPanel({
  projectId,
  publicCode,
  compact = false,
}: {
  projectId: string;
  publicCode: string;
  compact?: boolean;
}) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/history`);
      const json = (await res.json()) as { entries?: Entry[]; error?: string };
      if (!res.ok) {
        setError(json.error ?? "No se pudo cargar el historial");
        return;
      }
      setError(null);
      setEntries(json.entries ?? []);
    } catch {
      setError("Error de red al cargar el historial");
    }
  }, [projectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    function onChanged(event: Event) {
      const detail = (event as CustomEvent<{ projectId: string }>).detail;
      if (detail?.projectId === projectId) void load();
    }
    window.addEventListener(PROJECT_HISTORY_EVENT, onChanged);
    return () => window.removeEventListener(PROJECT_HISTORY_EVENT, onChanged);
  }, [load, projectId]);

  return (
    <div className="space-y-2">
      <div>
        <h3 className="text-sm font-medium text-foreground">
          Historial de cambios
        </h3>
        {!compact ? (
          <p className="text-xs text-muted">
            Registro automático de solo lectura: quién cambió qué y cuándo.
          </p>
        ) : null}
      </div>
      {error ? (
        <p className="text-sm text-danger">{error}</p>
      ) : entries == null ? (
        <p className="text-sm text-muted">Cargando…</p>
      ) : entries.length === 0 ? (
        <p className="text-sm text-muted">Aún no hay cambios registrados.</p>
      ) : (
        <ol className="divide-y divide-border rounded-lg border border-border">
          {entries.map((entry) => (
            <li key={entry.id} className="px-3 py-2.5 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-medium text-foreground">
                  {entry.label}
                </span>
                <span className="text-xs tabular-nums text-muted">
                  {formatInTimeZone(
                    new Date(entry.createdAt),
                    TZ,
                    "dd/MM/yyyy HH:mm",
                  )}
                </span>
              </div>
              {entry.detail ? (
                <p className="mt-0.5 break-words text-muted-strong">
                  {cleanDetail(entry.detail, publicCode)}
                </p>
              ) : null}
              <p className="mt-0.5 text-xs text-muted">{entry.actorEmail}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
