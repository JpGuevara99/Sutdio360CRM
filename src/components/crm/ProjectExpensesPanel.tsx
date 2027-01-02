"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import {
  PROJECT_EXPENSE_CATEGORIES,
  PROJECT_EXPENSE_CATEGORY_LABELS,
  formatClp,
  formatDecimalInput,
  parseDecimalNumber,
} from "@/lib/crm/labels";
import {
  PROJECT_HISTORY_EVENT,
  notifyProjectHistoryChanged,
} from "@/components/crm/ProjectHistoryPanel";
import {
  ExpenseAttachmentList,
  ExpenseAttachmentPicker,
  uploadExpenseAttachments,
} from "@/components/crm/ExpenseAttachments";
import { ProjectPurchaseOrdersSection } from "@/components/crm/ProjectPurchaseOrdersSection";
import { ProjectPurchasePickerModal } from "@/components/crm/ProjectPurchasePickerModal";
import { ProjectPaymentsSection } from "@/components/crm/ProjectPaymentsSection";
import { PROJECT_PAYMENT_METHOD_LABELS } from "@/lib/crm/labels";
import type { ProjectExpenseSummary } from "@/lib/crm/project-expense-summary";
import type { SerializedExpense } from "@/lib/crm/project-expense-metrics";
import type { ProjectExpenseCategory } from "@/lib/crm/types";

const TZ = "America/Santiago";
/** En el panel lateral se muestran solo los últimos gastos. */
const COMPACT_LIMIT = 5;

type FormState = {
  amount: string;
  description: string;
  invoiceNumber: string;
  category: ProjectExpenseCategory;
  expenseDate: string;
};

function emptyForm(): FormState {
  return {
    amount: "",
    description: "",
    invoiceNumber: "",
    category: "MATERIALES",
    expenseDate: formatInTimeZone(new Date(), TZ, "yyyy-MM-dd"),
  };
}

/**
 * Gastos de obra del proyecto: resumen contra el monto de cierre o el
 * presupuesto aprobado, desglose por tipo y entradas editables.
 * Se usa en la ficha completa y en el panel lateral del Kanban.
 */
export function ProjectExpensesPanel({
  projectId,
  initialSummary = null,
  compact = false,
}: {
  projectId: string;
  initialSummary?: ProjectExpenseSummary | null;
  compact?: boolean;
}) {
  const router = useRouter();
  const [summary, setSummary] = useState<ProjectExpenseSummary | null>(
    initialSummary,
  );
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [pickingPurchases, setPickingPurchases] = useState(false);
  const [editing, setEditing] = useState<SerializedExpense | null>(null);
  const [deleting, setDeleting] = useState<SerializedExpense | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [purchaseOrderSignal, setPurchaseOrderSignal] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/expenses`);
      const json = (await res.json()) as {
        summary?: ProjectExpenseSummary;
        error?: string;
      };
      if (!res.ok || !json.summary) {
        setError(json.error ?? "No se pudieron cargar los gastos");
        return;
      }
      setError(null);
      setSummary(json.summary);
    } catch {
      setError("Error de red al cargar los gastos");
    }
  }, [projectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!initialSummary) void load();
    // Si cambia el monto de cierre u otro dato, el resumen se recalcula.
    function onChanged(event: Event) {
      const detail = (event as CustomEvent<{ projectId: string }>).detail;
      if (detail?.projectId === projectId) void load();
    }
    window.addEventListener(PROJECT_HISTORY_EVENT, onChanged);
    return () => window.removeEventListener(PROJECT_HISTORY_EVENT, onChanged);
  }, [initialSummary, load, projectId]);

  function openAdd() {
    setEditing(null);
    setFiles([]);
    setForm(emptyForm());
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(expense: SerializedExpense) {
    setEditing(expense);
    setFiles([]);
    setForm({
      amount: formatDecimalInput(expense.amount, 2),
      description: expense.description,
      invoiceNumber: expense.invoiceNumber,
      category: expense.category,
      expenseDate: formatInTimeZone(
        new Date(expense.expenseDate),
        TZ,
        "yyyy-MM-dd",
      ),
    });
    setFormError(null);
    setFormOpen(true);
  }

  async function afterChange() {
    notifyProjectHistoryChanged(projectId);
    if (!compact) router.refresh();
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
          ? `/api/projects/${projectId}/expenses/${editing.id}`
          : `/api/projects/${projectId}/expenses`,
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount,
            description: form.description.trim(),
            category: form.category,
            expenseDate: form.expenseDate,
            invoiceNumber: form.invoiceNumber.trim(),
          }),
        },
      );
      const json = (await res.json()) as {
        error?: string;
        expense?: SerializedExpense;
      };
      if (!res.ok || !json.expense) {
        setFormError(json.error ?? "No se pudo guardar el gasto");
        return;
      }
      if (files.length > 0) {
        const uploadError = await uploadExpenseAttachments(
          projectId,
          json.expense.id,
          files,
        );
        setAttachmentError(uploadError);
      }
      setFiles([]);
      setFormOpen(false);
      setEditing(null);
      await afterChange();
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
        `/api/projects/${projectId}/expenses/${deleting.id}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        setError(json.error ?? "No se pudo eliminar el gasto");
      } else {
        await afterChange();
      }
    } catch {
      setError("Error de red");
    } finally {
      setSaving(false);
      setDeleting(null);
    }
  }

  // En el panel lateral no ocupamos espacio si el proyecto aún no admite gastos.
  if (
    compact &&
    summary &&
    !summary.canAdd &&
    summary.expenses.length === 0 &&
    summary.payments.length === 0
  ) {
    return null;
  }

  const referenceLabel =
    summary?.kind === "execution" ? "Presupuesto aprobado" : "Monto de cierre";
  const paidPercent =
    summary && summary.referenceAmount && summary.referenceAmount > 0
      ? (summary.totalPaid / summary.referenceAmount) * 100
      : null;
  const usedPercent =
    summary && summary.totalPaid > 0
      ? (summary.totalExpenses / summary.totalPaid) * 100
      : null;
  const pending = summary?.pendingCollection ?? null;
  const visibleExpenses =
    summary && compact && !showAll
      ? summary.expenses.slice(0, COMPACT_LIMIT)
      : (summary?.expenses ?? []);
  const hiddenCount = (summary?.expenses.length ?? 0) - visibleExpenses.length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium text-foreground">
            Pagos y gastos
          </h3>
          {!compact ? (
            <p className="text-xs text-muted">
              Lo disponible es lo que el cliente ya pagó menos lo gastado en la
              obra. El resto del presupuesto queda como deuda del cliente.
            </p>
          ) : null}
        </div>
        {summary?.canAdd ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPickingPurchases(true)}
              className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-strong hover:bg-hover"
            >
              Traer desde Compras
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1 rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover"
            >
              <PlusIcon />
              Agregar gasto
            </button>
          </div>
        ) : null}
      </div>

      {error ? <p className="text-sm text-danger">{error}</p> : null}
      {attachmentError ? (
        <p className="text-sm text-danger">
          {attachmentError}{" "}
          <button
            type="button"
            onClick={() => setAttachmentError(null)}
            className="text-xs underline"
          >
            Cerrar
          </button>
        </p>
      ) : null}

      {!summary ? (
        error ? null : (
          <p className="text-sm text-muted">Cargando…</p>
        )
      ) : (
        <>
          {summary.kind ? (
            <>
              <div
                className={`grid gap-2 ${compact ? "grid-cols-3" : "grid-cols-1 sm:grid-cols-3"}`}
              >
                <Figure
                  label={referenceLabel}
                  value={
                    summary.referenceAmount == null
                      ? "—"
                      : formatClp(summary.referenceAmount)
                  }
                  compact={compact}
                />
                <Figure
                  label="Pagado por el cliente"
                  value={formatClp(summary.totalPaid)}
                  tone={summary.totalPaid > 0 ? "good" : undefined}
                  compact={compact}
                />
                <Figure
                  label={
                    pending != null && pending < 0 ? "Pagado de más" : "Por cobrar"
                  }
                  value={pending == null ? "—" : formatClp(Math.abs(pending))}
                  tone={pending != null && pending > 0 ? "warn" : undefined}
                  compact={compact}
                />
                <Figure
                  label="Gastado"
                  value={formatClp(summary.totalExpenses)}
                  compact={compact}
                />
                <Figure
                  label="Disponible"
                  hint={compact ? undefined : "Pagado − gastado"}
                  value={formatClp(summary.cashAvailable)}
                  tone={summary.cashAvailable >= 0 ? "good" : "bad"}
                  emphasis
                  compact={compact}
                />
                <Figure
                  label={compact ? "Resultado" : "Resultado proyectado"}
                  hint={compact ? undefined : `${referenceLabel} − gastado`}
                  value={
                    summary.balance == null ? "—" : formatClp(summary.balance)
                  }
                  tone={
                    summary.balance == null
                      ? undefined
                      : summary.balance >= 0
                        ? "good"
                        : "bad"
                  }
                  compact={compact}
                />
              </div>
              {summary.cashAvailable < 0 ? (
                <p className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
                  Se ha gastado más de lo que el cliente ha pagado. Conviene
                  cobrar la siguiente cuota.
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-xs text-muted">
              Los pagos y gastos se registran cuando el proyecto queda aprobado
              o en ejecución con una cotización aceptada.
            </p>
          )}

          {paidPercent != null ? (
            <ProgressBar
              percent={paidPercent}
              tone="paid"
              label={`${formatPercent(paidPercent)}% del ${summary.kind === "execution" ? "presupuesto" : "monto"} ya fue pagado por el cliente`}
            />
          ) : null}
          {usedPercent != null ? (
            <ProgressBar
              percent={usedPercent}
              tone="used"
              label={`${formatPercent(usedPercent)}% de lo pagado ya se gastó`}
            />
          ) : null}

          {summary.kind || summary.payments.length > 0 ? (
            <div className="border-t border-border pt-3">
              <ProjectPaymentsSection
                projectId={projectId}
                payments={summary.payments}
                canAdd={summary.canAdd}
                pendingCollection={summary.pendingCollection}
                compact={compact}
                onChanged={afterChange}
              />
            </div>
          ) : null}

          <div className="border-t border-border pt-3">
            <h4 className="text-sm font-medium text-foreground">
              Gastos de obra{" "}
              <span className="text-xs font-normal text-muted">
                ({summary.expenses.length})
              </span>
            </h4>
          </div>

          {!compact && summary.byCategory.length > 0 ? (
            <ul className="space-y-1.5">
              {summary.byCategory.map((entry) => (
                <li key={entry.category} className="text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-strong">
                      {PROJECT_EXPENSE_CATEGORY_LABELS[entry.category]}{" "}
                      <span className="text-xs text-muted">
                        ({entry.count})
                      </span>
                    </span>
                    <span className="tabular-nums text-foreground">
                      {formatClp(entry.amount)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-hover">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{
                        width: `${summary.totalExpenses > 0 ? (entry.amount / summary.totalExpenses) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : null}

          {summary.expenses.length === 0 ? (
            summary.canAdd ? (
              <p className="text-sm text-muted">
                Aún no hay gastos registrados.
              </p>
            ) : null
          ) : (
            <ul
              className={`divide-y divide-border rounded-lg border border-border ${compact ? "" : "max-h-[420px] overflow-y-auto"}`}
            >
              {visibleExpenses.map((expense) => (
                <li
                  key={expense.id}
                  className="flex items-start justify-between gap-2 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium tabular-nums text-foreground">
                      {formatClp(expense.amount)}
                    </p>
                    <p className="text-xs text-muted">
                      {formatInTimeZone(
                        new Date(expense.expenseDate),
                        TZ,
                        "dd/MM/yyyy",
                      )}{" "}
                      · {PROJECT_EXPENSE_CATEGORY_LABELS[expense.category]}
                    </p>
                    {expense.description ? (
                      <p className="mt-0.5 break-words text-sm text-muted-strong">
                        {expense.description}
                      </p>
                    ) : null}
                    <ExpenseAttachmentList
                      projectId={projectId}
                      expense={expense}
                      onChanged={() => void afterChange()}
                    />
                  </div>
                  <div className="flex shrink-0 gap-0.5">
                    <button
                      type="button"
                      onClick={() => openEdit(expense)}
                      className="rounded-full p-1.5 text-primary-text hover:bg-primary-soft"
                      aria-label="Editar gasto"
                      title="Editar gasto"
                    >
                      <PencilIcon />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(expense)}
                      className="rounded-full p-1.5 text-danger hover:bg-danger-soft"
                      aria-label="Eliminar gasto"
                      title="Eliminar gasto"
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {compact && (hiddenCount > 0 || showAll) ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="text-primary hover:underline"
              >
                {showAll ? "Ver menos" : `Ver ${hiddenCount} más`}
              </button>
              <Link
                href={`/proyectos/${projectId}#gastos`}
                className="text-primary hover:underline"
              >
                Ver en la ficha
              </Link>
            </div>
          ) : null}

          {!compact &&
          summary.payments.length + summary.expenses.length > 0 ? (
            <CashMovements summary={summary} />
          ) : null}

          <div className="border-t border-border pt-3">
            <ProjectPurchaseOrdersSection
              projectId={projectId}
              compact={compact}
              openNewSignal={purchaseOrderSignal}
              onChanged={() => {
                if (!compact) router.refresh();
              }}
            />
          </div>
        </>
      )}

      {pickingPurchases ? (
        <ProjectPurchasePickerModal
          projectId={projectId}
          onClose={() => setPickingPurchases(false)}
          onAssigned={() => void afterChange()}
        />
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
              {editing ? "Editar gasto" : "Agregar gasto"}
            </h3>
            {!editing ? (
              <EntryTypeSwitch
                onPurchaseOrder={() => {
                  setFormOpen(false);
                  setPurchaseOrderSignal((n) => n + 1);
                }}
              />
            ) : null}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1 block text-muted">Fecha</span>
                <input
                  type="date"
                  required
                  value={form.expenseDate}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, expenseDate: e.target.value }))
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
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-muted">Tipo</span>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      category: e.target.value as ProjectExpenseCategory,
                    }))
                  }
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
                >
                  {PROJECT_EXPENSE_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {PROJECT_EXPENSE_CATEGORY_LABELS[category]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-muted">
                  N° de factura (opcional)
                </span>
                <input
                  value={form.invoiceNumber}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, invoiceNumber: e.target.value }))
                  }
                  maxLength={60}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
                />
              </label>
              <label className="block text-sm sm:col-span-2">
                <span className="mb-1 block text-muted">Descripción</span>
                <input
                  value={form.description}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, description: e.target.value }))
                  }
                  placeholder="Opcional"
                  maxLength={500}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
                />
              </label>
              <div className="sm:col-span-2">
                <ExpenseAttachmentPicker
                  files={files}
                  onChange={setFiles}
                  existingCount={editing?.attachments.length ?? 0}
                />
              </div>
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
                className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
              >
                {saving ? "Guardando…" : "Guardar"}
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
              Eliminar gasto
            </h3>
            <p className="mt-2 text-sm text-muted-strong">
              ¿Seguro que quieres eliminar este gasto de{" "}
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

/** Al agregar una entrada: gasto con monto o una orden de compra (pre-gasto). */
export function EntryTypeSwitch({
  onPurchaseOrder,
}: {
  onPurchaseOrder: () => void;
}) {
  return (
    <div className="mt-3">
      <div
        role="radiogroup"
        aria-label="Tipo de entrada"
        className="inline-flex rounded-full border border-border p-0.5 text-xs"
      >
        <span
          role="radio"
          aria-checked="true"
          className="rounded-full bg-primary-soft px-3 py-1 font-medium text-primary-text"
        >
          Gasto con monto
        </span>
        <button
          type="button"
          role="radio"
          aria-checked="false"
          onClick={onPurchaseOrder}
          className="rounded-full px-3 py-1 text-muted-strong hover:bg-hover"
        >
          Orden de compra
        </button>
      </div>
      <p className="mt-1 text-xs text-muted">
        ¿Aún no sabes el monto? Crea una orden de compra con los materiales y
        registra el monto cuando llegue la factura.
      </p>
    </div>
  );
}

function Figure({
  label,
  value,
  tone,
  hint,
  emphasis = false,
  compact,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad" | "warn";
  hint?: string;
  emphasis?: boolean;
  compact: boolean;
}) {
  return (
    <div
      className={`rounded-lg border px-3 py-2 ${emphasis ? "border-primary bg-primary-soft/40" : "border-border"}`}
    >
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
        {label}
      </p>
      <p
        className={`mt-0.5 font-semibold tabular-nums ${compact ? "text-xs" : "text-base"} ${
          tone === "good"
            ? "text-success"
            : tone === "bad"
              ? "text-danger"
              : tone === "warn"
                ? "text-warning"
                : "text-foreground"
        }`}
      >
        {value}
      </p>
      {hint ? <p className="text-[11px] text-muted">{hint}</p> : null}
    </div>
  );
}

function formatPercent(value: number): string {
  return value.toLocaleString("es-CL", { maximumFractionDigits: 1 });
}

function ProgressBar({
  percent,
  tone,
  label,
}: {
  percent: number;
  tone: "paid" | "used";
  label: string;
}) {
  const color =
    tone === "paid"
      ? "bg-emerald-500"
      : percent > 100
        ? "bg-danger"
        : percent > 85
          ? "bg-amber-500"
          : "bg-primary";
  return (
    <div>
      <div className="h-2 overflow-hidden rounded-full bg-hover">
        <div
          className={`h-full rounded-full ${color}`}
          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-muted">{label}</p>
    </div>
  );
}

/**
 * Pagos y gastos en orden de fecha, con el disponible acumulado después de
 * cada movimiento. Es el "estado de cuenta" del proyecto.
 */
function CashMovements({ summary }: { summary: ProjectExpenseSummary }) {
  type Movement = {
    id: string;
    date: string;
    createdAt: string;
    amount: number;
    label: string;
    detail: string;
  };
  const movements: Movement[] = [
    ...summary.payments.map((p) => ({
      id: `p-${p.id}`,
      date: p.paymentDate,
      createdAt: p.createdAt,
      amount: p.amount,
      label: p.description || "Pago del cliente",
      detail: `Pago · ${PROJECT_PAYMENT_METHOD_LABELS[p.method]}`,
    })),
    ...summary.expenses.map((e) => ({
      id: `e-${e.id}`,
      date: e.expenseDate,
      createdAt: e.createdAt,
      amount: -e.amount,
      label: e.description || PROJECT_EXPENSE_CATEGORY_LABELS[e.category],
      detail: `Gasto · ${PROJECT_EXPENSE_CATEGORY_LABELS[e.category]}`,
    })),
  ].sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
  );
  const rows = movements
    .reduce<Array<Movement & { running: number }>>((acc, m) => {
      const previous = acc.length > 0 ? acc[acc.length - 1].running : 0;
      acc.push({ ...m, running: previous + m.amount });
      return acc;
    }, [])
    .reverse();

  return (
    <details className="rounded-lg border border-border">
      <summary className="cursor-pointer select-none px-3 py-2 text-sm font-medium text-foreground hover:bg-hover">
        Movimientos de caja ({rows.length})
        <span className="ml-2 text-xs font-normal text-muted">
          pagos y gastos con el disponible acumulado
        </span>
      </summary>
      <div className="max-h-[360px] overflow-auto border-t border-border">
        <table className="min-w-full text-left text-sm">
          <thead className="sticky top-0 bg-surface-muted text-xs text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">Fecha</th>
              <th className="px-3 py-2 font-medium">Movimiento</th>
              <th className="px-3 py-2 text-right font-medium">Monto</th>
              <th className="px-3 py-2 text-right font-medium">Disponible</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-border/70">
                <td className="whitespace-nowrap px-3 py-2 text-muted">
                  {formatInTimeZone(new Date(row.date), TZ, "dd/MM/yyyy")}
                </td>
                <td className="px-3 py-2">
                  <p className="text-foreground">{row.label}</p>
                  <p className="text-xs text-muted">{row.detail}</p>
                </td>
                <td
                  className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${row.amount >= 0 ? "text-success" : "text-foreground"}`}
                >
                  {row.amount >= 0 ? "+ " : "− "}
                  {formatClp(Math.abs(row.amount))}
                </td>
                <td
                  className={`whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums ${row.running >= 0 ? "text-foreground" : "text-danger"}`}
                >
                  {formatClp(row.running)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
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
