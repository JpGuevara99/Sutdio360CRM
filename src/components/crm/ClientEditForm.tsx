"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PencilIcon } from "@/components/crm/LineIcons";
import { shortEntityCode } from "@/lib/crm/project-codes";
import type { Client } from "@/lib/crm/types";

function formOf(client: Client) {
  return {
    firstName: client.firstName,
    lastName: client.lastName,
    email: client.email ?? "",
    phone: client.phone ?? "",
    address: client.address ?? "",
  };
}

/** Datos del cliente con edición. Se usa en las fichas y en el panel lateral. */
export function ClientEditForm({
  client,
  onSaved,
  startEditing = false,
  onCancel,
}: {
  client: Client;
  onSaved?: (client: Client) => void;
  /** Abre directo en modo edición (ventana de la lista de clientes) */
  startEditing?: boolean;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(startEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(() => formOf(client));

  async function onSave(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const res = await fetch(`/api/clients/${client.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await res.json()) as { client?: Client; error?: string };
      if (!res.ok || !data.client) {
        setError(data.error ?? "No se pudo guardar");
        return;
      }
      setEditing(false);
      onSaved?.(data.client);
      router.refresh();
    } catch {
      setError("Error de red");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <div className="space-y-3">
        <dl className="space-y-2 text-sm">
          <Row label="Código" value={shortEntityCode(client.leadCode)} />
          <Row
            label="Nombre"
            value={`${client.firstName} ${client.lastName}`.trim()}
          />
          <Row label="Email" value={client.email ?? "—"} />
          <Row label="Teléfono" value={client.phone ?? "—"} />
          <Row label="Dirección" value={client.address ?? "—"} />
        </dl>
        <button
          type="button"
          onClick={() => {
            // Los datos pueden haber cambiado desde que se abrió la página.
            setForm(formOf(client));
            setError(null);
            setEditing(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm text-primary hover:bg-primary-soft"
        >
          <PencilIcon size={14} />
          Editar cliente
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSave}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        // Solo cancela la edición: no cierra el panel lateral.
        e.stopPropagation();
        if (saving) return;
        setEditing(false);
        onCancel?.();
      }}
      className="space-y-3"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Nombre"
          value={form.firstName}
          onChange={(v) => setForm((f) => ({ ...f, firstName: v }))}
          required
          autoFocus={startEditing}
        />
        <Field
          label="Apellido"
          value={form.lastName}
          onChange={(v) => setForm((f) => ({ ...f, lastName: v }))}
        />
        <Field
          label="Email"
          type="email"
          value={form.email}
          onChange={(v) => setForm((f) => ({ ...f, email: v }))}
        />
        <Field
          label="Teléfono"
          value={form.phone}
          onChange={(v) => setForm((f) => ({ ...f, phone: v }))}
        />
      </div>
      <Field
        label="Dirección"
        value={form.address}
        onChange={(v) => setForm((f) => ({ ...f, address: v }))}
      />
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
        >
          {saving ? "Guardando…" : "Guardar"}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            setEditing(false);
            setError(null);
            setForm(formOf(client));
            onCancel?.();
          }}
          className="rounded-full border border-border px-4 py-1.5 text-sm text-muted-strong hover:bg-surface-muted"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-2">
      <dt className="text-muted">{label}</dt>
      <dd className="text-foreground">{value}</dd>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-muted">{label}</span>
      <input
        type={type}
        required={required}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded border border-border px-3 py-2 outline-none focus:border-primary"
      />
    </label>
  );
}
