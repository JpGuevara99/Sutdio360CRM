"use client";

import Link from "next/link";
import { useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { formatClp, formatQty } from "@/lib/crm/labels";
import { formatChileAddress } from "@/lib/crm/chile-address";
import { COMPANY_EMAIL, formatCompanyFooter } from "@/lib/crm/company";
import { formatEntityCode } from "@/lib/crm/project-codes";
import {
  PURCHASE_ORDER_STATUS_LABELS,
  groupPurchaseOrderLines,
  purchaseOrderDeliveryText,
  shortUnitLabel,
  type SerializedPurchaseOrder,
} from "@/lib/crm/purchase-orders";
import type { CompanySettings, Project } from "@/lib/crm/types";

const TZ = "America/Santiago";

function day(iso: string): string {
  return formatInTimeZone(new Date(iso), TZ, "dd-MM-yyyy");
}

/** Vista previa imprimible de la orden de compra (estilo de la cotización). */
export function PurchaseOrderPrintView({
  order,
  project,
  companySettings = null,
  backHref,
  backLabel,
}: {
  order: SerializedPurchaseOrder;
  project: Pick<Project, "id" | "publicCode" | "title">;
  companySettings?: Pick<CompanySettings, "commercialAddress" | "phone"> | null;
  backHref: string;
  backLabel: string;
}) {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const companyAddress = formatChileAddress(companySettings?.commercialAddress);
  const companyPhone = companySettings?.phone?.trim() ?? "";
  const footer = formatCompanyFooter(companySettings);
  const groups = groupPurchaseOrderLines(order.lines).reduce<
    Array<{
      categoryName: string;
      rows: Array<SerializedPurchaseOrder["lines"][number] & { item: number }>;
    }>
  >((acc, group) => {
    const start = acc.reduce((sum, g) => sum + g.rows.length, 0);
    acc.push({
      categoryName: group.categoryName,
      rows: group.lines.map((line, i) => ({ ...line, item: start + i + 1 })),
    });
    return acc;
  }, []);
  const projectLabel = `${formatEntityCode(project.publicCode)}${
    project.title?.trim() ? ` · ${project.title.trim()}` : ""
  }`;

  async function downloadPdf() {
    setDownloading(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/purchase-orders/${order.id}/pdf`);
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "No se pudo descargar el PDF");
        return;
      }
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = disposition.match(/filename="?([^"]+)"?/i);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = match?.[1] ?? `Orden-de-compra-${order.code}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setMessage("PDF descargado.");
    } catch {
      setError("Error de red al descargar el PDF");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Link
            href={backHref}
            className="rounded-full border border-border px-4 py-2 text-sm text-muted-strong hover:bg-hover"
          >
            ← {backLabel}
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground hover:bg-surface-muted"
          >
            Imprimir
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={() => void downloadPdf()}
            className="rounded-full bg-[#1a73e8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1765cc] disabled:opacity-60"
          >
            {downloading ? "Descargando…" : "Descargar PDF"}
          </button>
        </div>
        <div className="text-right">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">
            {PURCHASE_ORDER_STATUS_LABELS[order.status]}
            {order.actualAmount != null
              ? ` · ${formatClp(order.actualAmount)}`
              : ""}
            {order.invoiceNumber ? ` · Factura ${order.invoiceNumber}` : ""}
          </p>
          {message ? <p className="text-sm text-[#137333]">{message}</p> : null}
          {error ? <p className="text-sm text-danger">{error}</p> : null}
        </div>
      </div>

      <article className="quote-print mx-auto max-w-[210mm] bg-white p-8 text-black shadow-sm print:max-w-none print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6">
          <div className="min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- print/PDF preview needs plain img */}
            <img
              src="/brand/studio360-logo.png"
              alt="360studio"
              width={220}
              height={72}
              className="h-12 w-auto object-contain object-left"
            />
            <div className="mt-3 space-y-0.5 text-[13px] text-neutral-600">
              {companyAddress ? <p>{companyAddress}</p> : null}
              {companyPhone ? <p>Teléfono: {companyPhone}</p> : null}
              <p>{COMPANY_EMAIL}</p>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <h1 className="text-[32px] font-extrabold uppercase leading-[0.95] tracking-wide text-neutral-400">
              Orden de
              <br />
              compra
            </h1>
            <p className="mt-2 text-[15px] font-bold">N° {order.code}</p>
            <p className="text-sm text-neutral-600">
              Fecha: {day(order.orderDate)}
            </p>
          </div>
        </header>

        <p className="mt-5 max-w-md text-[13px] text-neutral-800">
          El número de esta orden debe figurar en toda la correspondencia,
          guías de despacho y facturas relacionadas:
        </p>
        <p className="mt-1 text-sm font-bold">N° DE O/C: {order.code}</p>

        <section className="mt-6 grid grid-cols-2 gap-6 text-[13px] leading-snug">
          <div>
            <h2 className="text-[15px] font-bold">Para:</h2>
            <p className="font-semibold">{order.supplierName.trim() || "—"}</p>
            {order.supplierRut.trim() ? <p>RUT: {order.supplierRut}</p> : null}
            {order.supplierAddress.trim() ? (
              <p className="text-neutral-800">{order.supplierAddress}</p>
            ) : null}
            {order.supplierDetails.trim() ? (
              <p className="whitespace-pre-wrap text-neutral-800">
                {order.supplierDetails}
              </p>
            ) : null}
          </div>
          <div>
            <h2 className="text-[15px] font-bold">Enviar a:</h2>
            <p className="whitespace-pre-wrap text-neutral-800">
              {purchaseOrderDeliveryText(order)}
            </p>
          </div>
        </section>

        <table className="mt-6 w-full table-fixed border-collapse text-[12.5px]">
          <thead>
            <tr className="bg-neutral-800 text-[11px] font-semibold uppercase tracking-wide text-white">
              <th className="px-2 py-2">Fecha de O/C</th>
              <th className="px-2 py-2">Solicitante</th>
              <th className="px-2 py-2">Proyecto</th>
              <th className="px-2 py-2">Entrega solicitada</th>
            </tr>
          </thead>
          <tbody>
            <tr className="text-center">
              <td className="border border-neutral-300 px-2 py-1.5">
                {day(order.orderDate)}
              </td>
              <td className="truncate border border-neutral-300 px-2 py-1.5">
                {order.requestedBy || "—"}
              </td>
              <td className="truncate border border-neutral-300 px-2 py-1.5">
                {projectLabel}
              </td>
              <td className="border border-neutral-300 px-2 py-1.5">
                {order.deliveryDate ? day(order.deliveryDate) : "A convenir"}
              </td>
            </tr>
          </tbody>
        </table>

        <table className="quote-print-table mt-6 w-full table-fixed border-collapse text-[12.5px] leading-[20px]">
          <thead>
            <tr className="bg-neutral-800 text-left text-[11px] font-semibold uppercase tracking-wide text-white">
              <th className="w-10 px-1.5 py-2.5">It.</th>
              <th className="px-2 py-2.5">Descripción</th>
              <th className="w-[5.5rem] px-1.5 py-2.5 text-center">Unidad</th>
              <th className="w-[6rem] px-2 py-2.5 text-right">Cantidad</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <GroupRows
                key={group.categoryName}
                categoryName={group.categoryName}
                rows={group.rows}
              />
            ))}
          </tbody>
        </table>

        <div className="quote-print-end">
          {order.notes.trim() ? (
            <section className="mt-8 text-sm">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                Observaciones:
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-neutral-800">
                {order.notes}
              </p>
            </section>
          ) : null}

          <div className="mt-14 flex justify-end">
            <div className="w-56 border-t border-neutral-800 pt-1.5 text-center text-sm text-neutral-600">
              Autorizado por
            </div>
          </div>

          <footer className="mt-8 border-t border-neutral-300 pt-3 text-center text-[11px] leading-relaxed text-neutral-500">
            <p>{footer}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/studio360-logo.png"
              alt="360 Studio"
              className="mx-auto mt-2.5 h-5 w-auto object-contain opacity-90"
              draggable={false}
            />
          </footer>
        </div>
      </article>
    </div>
  );
}

function GroupRows({
  categoryName,
  rows,
}: {
  categoryName: string;
  rows: Array<SerializedPurchaseOrder["lines"][number] & { item: number }>;
}) {
  return (
    <>
      <tr className="quote-print-group">
        <td
          colSpan={4}
          className="bg-neutral-200 px-1.5 py-1.5 text-[13px] font-bold uppercase tracking-wide text-black"
        >
          {categoryName}
        </td>
      </tr>
      {rows.map((row) => (
        <tr
          key={`${row.item}-${row.materialId ?? row.name}`}
          className="quote-print-row border-b border-neutral-300"
        >
          <td className="h-[20px] px-1.5 tabular-nums text-neutral-500">
            {row.item}
          </td>
          <td className="h-[20px] px-2">{row.name}</td>
          <td className="h-[20px] px-1.5 text-center text-neutral-700">
            {shortUnitLabel(row.unit)}
          </td>
          <td className="h-[20px] px-2 text-right font-semibold tabular-nums">
            {formatQty(row.quantity)}
          </td>
        </tr>
      ))}
    </>
  );
}
