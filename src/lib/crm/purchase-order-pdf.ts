import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import { formatInTimeZone } from "date-fns-tz";
import type { CompanySettings, Project, PurchaseOrder } from "@/lib/crm/types";
import { formatQty } from "@/lib/crm/labels";
import { formatEntityCode } from "@/lib/crm/project-codes";
import { formatChileAddress } from "@/lib/crm/chile-address";
import {
  COMPANY_EMAIL,
  COMPANY_NAME,
  formatCompanyFooter,
} from "@/lib/crm/company";
import {
  formatPurchaseOrderCode,
  groupPurchaseOrderLines,
  purchaseOrderDeliveryText,
  shortUnitLabel,
} from "@/lib/crm/purchase-orders";
import {
  clipText,
  embedBrandLogo,
  pdfSafe,
  wrapPdfText,
} from "@/lib/crm/quote-pdf";

const TZ = "America/Santiago";
const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 42;
const CONTENT_W = PAGE_W - MARGIN * 2;

const COL_IT = 28;
const COL_UNIT = 72;
const COL_QTY = 80;
const COL_NAME = CONTENT_W - COL_IT - COL_UNIT - COL_QTY;
const ROW_STEP = 20;
const CAT_H = 18;
const HEADER_H = 20;
const FOOTER_RESERVE = 64;

const ink = rgb(0.12, 0.12, 0.12);
const muted = rgb(0.42, 0.42, 0.42);
const line = rgb(0.82, 0.82, 0.82);
const headerBg = rgb(0.18, 0.18, 0.18);
const categoryBg = rgb(0.9, 0.9, 0.9);
const titleInk = rgb(0.55, 0.55, 0.55);
const white = rgb(1, 1, 1);

/**
 * PDF de la orden de compra: mismo estilo que la cotización (logo, tabla
 * oscura, categorías en gris, pie de empresa) pero solo con cantidades.
 */
export async function buildPurchaseOrderPdfBuffer(options: {
  order: PurchaseOrder;
  project: Project;
  companySettings?: Pick<CompanySettings, "commercialAddress" | "phone"> | null;
}): Promise<Buffer> {
  const { order, project, companySettings = null } = options;
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await embedBrandLogo(pdf);
  const code = formatPurchaseOrderCode(order.number);
  const footer = formatCompanyFooter(companySettings) || COMPANY_EMAIL;

  let page: PDFPage = pdf.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

  const text = (
    value: string,
    x: number,
    atY: number,
    size: number,
    useBold = false,
    color = ink,
  ) => {
    page.drawText(pdfSafe(value), {
      x,
      y: atY,
      size,
      font: useBold ? bold : font,
      color,
    });
  };
  const textRight = (
    value: string,
    right: number,
    atY: number,
    size: number,
    useBold = false,
    color = ink,
  ) => {
    const safe = pdfSafe(value);
    const f = useBold ? bold : font;
    page.drawText(safe, {
      x: right - f.widthOfTextAtSize(safe, size),
      y: atY,
      size,
      font: f,
      color,
    });
  };

  const drawFooter = () => {
    const footerTop = 52;
    page.drawLine({
      start: { x: MARGIN, y: footerTop },
      end: { x: PAGE_W - MARGIN, y: footerTop },
      thickness: 0.5,
      color: line,
    });
    const label = clipText(font, footer, 8, CONTENT_W);
    page.drawText(label, {
      x: MARGIN + (CONTENT_W - font.widthOfTextAtSize(label, 8)) / 2,
      y: footerTop - 14,
      size: 8,
      font,
      color: muted,
    });
    if (logo) {
      const miniW = 52;
      const miniH = (logo.height / logo.width) * miniW;
      page.drawImage(logo, {
        x: MARGIN + (CONTENT_W - miniW) / 2,
        y: 10,
        width: miniW,
        height: miniH,
      });
    }
  };

  // ── Encabezado: logo + empresa a la izquierda, título a la derecha ──
  const rightEdge = PAGE_W - MARGIN;
  if (logo) {
    const logoW = 150;
    const logoH = (logo.height / logo.width) * logoW;
    page.drawImage(logo, { x: MARGIN, y: y - logoH + 4, width: logoW, height: logoH });
    y -= Math.max(logoH, 24) + 8;
  } else {
    text(COMPANY_NAME, MARGIN, y - 10, 16, true);
    y -= 26;
  }
  textRight("ORDEN DE", rightEdge, PAGE_H - MARGIN - 18, 22, true, titleInk);
  textRight("COMPRA", rightEdge, PAGE_H - MARGIN - 42, 22, true, titleInk);
  textRight(`N° ${code}`, rightEdge, PAGE_H - MARGIN - 62, 11, true, ink);
  textRight(
    `Fecha: ${formatInTimeZone(order.orderDate, TZ, "dd-MM-yyyy")}`,
    rightEdge,
    PAGE_H - MARGIN - 76,
    10,
    false,
    muted,
  );

  const companyLines = [
    formatChileAddress(companySettings?.commercialAddress) || null,
    companySettings?.phone?.trim() ? `Teléfono: ${companySettings.phone.trim()}` : null,
    COMPANY_EMAIL,
  ].filter((v): v is string => Boolean(v));
  for (const value of companyLines) {
    text(clipText(font, value, 9, CONTENT_W / 2), MARGIN, y, 9, false, muted);
    y -= 12;
  }
  y = Math.min(y, PAGE_H - MARGIN - 92);

  y -= 8;
  const notice = wrapPdfText(
    font,
    "El número de esta orden debe figurar en toda la correspondencia, guías de despacho y facturas relacionadas:",
    9,
    CONTENT_W * 0.62,
  );
  for (const row of notice) {
    text(row, MARGIN, y, 9, false, ink);
    y -= 12;
  }
  text(`N° DE O/C: ${code}`, MARGIN, y - 2, 10, true);
  y -= 26;

  // ── Para / Enviar a ──
  const colW = CONTENT_W / 2 - 10;
  const xRight = MARGIN + CONTENT_W / 2 + 10;
  text("Para:", MARGIN, y, 11, true);
  text("Enviar a:", xRight, y, 11, true);
  y -= 14;
  const supplierRows = [
    ...(order.supplierName.trim() ? [order.supplierName.trim()] : ["—"]),
    ...(order.supplierRut.trim() ? [`RUT: ${order.supplierRut.trim()}`] : []),
    ...(order.supplierAddress.trim()
      ? wrapPdfText(font, order.supplierAddress, 9, colW)
      : []),
    ...(order.supplierDetails.trim()
      ? wrapPdfText(font, order.supplierDetails, 9, colW)
      : []),
  ];
  const deliveryRows = wrapPdfText(
    font,
    purchaseOrderDeliveryText(order),
    9,
    colW,
  );
  const blockRows = Math.max(supplierRows.length, deliveryRows.length);
  for (let i = 0; i < blockRows; i += 1) {
    if (supplierRows[i] != null) {
      text(
        clipText(i === 0 ? bold : font, supplierRows[i], 9, colW),
        MARGIN,
        y,
        9,
        i === 0 && Boolean(order.supplierName.trim()),
      );
    }
    if (deliveryRows[i] != null) {
      text(clipText(font, deliveryRows[i], 9, colW), xRight, y, 9);
    }
    y -= 12;
  }
  y -= 14;

  // ── Tabla de datos de la orden ──
  const infoCols = [
    { label: "FECHA DE O/C", value: formatInTimeZone(order.orderDate, TZ, "dd-MM-yyyy") },
    { label: "SOLICITANTE", value: order.requestedBy.trim() || "—" },
    {
      label: "PROYECTO",
      value: `${formatEntityCode(project.publicCode)}${project.title?.trim() ? ` · ${project.title.trim()}` : ""}`,
    },
    {
      label: "ENTREGA SOLICITADA",
      value: order.deliveryDate
        ? formatInTimeZone(order.deliveryDate, TZ, "dd-MM-yyyy")
        : "A convenir",
    },
  ];
  const infoW = CONTENT_W / infoCols.length;
  page.drawRectangle({
    x: MARGIN,
    y: y - HEADER_H + 2,
    width: CONTENT_W,
    height: HEADER_H,
    color: headerBg,
  });
  infoCols.forEach((col, i) => {
    const label = clipText(bold, col.label, 7.5, infoW - 8);
    text(
      label,
      MARGIN + i * infoW + (infoW - bold.widthOfTextAtSize(label, 7.5)) / 2,
      y - 11,
      7.5,
      true,
      white,
    );
  });
  y -= HEADER_H;
  page.drawRectangle({
    x: MARGIN,
    y: y - ROW_STEP + 2,
    width: CONTENT_W,
    height: ROW_STEP,
    borderColor: line,
    borderWidth: 0.75,
  });
  infoCols.forEach((col, i) => {
    if (i > 0) {
      page.drawLine({
        start: { x: MARGIN + i * infoW, y: y + 2 },
        end: { x: MARGIN + i * infoW, y: y - ROW_STEP + 2 },
        thickness: 0.75,
        color: line,
      });
    }
    const value = clipText(font, col.value, 8.5, infoW - 8);
    text(
      value,
      MARGIN + i * infoW + (infoW - font.widthOfTextAtSize(value, 8.5)) / 2,
      y - 12,
      8.5,
    );
  });
  y -= ROW_STEP + 18;

  // ── Tabla de materiales ──
  const xIt = MARGIN;
  const xName = xIt + COL_IT;
  const xUnit = xName + COL_NAME;
  const xQty = xUnit + COL_UNIT;

  const drawTableHeader = () => {
    page.drawRectangle({
      x: MARGIN,
      y: y - HEADER_H + 2,
      width: CONTENT_W,
      height: HEADER_H,
      color: headerBg,
    });
    const hy = y - 12;
    text("It.", xIt + 6, hy, 8, true, white);
    text("DESCRIPCION", xName + 6, hy, 8, true, white);
    text("UNIDAD", xUnit + 8, hy, 8, true, white);
    textRight("CANTIDAD", xQty + COL_QTY - 8, hy, 8, true, white);
    y -= HEADER_H;
  };

  const ensureSpace = (need: number) => {
    if (y - need < FOOTER_RESERVE + 8) {
      drawFooter();
      page = pdf.addPage([PAGE_W, PAGE_H]);
      y = PAGE_H - MARGIN;
      drawTableHeader();
    }
  };

  drawTableHeader();
  let item = 1;
  for (const group of groupPurchaseOrderLines(order.lines)) {
    ensureSpace(CAT_H + ROW_STEP);
    page.drawRectangle({
      x: MARGIN,
      y: y - CAT_H,
      width: CONTENT_W,
      height: CAT_H,
      color: categoryBg,
    });
    text(
      clipText(bold, group.categoryName.toUpperCase(), 9, CONTENT_W - 12),
      MARGIN + 6,
      y - CAT_H + 6,
      9,
      true,
      rgb(0, 0, 0),
    );
    y -= CAT_H;
    for (const row of group.lines) {
      ensureSpace(ROW_STEP);
      const bottom = y - ROW_STEP;
      page.drawLine({
        start: { x: MARGIN, y: bottom },
        end: { x: rightEdge, y: bottom },
        thickness: 0.75,
        color: line,
      });
      const rowY = bottom + 7;
      text(String(item), xIt + 6, rowY, 9, false, muted);
      text(clipText(font, row.name, 9, COL_NAME - 10), xName + 6, rowY, 9);
      const unit = shortUnitLabel(row.unit);
      text(
        unit,
        xUnit + (COL_UNIT - font.widthOfTextAtSize(unit, 9)) / 2,
        rowY,
        9,
        false,
        muted,
      );
      textRight(formatQty(row.quantity), xQty + COL_QTY - 8, rowY, 9, true);
      y = bottom;
      item += 1;
    }
  }

  // ── Observaciones y firma ──
  const notes = order.notes.trim();
  const noteRows = notes ? wrapPdfText(font, notes, 8.5, CONTENT_W) : [];
  const closingH = (notes ? 26 + noteRows.length * 11 : 0) + 70;
  if (y - closingH < FOOTER_RESERVE + 8) {
    drawFooter();
    page = pdf.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - MARGIN;
  }
  y -= 18;
  if (notes) {
    text("OBSERVACIONES:", MARGIN, y, 7.5, true, muted);
    y -= 13;
    for (const row of noteRows) {
      page.drawText(row, { x: MARGIN, y, size: 8.5, font, color: ink });
      y -= 11;
    }
    y -= 8;
  }
  y -= 36;
  const signW = 180;
  page.drawLine({
    start: { x: rightEdge - signW, y },
    end: { x: rightEdge, y },
    thickness: 0.75,
    color: ink,
  });
  const signLabel = "Autorizado por";
  text(
    signLabel,
    rightEdge - signW + (signW - font.widthOfTextAtSize(signLabel, 9)) / 2,
    y - 12,
    9,
    false,
    muted,
  );

  drawFooter();
  const bytes = await pdf.save();
  return Buffer.from(bytes);
}
