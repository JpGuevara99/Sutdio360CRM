"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import {
  PROJECT_EXPENSE_CATEGORIES,
  PROJECT_EXPENSE_CATEGORY_LABELS,
  formatClp,
  formatDecimalInput,
  parseDecimalNumber,
} from "@/lib/crm/labels";
import { formatEntityCode } from "@/lib/crm/project-codes";
import { formatQuoteCodeLabel } from "@/lib/crm/quote-codes";
import type {
  ExpenseDashboard,
  ExpenseGranularity,
  ExpenseProjectRow,
  ExecutionExpenseProjectRow,
  SerializedExpense,
} from "@/lib/crm/project-expense-metrics";
import type { ProjectExpenseCategory } from "@/lib/crm/types";

const TZ = "America/Santiago";

function todayInputValue(): string {
  return formatInTimeZone(new Date(), TZ, "yyyy-MM-dd");
}

function startOfWeekInputValue(): string {
  const now = new Date();
  const zoned = new Date(
    formatInTimeZone(now, TZ, "yyyy-MM-dd") + "T12:00:00",
  );
  const day = zoned.getDay();
  const diff = day === 0 ? 6 : day - 1;
  zoned.setDate(zoned.getDate() - diff);
  return formatInTimeZone(zoned, TZ, "yyyy-MM-dd");
}

function startOfMonthInputValue(): string {
  return formatInTimeZone(new Date(), TZ, "yyyy-MM-01");
}

function startOfYearInputValue(): string {
  return formatInTimeZone(new Date(), TZ, "yyyy-01-01");
}

type ExpenseFormState = {
  amount: string;
  description: string;
  category: ProjectExpenseCategory;
  expenseDate: string;
};

function emptyExpenseForm(): ExpenseFormState {
  return {
    amount: "",
    description: "",
    category: "OTROS",
    expenseDate: todayInputValue(),
  };
}

export function ProjectExpensesClient({
  initial,
}: {
  initial: ExpenseDashboard;
}) {
  const [from, setFrom] = useState(startOfYearInputValue());
  const [to, setTo] = useState(todayInputValue());
  const [query, setQuery] = useState("");
  const [granularity, setGranularity] = useState<ExpenseGranularity>("month");
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addingFor, setAddingFor] = useState<string | "picker" | null>(null);
  const [editingExpense, setEditingExpense] = useState<SerializedExpense | null>(
    null,
  );
  const [deletingExpense, setDeletingExpense] =
    useState<SerializedExpense | null>(null);
  const [form, setForm] = useState<ExpenseFormState>(emptyExpenseForm());
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pickerProjectId, setPickerProjectId] = useState("");
  const eligibleProjects = [...data.rows, ...data.executionRows];

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (query.trim()) params.set("q", query.trim());
      params.set("granularity", granularity);
      const res = await fetch(`/api/project-expenses?${params.toString()}`);
      const json = (await res.json()) as {
        dashboard?: ExpenseDashboard;
        error?: string;
      };
      if (!res.ok || !json.dashboard) {
        setError(json.error ?? "No se pudieron cargar los gastos");
        return;
      }
      setData(json.dashboard);
    } catch {
      setError("Error de red");
    } finally {
      setLoading(false);
    }
  }, [from, to, query, granularity]);

  useEffect(() => {
    // Keep dashboard data synchronized with its filter state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const selectedRow = useMemo(
    () =>
      data.rows.find((row) => row.projectId === selectedId) ??
      data.executionRows.find((row) => row.projectId === selectedId) ??
      null,
    [data.rows, data.executionRows, selectedId],
  );
  const selectedExpenses = selectedId
    ? (data.expensesByProject[selectedId] ?? [])
    : [];

  const maxBucket = Math.max(1, ...data.buckets.map((b) => b.amount));

  function applyPreset(kind: "today" | "week" | "month" | "year") {
    setTo(todayInputValue());
    if (kind === "today") setFrom(todayInputValue());
    if (kind === "week") setFrom(startOfWeekInputValue());
    if (kind === "month") setFrom(startOfMonthInputValue());
    if (kind === "year") setFrom(startOfYearInputValue());
  }

  function openAdd(projectId: string | "picker") {
    setAddingFor(projectId);
    setEditingExpense(null);
    setForm(emptyExpenseForm());
    setFormError(null);
    setPickerProjectId(
      projectId === "picker"
        ? (eligibleProjects[0]?.projectId ?? "")
        : "",
    );
  }

  function openEdit(expense: SerializedExpense) {
    setEditingExpense(expense);
    setAddingFor(null);
    setForm({
      amount: formatDecimalInput(expense.amount, 2),
      description: expense.description,
      category: expense.category,
      expenseDate: formatInTimeZone(new Date(expense.expenseDate), TZ, "yyyy-MM-dd"),
    });
    setFormError(null);
  }

  async function submitExpense(event: React.FormEvent) {
    event.preventDefault();
    const amount = parseDecimalNumber(form.amount, 2);
    if (amount == null || amount <= 0) {
      setFormError("Ingresa un monto válido");
      return;
    }
    const projectId =
      editingExpense?.projectId ??
      (addingFor === "picker" ? pickerProjectId : addingFor);
    if (!projectId) {
      setFormError("Selecciona un proyecto");
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const res = await fetch(
        editingExpense
          ? `/api/projects/${projectId}/expenses/${editingExpense.id}`
          : `/api/projects/${projectId}/expenses`,
        {
          method: editingExpense ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount,
            description: form.description.trim(),
            category: form.category,
            expenseDate: form.expenseDate,
          }),
        },
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFormError(json.error ?? "No se pudo guardar el gasto");
        return;
      }
      setAddingFor(null);
      setEditingExpense(null);
      setSelectedId(projectId);
      await load();
    } catch {
      setFormError("Error de red");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteExpense() {
    if (!deletingExpense) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/projects/${deletingExpense.projectId}/expenses/${deletingExpense.id}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        setError(json.error ?? "No se pudo eliminar el gasto");
      } else {
        await load();
      }
    } catch {
      setError("Error de red");
    } finally {
      setSaving(false);
      setDeletingExpense(null);
    }
  }

  return (
    <div className="space-y-5">
      {error ? (
        <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Proyectos concretados"
          value={String(data.projectCount)}
        />
        <StatCard
          label="Monto original"
          value={formatClp(data.originalAmount)}
        />
        <StatCard label="Gastos" value={formatClp(data.expenseAmount)} />
        <StatCard
          label="Resultado"
          value={formatClp(data.result)}
          tone={data.result >= 0 ? "good" : "bad"}
        />
        <StatCard
          label="Gastos en ejecución"
          value={formatClp(data.executionExpenseAmount)}
        />
      </section>

      <section className="rounded-xl border border-border bg-surface p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-sm">
            <span className="mb-1 block text-muted">Desde</span>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-muted">Hasta</span>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["today", "Hoy"],
                ["week", "Semana"],
                ["month", "Mes"],
                ["year", "Año"],
              ] as const
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                onClick={() => applyPreset(kind)}
                className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-strong hover:bg-hover"
              >
                {label}
              </button>
            ))}
          </div>
          <label className="block min-w-[180px] flex-1 text-sm">
            <span className="mb-1 block text-muted">Buscar</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Código o cliente…"
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-muted">Gráfico</span>
            <select
              value={granularity}
              onChange={(e) =>
                setGranularity(e.target.value as ExpenseGranularity)
              }
              className="rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
            >
              <option value="day">Día</option>
              <option value="week">Semana</option>
              <option value="month">Mes</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => openAdd("picker")}
            className="rounded-full bg-[#1a73e8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1765cc]"
          >
            + Agregar gasto
          </button>
        </div>

        {data.buckets.length > 0 ? (
          <div className="mt-4">
            <p className="mb-2 text-xs text-muted">
              Gastos del período en proyectos cerrados y en ejecución
            </p>
            <div className="flex h-28 items-end gap-1.5">
              {data.buckets.map((bucket) => (
                <div
                  key={bucket.key}
                  className="flex min-w-0 flex-1 flex-col items-center gap-1"
                  title={`${bucket.label}: ${formatClp(bucket.amount)}`}
                >
                  <div
                    className="w-full rounded-t bg-[#1a73e8]/80"
                    style={{
                      height: `${Math.max(8, (bucket.amount / maxBucket) * 100)}%`,
                    }}
                  />
                  <span className="truncate text-[10px] text-muted">
                    {bucket.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted">
            No hay gastos en este periodo.
          </p>
        )}
        {loading ? (
          <p className="mt-2 text-xs text-muted">Actualizando…</p>
        ) : null}
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold text-foreground">
            Proyectos en ejecución con presupuesto aprobado (
            {data.executionProjectCount})
          </h2>
          <p className="mt-1 text-xs text-muted">
            Se muestran por separado; sus gastos no afectan el resultado de
            proyectos cerrados.
          </p>
        </div>
        {data.executionRows.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted">
            No hay proyectos en ejecución con presupuesto aprobado en este
            momento.
          </p>
        ) : (
          <div className="crm-scroll overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-muted/80 text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Proyecto</th>
                  <th className="px-4 py-2.5 font-medium">Cliente</th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Presupuesto aprobado
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Gastos registrados
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Disponible
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Entradas
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.executionRows.map((row) => (
                  <tr
                    key={row.projectId}
                    className="border-b border-border/70 last:border-b-0 hover:bg-surface-muted/70"
                  >
                    <td
                      className="cursor-pointer px-4 py-2.5 font-medium text-primary"
                      onClick={() => setSelectedId(row.projectId)}
                    >
                      {formatEntityCode(row.publicCode)}
                    </td>
                    <td
                      className="cursor-pointer px-4 py-2.5 text-foreground"
                      onClick={() => setSelectedId(row.projectId)}
                    >
                      {row.clientName}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {formatClp(row.approvedBudget)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {formatClp(row.totalExpenses)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right tabular-nums font-medium ${
                        row.remainingBudget >= 0
                          ? "text-emerald-600"
                          : "text-danger"
                      }`}
                    >
                      {formatClp(row.remainingBudget)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-muted">
                      {row.expenseCount}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => openAdd(row.projectId)}
                        className="rounded-full px-3 py-1 text-xs font-medium text-primary-text hover:bg-primary-soft"
                      >
                        + Agregar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold text-foreground">
            Proyectos concretados
          </h2>
        </div>
        {data.rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted">
            No hay proyectos concretados en este rango.
          </p>
        ) : (
          <div className="crm-scroll overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-muted/80 text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Proyecto</th>
                  <th className="px-4 py-2.5 font-medium">Cliente</th>
                  <th className="px-4 py-2.5 font-medium">Cierre</th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Original
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Gastos
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Resultado
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Entradas
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr
                    key={row.projectId}
                    className="cursor-pointer border-b border-border/70 last:border-b-0 hover:bg-surface-muted/70"
                    onClick={() => setSelectedId(row.projectId)}
                  >
                    <td className="px-4 py-2.5 font-medium text-primary">
                      {formatEntityCode(row.publicCode)}
                    </td>
                    <td className="px-4 py-2.5 text-foreground">
                      {row.clientName}
                    </td>
                    <td className="px-4 py-2.5 text-muted">
                      {formatInTimeZone(new Date(row.closedAt), TZ, "dd/MM/yyyy")}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {formatClp(row.closedAmount)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {formatClp(row.totalExpenses)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right tabular-nums font-medium ${
                        row.netAmount >= 0 ? "text-emerald-600" : "text-danger"
                      }`}
                    >
                      {formatClp(row.netAmount)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-muted">
                      {row.expenseCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedRow ? (
        <ExpenseHistoryPanel
          row={selectedRow}
          expenses={selectedExpenses}
          onClose={() => setSelectedId(null)}
          onAdd={() => openAdd(selectedRow.projectId)}
          onEdit={openEdit}
          onDelete={setDeletingExpense}
          onClosedAmountSaved={load}
        />
      ) : null}

      {addingFor || editingExpense ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <button
            type="button"
            className="absolute inset-0 bg-black/35"
            aria-label="Cerrar"
            onClick={() => {
              setAddingFor(null);
              setEditingExpense(null);
            }}
          />
          <form
            onSubmit={(e) => void submitExpense(e)}
            className="relative z-10 w-full max-w-lg rounded-xl border border-border bg-surface p-5 shadow-xl"
          >
            <h3 className="text-base font-semibold text-foreground">
              {editingExpense ? "Editar gasto" : "Agregar gasto"}
            </h3>
            {addingFor === "picker" ? (
              <label className="mt-4 block text-sm">
                <span className="mb-1 block text-muted">Proyecto</span>
                <select
                  value={pickerProjectId}
                  onChange={(e) => setPickerProjectId(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
                >
                  {eligibleProjects.length === 0 ? (
                    <option value="">No hay proyectos elegibles</option>
                  ) : (
                    <>
                      {data.rows.length > 0 ? (
                        <optgroup label="Proyectos concretados">
                          {data.rows.map((row) => (
                            <option key={row.projectId} value={row.projectId}>
                              {formatEntityCode(row.publicCode)} ·{" "}
                              {row.clientName}
                            </option>
                          ))}
                        </optgroup>
                      ) : null}
                      {data.executionRows.length > 0 ? (
                        <optgroup label="En ejecución con presupuesto aprobado">
                          {data.executionRows.map((row) => (
                            <option key={row.projectId} value={row.projectId}>
                              {formatEntityCode(row.publicCode)} ·{" "}
                              {row.clientName}
                            </option>
                          ))}
                        </optgroup>
                      ) : null}
                    </>
                  )}
                </select>
              </label>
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
                  inputMode="decimal"
                  value={form.amount}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, amount: e.target.value }))
                  }
                  placeholder="0"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
                />
              </label>
              <label className="block text-sm sm:col-span-2">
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
              <label className="block text-sm sm:col-span-2">
                <span className="mb-1 block text-muted">Descripción</span>
                <input
                  value={form.description}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, description: e.target.value }))
                  }
                  placeholder="Opcional"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
                />
              </label>
            </div>
            {formError ? (
              <p className="mt-3 text-sm text-danger">{formError}</p>
            ) : null}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setAddingFor(null);
                  setEditingExpense(null);
                }}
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
      ) : null}

      {deletingExpense ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <button
            type="button"
            className="absolute inset-0 bg-black/35"
            aria-label="Cerrar"
            onClick={() => setDeletingExpense(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-border bg-surface p-5 shadow-xl">
            <h3 className="text-base font-semibold text-foreground">
              Eliminar gasto
            </h3>
            <p className="mt-2 text-sm text-muted-strong">
              ¿Seguro que quieres eliminar este gasto de{" "}
              <span className="font-medium text-foreground">
                {formatClp(deletingExpense.amount)}
              </span>
              ? Esta acción no se puede deshacer.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingExpense(null)}
                className="rounded-full border border-border px-4 py-2 text-sm text-muted-strong hover:bg-hover"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void confirmDeleteExpense()}
                className="rounded-full bg-[#d93025] px-4 py-2 text-sm font-medium text-white hover:bg-[#c5221f] disabled:opacity-60"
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

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad";
}) {
  return (
    <article className="rounded-xl border border-border bg-surface p-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">
        {label}
      </p>
      <p
        className={`mt-2 text-xl font-semibold tabular-nums ${
          tone === "good"
            ? "text-emerald-600"
            : tone === "bad"
              ? "text-danger"
              : "text-foreground"
        }`}
      >
        {value}
      </p>
    </article>
  );
}

function ExpenseHistoryPanel({
  row,
  expenses,
  onClose,
  onAdd,
  onEdit,
  onDelete,
  onClosedAmountSaved,
}: {
  row: ExpenseProjectRow | ExecutionExpenseProjectRow;
  expenses: SerializedExpense[];
  onClose: () => void;
  onAdd: () => void;
  onEdit: (expense: SerializedExpense) => void;
  onDelete: (expense: SerializedExpense) => void;
  onClosedAmountSaved: () => Promise<void>;
}) {
  return (
    <>
      <button
        type="button"
        className="fixed inset-0 z-40 bg-black/25"
        aria-label="Cerrar"
        onClick={onClose}
      />
      <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-border bg-surface shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">
              Historial de gastos
            </p>
            <h2 className="truncate text-lg font-semibold text-foreground">
              {formatEntityCode(row.publicCode)}
            </h2>
            <p className="truncate text-sm text-muted">{row.clientName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-2 py-1 text-lg leading-none text-muted hover:bg-hover"
            aria-label="Cerrar"
          >
            ×
          </button>
        </header>
        <div className="space-y-3 border-b border-border px-5 py-4 text-sm">
          {row.kind === "closed" ? (
            <ClosedAmountEditor
              key={row.projectId}
              row={row}
              onSaved={onClosedAmountSaved}
            />
          ) : (
            <p className="flex justify-between gap-3">
              <span className="text-muted">Presupuesto aprobado</span>
              <span className="tabular-nums">
                {formatClp(row.approvedBudget)}
              </span>
            </p>
          )}
          <p className="flex justify-between gap-3">
            <span className="text-muted">Gastos</span>
            <span className="tabular-nums">{formatClp(row.totalExpenses)}</span>
          </p>
          {row.kind === "closed" ? (
            <p className="flex justify-between gap-3 font-medium">
              <span>Resultado</span>
              <span
                className={`tabular-nums ${
                  row.netAmount >= 0 ? "text-emerald-600" : "text-danger"
                }`}
              >
                {formatClp(row.netAmount)}
              </span>
            </p>
          ) : (
            <p className="flex justify-between gap-3 font-medium">
              <span>Disponible</span>
              <span
                className={`tabular-nums ${
                  row.remainingBudget >= 0 ? "text-emerald-600" : "text-danger"
                }`}
              >
                {formatClp(row.remainingBudget)}
              </span>
            </p>
          )}
          <Link
            href={`/proyectos/${row.projectId}`}
            className="inline-block text-sm text-primary hover:underline"
          >
            Abrir ficha del proyecto
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-medium text-foreground">Entradas</h3>
            <button
              type="button"
              onClick={onAdd}
              className="rounded-full bg-[#1a73e8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1765cc]"
            >
              + Agregar
            </button>
          </div>
          {expenses.length === 0 ? (
            <p className="text-sm text-muted">Aún no hay gastos registrados.</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {expenses.map((expense) => (
                <li key={expense.id} className="px-3 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">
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
                        <p className="mt-1 text-sm text-muted-strong">
                          {expense.description}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => onEdit(expense)}
                        className="rounded-full px-2 py-1 text-xs text-primary-text hover:bg-primary-soft"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(expense)}
                        className="rounded-full px-2 py-1 text-xs text-danger hover:bg-danger-soft"
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </>
  );
}

type ReferenceQuote = {
  id: string;
  label: string;
  totalNeto: number;
  includeIva: boolean;
  totalConIva: number;
};

/**
 * Monto de cierre con opción de corregirlo. El cambio exige un motivo y queda
 * en el historial del proyecto. Muestra la cotización de cierre (o la
 * aceptada) como referencia para tomar su total con un clic.
 */
function ClosedAmountEditor({
  row,
  onSaved,
}: {
  row: ExpenseProjectRow;
  onSaved: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState<ReferenceQuote | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const parsedAmount = amount.trim() ? parseDecimalNumber(amount, 2) : null;

  async function open() {
    setEditing(true);
    setAmount(formatDecimalInput(row.closedAmount, 2));
    setReason("");
    setError(null);
    setSavedNote(null);
    setLoadingQuote(true);
    try {
      const res = await fetch(
        `/api/projects/${row.projectId}/quotes?withTotals=1`,
      );
      const json = (await res.json()) as {
        quotes?: Array<{
          id: string;
          title: string;
          quoteCode?: string | null;
          commercialStatus?: string | null;
          totalNeto?: number;
          includeIva?: boolean;
          totalConIva?: number;
        }>;
      };
      const list = json.quotes ?? [];
      const quote =
        (row.closedQuoteId
          ? list.find((q) => q.id === row.closedQuoteId)
          : undefined) ?? list.find((q) => q.commercialStatus === "ACCEPTED");
      setReference(
        quote
          ? {
              id: quote.id,
              label: quote.quoteCode
                ? formatQuoteCodeLabel(quote.quoteCode)
                : quote.title,
              totalNeto: quote.totalNeto ?? 0,
              includeIva: Boolean(quote.includeIva),
              totalConIva: quote.totalConIva ?? quote.totalNeto ?? 0,
            }
          : null,
      );
    } catch {
      setReference(null);
    } finally {
      setLoadingQuote(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (parsedAmount == null) {
      setError("Ingresa un monto válido");
      return;
    }
    if (reason.trim().length < 3) {
      setError("Indica el motivo del cambio");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${row.projectId}/closed-amount`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: parsedAmount, reason: reason.trim() }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "No se pudo actualizar el monto");
        return;
      }
      setEditing(false);
      setSavedNote("Monto actualizado. El cambio quedó en el historial.");
      await onSaved();
    } catch {
      setError("Error de red");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <div className="space-y-1">
        <p className="flex items-center justify-between gap-3">
          <span className="text-muted">Monto de cierre</span>
          <span className="flex items-center gap-2">
            <span className="tabular-nums">{formatClp(row.closedAmount)}</span>
            <button
              type="button"
              onClick={() => void open()}
              className="rounded-full px-2 py-0.5 text-xs text-primary-text hover:bg-primary-soft"
            >
              Corregir
            </button>
          </span>
        </p>
        {savedNote ? (
          <p className="text-xs text-emerald-600">{savedNote}</p>
        ) : null}
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void save(e)}
      className="space-y-3 rounded-lg border border-border bg-surface-muted/60 p-3"
    >
      <p className="text-xs font-medium uppercase tracking-wide text-muted">
        Corregir monto de cierre
      </p>
      <p className="text-xs text-muted">
        Actual: <span className="tabular-nums">{formatClp(row.closedAmount)}</span>
      </p>
      {loadingQuote ? (
        <p className="text-xs text-muted">Buscando cotización de cierre…</p>
      ) : reference ? (
        <div className="space-y-1.5 rounded-md border border-border bg-surface px-2.5 py-2 text-xs">
          <p className="text-muted-strong">
            Cotización {reference.label}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() =>
                setAmount(formatDecimalInput(reference.totalNeto, 2))
              }
              className="rounded-full border border-border px-2.5 py-1 tabular-nums hover:border-primary"
            >
              Usar neto {formatClp(reference.totalNeto)}
            </button>
            {reference.includeIva ? (
              <button
                type="button"
                onClick={() =>
                  setAmount(formatDecimalInput(reference.totalConIva, 2))
                }
                className="rounded-full border border-border px-2.5 py-1 tabular-nums hover:border-primary"
              >
                Usar con IVA {formatClp(reference.totalConIva)}
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted">
          Este proyecto no tiene una cotización de cierre asociada.
        </p>
      )}
      <label className="block text-sm">
        <span className="mb-1 block text-muted">Monto correcto</span>
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 tabular-nums text-foreground outline-none focus:border-primary"
        />
        <span className="mt-1 block text-xs text-muted">
          {parsedAmount != null ? formatClp(parsedAmount) : "Monto no válido"}
        </span>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-muted">Motivo del cambio</span>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          maxLength={500}
          placeholder="Ej.: error de tipeo al cerrar la tarjeta"
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary"
        />
      </label>
      {error ? <p className="text-xs text-danger">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => setEditing(false)}
          className="rounded-full border border-border px-3 py-1.5 text-xs text-muted-strong hover:bg-hover"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={saving}
          className="rounded-full bg-[#1a73e8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1765cc] disabled:opacity-60"
        >
          {saving ? "Guardando…" : "Guardar cambio"}
        </button>
      </div>
    </form>
  );
}
