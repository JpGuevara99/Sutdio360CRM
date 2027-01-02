"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { EntityCode } from "@/components/crm/EntityCode";
import { PencilIcon, TrashIcon } from "@/components/crm/LineIcons";
import {
  ListPagination,
  ListSearchInput,
  usePagination,
} from "@/components/crm/ListPagination";
import type { OptimizerProjectOption } from "@/components/crm/ProjectPicker";
import { PurchaseAssignModal } from "@/components/crm/PurchaseAssignModal";
import { PurchaseFormModal } from "@/components/crm/PurchaseFormModal";
import {
  PRIMARY_BUTTON,
  PurchaseModal,
  PurchaseTotal,
  SECONDARY_BUTTON,
  purchaseDay,
  purchaseDocText,
} from "@/components/crm/purchase-ui";
import { PROJECT_EXPENSE_CATEGORY_LABELS, formatClp } from "@/lib/crm/labels";
import {
  GENERAL_EXPENSE_CATEGORY_LABELS,
  PURCHASE_ASSIGNMENT_LABELS,
  purchaseAmount,
  type SerializedPurchase,
} from "@/lib/crm/purchases";
import type { PurchaseAssignment } from "@/lib/crm/types";

const TZ = "America/Santiago";
const FILTERS = Object.keys(PURCHASE_ASSIGNMENT_LABELS) as PurchaseAssignment[];

type ImportResponse = {
  error?: string;
  purchases?: SerializedPurchase[];
  alreadyThere?: number;
  linked?: number;
  errors?: string[];
};
type ImportReport = { ok: boolean; text: string; errors: string[] };

const normalize = (text: string) =>
  text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

function monthLabel(month: string): string {
  const label = new Date(`${month}-15T12:00:00Z`).toLocaleDateString("es-CL", {
    month: "long",
    year: "numeric",
    timeZone: TZ,
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** El SII entrega el archivo en UTF-8 o en Latin-1 según el caso. */
async function readCsv(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function PurchasesClient({
  initialPurchases,
  assignableProjects,
  projects,
}: {
  initialPurchases: SerializedPurchase[];
  /** Proyectos que admiten gastos */
  assignableProjects: OptimizerProjectOption[];
  /** Todos, para mostrar el nombre de los ya asignados */
  projects: OptimizerProjectOption[];
}) {
  const [purchases, setPurchases] = useState(initialPurchases);
  const [filter, setFilter] = useState<PurchaseAssignment>("PENDIENTE");
  const [month, setMonth] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [assigning, setAssigning] = useState<SerializedPurchase[] | null>(null);
  const [form, setForm] = useState<{
    purchase: SerializedPurchase | null;
  } | null>(null);
  const [deleting, setDeleting] = useState<SerializedPurchase | null>(null);
  const [importing, setImporting] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const projectById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects],
  );
  const months = useMemo(
    () =>
      [...new Set(purchases.map((p) => p.issueDate.slice(0, 7)))]
        .sort()
        .reverse(),
    [purchases],
  );
  const inMonth = useMemo(
    () => purchases.filter((p) => !month || p.issueDate.startsWith(month)),
    [purchases, month],
  );
  const totals = useMemo(() => {
    const result = Object.fromEntries(
      FILTERS.map((id) => [id, { count: 0, amount: 0 }]),
    ) as Record<PurchaseAssignment, { count: number; amount: number }>;
    for (const p of inMonth) {
      result[p.assignment].count += 1;
      result[p.assignment].amount += purchaseAmount(p);
    }
    return result;
  }, [inMonth]);
  const visible = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return inMonth.filter((p) => {
      if (p.assignment !== filter) return false;
      const project = p.projectId ? projectById.get(p.projectId) : null;
      const hay = normalize(
        `${p.supplierName} ${p.supplierRut} ${p.supplierRut.replace(/\./g, "")} ${p.folio} ${p.note} ${p.total} ${project?.label ?? ""}`,
      );
      return words.every((w) => hay.includes(w));
    });
  }, [inMonth, filter, query, projectById]);
  const pagination = usePagination(visible, {
    initialPageSize: 20,
    resetKey: `${filter}|${month}|${query}`,
  });
  const selection = visible.filter((p) => selected.has(p.id));
  const pageSelected =
    pagination.pageItems.length > 0 &&
    pagination.pageItems.every((p) => selected.has(p.id));

  function merge(updated: SerializedPurchase[]) {
    if (updated.length === 0) return;
    setPurchases((prev) => {
      const byId = new Map(prev.map((p) => [p.id, p]));
      for (const p of updated) byId.set(p.id, p);
      return [...byId.values()].sort((a, b) =>
        b.issueDate.localeCompare(a.issueDate),
      );
    });
  }

  function toggle(ids: string[], on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function importFiles(files: File[]) {
    if (files.length === 0) return;
    setImporting(true);
    setReport(null);
    let created = 0;
    let existing = 0;
    let linked = 0;
    const errors: string[] = [];
    for (const file of files) {
      const prefix = files.length > 1 ? `${file.name}: ` : "";
      try {
        const res = await fetch("/api/purchases/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            csv: await readCsv(file),
            fileName: file.name.slice(0, 200),
          }),
        });
        const json = (await res.json().catch(() => ({}))) as ImportResponse;
        if (!res.ok || !json.purchases) {
          errors.push(prefix + (json.error ?? "No se pudo importar"));
          continue;
        }
        merge(json.purchases);
        created += json.purchases.length;
        existing += json.alreadyThere ?? 0;
        linked += json.linked ?? 0;
        errors.push(...(json.errors ?? []).map((e) => prefix + e));
      } catch {
        errors.push(`${prefix}Error de red`);
      }
    }
    setImporting(false);
    if (fileRef.current) fileRef.current.value = "";
    const parts = [
      count(created, "compra nueva", "compras nuevas"),
      existing > 0
        ? count(existing, "ya estaba", "ya estaban")
        : null,
      linked > 0
        ? `${count(linked, "se enlazó", "se enlazaron")} con gastos que ya tenías anotados`
        : null,
    ].filter(Boolean);
    setReport({
      ok: created + existing > 0,
      text:
        created + existing > 0
          ? parts.join(" · ")
          : "No se importó ninguna compra",
      errors,
    });
    if (created > linked) setFilter("PENDIENTE");
  }

  async function confirmDelete() {
    if (!deleting) return;
    setError(null);
    try {
      const res = await fetch(`/api/purchases/${deleting.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setError(json.error ?? "No se pudo eliminar la compra");
      } else {
        setPurchases((prev) => prev.filter((p) => p.id !== deleting.id));
      }
    } catch {
      setError("Error de red");
    }
    setDeleting(null);
  }

  /** Última asignación del mismo proveedor, para partir con el mismo destino. */
  function suggestionFor(list: SerializedPurchase[]) {
    const rut = list[0]?.supplierRut;
    if (!rut || list.some((p) => p.supplierRut !== rut)) return null;
    return (
      purchases
        .filter(
          (p) =>
            p.supplierRut === rut &&
            (p.assignment === "PROYECTO" || p.assignment === "GENERAL"),
        )
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null
    );
  }

  function actions(p: SerializedPurchase) {
    return (
      <div className="flex shrink-0 items-center justify-end gap-0.5">
        {p.assignment === "PENDIENTE" ? (
          <button
            type="button"
            onClick={() => setAssigning([p])}
            className="rounded-full bg-primary-soft px-3 py-1.5 text-xs font-medium text-primary-text hover:bg-brand hover:text-white"
          >
            Asignar
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setAssigning([p])}
            className="rounded-full p-1.5 text-primary-text hover:bg-primary-soft"
            aria-label={`Cambiar destino de ${p.supplierName}`}
            title="Cambiar destino"
          >
            <PencilIcon />
          </button>
        )}
        {p.source === "MANUAL" && p.assignment === "PENDIENTE" ? (
          <>
            <button
              type="button"
              onClick={() => setForm({ purchase: p })}
              className="rounded-full p-1.5 text-primary-text hover:bg-primary-soft"
              aria-label={`Editar compra de ${p.supplierName}`}
              title="Editar compra"
            >
              <PencilIcon />
            </button>
            <button
              type="button"
              onClick={() => setDeleting(p)}
              className="rounded-full p-1.5 text-danger hover:bg-danger-soft"
              aria-label={`Eliminar compra de ${p.supplierName}`}
              title="Eliminar compra"
            >
              <TrashIcon />
            </button>
          </>
        ) : null}
      </div>
    );
  }

  function destination(p: SerializedPurchase) {
    if (p.assignment === "GENERAL" && p.generalCategory) {
      return GENERAL_EXPENSE_CATEGORY_LABELS[p.generalCategory];
    }
    if (p.assignment !== "PROYECTO" || !p.projectId) return null;
    const project = projectById.get(p.projectId);
    return (
      <>
        {project ? (
          <Link
            href={`/proyectos/${p.projectId}#gastos`}
            className="hover:text-primary-text hover:underline"
          >
            {project.clientName}
            {project.title ? ` · ${project.title}` : ""}{" "}
            <EntityCode code={project.publicCode} />
          </Link>
        ) : (
          "Proyecto en la papelera"
        )}
        {p.projectCategory ? (
          <span className="block text-xs text-muted">
            {PROJECT_EXPENSE_CATEGORY_LABELS[p.projectCategory]}
          </span>
        ) : null}
      </>
    );
  }

  const showDestination = filter === "PROYECTO" || filter === "GENERAL";

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {FILTERS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => {
              setFilter(id);
              setSelected(new Set());
            }}
            className={`rounded-2xl border bg-surface px-4 py-3 text-left transition sm:px-5 sm:py-4 ${
              filter === id
                ? "border-primary ring-1 ring-primary"
                : "border-border hover:border-primary"
            }`}
          >
            <span className="block text-xs font-medium text-muted">
              {PURCHASE_ASSIGNMENT_LABELS[id]}
            </span>
            <span
              className={`mt-1 block truncate text-base font-semibold tabular-nums sm:text-xl ${
                id === "PENDIENTE" && totals[id].count > 0
                  ? "text-warning"
                  : "text-foreground"
              }`}
            >
              {formatClp(totals[id].amount)}
            </span>
            <span className="block text-xs text-muted">
              {count(totals[id].count, "compra", "compras")}
            </span>
          </button>
        ))}
      </section>

      {report ? (
        <div
          role="status"
          className={`rounded-lg px-3 py-2 text-sm ${
            report.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger"
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <p className="font-medium">{report.text}</p>
            <button
              type="button"
              onClick={() => setReport(null)}
              className="text-xs underline"
            >
              Cerrar
            </button>
          </div>
          {report.errors.length > 0 ? (
            <ul className="mt-1 max-h-32 overflow-y-auto text-danger">
              {report.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <h2 className="mr-auto text-sm font-semibold text-foreground">
            {PURCHASE_ASSIGNMENT_LABELS[filter]} ({visible.length})
          </h2>
          <ListSearchInput
            value={query}
            onChange={setQuery}
            label="Buscar compras"
            placeholder="Proveedor, RUT o número…"
            className="w-full sm:w-64"
          />
          <select
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="Mes"
            className="h-8 rounded-lg border border-border bg-surface px-2 text-sm text-foreground outline-none focus:border-primary"
          >
            <option value="">Todos los meses</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv,text/plain"
            multiple
            className="hidden"
            aria-label="Archivo del SII"
            onChange={(e) => void importFiles([...(e.target.files ?? [])])}
          />
          <button
            type="button"
            onClick={() => setForm({ purchase: null })}
            className={SECONDARY_BUTTON}
          >
            + Agregar compra
          </button>
          <button
            type="button"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
            className={PRIMARY_BUTTON}
          >
            {importing ? "Importando…" : "Importar del SII"}
          </button>
        </div>

        {selection.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3 border-b border-border bg-primary-soft px-4 py-2 text-sm text-primary-text">
            <span className="tabular-nums">
              {count(selection.length, "seleccionada", "seleccionadas")} ·{" "}
              {formatClp(
                selection.reduce((sum, p) => sum + purchaseAmount(p), 0),
              )}
            </span>
            <button
              type="button"
              onClick={() => setAssigning(selection)}
              className="rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover"
            >
              Asignar juntas
            </button>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="text-xs underline"
            >
              Quitar selección
            </button>
          </div>
        ) : null}

        {purchases.length === 0 ? (
          <div className="mx-auto max-w-lg px-4 py-12 text-center text-sm text-muted-strong">
            <p className="font-medium text-foreground">Aún no hay compras</p>
            <p className="mt-2">
              En el SII entra a Registro de Compras y Ventas, elige el mes, abre
              Compras y descarga el detalle. Luego súbelo aquí con Importar del
              SII.
            </p>
          </div>
        ) : visible.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-muted">
            {query || month
              ? "Ninguna compra coincide."
              : filter === "PENDIENTE"
                ? "Todo asignado."
                : "No hay compras aquí."}
          </p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-muted text-muted">
                  <tr>
                    <th className="w-10 px-4 py-2.5">
                      <input
                        type="checkbox"
                        checked={pageSelected}
                        onChange={(e) =>
                          toggle(
                            pagination.pageItems.map((p) => p.id),
                            e.target.checked,
                          )
                        }
                        aria-label="Seleccionar la página"
                        className="h-4 w-4 accent-primary"
                      />
                    </th>
                    <th className="px-4 py-2.5 font-medium">Fecha</th>
                    <th className="px-4 py-2.5 font-medium">Proveedor</th>
                    <th className="px-4 py-2.5 font-medium">Documento</th>
                    {showDestination ? (
                      <th className="px-4 py-2.5 font-medium">Destino</th>
                    ) : null}
                    <th className="px-4 py-2.5 text-right font-medium">Total</th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pagination.pageItems.map((p) => (
                    <tr
                      key={p.id}
                      className="border-b border-border/70 last:border-b-0"
                    >
                      <td className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          checked={selected.has(p.id)}
                          onChange={(e) => toggle([p.id], e.target.checked)}
                          aria-label={`Seleccionar compra de ${p.supplierName}`}
                          className="h-4 w-4 accent-primary"
                        />
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted-strong">
                        {purchaseDay(p)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="block font-medium text-foreground">
                          {p.supplierName}
                        </span>
                        <span className="block text-xs tabular-nums text-muted">
                          {[p.supplierRut, p.note].filter(Boolean).join(" · ")}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-muted-strong">
                        {purchaseDocText(p)}
                      </td>
                      {showDestination ? (
                        <td className="px-4 py-2.5 text-muted-strong">
                          {destination(p)}
                        </td>
                      ) : null}
                      <td className="px-4 py-2.5 text-right">
                        <PurchaseTotal purchase={p} />
                        {p.vatAmount > 0 ? (
                          <span className="block whitespace-nowrap text-xs tabular-nums text-muted">
                            IVA {formatClp(p.vatAmount)}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5">{actions(p)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-border md:hidden">
              {pagination.pageItems.map((p) => (
                <li key={p.id} className="flex items-start gap-3 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selected.has(p.id)}
                    onChange={(e) => toggle([p.id], e.target.checked)}
                    aria-label={`Seleccionar compra de ${p.supplierName}`}
                    className="mt-1 h-5 w-5 shrink-0 accent-primary"
                  />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="break-words font-medium text-foreground">
                      {p.supplierName}
                    </p>
                    <p className="text-xs text-muted">
                      {[purchaseDay(p), purchaseDocText(p), p.note]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {showDestination ? (
                      <div className="mt-1 text-muted-strong">
                        {destination(p)}
                      </div>
                    ) : null}
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <PurchaseTotal purchase={p} />
                      {actions(p)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <ListPagination
              pagination={pagination}
              pageSizes={[20, 50, 100]}
              itemLabel="compras"
            />
          </>
        )}
      </section>

      {assigning ? (
        <PurchaseAssignModal
          purchases={assigning}
          projects={assignableProjects}
          suggestion={suggestionFor(assigning)}
          onClose={() => setAssigning(null)}
          onAssigned={(updated, done) => {
            merge(updated);
            toggle(
              updated.map((p) => p.id),
              false,
            );
            if (done) setAssigning(null);
          }}
        />
      ) : null}

      {form ? (
        <PurchaseFormModal
          purchase={form.purchase}
          today={formatInTimeZone(new Date(), TZ, "yyyy-MM-dd")}
          onClose={() => setForm(null)}
          onSaved={(saved) => {
            merge([saved]);
            setForm(null);
            // Recién anotada: lo siguiente es decir de qué es.
            if (!form.purchase) setAssigning([saved]);
          }}
        />
      ) : null}

      {deleting ? (
        <PurchaseModal
          title="Eliminar compra"
          onClose={() => setDeleting(null)}
        >
          <p className="mt-2 text-sm text-muted-strong">
            ¿Eliminar la compra de {deleting.supplierName} por{" "}
            {formatClp(deleting.total)}?
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleting(null)}
              className={SECONDARY_BUTTON}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void confirmDelete()}
              className="rounded-full bg-danger-solid px-4 py-2 text-sm font-medium text-white hover:bg-danger-solid-hover"
            >
              Eliminar
            </button>
          </div>
        </PurchaseModal>
      ) : null}
    </div>
  );
}
