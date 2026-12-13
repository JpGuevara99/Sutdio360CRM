import { formatInTimeZone } from "date-fns-tz";
import { formatClp, formatQty } from "@/lib/crm/labels";
import type {
  MaterialUnit,
  PurchaseOrder,
  PurchaseOrderLine,
  PurchaseOrderStatus,
} from "@/lib/crm/types";

const TZ = "America/Santiago";

export const PURCHASE_ORDER_STATUS_LABELS: Record<PurchaseOrderStatus, string> =
  {
    PENDIENTE: "Pendiente de monto",
    REGISTRADA: "Registrada como gasto",
  };

/** 7 → "OC-0007" */
export function formatPurchaseOrderCode(number: number): string {
  return `OC-${String(Math.max(0, Math.floor(number))).padStart(4, "0")}`;
}

export type SerializedPurchaseOrder = Omit<
  PurchaseOrder,
  "orderDate" | "deliveryDate" | "registeredAt" | "createdAt" | "updatedAt"
> & {
  code: string;
  orderDate: string;
  deliveryDate: string | null;
  registeredAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export function serializePurchaseOrder(
  order: PurchaseOrder,
): SerializedPurchaseOrder {
  return {
    ...order,
    code: formatPurchaseOrderCode(order.number),
    lines: order.lines.map((line) => ({ ...line })),
    orderDate: order.orderDate.toISOString(),
    deliveryDate: order.deliveryDate?.toISOString() ?? null,
    registeredAt: order.registeredAt?.toISOString() ?? null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

/** Línea de material lista para elegir en la orden (desde catálogo o cotización). */
export type PurchaseOrderLineSource = PurchaseOrderLine;

/** Suma cantidades de líneas repetidas del mismo material. */
export function mergePurchaseOrderLines(
  lines: PurchaseOrderLine[],
): PurchaseOrderLine[] {
  const out: PurchaseOrderLine[] = [];
  for (const line of lines) {
    const existing = line.materialId
      ? out.find((l) => l.materialId === line.materialId)
      : null;
    if (existing) existing.quantity += line.quantity;
    else out.push({ ...line });
  }
  return out;
}

/** Agrupa las líneas por categoría, respetando el orden en que aparecen. */
export function groupPurchaseOrderLines(lines: PurchaseOrderLine[]): Array<{
  categoryName: string;
  lines: PurchaseOrderLine[];
}> {
  const groups: Array<{ categoryName: string; lines: PurchaseOrderLine[] }> =
    [];
  for (const line of lines) {
    const name = line.categoryName.trim() || "Sin categoría";
    let group = groups.find((g) => g.categoryName === name);
    if (!group) {
      group = { categoryName: name, lines: [] };
      groups.push(group);
    }
    group.lines.push(line);
  }
  return groups;
}

export function shortUnitLabel(unit: MaterialUnit): string {
  switch (unit) {
    case "ML":
      return "ml";
    case "M2":
      return "m²";
    case "M3":
      return "m³";
    case "D":
      return "d";
    default:
      return "Ud";
  }
}

/** Texto del bloque "Enviar a" de la orden. */
export function purchaseOrderDeliveryText(
  order: Pick<PurchaseOrder, "deliveryMode" | "deliveryAddress">,
): string {
  if (order.deliveryMode === "RETIRO") return "Retiro personal";
  return order.deliveryAddress.trim() || "—";
}

function day(date: Date): string {
  return formatInTimeZone(date, TZ, "dd/MM/yyyy");
}

/** "OC-0007 · Ferretería X · 3 ítems" */
export function describePurchaseOrder(order: PurchaseOrder): string {
  const parts = [formatPurchaseOrderCode(order.number)];
  if (order.supplierName.trim()) parts.push(order.supplierName.trim());
  parts.push(
    `${order.lines.length} ${order.lines.length === 1 ? "ítem" : "ítems"}`,
  );
  return parts.join(" · ");
}

function lineKey(line: PurchaseOrderLine): string {
  return line.materialId ?? `txt:${line.name.trim().toLowerCase()}`;
}

/** Qué cambió en una orden, o null si nada cambió. */
export function describePurchaseOrderChanges(
  before: PurchaseOrder,
  after: PurchaseOrder,
): string | null {
  const changes: string[] = [];
  if (before.supplierName.trim() !== after.supplierName.trim()) {
    changes.push(
      `proveedor "${before.supplierName.trim() || "—"}" → "${after.supplierName.trim() || "—"}"`,
    );
  }
  if (day(before.orderDate) !== day(after.orderDate)) {
    changes.push(`fecha ${day(before.orderDate)} → ${day(after.orderDate)}`);
  }
  if (before.deliveryMode !== after.deliveryMode) {
    changes.push(
      after.deliveryMode === "RETIRO" ? "entrega → retiro personal" : "entrega → despacho",
    );
  } else if (before.deliveryAddress.trim() !== after.deliveryAddress.trim()) {
    changes.push("dirección de entrega");
  }
  if (
    before.supplierRut.trim() !== after.supplierRut.trim() ||
    before.supplierAddress.trim() !== after.supplierAddress.trim() ||
    before.supplierDetails.trim() !== after.supplierDetails.trim()
  ) {
    changes.push("datos del proveedor");
  }
  if (before.notes.trim() !== after.notes.trim()) changes.push("observaciones");

  const beforeMap = new Map(before.lines.map((l) => [lineKey(l), l]));
  const afterMap = new Map(after.lines.map((l) => [lineKey(l), l]));
  for (const [key, line] of afterMap) {
    const prev = beforeMap.get(key);
    if (!prev) {
      changes.push(`+ ${line.name} (${formatQty(line.quantity)})`);
    } else if (prev.quantity !== line.quantity) {
      changes.push(
        `${line.name} ${formatQty(prev.quantity)} → ${formatQty(line.quantity)}`,
      );
    }
  }
  for (const [key, line] of beforeMap) {
    if (!afterMap.has(key)) changes.push(`− ${line.name}`);
  }
  if (changes.length === 0) return null;
  return `${describePurchaseOrder(after)} (${changes.join("; ")})`;
}

export function describePurchaseOrderRegistration(
  order: PurchaseOrder,
  amount: number,
): string {
  const invoice = order.invoiceNumber.trim()
    ? ` (factura ${order.invoiceNumber.trim()})`
    : "";
  return `${describePurchaseOrder(order)} → gasto de ${formatClp(amount)}${invoice}`;
}
