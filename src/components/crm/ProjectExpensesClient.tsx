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
import { ClosedAmountEditor } from "@/components/crm/ClosedAmountEditor";
import {
  ExpenseAttachmentList,
  ExpenseAttachmentPicker,
  uploadExpenseAttachments,
} from "@/components/crm/ExpenseAttachments";
import { EntryTypeSwitch } from "@/components/crm/ProjectExpensesPanel";
import { ProjectPurchaseOrdersSection } from "@/components/crm/ProjectPurchaseOrdersSection";
import { ProjectPaymentsSection } from "@/components/crm/ProjectPaymentsSection";
import type { SerializedPayment } from "@/lib/crm/project-payments";
import {
  ListPagination,
  ListSearchInput,
  usePagination,
} from "@/components/crm/ListPagination";
import {
  entityCodeSearchText,
  projectDisplayName,
  shortEntityCode,
} from "@/lib/crm/project-codes";
import { EntityCode } from "@/components/crm/EntityCode";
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
  const zoned = new Date(formatInTimeZone(now, TZ, "yyyy-MM-dd") + "T12:00:00");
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
  invoiceNumber: string;
};

function emptyExpenseForm(): ExpenseFormState {
  return {
    amount: "",
    description: "",
    category: "OTROS",
    expenseDate: todayInputValue(),
    invoiceNumber: "",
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
  const [editingExpense, setEditingExpense] =
    useState<SerializedExpense | null>(null);
  const [deletingExpense, setDeletingExpense] =
    useState<SerializedExpense | null>(null);
  const [form, setForm] = useState<ExpenseFormState>(emptyExpenseForm());
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pickerProjectId, setPickerProjectId] = useState("");
  const [purchaseOrderSignal, setPurchaseOrderSignal] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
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
  const selectedPayments = selectedId
    ? (data.paymentsByProject?.[selectedId] ?? [])
    : [];

  const maxBucket = Math.max(1, ...data.buckets.map((b) => b.amount));

  const [closedQuery, setClosedQuery] = useState("");
  const [executionQuery, setExecutionQuery] = useState("");
  const filteredClosedRows = useMemo(
    () => filterExpenseRows(data.rows, closedQuery),
    [data.rows, closedQuery],
  );
  const filteredExecutionRows = useMemo(
    () => filterExpenseRows(data.executionRows, executionQuery),
    [data.executionRows, executionQuery],
  );
  const closedPagination = usePagination(filteredClosedRows, {
    resetKey: closedQuery,
  });
  const executionPagination = usePagination(filteredExecutionRows, {
    resetKey: executionQuery,
  });

  function applyPreset(kind: "today" | "week" | "month" | "year") {
    setTo(todayInputValue());
    if (kind === "today") setFrom(todayInputValue());
    if (kind === "week") setFrom(startOfWeekInputValue());
    if (kind === "month") setFrom(startOfMonthInputValue());
    if (kind === "year") setFrom(startOfYearInputValue());
  }

  function openAdd(projectId: string | "picker") {
    setAddingFor(projectId);
    setFiles([]);
    setEditingExpense(null);
    setForm(emptyExpenseForm());
    setFormError(null);
    setPickerProjectId(
      projectId === "picker" ? (eligibleProjects[0]?.projectId ?? "") : "",
    );
  }

  function openEdit(expense: SerializedExpense) {
    setEditingExpense(expense);
    setFiles([]);
    setAddingFor(null);
    setForm({
      amount: formatDecimalInput(expense.amount, 2),
      description: expense.description,
      category: expense.category,
      invoiceNumber: expense.invoiceNumber,
      expenseDate: formatInTimeZone(
        new Date(expense.expenseDate),
        TZ,
        "yyyy-MM-dd",
      ),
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
        setAttachmentError(
          await uploadExpenseAttachments(projectId, json.expense.id, files),
        );
      }
      setFiles([]);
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
      {attachmentError ? (
        <p className="rounded-lg border border-danger/40 bg-danger-soft px-3 py-2 text-sm text-danger">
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
      {error ? (
        <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Proyectos concretados"
          value={String(data.projectCount)}
        />
        <StatCard
          label="Monto original"
          value={formatClp(data.originalAmount)}
        />
        <StatCard
          label="Pagos recibidos"
          value={formatClp(data.paidAmount ?? 0)}
          tone="good"
        />
        <StatCard
          label="Por cobrar a clientes"
          value={formatClp(data.pendingAmount ?? 0)}
          tone={(data.pendingAmount ?? 0) > 0 ? "warn" : undefined}
        />
        <StatCard label="Gastos" value={formatClp(data.expenseAmount)} />
        <StatCard
          label="Disponible (pagos − gastos)"
          value={formatClp(data.availableAmount ?? 0)}
          tone={(data.availableAmount ?? 0) >= 0 ? "good" : "bad"}
        />
        <StatCard
          label="Resultado"
          value={formatClp(data.result)}
          tone={data.result >= 0 ? "good" : "bad"}
        />
        <StatCard
          label="Gastos en ejecución"
          value={formatClp(data.executionExpenseAmount)}
        />
        <StatCard
          label="Gastos generales de la empresa"
          value={formatClp(data.generalExpenseAmount ?? 0)}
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
              placeholder="Proyecto, cliente o código…"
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
            className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover"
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
                    className="w-full rounded-t bg-brand/80"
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
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Proyectos en ejecución con presupuesto aprobado (
              {data.executionProjectCount})
            </h2>
            <p className="mt-1 text-xs text-muted">
              Se muestran por separado; sus gastos no afectan el resultado de
              proyectos cerrados.
            </p>
          </div>
          {data.executionRows.length > 0 ? (
            <ListSearchInput
              value={executionQuery}
              onChange={setExecutionQuery}
              label="Buscar proyectos en ejecución"
              placeholder="Buscar código o cliente…"
              className="w-full sm:w-64"
            />
          ) : null}
        </div>
        {data.executionRows.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted">
            No hay proyectos en ejecución con presupuesto aprobado en este
            momento.
          </p>
        ) : filteredExecutionRows.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted">
            Ningún proyecto en ejecución coincide con la búsqueda.
          </p>
        ) : (
          <>
            <div className="crm-scroll max-h-[28rem] overflow-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-border bg-surface-muted text-muted">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Proyecto</th>
                    <th className="px-4 py-2.5 font-medium">Cliente</th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Presupuesto aprobado
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Pagado
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Por cobrar
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Gastos registrados
                    </th>
                    <th
                      className="px-4 py-2.5 text-right font-medium"
                      title="Pagado por el cliente − gastos"
                    >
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
                  {executionPagination.pageItems.map((row) => (
                    <tr
                      key={row.projectId}
                      className="border-b border-border/70 last:border-b-0 hover:bg-surface-muted/70"
                    >
                      <td
                        className="cursor-pointer px-4 py-2.5 font-medium text-foreground"
                        onClick={() => setSelectedId(row.projectId)}
                      >
                        <span className="flex items-center gap-2">
                          <span>{projectDisplayName(row)}</span>
                          <EntityCode code={row.publicCode} />
                        </span>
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
                      <PaidCells row={row} />
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {formatClp(row.totalExpenses)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right tabular-nums font-medium ${
                          row.cashAvailable >= 0
                            ? "text-success"
                            : "text-danger"
                        }`}
                      >
                        {formatClp(row.cashAvailable)}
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
            <ListPagination
              pagination={executionPagination}
              itemLabel="proyectos"
            />
          </>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold text-foreground">
            Proyectos concretados ({data.rows.length})
          </h2>
          {data.rows.length > 0 ? (
            <ListSearchInput
              value={closedQuery}
              onChange={setClosedQuery}
              label="Buscar proyectos concretados"
              placeholder="Buscar código o cliente…"
              className="w-full sm:w-64"
            />
          ) : null}
        </div>
        {data.rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted">
            No hay proyectos concretados en este rango.
          </p>
        ) : filteredClosedRows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted">
            Ningún proyecto concretado coincide con la búsqueda.
          </p>
        ) : (
          <>
            <div className="crm-scroll max-h-[28rem] overflow-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-border bg-surface-muted text-muted">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Proyecto</th>
                    <th className="px-4 py-2.5 font-medium">Cliente</th>
                    <th className="px-4 py-2.5 font-medium">Cierre</th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Original
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Pagado
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Por cobrar
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Gastos
                    </th>
                    <th
                      className="px-4 py-2.5 text-right font-medium"
                      title="Pagado por el cliente − gastos"
                    >
                      Disponible
                    </th>
                    <th
                      className="px-4 py-2.5 text-right font-medium"
                      title="Monto original − gastos"
                    >
                      Resultado
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Entradas
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {closedPagination.pageItems.map((row) => (
                    <tr
                      key={row.projectId}
                      className="cursor-pointer border-b border-border/70 last:border-b-0 hover:bg-surface-muted/70"
                      onClick={() => setSelectedId(row.projectId)}
                    >
                      <td className="px-4 py-2.5 font-medium text-foreground">
                        <span className="flex items-center gap-2">
                          <span>{projectDisplayName(row)}</span>
                          <EntityCode code={row.publicCode} />
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-foreground">
                        {row.clientName}
                      </td>
                      <td className="px-4 py-2.5 text-muted">
                        {formatInTimeZone(
                          new Date(row.closedAt),
                          TZ,
                          "dd/MM/yyyy",
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {formatClp(row.closedAmount)}
                      </td>
                      <PaidCells row={row} />
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {formatClp(row.totalExpenses)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right tabular-nums ${
                          row.cashAvailable >= 0
                            ? "text-success"
                            : "text-danger"
                        }`}
                      >
                        {formatClp(row.cashAvailable)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right tabular-nums font-medium ${
                          row.netAmount >= 0
                            ? "text-success"
                            : "text-danger"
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
            <ListPagination
              pagination={closedPagination}
              itemLabel="proyectos"
            />
          </>
        )}
      </section>

      {selectedRow ? (
        <ExpenseHistoryPanel
          row={selectedRow}
          expenses={selectedExpenses}
          payments={selectedPayments}
          onClose={() => setSelectedId(null)}
          onAdd={() => openAdd(selectedRow.projectId)}
          onEdit={openEdit}
          onDelete={setDeletingExpense}
          onClosedAmountSaved={load}
          purchaseOrderSignal={purchaseOrderSignal}
          onPurchaseOrderSignalHandled={() => setPurchaseOrderSignal(0)}
          onPurchaseOrdersChanged={() => void load()}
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
            {!editingExpense ? (
              <EntryTypeSwitch
                onPurchaseOrder={() => {
                  const projectId =
                    addingFor === "picker" ? pickerProjectId : addingFor;
                  if (!projectId) {
                    setFormError("Selecciona un proyecto");
                    return;
                  }
                  setAddingFor(null);
                  setSelectedId(projectId);
                  setPurchaseOrderSignal(Date.now());
                }}
              />
            ) : null}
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
                              {projectDisplayName(row)} · {row.clientName} (
                              {shortEntityCode(row.publicCode)})
                            </option>
                          ))}
                        </optgroup>
                      ) : null}
                      {data.executionRows.length > 0 ? (
                        <optgroup label="En ejecución con presupuesto aprobado">
                          {data.executionRows.map((row) => (
                            <option key={row.projectId} value={row.projectId}>
                              {projectDisplayName(row)} · {row.clientName} (
                              {shortEntityCode(row.publicCode)})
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
              <div className="sm:col-span-2">
                <ExpenseAttachmentPicker
                  files={files}
                  onChange={setFiles}
                  existingCount={editingExpense?.attachments.length ?? 0}
                />
              </div>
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
                className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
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

function filterExpenseRows<
  T extends { publicCode: string; clientName: string; title?: string | null },
>(rows: T[], query: string): T[] {
  const q = query.trim().toLowerCase().replace(/^#/, "");
  if (!q) return rows;
  return rows.filter((row) =>
    `${entityCodeSearchText(row.publicCode)} ${row.clientName} ${row.title ?? ""}`
      .toLowerCase()
      .includes(q),
  );
}

function PaidCells({
  row,
}: {
  row: { totalPaid: number; pendingCollection: number };
}) {
  return (
    <>
      <td className="px-4 py-2.5 text-right tabular-nums text-success">
        {formatClp(row.totalPaid)}
      </td>
      <td
        className={`px-4 py-2.5 text-right tabular-nums ${row.pendingCollection > 0 ? "text-warning" : "text-muted"}`}
        title={row.pendingCollection < 0 ? "Pagado de más" : undefined}
      >
        {row.pendingCollection < 0 ? "+" : ""}
        {formatClp(Math.abs(row.pendingCollection))}
      </td>
    </>
  );
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad" | "warn";
}) {
  return (
    <article className="rounded-2xl border border-border bg-surface px-5 py-4">
      <p className="text-xs font-medium text-muted">
        {label}
      </p>
      <p
        className={`mt-2 text-xl font-semibold tabular-nums ${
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
    </article>
  );
}

function ExpenseHistoryPanel({
  row,
  expenses,
  payments,
  onClose,
  onAdd,
  onEdit,
  onDelete,
  onClosedAmountSaved,
  purchaseOrderSignal,
  onPurchaseOrderSignalHandled,
  onPurchaseOrdersChanged,
}: {
  purchaseOrderSignal: number;
  onPurchaseOrderSignalHandled: () => void;
  onPurchaseOrdersChanged: () => void;
  row: ExpenseProjectRow | ExecutionExpenseProjectRow;
  expenses: SerializedExpense[];
  payments: SerializedPayment[];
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
              Pagos y gastos
            </p>
            <h2 className="flex min-w-0 items-center gap-2 text-lg font-semibold text-foreground">
              <span className="truncate">{projectDisplayName(row)}</span>
              <EntityCode code={row.publicCode} />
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
              projectId={row.projectId}
              closedAmount={row.closedAmount}
              closedQuoteId={row.closedQuoteId}
              onSaved={() => void onClosedAmountSaved()}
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
            <span className="text-muted">Pagado por el cliente</span>
            <span className="tabular-nums text-success">
              {formatClp(row.totalPaid)}
            </span>
          </p>
          <p className="flex justify-between gap-3">
            <span className="text-muted">
              {row.pendingCollection < 0 ? "Pagado de más" : "Por cobrar"}
            </span>
            <span
              className={`tabular-nums ${row.pendingCollection > 0 ? "text-warning" : ""}`}
            >
              {formatClp(Math.abs(row.pendingCollection))}
            </span>
          </p>
          <p className="flex justify-between gap-3">
            <span className="text-muted">Gastos</span>
            <span className="tabular-nums">{formatClp(row.totalExpenses)}</span>
          </p>
          <p className="flex justify-between gap-3 font-medium">
            <span title="Pagado por el cliente − gastos">Disponible</span>
            <span
              className={`tabular-nums ${
                row.cashAvailable >= 0 ? "text-success" : "text-danger"
              }`}
            >
              {formatClp(row.cashAvailable)}
            </span>
          </p>
          {row.kind === "closed" ? (
            <p className="flex justify-between gap-3">
              <span className="text-muted">Resultado (monto − gastos)</span>
              <span
                className={`tabular-nums ${
                  row.netAmount >= 0 ? "text-success" : "text-danger"
                }`}
              >
                {formatClp(row.netAmount)}
              </span>
            </p>
          ) : (
            <p className="flex justify-between gap-3">
              <span className="text-muted">Presupuesto − gastos</span>
              <span
                className={`tabular-nums ${
                  row.remainingBudget >= 0 ? "text-success" : "text-danger"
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
          <div className="mb-5">
            <ProjectPaymentsSection
              key={row.projectId}
              projectId={row.projectId}
              payments={payments}
              canAdd
              pendingCollection={row.pendingCollection}
              compact
              onChanged={onPurchaseOrdersChanged}
            />
          </div>
          <div className="mb-5">
            <ProjectPurchaseOrdersSection
              key={row.projectId}
              projectId={row.projectId}
              projectLabel={`${projectDisplayName(row)} · ${row.clientName}`}
              compact
              openNewSignal={purchaseOrderSignal}
              onOpenNewHandled={onPurchaseOrderSignalHandled}
              previewFrom="gastos"
              onChanged={onPurchaseOrdersChanged}
            />
          </div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-medium text-foreground">Gastos</h3>
            <button
              type="button"
              onClick={onAdd}
              className="rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover"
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
                      <ExpenseAttachmentList
                        projectId={row.projectId}
                        expense={expense}
                        onChanged={onPurchaseOrdersChanged}
                      />
                    </div>
                    <div className="flex shrink-0 gap-0.5">
                      <button
                        type="button"
                        onClick={() => onEdit(expense)}
                        className="rounded-full p-1.5 text-primary-text hover:bg-primary-soft"
                        aria-label="Editar gasto"
                        title="Editar gasto"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(expense)}
                        className="rounded-full p-1.5 text-danger hover:bg-danger-soft"
                        aria-label="Eliminar gasto"
                        title="Eliminar gasto"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M3 6h18" />
                          <path d="M8 6V4h8v2" />
                          <path d="M19 6l-1 14H6L5 6" />
                        </svg>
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

