"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PencilIcon, TrashIcon } from "@/components/crm/LineIcons";
import {
  ListPagination,
  ListSearchInput,
  usePagination,
} from "@/components/crm/ListPagination";
import { fmt } from "@/lib/crm/roof-optimizer";

export type RoofDraftListItem = {
  id: string;
  title: string;
  headline: string;
  total: number | null;
  projectId: string | null;
  projectLabel: string | null;
  hasQuote: boolean;
  updatedAt: string;
};

export function RoofDraftsList({ drafts: initial }: { drafts: RoofDraftListItem[] }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState(initial);
  const [query, setQuery] = useState("");
  const [deleting, setDeleting] = useState<RoofDraftListItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return drafts;
    return drafts.filter((d) =>
      `${d.title} ${d.headline} ${d.projectLabel ?? ""}`.toLowerCase().includes(q),
    );
  }, [drafts, query]);
  const pagination = usePagination(filtered, { resetKey: query });

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/roof-drafts/${deleting.id}`, { method: "DELETE" });
      if (!res.ok) {
        setError("No se pudo eliminar el borrador");
      } else {
        setDrafts((prev) => prev.filter((d) => d.id !== deleting.id));
      }
    } catch {
      setError("Error de red");
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  }

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Borradores de techo ({drafts.length})
          </h2>
          <p className="text-xs text-muted">
            Mide el techo en la visita, compara proveedores y pasa los materiales a una cotización.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ListSearchInput
            value={query}
            onChange={setQuery}
            label="Buscar borradores"
            placeholder="Buscar borrador o proyecto…"
            className="w-full sm:w-64"
          />
          <Link
            href="/optimizador/nuevo"
            className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover"
          >
            + Nuevo borrador
          </Link>
        </div>
      </div>
      {error ? <p className="px-4 pt-3 text-sm text-danger">{error}</p> : null}
      {drafts.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted">
          Aún no hay borradores. Crea el primero en tu próxima visita.
        </p>
      ) : filtered.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted">
          Ningún borrador coincide con la búsqueda.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-muted">
                <tr className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <th className="px-4 py-2.5">Borrador</th>
                  <th className="px-4 py-2.5">Proyecto</th>
                  <th className="px-4 py-2.5 text-right">Materiales</th>
                  <th className="px-4 py-2.5">Actualizado</th>
                  <th className="px-4 py-2.5 text-right">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pagination.pageItems.map((d) => (
                  <tr
                    key={d.id}
                    onClick={() => router.push(`/optimizador/${d.id}`)}
                    className="cursor-pointer border-b border-border/70 last:border-b-0 hover:bg-hover"
                  >
                    <td className="px-4 py-2.5">
                      <span className="block font-medium text-foreground">{d.title}</span>
                      <span className="text-xs text-muted">{d.headline}</span>
                    </td>
                    <td className="px-4 py-2.5 text-muted-strong">
                      {d.projectId && d.projectLabel ? (
                        <Link
                          href={`/proyectos/${d.projectId}`}
                          onClick={(e) => e.stopPropagation()}
                          className="hover:text-primary-text hover:underline"
                        >
                          {d.projectLabel}
                        </Link>
                      ) : (
                        <span className="text-muted">Sin proyecto</span>
                      )}
                      {d.hasQuote ? (
                        <span className="ml-2 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success">
                          En cotización
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {d.total !== null ? `$${fmt(d.total, 0)}` : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-muted-strong">
                      {new Date(d.updatedAt).toLocaleDateString("es-CL", {
                        timeZone: "America/Santiago",
                      })}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex gap-0.5" onClick={(e) => e.stopPropagation()}>
                        <Link
                          href={`/optimizador/${d.id}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text"
                          aria-label={`Editar ${d.title}`}
                          title="Editar borrador"
                        >
                          <PencilIcon />
                        </Link>
                        <button
                          type="button"
                          onClick={() => setDeleting(d)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-danger hover:bg-danger-soft"
                          aria-label={`Eliminar ${d.title}`}
                          title="Eliminar borrador"
                        >
                          <TrashIcon />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ListPagination pagination={pagination} itemLabel="borradores" />
        </>
      )}

      {deleting ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <button
            type="button"
            className="absolute inset-0 bg-black/35"
            aria-label="Cerrar"
            onClick={() => setDeleting(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-border bg-surface p-5 shadow-xl">
            <h3 className="text-base font-semibold text-foreground">Eliminar borrador</h3>
            <p className="mt-2 text-sm text-muted-strong">
              ¿Eliminar <span className="font-medium text-foreground">{deleting.title}</span>? Las
              cotizaciones ya creadas conservan sus materiales, pero dejan de mostrar el esquema.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleting(null)}
                className="rounded-full border border-border px-4 py-2 text-sm text-muted-strong hover:bg-hover"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmDelete()}
                className="rounded-full bg-danger-solid px-4 py-2 text-sm font-medium text-white hover:bg-danger-solid-hover disabled:opacity-60"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
