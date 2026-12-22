"use client";

import { useMemo, useState } from "react";
import {
  ListPagination,
  ListSearchInput,
  usePagination,
} from "@/components/crm/ListPagination";
import { TagIcon } from "@/components/crm/LineIcons";
import { SupplierFormModal } from "@/components/crm/SupplierFormModal";
import { SupplierPricesModal } from "@/components/crm/SupplierPricesModal";
import type { SerializedSupplier } from "@/lib/crm/supplier-input";
import type { SerializedSupplierPrice } from "@/lib/crm/supplier-prices";
import type { Material } from "@/lib/crm/types";

export function SuppliersManager({
  initialSuppliers,
  initialPrices,
  materials,
}: {
  initialSuppliers: SerializedSupplier[];
  initialPrices: SerializedSupplierPrice[];
  materials: Array<Pick<Material, "id" | "name" | "unit" | "costPrice">>;
}) {
  const [suppliers, setSuppliers] = useState(initialSuppliers);
  const [prices, setPrices] = useState(initialPrices);
  const [pricing, setPricing] = useState<SerializedSupplier | null>(null);
  const priceCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of prices) map.set(p.supplierId, (map.get(p.supplierId) ?? 0) + 1);
    return map;
  }, [prices]);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<SerializedSupplier | null | "new">(
    null,
  );
  const [deleting, setDeleting] = useState<SerializedSupplier | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qRut = q.replace(/[^0-9k]/g, "");
    if (!q) return suppliers;
    return suppliers.filter((s) => {
      const hay =
        `${s.name} ${s.address} ${s.contactName} ${s.email}`.toLowerCase();
      return (
        hay.includes(q) ||
        (qRut.length > 2 &&
          s.rut.toLowerCase().replace(/[^0-9k]/g, "").includes(qRut))
      );
    });
  }, [suppliers, query]);
  const pagination = usePagination(filtered, { resetKey: query });

  function upsert(supplier: SerializedSupplier) {
    setSuppliers((prev) => {
      const next = prev.some((s) => s.id === supplier.id)
        ? prev.map((s) => (s.id === supplier.id ? supplier : s))
        : [...prev, supplier];
      return next.sort((a, b) => a.name.localeCompare(b.name, "es"));
    });
    setEditing(null);
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/suppliers/${deleting.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setError(json.error ?? "No se pudo eliminar el proveedor");
      } else {
        setSuppliers((prev) => prev.filter((s) => s.id !== deleting.id));
        setPrices((prev) => prev.filter((p) => p.supplierId !== deleting.id));
      }
    } catch {
      setError("Error de red");
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  }

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Proveedores ({suppliers.length})
          </h2>
          <p className="text-xs text-muted">
            Se usan en las órdenes de compra. Con la etiqueta defines el
            precio que cada proveedor cobra por los materiales.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ListSearchInput
            value={query}
            onChange={setQuery}
            label="Buscar proveedores"
            placeholder="Buscar nombre o RUT…"
            className="w-full sm:w-64"
          />
          <button
            type="button"
            onClick={() => setEditing("new")}
            className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover"
          >
            + Nuevo proveedor
          </button>
        </div>
      </div>
      {error ? <p className="px-4 pt-3 text-sm text-danger">{error}</p> : null}
      {suppliers.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted">
          Aún no hay proveedores. Agrega el primero para usarlo en las órdenes
          de compra.
        </p>
      ) : filtered.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted">
          Ningún proveedor coincide con la búsqueda.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-muted text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Empresa</th>
                  <th className="px-4 py-2.5 font-medium">RUT</th>
                  <th className="px-4 py-2.5 font-medium">Dirección</th>
                  <th className="px-4 py-2.5 font-medium">Contacto</th>
                  <th className="px-4 py-2.5 font-medium">Precios</th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody>
                {pagination.pageItems.map((s) => (
                  <tr
                    key={s.id}
                    className="border-b border-border/70 last:border-b-0"
                  >
                    <td className="px-4 py-2.5 font-medium text-foreground">
                      {s.name}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {s.rut || "—"}
                    </td>
                    <td className="px-4 py-2.5 text-muted-strong">
                      {s.address || "—"}
                    </td>
                    <td className="px-4 py-2.5 text-muted-strong">
                      {[s.contactName, s.phone, s.email]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => setPricing(s)}
                        className="rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-strong hover:border-primary hover:bg-primary-soft hover:text-primary-text"
                      >
                        {priceCount.get(s.id) ?? 0} material
                        {(priceCount.get(s.id) ?? 0) === 1 ? "" : "es"}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex gap-0.5">
                        <button
                          type="button"
                          onClick={() => setPricing(s)}
                          className="rounded-full p-1.5 text-primary-text hover:bg-primary-soft"
                          aria-label={`Precios de ${s.name}`}
                          title="Precios por material"
                        >
                          <TagIcon />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(s)}
                          className="rounded-full p-1.5 text-primary-text hover:bg-primary-soft"
                          aria-label={`Editar ${s.name}`}
                          title="Editar proveedor"
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleting(s)}
                          className="rounded-full p-1.5 text-danger hover:bg-danger-soft"
                          aria-label={`Eliminar ${s.name}`}
                          title="Eliminar proveedor"
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="M3 6h18" />
                            <path d="M8 6V4h8v2" />
                            <path d="M19 6l-1 14H6L5 6" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ListPagination pagination={pagination} itemLabel="proveedores" />
        </>
      )}

      {editing ? (
        <SupplierFormModal
          supplier={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={upsert}
        />
      ) : null}

      {pricing ? (
        <SupplierPricesModal
          supplier={pricing}
          materials={materials}
          prices={prices}
          onClose={() => setPricing(null)}
          onChange={setPrices}
        />
      ) : null}

      {deleting ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <button
            type="button"
            className="absolute inset-0 bg-black/35"
            aria-label="Cerrar"
            onClick={() => setDeleting(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-border bg-surface p-5 shadow-xl">
            <h3 className="text-base font-semibold text-foreground">
              Eliminar proveedor
            </h3>
            <p className="mt-2 text-sm text-muted-strong">
              ¿Eliminar a{" "}
              <span className="font-medium text-foreground">
                {deleting.name}
              </span>
              ? Las órdenes de compra ya emitidas conservan sus datos. Se
              borran también sus precios por material.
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
