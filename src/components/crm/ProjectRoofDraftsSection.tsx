"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PencilIcon, RulerIcon } from "@/components/crm/LineIcons";
import type { SerializedRoofDraft } from "@/lib/crm/roof-drafts";
import { fmt } from "@/lib/crm/roof-optimizer";

function draftTitle(d: SerializedRoofDraft) {
  if (d.title.trim()) return d.title.trim();
  return `Borrador del ${new Date(d.createdAt).toLocaleDateString("es-CL", { timeZone: "America/Santiago" })}`;
}

/**
 * Mediciones de techo (Smart Optimizer) del proyecto. Se usa en la ficha y
 * en el panel lateral de Proyectos.
 */
export function ProjectRoofDraftsSection({
  projectId,
  compact = false,
}: {
  projectId: string;
  compact?: boolean;
}) {
  const [drafts, setDrafts] = useState<SerializedRoofDraft[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/roof-drafts?projectId=${encodeURIComponent(projectId)}`);
        const json = (await res.json().catch(() => ({}))) as { drafts?: SerializedRoofDraft[] };
        if (cancelled) return;
        if (!res.ok) {
          setError("No se pudieron cargar las mediciones");
          return;
        }
        setDrafts(json.drafts ?? []);
      } catch {
        if (!cancelled) setError("Error de red");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  return (
    <section className={compact ? "space-y-2" : "rounded-xl border border-border bg-surface p-5"}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3
            className={
              compact
                ? "text-xs font-semibold uppercase tracking-wide text-muted"
                : "text-base font-semibold text-foreground"
            }
          >
            Mediciones de techo
          </h3>
          {!compact ? (
            <p className="text-xs text-muted">Borradores del Smart Optimizer hechos en la visita.</p>
          ) : null}
        </div>
        <Link
          href={`/optimizador/nuevo?projectId=${projectId}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-strong hover:border-primary hover:bg-primary-soft hover:text-primary-text"
        >
          <RulerIcon size={14} />
          Nueva medición
        </Link>
      </div>
      {error ? <p className="mt-2 text-xs text-danger">{error}</p> : null}
      {drafts === null && !error ? (
        <p className="mt-2 text-xs text-muted">Cargando…</p>
      ) : drafts && drafts.length === 0 ? (
        <p className="mt-2 text-xs text-muted">Aún no hay mediciones para este proyecto.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {drafts?.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <Link
                  href={`/optimizador/${d.id}`}
                  className="block truncate text-sm font-medium text-foreground hover:text-primary-text hover:underline"
                >
                  {draftTitle(d)}
                </Link>
                <span className="block truncate text-xs text-muted">
                  {d.snapshot
                    ? `${d.snapshot.headline} · materiales $${fmt(d.snapshot.total, 0)}`
                    : "Sin resultado"}
                  {d.quoteId ? " · en cotización" : ""}
                </span>
              </div>
              <Link
                href={`/optimizador/${d.id}`}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text"
                aria-label={`Editar ${draftTitle(d)}`}
                title="Editar medición"
              >
                <PencilIcon />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
