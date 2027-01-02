"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ClientEditForm } from "@/components/crm/ClientEditForm";
import { ClientMergeWizard } from "@/components/crm/ClientMergeWizard";
import { DeleteEntityDialog } from "@/components/crm/DeleteEntityAction";
import { CloseIcon, PencilIcon, TrashIcon } from "@/components/crm/LineIcons";
import { NewClientButton } from "@/components/crm/NewClientButton";
import { clientFullName, clientTrashWarning } from "@/lib/crm/labels";
import { entityCodeSearchText, shortEntityCode } from "@/lib/crm/project-codes";
import { EntityCode } from "@/components/crm/EntityCode";
import type { ClientWithProjects } from "@/lib/crm/types";

export function ClientsIndexClient({
  clients,
  isAdmin,
}: {
  clients: ClientWithProjects[];
  /** Combinar y eliminar clientes es solo para ADMIN */
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [mergeOpen, setMergeOpen] = useState(false);
  const [editing, setEditing] = useState<ClientWithProjects | null>(null);
  const [deleting, setDeleting] = useState<ClientWithProjects | null>(null);
  const [trashedName, setTrashedName] = useState<string | null>(null);

  function rowActions(client: ClientWithProjects) {
    const name = clientFullName(client) || "Sin nombre";
    return (
      <div className="flex shrink-0 items-center justify-end gap-1">
        <button
          type="button"
          onClick={() => setEditing(client)}
          title="Editar cliente"
          aria-label={`Editar ${name}`}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text"
        >
          <PencilIcon />
        </button>
        {isAdmin ? (
          <button
            type="button"
            onClick={() => setDeleting(client)}
            title="Eliminar cliente"
            aria-label={`Eliminar ${name}`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-danger-solid/10 hover:text-danger"
          >
            <TrashIcon />
          </button>
        ) : null}
      </div>
    );
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((client) => {
      const hay = [
        entityCodeSearchText(client.leadCode),
        client.firstName,
        client.lastName,
        clientFullName(client),
        client.phone ?? "",
        client.email ?? "",
        client.address ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [clients, query]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <label className="relative min-w-0 basis-full sm:max-w-sm sm:flex-1 sm:basis-auto">
          <span className="sr-only">Buscar clientes</span>
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por código, nombre, teléfono, email…"
            className="h-9 w-full rounded-lg border border-border bg-surface pl-9 pr-3 text-sm text-foreground outline-none focus:border-primary"
          />
        </label>
        <NewClientButton />
        {isAdmin ? (
          <button
            type="button"
            disabled={clients.length < 2}
            onClick={() => setMergeOpen(true)}
            className="rounded-full border border-border px-4 py-1.5 text-sm font-medium text-foreground transition hover:border-primary hover:bg-primary-soft/40 disabled:opacity-60"
          >
            Combinar clientes
          </button>
        ) : null}
      </div>

      {trashedName ? (
        <p
          role="status"
          className="flex shrink-0 items-center justify-between gap-3 rounded-lg border border-border bg-surface py-1 pl-4 pr-1 text-sm text-foreground"
        >
          <span className="min-w-0">
            {trashedName} se envió a la papelera.{" "}
            <Link
              href="/papelera"
              className="font-medium text-primary-text hover:underline"
            >
              Ver papelera
            </Link>
          </span>
          <button
            type="button"
            onClick={() => setTrashedName(null)}
            title="Cerrar aviso"
            aria-label="Cerrar aviso"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-hover"
          >
            <CloseIcon />
          </button>
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface">
        <div className="crm-scroll min-h-0 flex-1 overflow-auto">
          <ul className="divide-y divide-border md:hidden">
            {filtered.map((client) => (
              <li
                key={client.id}
                className="flex items-start justify-between gap-2 py-3 pl-4 pr-2"
              >
                <Link
                  href={`/clientes/${client.id}`}
                  className="min-w-0 flex-1 text-sm"
                >
                  <span className="flex items-center gap-2 font-medium text-foreground">
                    <span className="min-w-0 break-words">
                      {clientFullName(client) || "Sin nombre"}
                    </span>
                    <EntityCode code={client.leadCode} />
                  </span>
                  {[client.phone, client.email, client.address]
                    .filter(Boolean)
                    .map((line, index) => (
                      <span key={index} className="block break-words text-muted">
                        {line}
                      </span>
                    ))}
                  <span className="mt-1 block text-xs text-muted">
                    {client.projectCount}{" "}
                    {client.projectCount === 1 ? "proyecto" : "proyectos"}
                  </span>
                </Link>
                {rowActions(client)}
              </li>
            ))}
          </ul>
          <table className="hidden min-w-full text-left text-sm md:table">
            <thead className="sticky top-0 z-10 bg-surface-muted text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Cliente</th>
                <th className="px-4 py-3 font-medium">Contacto</th>
                <th className="px-4 py-3 font-medium">Dirección</th>
                <th className="px-4 py-3 font-medium">Proyectos</th>
                <th className="px-4 py-3">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((client) => (
                <tr key={client.id} className="hover:bg-surface-muted">
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-2">
                      <Link
                        href={`/clientes/${client.id}`}
                        className="font-medium text-foreground hover:text-primary-text hover:underline"
                      >
                        {clientFullName(client) || "Sin nombre"}
                      </Link>
                      <EntityCode code={client.leadCode} />
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted-strong">
                    <div>{client.email ?? "—"}</div>
                    <div className="text-muted">{client.phone ?? "—"}</div>
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {client.address ?? "—"}
                  </td>
                  <td className="px-4 py-3">{client.projectCount}</td>
                  <td className="px-4 py-2">{rowActions(client)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {clients.length === 0 ? (
            <p className="px-4 py-8 text-sm text-muted">Aún no hay clientes.</p>
          ) : filtered.length === 0 ? (
            <p className="px-4 py-8 text-sm text-muted">
              No hay clientes que coincidan con la búsqueda.
            </p>
          ) : null}
        </div>
      </div>

      {editing ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Editar cliente"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
        >
          <div className="absolute inset-0 bg-black/35" />
          <div className="relative z-10 flex max-h-[85dvh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xl">
            <h3 className="flex items-center gap-2 border-b border-border px-5 py-4 text-base font-semibold text-foreground">
              Editar cliente
              <EntityCode code={editing.leadCode} />
            </h3>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <ClientEditForm
                client={editing}
                startEditing
                onSaved={() => setEditing(null)}
                onCancel={() => setEditing(null)}
              />
            </div>
          </div>
        </div>
      ) : null}

      {deleting ? (
        <DeleteEntityDialog
          kind="client"
          id={deleting.id}
          label={`${clientFullName(deleting)} (${shortEntityCode(deleting.leadCode)})`}
          extraWarning={clientTrashWarning(deleting.projectCount)}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setTrashedName(clientFullName(deleting) || "El cliente");
            setDeleting(null);
            router.refresh();
          }}
        />
      ) : null}

      {mergeOpen ? (
        <ClientMergeWizard
          clients={clients}
          onClose={() => setMergeOpen(false)}
        />
      ) : null}
    </div>
  );
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3-3" />
    </svg>
  );
}
