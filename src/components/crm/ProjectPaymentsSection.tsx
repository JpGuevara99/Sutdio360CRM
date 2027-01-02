"use client";

import { useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import {
  PROJECT_PAYMENT_METHODS,
  PROJECT_PAYMENT_METHOD_LABELS,
  formatClp,
  formatDecimalInput,
  parseDecimalNumber,
} from "@/lib/crm/labels";
import type { SerializedPayment } from "@/lib/crm/project-payments";
import type { ProjectPaymentMethod } from "@/lib/crm/types";

const TZ = "America/Santiago";
/** En el panel lateral se muestran solo los últimos pagos. */
const COMPACT_LIMIT = 4;

type FormState = {
  amount: string;
  paymentDate: string;
  method: ProjectPaymentMethod;
  description: string;
};

function emptyForm(): FormState {
  return {
    amount: "",
    paymentDate: formatInTimeZone(new Date(), TZ, "yyyy-MM-dd"),
    method: "TRANSFERENCIA",
    description: "",
  };
}

/**
 * Pagos (abonos) del cliente: anticipo, cuotas, saldo final. Cada pago suma a lo
 * realmente disponible del proyecto y descuenta de la deuda del cliente.
 * Se usa en la ficha, en el panel lateral del Kanban y en Gastos.
 */
export function ProjectPaymentsSection({
  projectId,
  payments,
  canAdd,
  pendingCollection = null,
  compact = false,
  onChanged,
}: {
  projectId: string;
  payments: SerializedPayment[];
  canAdd: boolean;
  /** Deuda actual del cliente, para sugerir el monto del saldo */
  pendingCollection?: number | null;
  compact?: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SerializedPayment | null>(null);
  const [deleting, setDeleting] = useState<SerializedPayment | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [formError, setFormError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showAll, setShowAll] = useState(false);

  function openAdd() {
    setEditing(null);
    setForm(emptyForm());
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(payment: SerializedPayment) {
    setEditing(payment);
    setForm({
      amount: formatDecimalInput(payment.amount, 2),
      paymentDate: formatInTimeZone(
        new Date(payment.paymentDate),
        TZ,
        "yyyy-MM-dd",
      ),
      method: payment.method,
      description: payment.description,
    });
    setFormError(null);
    setFormOpen(true);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const amount = parseDecimalNumber(form.amount, 2);
    if (amount == null || amount <= 0) {
      setFormError("Ingresa un monto válido");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const res = await fetch(
        editing
          ? `/api/projects/${projectId}/payments/${editing.id}`
          : `/api/projects/${projectId}/payments`,
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount,
            paymentDate: form.paymentDate,
            method: form.method,
            description: form.description.trim(),
          }),
        },
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFormError(json.error ?? "No se pudo guardar el pago");
        return;
      }
      setFormOpen(false);
      setEditing(null);
      await onChanged();
    } catch {
      setFormError("Error de red");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/payments/${deleting.id}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        setError(json.error ?? "No se pudo eliminar el pago");
      } else {
        await onChanged();
      }
    } catch {
      setError("Error de red");
    } finally {
      setSaving(false);
      setDeleting(null);
    }
  }

  if (!canAdd && payments.length === 0) return null;

  const visible =
    compact && !showAll ? payments.slice(0, COMPACT_LIMIT) : payments;
  const hiddenCount = payments.length - visible.length;
  const suggestedBalance =
    pendingCollection != null && pendingCollection > 0
      ? pendingCollection
      : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-medium text-foreground">
          Pagos del cliente{" "}
          <span className="text-xs font-normal text-muted">
            ({payments.length})
          </span>
        </h4>
        {canAdd ? (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
          >
            <PlusIcon />
            Registrar pago
          </button>
        ) : null}
      </div>

      {error ? <p className="text-sm text-danger">{error}</p> : null}

      {payments.length === 0 ? (
        <p className="text-sm text-muted">
          Aún no hay pagos registrados. Registra el anticipo o la primera cuota
          cuando el cliente pague.
        </p>
      ) : (
        <ul
          className={`divide-y divide-border rounded-lg border border-border ${compact ? "" : "max-h-[320px] overflow-y-auto"}`}
        >
          {visible.map((payment) => (
            <li
              key={payment.id}
              className="flex items-start justify-between gap-2 px-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium tabular-nums text-success">
                  + {formatClp(payment.amount)}
                </p>
                <p className="text-xs text-muted">
                  {formatInTimeZone(
                    new Date(payment.paymentDate),
                    TZ,
                    "dd/MM/yyyy",
                  )}{" "}
                  · {PROJECT_PAYMENT_METHOD_LABELS[payment.method]}
                </p>
                {payment.description ? (
                  <p className="mt-0.5 break-words text-sm text-muted-strong">
                    {payment.description}
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 gap-0.5">
                <button
                  type="button"
                  onClick={() => openEdit(payment)}
                  className="rounded-full p-1.5 text-primary-text hover:bg-primary-soft"
                  aria-label="Editar pago"
                  title="Editar pago"
                >
                  <PencilIcon />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleting(payment)}
                  className="rounded-full p-1.5 text-danger hover:bg-danger-soft"
                  aria-label="Eliminar pago"
                  title="Eliminar pago"
                >
                  <TrashIcon />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {compact && (hiddenCount > 0 || showAll) ? (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="text-xs text-primary hover:underline"
        >
          {showAll ? "Ver menos" : `Ver ${hiddenCount} más`}
        </button>
      ) : null}

      {formOpen ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <button
            type="button"
            className="absolute inset-0 bg-black/35"
            aria-label="Cerrar"
            onClick={() => setFormOpen(false)}
          />
          <form
            onSubmit={(e) => void submit(e)}
            className="relative z-10 w-full max-w-lg rounded-xl border border-border bg-surface p-5 shadow-xl"
          >
            <h3 className="text-base font-semibold text-foreground">
              {editing ? "Editar pago del cliente" : "Registrar pago del cliente"}
            </h3>
            <p className="mt-1 text-xs text-muted">
              Lo que el cliente pagó de verdad: anticipo, cuota, saldo
              final o pago total. Suma a lo disponible del proyecto y baja su
              deuda.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1 block text-muted">Fecha del pago</span>
                <input
                  type="date"
                  required
                  value={form.paymentDate}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, paymentDate: e.target.value }))
                  }
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-muted">Monto</span>
                <input
                  required
                  autoFocus
                  inputMode="decimal"
                  value={form.amount}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, amount: e.target.value }))
                  }
                  placeholder="0"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
                />
                {!editing && suggestedBalance != null ? (
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        amount: formatDecimalInput(suggestedBalance, 2),
                      }))
                    }
                    className="mt-1 text-xs text-primary hover:underline"
                  >
                    Usar saldo pendiente ({formatClp(suggestedBalance)})
                  </button>
                ) : null}
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-muted">Medio de pago</span>
                <select
                  value={form.method}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      method: e.target.value as ProjectPaymentMethod,
                    }))
                  }
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
                >
                  {PROJECT_PAYMENT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {PROJECT_PAYMENT_METHOD_LABELS[method]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-muted">Concepto</span>
                <input
                  value={form.description}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, description: e.target.value }))
                  }
                  list="project-payment-concepts"
                  placeholder="Anticipo, Cuota 2…"
                  maxLength={300}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
                />
                <datalist id="project-payment-concepts">
                  <option value="Anticipo" />
                  <option value="Cuota" />
                  <option value="Estado de pago" />
                  <option value="Saldo final" />
                  <option value="Pago total" />
                </datalist>
              </label>
            </div>
            {formError ? (
              <p className="mt-3 text-sm text-danger">{formError}</p>
            ) : null}
            <p className="mt-3 text-xs text-muted">
              Queda registrado en el historial de cambios del proyecto.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-full border border-border px-4 py-2 text-sm text-muted-strong hover:bg-hover"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {saving ? "Guardando…" : "Guardar pago"}
              </button>
            </div>
          </form>
        </div>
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
              Eliminar pago
            </h3>
            <p className="mt-2 text-sm text-muted-strong">
              ¿Seguro que quieres eliminar este pago de{" "}
              <span className="font-medium text-foreground">
                {formatClp(deleting.amount)}
              </span>
              ? Quedará anotado en el historial de cambios.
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
                disabled={saving}
                onClick={() => void confirmDelete()}
                className="rounded-full bg-danger-solid px-4 py-2 text-sm font-medium text-white hover:bg-danger-solid-hover disabled:opacity-60"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PlusIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
    </svg>
  );
}
