"use client";

import { useState } from "react";
import { formatRut, isValidRut } from "@/lib/crm/rut";
import type { SerializedSupplier } from "@/lib/crm/supplier-input";

/** Crear o editar un proveedor. Se usa en Proveedores y en la orden de compra. */
export function SupplierFormModal({
  supplier,
  onClose,
  onSaved,
}: {
  supplier: SerializedSupplier | null;
  onClose: () => void;
  onSaved: (supplier: SerializedSupplier) => void;
}) {
  const [form, setForm] = useState({
    name: supplier?.name ?? "",
    rut: supplier?.rut ?? "",
    address: supplier?.address ?? "",
    contactName: supplier?.contactName ?? "",
    phone: supplier?.phone ?? "",
    email: supplier?.email ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rutInvalid = form.rut.trim() !== "" && !isValidRut(form.rut);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (rutInvalid) {
      setError("El RUT no es válido (revisa el dígito verificador)");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        supplier ? `/api/suppliers/${supplier.id}` : "/api/suppliers",
        {
          method: supplier ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        },
      );
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        supplier?: SerializedSupplier;
      };
      if (!res.ok || !json.supplier) {
        setError(json.error ?? "No se pudo guardar el proveedor");
        return;
      }
      onSaved(json.supplier);
    } catch {
      setError("Error de red");
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary";
  const set =
    (key: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/35"
        aria-label="Cerrar"
        onClick={onClose}
      />
      <form
        onSubmit={(e) => void submit(e)}
        className="relative z-10 w-full max-w-lg rounded-xl border border-border bg-surface p-5 shadow-xl"
      >
        <h3 className="text-base font-semibold text-foreground">
          {supplier ? "Editar proveedor" : "Nuevo proveedor"}
        </h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm sm:col-span-2">
            <span className="mb-1 block text-muted">
              Nombre completo de la empresa
            </span>
            <input
              required
              autoFocus
              value={form.name}
              onChange={set("name")}
              placeholder="Razón social"
              maxLength={200}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-muted">RUT</span>
            <input
              value={form.rut}
              onChange={set("rut")}
              onBlur={() =>
                setForm((f) =>
                  f.rut.trim() && isValidRut(f.rut)
                    ? { ...f, rut: formatRut(f.rut) }
                    : f,
                )
              }
              placeholder="76.123.456-7"
              maxLength={20}
              className={`${inputClass} ${rutInvalid ? "border-danger" : ""}`}
            />
            {rutInvalid ? (
              <span className="mt-1 block text-xs text-danger">
                RUT inválido
              </span>
            ) : null}
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-muted">Contacto (opcional)</span>
            <input
              value={form.contactName}
              onChange={set("contactName")}
              maxLength={120}
              className={inputClass}
            />
          </label>
          <label className="block text-sm sm:col-span-2">
            <span className="mb-1 block text-muted">Dirección</span>
            <input
              value={form.address}
              onChange={set("address")}
              placeholder="Calle, número, comuna"
              maxLength={400}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-muted">Teléfono (opcional)</span>
            <input
              value={form.phone}
              onChange={set("phone")}
              maxLength={60}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-muted">Correo (opcional)</span>
            <input
              type="email"
              value={form.email}
              onChange={set("email")}
              maxLength={200}
              className={inputClass}
            />
          </label>
        </div>
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <div className="mt-5 flex justify-end gap-2">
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
            className="rounded-full bg-[#1a73e8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1765cc] disabled:opacity-60"
          >
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </div>
  );
}
