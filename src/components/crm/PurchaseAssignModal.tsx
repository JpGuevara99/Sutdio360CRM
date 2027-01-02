"use client";

import { useEffect, useState } from "react";
import {
  ProjectPicker,
  type OptimizerProjectOption,
} from "@/components/crm/ProjectPicker";
import {
  FIELD,
  PRIMARY_BUTTON,
  PurchaseModal,
  PurchaseTotal,
  SECONDARY_BUTTON,
  purchaseDay,
  purchaseDocText,
  requestAssign,
} from "@/components/crm/purchase-ui";
import {
  PROJECT_EXPENSE_CATEGORIES,
  PROJECT_EXPENSE_CATEGORY_LABELS,
  formatClp,
} from "@/lib/crm/labels";
import type { SerializedPurchaseOrder } from "@/lib/crm/purchase-orders";
import {
  GENERAL_EXPENSE_CATEGORIES,
  GENERAL_EXPENSE_CATEGORY_LABELS,
  purchaseAmount,
  type SerializedPurchase,
} from "@/lib/crm/purchases";
import { cleanRut } from "@/lib/crm/rut";
import type {
  GeneralExpenseCategory,
  ProjectExpenseCategory,
} from "@/lib/crm/types";

type Target = "PROYECTO" | "GENERAL" | "DESCARTADA";

const TARGETS: Array<{ id: Target; label: string }> = [
  { id: "PROYECTO", label: "Proyecto" },
  { id: "GENERAL", label: "Gasto general" },
  { id: "DESCARTADA", label: "Descartar" },
];

/** Elige el destino de una o varias compras. */
export function PurchaseAssignModal({
  purchases,
  projects,
  suggestion,
  onClose,
  onAssigned,
}: {
  purchases: SerializedPurchase[];
  projects: OptimizerProjectOption[];
  /** Última compra ya asignada del mismo proveedor: se parte desde ahí */
  suggestion: SerializedPurchase | null;
  onClose: () => void;
  onAssigned: (updated: SerializedPurchase[], done: boolean) => void;
}) {
  const single = purchases.length === 1 ? purchases[0] : null;
  const assigned = single && single.assignment !== "PENDIENTE" ? single : null;
  const start = assigned ?? suggestion;
  const [target, setTarget] = useState<Target>(
    start && start.assignment !== "PENDIENTE" ? start.assignment : "PROYECTO",
  );
  const [projectId, setProjectId] = useState<string | null>(
    assigned?.projectId && projects.some((p) => p.id === assigned.projectId)
      ? assigned.projectId
      : null,
  );
  const [category, setCategory] = useState<ProjectExpenseCategory>(
    start?.projectCategory ?? "MATERIALES",
  );
  const [general, setGeneral] = useState<GeneralExpenseCategory>(
    start?.generalCategory ?? "OTROS",
  );
  const [orders, setOrders] = useState<SerializedPurchaseOrder[]>([]);
  const [orderId, setOrderId] = useState("");
  const [conflicts, setConflicts] = useState<
    Array<{ id: string; message: string }>
  >([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const singleId = single?.id;
  const supplierRut = single?.supplierRut ?? "";
  useEffect(() => {
    if (!projectId || !singleId) return;
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/projects/${projectId}/purchase-orders`);
      if (!res.ok || cancelled) return;
      const json = (await res.json()) as { orders: SerializedPurchaseOrder[] };
      if (cancelled) return;
      const pending = json.orders.filter((o) => o.status === "PENDIENTE");
      setOrders(pending);
      // Si hay una sola orden abierta con ese proveedor, lo más probable es esa.
      const same = pending.filter(
        (o) =>
          o.supplierRut && cleanRut(o.supplierRut) === cleanRut(supplierRut),
      );
      setOrderId(same.length === 1 ? same[0].id : "");
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, singleId, supplierRut]);

  function chooseProject(id: string | null) {
    setProjectId(id);
    setOrders([]);
    setOrderId("");
    setConflicts([]);
    setError(null);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (target === "PROYECTO" && !projectId) {
      setError("Elige el proyecto");
      return;
    }
    const force = target === "PROYECTO" && conflicts.length > 0;
    const ids = force ? conflicts.map((c) => c.id) : purchases.map((p) => p.id);
    setSaving(true);
    setError(null);
    const result = await requestAssign(
      ids,
      target === "PROYECTO"
        ? {
            to: target,
            projectId,
            category,
            orderId: single && orderId ? orderId : null,
            force,
          }
        : target === "GENERAL"
          ? { to: target, category: general }
          : { to: target },
    );
    setSaving(false);
    setConflicts(result.conflicts);
    setError(result.error);
    const done = !result.error && result.conflicts.length === 0;
    onAssigned(result.purchases, done);
  }

  async function unassign() {
    if (!assigned) return;
    setSaving(true);
    setError(null);
    const result = await requestAssign([assigned.id], { to: "PENDIENTE" });
    setSaving(false);
    setError(result.error);
    onAssigned(result.purchases, !result.error);
  }

  return (
    <PurchaseModal
      title={
        assigned
          ? "Cambiar destino de la compra"
          : single
            ? "Asignar compra"
            : `Asignar ${purchases.length} compras`
      }
      onClose={onClose}
    >
      {single ? (
        <div className="mt-3 flex items-start justify-between gap-3 rounded-lg bg-surface-muted px-3 py-2.5 text-sm">
          <div className="min-w-0">
            <p className="font-medium text-foreground">{single.supplierName}</p>
            <p className="text-xs text-muted">
              {purchaseDocText(single)} · {purchaseDay(single)}
            </p>
          </div>
          <PurchaseTotal purchase={single} />
        </div>
      ) : (
        <p className="mt-3 rounded-lg bg-surface-muted px-3 py-2.5 text-sm text-muted-strong">
          Total{" "}
          <span className="font-medium tabular-nums text-foreground">
            {formatClp(purchases.reduce((sum, p) => sum + purchaseAmount(p), 0))}
          </span>
        </p>
      )}

      <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-4">
        <div
          role="radiogroup"
          aria-label="Destino"
          className="inline-flex rounded-full border border-border p-0.5 text-sm"
        >
          {TARGETS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={target === option.id}
              onClick={() => {
                setTarget(option.id);
                setConflicts([]);
                setError(null);
              }}
              className={`rounded-full px-3 py-1.5 ${
                target === option.id
                  ? "bg-primary-soft font-medium text-primary-text"
                  : "text-muted-strong hover:bg-hover"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        {target === "PROYECTO" ? (
          <>
            <div className="text-sm">
              <span id="purchase-project" className="mb-1 block text-muted">
                Proyecto
              </span>
              <ProjectPicker
                projects={projects}
                value={projectId}
                onChange={chooseProject}
                labelledBy="purchase-project"
                required
                initialStatus="all"
              />
              <p className="mt-1 text-xs text-muted">
                Aparecen los proyectos aprobados o en ejecución.
              </p>
            </div>
            <label className="block text-sm">
              <span className="mb-1 block text-muted">Tipo de gasto</span>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as ProjectExpenseCategory)
                }
                className={FIELD}
              >
                {PROJECT_EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {PROJECT_EXPENSE_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </label>
            {single && orders.length > 0 ? (
              <label className="block text-sm">
                <span className="mb-1 block text-muted">
                  ¿Corresponde a una orden de compra?
                </span>
                <select
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  className={FIELD}
                >
                  <option value="">No, es una compra aparte</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {[o.code, o.supplierName].filter(Boolean).join(" · ")}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </>
        ) : target === "GENERAL" ? (
          <label className="block text-sm">
            <span className="mb-1 block text-muted">Tipo de gasto general</span>
            <select
              value={general}
              onChange={(e) =>
                setGeneral(e.target.value as GeneralExpenseCategory)
              }
              className={FIELD}
            >
              {GENERAL_EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {GENERAL_EXPENSE_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="text-sm text-muted-strong">
            No se contará como gasto. Sirve para compras personales o documentos
            que no corresponden. Se puede recuperar cuando quieras.
          </p>
        )}

        {conflicts.length > 0 ? (
          <div className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
            {conflicts.map((c) => (
              <p key={c.id}>{c.message}</p>
            ))}
          </div>
        ) : null}
        {error ? <p className="text-sm text-danger">{error}</p> : null}

        <div className="flex flex-wrap justify-end gap-2">
          {assigned ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void unassign()}
              className={`${SECONDARY_BUTTON} mr-auto`}
            >
              Dejar por asignar
            </button>
          ) : null}
          <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
            Cancelar
          </button>
          <button type="submit" disabled={saving} className={PRIMARY_BUTTON}>
            {saving
              ? "Guardando…"
              : conflicts.length > 0
                ? "Asignar igual"
                : target === "DESCARTADA"
                  ? "Descartar"
                  : "Asignar"}
          </button>
        </div>
      </form>
    </PurchaseModal>
  );
}
