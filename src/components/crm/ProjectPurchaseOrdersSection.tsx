"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { formatClp, parseDecimalNumber } from "@/lib/crm/labels";
import {
  PROJECT_HISTORY_EVENT,
  notifyProjectHistoryChanged,
} from "@/components/crm/ProjectHistoryPanel";
import {
  PurchaseOrderEditorModal,
  type PurchaseOrderContext,
} from "@/components/crm/PurchaseOrderEditorModal";
import type { SerializedPurchaseOrder } from "@/lib/crm/purchase-orders";
import {
  ExpenseAttachmentPicker,
  uploadExpenseAttachments,
} from "@/components/crm/ExpenseAttachments";

const TZ = "America/Santiago";
const COMPACT_LIMIT = 4;

type Loaded = PurchaseOrderContext & { orders: SerializedPurchaseOrder[] };

/**
 * Órdenes de compra del proyecto (pre-gastos): materiales y cantidades sin
 * precio. Al llegar la factura se registra el monto real y pasa a ser un
 * gasto de Materiales. Se usa en la ficha, el panel del Kanban y Gastos.
 */
export function ProjectPurchaseOrdersSection({
  projectId,
  projectLabel,
  compact = false,
  openNewSignal = 0,
  previewFrom = "proyecto",
  onChanged,
  onOpenNewHandled,
}: {
  projectId: string;
  projectLabel?: string;
  compact?: boolean;
  /** Cada vez que cambia (y es > 0) se abre el formulario de nueva orden. */
  openNewSignal?: number;
  previewFrom?: "proyecto" | "gastos";
  onChanged?: () => void;
  /** Avisa que la señal ya se usó, para que el padre la vuelva a 0. */
  onOpenNewHandled?: () => void;
}) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<
    { order: SerializedPurchaseOrder | null } | null
  >(null);
  const [registering, setRegistering] = useState<SerializedPurchaseOrder | null>(
    null,
  );
  const [deleting, setDeleting] = useState<SerializedPurchaseOrder | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const handledSignal = useRef(0);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/purchase-orders`);
      const json = (await res.json()) as Loaded & { error?: string };
      if (!res.ok) {
        setError(json.error ?? "No se pudieron cargar las órdenes de compra");
        return;
      }
      setError(null);
      setData(json);
    } catch {
      setError("Error de red al cargar las órdenes de compra");
    }
  }, [projectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    function onHistory(event: Event) {
      const detail = (event as CustomEvent<{ projectId: string }>).detail;
      if (detail?.projectId === projectId) void load();
    }
    window.addEventListener(PROJECT_HISTORY_EVENT, onHistory);
    return () => window.removeEventListener(PROJECT_HISTORY_EVENT, onHistory);
  }, [load, projectId]);

  useEffect(() => {
    if (openNewSignal > 0 && openNewSignal !== handledSignal.current) {
      handledSignal.current = openNewSignal;
      setEditor({ order: null });
      onOpenNewHandled?.();
    }
  }, [openNewSignal, onOpenNewHandled]);

  function afterChange() {
    notifyProjectHistoryChanged(projectId);
    onChanged?.();
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/purchase-orders/${deleting.id}`,
        { method: "DELETE" },
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) setError(json.error ?? "No se pudo eliminar la orden");
      else afterChange();
    } catch {
      setError("Error de red");
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  }

  const orders = data?.orders ?? [];
  if (compact && data && !data.canAdd && orders.length === 0) return null;

  const pending = orders.filter((o) => o.status === "PENDIENTE");
  const visible =
    compact && !showAll ? orders.slice(0, COMPACT_LIMIT) : orders;
  const hidden = orders.length - visible.length;
  const previewHref = (order: SerializedPurchaseOrder) =>
    `/proyectos/${projectId}/ordenes-compra/${order.id}${
      previewFrom === "gastos" ? "?from=gastos" : ""
    }`;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-medium text-foreground">
            Órdenes de compra
            {pending.length > 0 ? (
              <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                {pending.length} pendiente{pending.length === 1 ? "" : "s"}
              </span>
            ) : null}
          </h4>
          {!compact ? (
            <p className="text-xs text-muted">
              Pre-gastos: materiales y cantidades para el proveedor. Cuando
              llegue la factura, registra el monto real.
            </p>
          ) : null}
        </div>
        {data?.canAdd ? (
          <button
            type="button"
            onClick={() => setEditor({ order: null })}
            className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-primary-text hover:bg-primary-soft"
          >
            <CartIcon />
            Nueva orden
          </button>
        ) : null}
      </div>

      {error ? <p className="text-sm text-danger">{error}</p> : null}

      {!data ? (
        error ? null : <p className="text-xs text-muted">Cargando…</p>
      ) : orders.length === 0 ? (
        data.canAdd ? (
          <p className="text-xs text-muted">Aún no hay órdenes de compra.</p>
        ) : null
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {visible.map((order) => (
            <li
              key={order.id}
              className="flex items-start justify-between gap-2 px-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  <Link
                    href={previewHref(order)}
                    className="hover:text-primary hover:underline"
                  >
                    {order.code}
                  </Link>
                  {order.supplierName ? (
                    <span className="font-normal text-muted-strong">
                      {" "}
                      · {order.supplierName}
                    </span>
                  ) : null}
                </p>
                <p className="text-xs text-muted">
                  {formatInTimeZone(new Date(order.orderDate), TZ, "dd/MM/yyyy")}{" "}
                  · {order.lines.length}{" "}
                  {order.lines.length === 1 ? "ítem" : "ítems"}
                </p>
                <p className="mt-1">
                  {order.status === "PENDIENTE" ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                      Pendiente de monto
                    </span>
                  ) : (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                      Gasto {formatClp(order.actualAmount ?? 0)}
                      {order.invoiceNumber
                        ? ` · Factura ${order.invoiceNumber}`
                        : ""}
                    </span>
                  )}
                </p>
              </div>
              <div className="flex shrink-0 gap-0.5">
                <Link
                  href={previewHref(order)}
                  className="rounded-full p-1.5 text-muted-strong hover:bg-hover"
                  aria-label="Ver orden y PDF"
                  title="Ver orden y PDF"
                >
                  <DocIcon />
                </Link>
                {order.status === "PENDIENTE" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setRegistering(order)}
                      className="rounded-full p-1.5 text-success hover:bg-emerald-50"
                      aria-label="Registrar monto real"
                      title="Registrar monto real"
                    >
                      <MoneyIcon />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditor({ order })}
                      className="rounded-full p-1.5 text-primary-text hover:bg-primary-soft"
                      aria-label="Editar orden"
                      title="Editar orden"
                    >
                      <PencilIcon />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(order)}
                      className="rounded-full p-1.5 text-danger hover:bg-danger-soft"
                      aria-label="Eliminar orden"
                      title="Eliminar orden"
                    >
                      <TrashIcon />
                    </button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      {compact && (hidden > 0 || showAll) ? (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="text-xs text-primary hover:underline"
        >
          {showAll ? "Ver menos" : `Ver ${hidden} más`}
        </button>
      ) : null}

      {editor ? (
        <PurchaseOrderEditorModal
          projectId={projectId}
          projectLabel={projectLabel}
          order={editor.order}
          context={data}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            afterChange();
          }}
        />
      ) : null}

      {registering ? (
        <RegisterAmountModal
          projectId={projectId}
          order={registering}
          onClose={() => setRegistering(null)}
          onSaved={() => {
            setRegistering(null);
            afterChange();
          }}
        />
      ) : null}

      {deleting ? (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
          <button
            type="button"
            className="absolute inset-0 bg-black/35"
            aria-label="Cerrar"
            onClick={() => setDeleting(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-border bg-surface p-5 shadow-xl">
            <h3 className="text-base font-semibold text-foreground">
              Eliminar orden {deleting.code}
            </h3>
            <p className="mt-2 text-sm text-muted-strong">
              ¿Seguro que quieres eliminar esta orden de compra? Quedará
              anotado en el historial de cambios.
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
    </div>
  );
}

function RegisterAmountModal({
  projectId,
  order,
  onClose,
  onSaved,
}: {
  projectId: string;
  order: SerializedPurchaseOrder;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [expenseDate, setExpenseDate] = useState(
    formatInTimeZone(new Date(), TZ, "yyyy-MM-dd"),
  );
  const [description, setDescription] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = parseDecimalNumber(amount, 2);
    if (value == null || value <= 0) {
      setError("Ingresa el monto real de la factura");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/purchase-orders/${order.id}/register`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: value,
            expenseDate,
            description: description.trim(),
            invoiceNumber: invoiceNumber.trim(),
          }),
        },
      );
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        expense?: { id: string };
      };
      if (!res.ok || !json.expense) {
        setError(json.error ?? "No se pudo registrar el monto");
        return;
      }
      if (files.length > 0) {
        const uploadError = await uploadExpenseAttachments(
          projectId,
          json.expense.id,
          files,
        );
        if (uploadError) window.alert(uploadError);
      }
      onSaved();
    } catch {
      setError("Error de red");
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary";

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/35"
        aria-label="Cerrar"
        onClick={onClose}
      />
      <form
        onSubmit={(e) => void submit(e)}
        className="relative z-10 w-full max-w-md rounded-xl border border-border bg-surface p-5 shadow-xl"
      >
        <h3 className="text-base font-semibold text-foreground">
          Registrar monto de {order.code}
        </h3>
        <p className="mt-1 text-xs text-muted">
          Se crea un gasto de Materiales con este monto y la orden queda
          registrada. Si después eliminas ese gasto, la orden vuelve a quedar
          pendiente.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block text-muted">Monto real</span>
            <input
              required
              autoFocus
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-muted">Fecha del gasto</span>
            <input
              type="date"
              required
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-muted">N° de factura</span>
            <input
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              maxLength={60}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-muted">Nota (opcional)</span>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Diferencias, despacho…"
              maxLength={400}
              className={inputClass}
            />
          </label>
          <div className="sm:col-span-2">
            <ExpenseAttachmentPicker files={files} onChange={setFiles} />
          </div>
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
            className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
          >
            {saving ? "Guardando…" : "Registrar gasto"}
          </button>
        </div>
      </form>
    </div>
  );
}

function Svg({ children }: { children: React.ReactNode }) {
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
      {children}
    </svg>
  );
}

function CartIcon() {
  return (
    <Svg>
      <circle cx="9" cy="20" r="1.5" />
      <circle cx="18" cy="20" r="1.5" />
      <path d="M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h9.6a1 1 0 0 0 1-.8L21 7H6" />
    </Svg>
  );
}

function DocIcon() {
  return (
    <Svg>
      <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8Z" />
      <path d="M14 3v5h5M9 13h6M9 17h6" />
    </Svg>
  );
}

function MoneyIcon() {
  return (
    <Svg>
      <path d="M12 2v20" />
      <path d="M17 6.5c0-1.9-2.2-3-5-3s-5 1.1-5 3.3c0 4.7 10 2.5 10 7.2 0 2.2-2.2 3.5-5 3.5s-5-1.3-5-3.2" />
    </Svg>
  );
}

function PencilIcon() {
  return (
    <Svg>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </Svg>
  );
}

function TrashIcon() {
  return (
    <Svg>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
    </Svg>
  );
}
