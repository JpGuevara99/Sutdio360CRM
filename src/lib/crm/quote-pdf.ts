import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import type {
  Client,
  CompanySettings,
  Project,
  QuoteWithLines,
  RoofDraftSnapshot,
} from "@/lib/crm/types";
import {
  MATERIAL_UNIT_LABELS,
  clientFullName,
  formatClp,
  formatQty,
} from "@/lib/crm/labels";
import { groupQuoteLinesByCategory } from "@/lib/crm/quote-groups";
import {
  buildQuoteSummary,
  formatPercent,
  percentsFromQuote,
} from "@/lib/crm/quote-summary";
import { formatEntityCode } from "@/lib/crm/project-codes";
import {
  buildPricedQuoteLines,
  groupPricedLinesByCategory,
  type QuoteDocumentVariant,
} from "@/lib/crm/quote-priced-lines";
import {
  COMPANY_EMAIL,
  QUOTE_PAYMENT_METHODS,
  QUOTE_VALIDITY_DAYS,
  formatCompanyFooter,
} from "@/lib/crm/company";
import { formatInTimeZone } from "date-fns-tz";
import { drawRoofAnnex } from "@/lib/crm/roof-draft-pdf";

export { groupQuoteLinesByCategory } from "@/lib/crm/quote-groups";

const TZ = "America/Santiago";
const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 42;
const CONTENT_W = PAGE_W - MARGIN * 2;
/** Geometría del PDF de referencia (Presupuesto-P-06-20260812-0044). */
const COL_IT = 28;
const COL_UNIT_SIMPLE = 72;
const COL_QTY_SIMPLE = 72;
const COL_UNIT_DETAIL = 50;
const COL_QTY_DETAIL = 46;
const COL_PU = 70;
const COL_TOTAL = 74;
const SIZE_HEADER = 8;
const SIZE_BODY = 9;
/** Categorías un poco más grandes/oscuras (peso visual del PDF 0044). */
const SIZE_CAT = 9;
const categoryInk = rgb(0, 0, 0);
/** Alto de fila entre separadores (~15 ítems/página con categorías). */
const ROW_STEP = 20;
const CAT_H = 18;
const HEADER_H = 20;
/**
 * Distancia de la baseline al borde inferior de la fila.
 * Deja aire similar arriba (hasta el tope de mayúsculas) y abajo (hasta el trazo).
 */
const BASELINE_FROM_BOTTOM = 7;
const CAT_BASELINE_FROM_BOTTOM = 7;

const ink = rgb(0.12, 0.12, 0.12);
const muted = rgb(0.42, 0.42, 0.42);
const line = rgb(0.82, 0.82, 0.82);
const headerBg = rgb(0.18, 0.18, 0.18);
const categoryBg = rgb(0.9, 0.9, 0.9);
const brand = rgb(0.89, 0.12, 0.15);

function shortUnit(unit: keyof typeof MATERIAL_UNIT_LABELS): string {
  const full = MATERIAL_UNIT_LABELS[unit];
  const match = full.match(/\(([^)]+)\)/);
  return match?.[1] ?? unit.toLowerCase();
}

export function pdfSafe(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\u00a0/g, " ")
    .replace(/–|—/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
}

export function clipText(font: PDFFont, text: string, size: number, maxWidth: number) {
  const safe = pdfSafe(text);
  if (font.widthOfTextAtSize(safe, size) <= maxWidth) return safe;
  let value = safe;
  while (
    value.length > 1 &&
    font.widthOfTextAtSize(`${value}...`, size) > maxWidth
  ) {
    value = value.slice(0, -1);
  }
  return `${value}...`;
}

export function wrapPdfText(
  font: PDFFont,
  text: string,
  size: number,
  maxWidth: number,
): string[] {
  const safe = pdfSafe(text);
  const paragraphs = safe.split(/\r?\n/);
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) {
      lines.push("");
      continue;
    }
    const words = paragraph.split(/\s+/);
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= maxWidth) {
        current = next;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length ? lines : [""];
}

export async function embedBrandLogo(pdf: PDFDocument) {
  try {
    const logoPath = path.join(
      process.cwd(),
      "public",
      "brand",
      "studio360-logo.png",
    );
    const bytes = await readFile(logoPath);
    return pdf.embedPng(bytes);
  } catch {
    return null;
  }
}

export async function buildQuotePdfBuffer(options: {
  quote: QuoteWithLines;
  project: Project;
  client: Client;
  companySettings?: Pick<CompanySettings, "commercialAddress" | "phone"> | null;
  variant?: QuoteDocumentVariant;
  /** Anexos del Smart Optimizer (esquema + resumen de compra) */
  roofAnnexes?: Array<{
    title: string;
    snapshot: RoofDraftSnapshot;
    showCosts: boolean;
    showScheme: boolean;
    showMaterials: boolean;
  }>;
  /** Imágenes adjuntas (renders, fotos): van en páginas propias al final */
  images?: Array<{
    caption: string;
    mimeType: "image/jpeg" | "image/png";
    dataBase64: string;
  }>;
}): Promise<Buffer> {
  const {
    quote,
    project,
    client,
    companySettings = null,
    variant = "simple",
    roofAnnexes = [],
    images = [],
  } = options;
  const detailed = variant === "detailed";
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await embedBrandLogo(pdf);
  const percents = percentsFromQuote(quote);
  const summary = buildQuoteSummary(quote.lines, percents);
  const simpleGroups = groupQuoteLinesByCategory(quote.lines);
  const pricedGroups = detailed
    ? groupPricedLinesByCategory(buildPricedQuoteLines(quote.lines, percents))
    : [];
  const footer = formatCompanyFooter(companySettings);
  const months = Math.max(0, Math.floor(quote.warrantyMonths ?? 0));
  const cuotas = Math.max(0, Math.floor(quote.installmentCount ?? 0));
  const sinInteres = Boolean(quote.installmentInterestFree) && cuotas > 0;
  const observations = (quote.observations ?? "").trim();

  /**
   * Layout de referencia:
   * - Simple: It | Denominación | Unidades(72) | Cantidad(72)
   * - Detallado: + P/U + Total (columnas más angostas)
   * It. y categorías a la izquierda; Cantidad/P/U/Total a la derecha.
   */
  const colUnit = detailed ? COL_UNIT_DETAIL : COL_UNIT_SIMPLE;
  const colQty = detailed ? COL_QTY_DETAIL : COL_QTY_SIMPLE;
  const colName =
    CONTENT_W -
    COL_IT -
    colUnit -
    colQty -
    (detailed ? COL_PU + COL_TOTAL : 0);
  const xIt = MARGIN;
  const xName = MARGIN + COL_IT;
  const xUnit = xName + colName;
  const xQty = xUnit + colUnit;
  const xPu = xQty + colQty;
  const xTotal = xPu + COL_PU;
  const rightEdge = MARGIN + CONTENT_W;

  const showObservations =
    quote.showObservations !== false && observations.length > 0;
  const bannerH = 72;
  const footerReserve = logo ? 56 : 42;
  /** Espacio reservado solo en páginas intermedias (sin bloque de cierre). */
  const CONTINUATION_BOTTOM = 36;

  const obsLines = showObservations
    ? wrapPdfText(font, observations, 8, CONTENT_W)
    : [];
  /** Totales (+ obs) van pegados bajo la tabla. */
  const totalsBlockH =
    16 + 16 + 18 + (summary.includeIva ? 18 : 0);
  const obsBlockH = showObservations ? 10 + 14 + obsLines.length * 11 : 0;
  const totalsSectionH = 10 + totalsBlockH + obsBlockH;
  /** Banner comercial, inmediatamente bajo los totales. */
  const bannerSectionH = 12 + bannerH + 14;
  const tableClosingReserve = totalsSectionH + bannerSectionH;

  let page = pdf.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;
  /** True cuando la página actual ya tiene filas/categorías de la tabla. */
  let pageHasTableContent = false;

  const drawLeft = (
    text: string,
    x: number,
    atY: number,
    size: number,
    useBold = false,
    color = ink,
  ) => {
    page.drawText(text, {
      x,
      y: atY,
      size,
      font: useBold ? fontBold : font,
      color,
    });
  };

  const drawRightIn = (
    text: string,
    colLeft: number,
    colWidth: number,
    atY: number,
    size: number,
    useBold = false,
    color = ink,
  ) => {
    const f = useBold ? fontBold : font;
    const w = f.widthOfTextAtSize(text, size);
    page.drawText(text, {
      // Padding 8 como en el PDF de referencia (cantidad “1” en x≈540).
      x: colLeft + colWidth - 8 - w,
      y: atY,
      size,
      font: f,
      color,
    });
  };

  const drawCenterIn = (
    text: string,
    colLeft: number,
    colWidth: number,
    atY: number,
    size: number,
    useBold = false,
    color = ink,
  ) => {
    const f = useBold ? fontBold : font;
    const w = f.widthOfTextAtSize(text, size);
    page.drawText(text, {
      x: colLeft + (colWidth - w) / 2,
      y: atY,
      size,
      font: f,
      color,
    });
  };

  const drawText = (
    text: string,
    x: number,
    size = 10,
    bold = false,
    color = ink,
  ) => {
    page.drawText(pdfSafe(text), {
      x,
      y,
      size,
      font: bold ? fontBold : font,
      color,
    });
  };

  const drawTableHeader = () => {
    page.drawRectangle({
      x: MARGIN,
      y: y - HEADER_H + 2,
      width: CONTENT_W,
      height: HEADER_H,
      color: headerBg,
    });
    const hy = y - 12;
    // Misma lógica que el PDF de referencia (0044): offsets fijos, no centrado forzado.
    drawLeft("It.", MARGIN + 6, hy, SIZE_HEADER, true, rgb(1, 1, 1));
    drawLeft("DENOMINACION", xName + 6, hy, SIZE_HEADER, true, rgb(1, 1, 1));
    drawLeft("UNIDADES", xUnit + 8, hy, SIZE_HEADER, true, rgb(1, 1, 1));
    if (detailed) {
      drawLeft("CANT.", xQty + 8, hy, SIZE_HEADER, true, rgb(1, 1, 1));
      drawRightIn("P/U", xPu, COL_PU, hy, SIZE_HEADER, true, rgb(1, 1, 1));
      drawRightIn("TOTAL", xTotal, COL_TOTAL, hy, SIZE_HEADER, true, rgb(1, 1, 1));
    } else {
      drawLeft("CANTIDAD", xQty + 8, hy, SIZE_HEADER, true, rgb(1, 1, 1));
    }
    y -= HEADER_H;
  };

  const startNewTablePage = () => {
    page = pdf.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - MARGIN;
    pageHasTableContent = false;
    drawTableHeader();
    pageHasTableContent = true;
  };

  /**
   * @param need alto a dibujar ahora
   * @param tableRemainingH alto de tabla que aún queda (incluye `need`)
   */
  const ensureSpace = (need: number, tableRemainingH: number) => {
    const endFloor = footerReserve + 8 + tableClosingReserve;
    const restAfter = Math.max(0, tableRemainingH - need);
    // Si lo que queda de tabla + totales + banner cabe en una página limpia,
    // reservar ese espacio para no dejar totales huérfanos ni apretados.
    const remainderFitsAlone =
      restAfter + need + tableClosingReserve <=
      PAGE_H - MARGIN - CONTINUATION_BOTTOM - HEADER_H;
    const bottomLimit =
      remainderFitsAlone || restAfter === 0 ? endFloor : CONTINUATION_BOTTOM;

    if (y - need < bottomLimit) {
      startNewTablePage();
    }
  };

  /** Totales siempre bajo la última fila de la tabla (nunca anclados al pie). */
  const beginTotals = () => {
    const floor = footerReserve + 8 + bannerSectionH;
    if (y - totalsSectionH < floor) {
      page = pdf.addPage([PAGE_W, PAGE_H]);
      pageHasTableContent = false;
      y = PAGE_H - MARGIN;
    }
  };

  /**
   * Banner siempre en el mismo bloque que los totales: justo debajo de
   * TOTAL NETO / TOTAL + IVA (y observaciones si hay). 1 página o varias.
   */
  const beginBanner = () => {
    const floor = footerReserve + 8;
    if (y - bannerSectionH < floor) {
      page = pdf.addPage([PAGE_W, PAGE_H]);
      pageHasTableContent = false;
      y = PAGE_H - MARGIN;
    }
  };

  const drawFooter = () => {
    const size = 8;
    const text = clipText(font, footer || COMPANY_EMAIL, size, CONTENT_W);
    const footerTop = logo ? 52 : 38;
    page.drawLine({
      start: { x: MARGIN, y: footerTop },
      end: { x: PAGE_W - MARGIN, y: footerTop },
      thickness: 0.5,
      color: line,
    });
    const width = font.widthOfTextAtSize(text, size);
    page.drawText(text, {
      x: MARGIN + (CONTENT_W - width) / 2,
      y: footerTop - 14,
      size,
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

  if (logo) {
    const logoW = 150;
    const logoH = (logo.height / logo.width) * logoW;
    page.drawImage(logo, {
      x: MARGIN,
      y: y - logoH + 4,
      width: logoW,
      height: logoH,
    });
    const dateLabel = `Fecha: ${formatInTimeZone(quote.updatedAt, TZ, "dd-MM-yyyy")}`;
    page.drawText(dateLabel, {
      x: PAGE_W - MARGIN - font.widthOfTextAtSize(dateLabel, 10),
      y: y - 8,
      size: 10,
      font,
      color: muted,
    });
    y -= Math.max(logoH, 24) + 10;
  } else {
    drawText("360 STUDIO", MARGIN, 14, true);
    const dateLabel = `Fecha: ${formatInTimeZone(quote.updatedAt, TZ, "dd-MM-yyyy")}`;
    page.drawText(dateLabel, {
      x: PAGE_W - MARGIN - font.widthOfTextAtSize(dateLabel, 10),
      y,
      size: 10,
      font,
      color: muted,
    });
    y -= 22;
  }

  const projectLabel = `${formatEntityCode(project.publicCode)}${
    project.title?.trim() ? ` · ${project.title.trim()}` : ""
  }`;
  const info = [
    ["Proyecto:", projectLabel],
    [
      "Cotizacion:",
      quote.quoteCode ? `#${quote.quoteCode}` : "-",
    ],
    ["Cliente:", clientFullName(client)],
    ["Direccion:", client.address ?? "-"],
    ["Telefono:", client.phone ?? "-"],
    ["Mail:", client.email ?? "-"],
  ];
  for (const [label, value] of info) {
    page.drawText(label, {
      x: MARGIN,
      y,
      size: 10,
      font: fontBold,
      color: muted,
    });
    page.drawText(clipText(font, value, 10, CONTENT_W - 72), {
      x: MARGIN + 68,
      y,
      size: 10,
      font: label === "Cotizacion:" ? fontBold : font,
      color: ink,
    });
    y -= 14;
  }

  y -= 10;
  {
    const autoTitle = quote.quoteCode
      ? `Cotizacion #${quote.quoteCode}`
      : null;
    const trimmed = quote.title.trim();
    const isGeneric =
      !trimmed ||
      trimmed === "Presupuesto de costos" ||
      trimmed === "Presupuesto" ||
      (autoTitle != null &&
        (trimmed === autoTitle ||
          trimmed === `Cotización #${quote.quoteCode}` ||
          trimmed === `#${quote.quoteCode}`));
    if (!isGeneric) {
      const title = clipText(fontBold, trimmed, 13, CONTENT_W);
      const titleW = fontBold.widthOfTextAtSize(title, 13);
      page.drawText(title, {
        x: MARGIN + (CONTENT_W - titleW) / 2,
        y,
        size: 13,
        font: fontBold,
        color: ink,
      });
      y -= 18;
    }
  }

  drawTableHeader();
  pageHasTableContent = true;

  let item = 1;
  const renderGroups = detailed
    ? pricedGroups.map((g) => ({
        categoryName: g.categoryName,
        lines: g.lines.map((l) => ({
          id: l.id,
          name: l.name,
          unit: l.unit,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          lineTotal: l.lineTotal,
        })),
        categorySubtotal: g.subtotal as number | null,
      }))
    : simpleGroups.map((g) => ({
        categoryName: g.categoryName,
        lines: g.lines.map((l) => ({
          id: l.id,
          name: l.name,
          unit: l.unit,
          quantity: l.quantity,
          unitPrice: null as number | null,
          lineTotal: null as number | null,
        })),
        categorySubtotal: null as number | null,
      }));

  let tableRemainingH = renderGroups.reduce(
    (sum, g) => sum + CAT_H + g.lines.length * ROW_STEP,
    0,
  );

  for (const group of renderGroups) {
    ensureSpace(CAT_H, tableRemainingH);
    const catBottom = y - CAT_H;
    page.drawRectangle({
      x: MARGIN,
      y: catBottom,
      width: CONTENT_W,
      height: CAT_H,
      color: categoryBg,
    });
    // Texto de categoría centrado en la franja gris.
    const catY = catBottom + CAT_BASELINE_FROM_BOTTOM;
    const catMaxW = detailed
      ? xTotal - (MARGIN + 6) - 8
      : CONTENT_W - 12;
    const catLabel = clipText(
      fontBold,
      group.categoryName.toUpperCase(),
      SIZE_CAT,
      catMaxW,
    );
    drawLeft(catLabel, MARGIN + 6, catY, SIZE_CAT, true, categoryInk);
    if (detailed && group.categorySubtotal != null) {
      drawRightIn(
        formatClp(group.categorySubtotal),
        xTotal,
        COL_TOTAL,
        catY,
        SIZE_CAT,
        true,
        categoryInk,
      );
    }
    y = catBottom;
    pageHasTableContent = true;
    tableRemainingH -= CAT_H;

    for (const quoteLine of group.lines) {
      ensureSpace(ROW_STEP, tableRemainingH);
      const rowBottom = y - ROW_STEP;
      // Separador en el borde inferior de la fila.
      page.drawLine({
        start: { x: MARGIN, y: rowBottom },
        end: { x: rightEdge, y: rowBottom },
        thickness: 0.75,
        color: line,
      });
      // Una sola línea base para It./nombre/Ud/cant, con padding pareja vs. separadores.
      const rowY = rowBottom + BASELINE_FROM_BOTTOM;
      drawLeft(String(item), MARGIN + 6, rowY, SIZE_BODY, false, ink);
      drawLeft(
        clipText(font, quoteLine.name, SIZE_BODY, colName - 10),
        xName + 6,
        rowY,
        SIZE_BODY,
        false,
        ink,
      );
      drawCenterIn(
        shortUnit(quoteLine.unit),
        xUnit,
        colUnit,
        rowY,
        SIZE_BODY,
        false,
        muted,
      );
      drawRightIn(
        formatQty(quoteLine.quantity),
        xQty,
        colQty,
        rowY,
        SIZE_BODY,
        false,
        ink,
      );
      if (
        detailed &&
        quoteLine.unitPrice != null &&
        quoteLine.lineTotal != null
      ) {
        drawRightIn(
          formatClp(quoteLine.unitPrice),
          xPu,
          COL_PU,
          rowY,
          SIZE_BODY,
          false,
          ink,
        );
        drawRightIn(
          formatClp(quoteLine.lineTotal),
          xTotal,
          COL_TOTAL,
          rowY,
          SIZE_BODY,
          true,
          ink,
        );
      }
      y = rowBottom;
      pageHasTableContent = true;
      tableRemainingH -= ROW_STEP;
      item += 1;
    }
  }

  beginTotals();
  y -= 10;

  const totalsX = MARGIN + CONTENT_W - 220;
  const totalsW = 220;
  const drawTotalRow = (
    label: string,
    value: string,
    dark = false,
    height = 16,
  ) => {
    if (dark) {
      page.drawRectangle({
        x: totalsX,
        y: y - height + 5,
        width: totalsW,
        height,
        color: headerBg,
      });
    }
    page.drawText(label, {
      x: totalsX + 8,
      y: y - 5,
      size: 8,
      font: fontBold,
      color: dark ? rgb(1, 1, 1) : muted,
    });
    page.drawText(value, {
      x: totalsX + totalsW - 8 - fontBold.widthOfTextAtSize(value, 8),
      y: y - 5,
      size: 8,
      font: fontBold,
      color: dark ? rgb(1, 1, 1) : ink,
    });
    y -= height;
  };

  drawTotalRow("SUBTOTAL NETO", formatClp(summary.subtotalNeto));
  drawTotalRow(
    `DESCUENTO ${formatPercent(summary.discountPercent)}`,
    formatClp(summary.discountAmount),
  );
  drawTotalRow(
    "TOTAL NETO",
    formatClp(summary.totalNeto),
    !summary.includeIva,
    18,
  );
  if (summary.includeIva) {
    drawTotalRow("TOTAL + IVA (19%)", formatClp(summary.totalConIva), true, 18);
  }

  if (showObservations) {
    y -= 10;
    page.drawText("OBSERVACIONES:", {
      x: MARGIN,
      y,
      size: 7,
      font: fontBold,
      color: muted,
    });
    y -= 12;
    for (const obsLine of obsLines) {
      page.drawText(obsLine, {
        x: MARGIN,
        y,
        size: 8,
        font,
        color: ink,
      });
      y -= 11;
    }
  }

  beginBanner();
  y -= 12;
  // Banner comercial justo bajo totales (misma página o la siguiente si no cabe).
  const top = y;
  const bottom = y - bannerH;
  const midY = y - bannerH / 2;
  const padX = 10;
  const colW = CONTENT_W / 3;
  const x1 = MARGIN;
  const x2 = MARGIN + colW;
  const x3 = MARGIN + colW * 2;

  // Marco documental: bordes superior/inferior + separadores verticales grises
  page.drawLine({
    start: { x: MARGIN, y: top },
    end: { x: PAGE_W - MARGIN, y: top },
    thickness: 0.7,
    color: line,
  });
  page.drawLine({
    start: { x: MARGIN, y: bottom },
    end: { x: PAGE_W - MARGIN, y: bottom },
    thickness: 0.7,
    color: line,
  });
  page.drawLine({
    start: { x: x2, y: top },
    end: { x: x2, y: bottom },
    thickness: 0.6,
    color: line,
  });
  page.drawLine({
    start: { x: x3, y: top },
    end: { x: x3, y: bottom },
    thickness: 0.6,
    color: line,
  });

  const labelSize = 7;
  const bodySize = 9;
  const smallSize = 8;

  // Col 1 — Garantía
  page.drawText("GARANTIA", {
    x: x1 + padX,
    y: top - 16,
    size: labelSize,
    font: fontBold,
    color: muted,
  });
  const monthsWord = months === 1 ? "mes" : "meses";
  const monthsNum = String(months);
  page.drawText(monthsNum, {
    x: x1 + padX,
    y: top - 32,
    size: 12,
    font: fontBold,
    color: brand,
  });
  page.drawText(monthsWord, {
    x: x1 + padX + fontBold.widthOfTextAtSize(monthsNum, 12) + 4,
    y: top - 32,
    size: bodySize,
    font: fontBold,
    color: ink,
  });
  page.drawText("Por el servicio de instalacion", {
    x: x1 + padX,
    y: top - 50,
    size: smallSize,
    font,
    color: muted,
  });

  // Col 2 — Pago / vigencia
  page.drawText("FORMA DE PAGO", {
    x: x2 + padX,
    y: top - 16,
    size: labelSize,
    font: fontBold,
    color: muted,
  });
  page.drawText(pdfSafe(QUOTE_PAYMENT_METHODS), {
    x: x2 + padX,
    y: top - 28,
    size: bodySize,
    font,
    color: ink,
  });
  page.drawText("VIGENCIA DEL PRESUPUESTO", {
    x: x2 + padX,
    y: top - 46,
    size: labelSize,
    font: fontBold,
    color: muted,
  });
  const daysNum = String(QUOTE_VALIDITY_DAYS);
  page.drawText(daysNum, {
    x: x2 + padX,
    y: top - 60,
    size: bodySize,
    font: fontBold,
    color: brand,
  });
  page.drawText("dias", {
    x: x2 + padX + fontBold.widthOfTextAtSize(daysNum, bodySize) + 3,
    y: top - 60,
    size: bodySize,
    font: fontBold,
    color: ink,
  });

  // Col 3 — Cuotas
  page.drawText("FINANCIAMIENTO", {
    x: x3 + padX,
    y: top - 16,
    size: labelSize,
    font: fontBold,
    color: muted,
  });
  const cuotasLabel = String(cuotas);
  const cuotasWord = cuotas === 1 ? "cuota" : "cuotas";
  page.drawText("Hasta", {
    x: x3 + padX,
    y: top - 32,
    size: bodySize,
    font: fontBold,
    color: ink,
  });
  const hastaW = fontBold.widthOfTextAtSize("Hasta", bodySize);
  page.drawText(cuotasLabel, {
    x: x3 + padX + hastaW + 4,
    y: top - 32,
    size: 12,
    font: fontBold,
    color: brand,
  });
  page.drawText(cuotasWord, {
    x:
      x3 +
      padX +
      hastaW +
      4 +
      fontBold.widthOfTextAtSize(cuotasLabel, 12) +
      4,
    y: top - 32,
    size: bodySize,
    font: fontBold,
    color: ink,
  });
  let col3Y = top - 48;
  if (sinInteres) {
    page.drawText("Sin interes", {
      x: x3 + padX,
      y: col3Y,
      size: smallSize,
      font: fontBold,
      color: brand,
    });
    col3Y -= 14;
  }
  page.drawText("En cualquiera de nuestros productos", {
    x: x3 + padX,
    y: col3Y,
    size: smallSize,
    font,
    color: muted,
  });

  y -= bannerH + 14;
  drawFooter();

  for (const annex of roofAnnexes) {
    page = pdf.addPage([PAGE_W, PAGE_H]);
    drawRoofAnnex({
      page,
      font,
      fontBold,
      left: MARGIN,
      width: CONTENT_W,
      top: PAGE_H - MARGIN,
      title: annex.title,
      snapshot: annex.snapshot,
      showCosts: annex.showCosts,
      showScheme: annex.showScheme,
      showMaterials: annex.showMaterials,
    });
    drawFooter();
  }

  await drawImagePages();

  const bytes = await pdf.save();
  return Buffer.from(bytes);

  /**
   * Páginas de imágenes, con el mismo encabezado (logo + fecha) y pie que la
   * cotización. Una imagen sola usa la página completa; si hay más, caben dos
   * por página.
   */
  async function drawImagePages() {
    const embedded: Array<{ image: Awaited<ReturnType<typeof pdf.embedJpg>>; caption: string }> = [];
    for (const item of images) {
      try {
        const bytes = Buffer.from(item.dataBase64, "base64");
        const image =
          item.mimeType === "image/png" ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
        embedded.push({ image, caption: item.caption.trim() });
      } catch (error) {
        console.error("No se pudo incrustar una imagen de la cotización", error);
      }
    }
    if (embedded.length === 0) return;

    const bottom = footerReserve + 12;
    const captionSize = 9;
    const captionLine = 12;
    const gap = 18;

    const startImagePage = () => {
      page = pdf.addPage([PAGE_W, PAGE_H]);
      y = PAGE_H - MARGIN;
      const dateLabel = `Fecha: ${formatInTimeZone(quote.updatedAt, TZ, "dd-MM-yyyy")}`;
      if (logo) {
        const logoW = 110;
        const logoH = (logo.height / logo.width) * logoW;
        page.drawImage(logo, { x: MARGIN, y: y - logoH + 4, width: logoW, height: logoH });
        page.drawText(dateLabel, {
          x: PAGE_W - MARGIN - font.widthOfTextAtSize(dateLabel, 10),
          y: y - 8,
          size: 10,
          font,
          color: muted,
        });
        y -= Math.max(logoH, 24) + 12;
      } else {
        drawText("360 STUDIO", MARGIN, 14, true);
        page.drawText(dateLabel, {
          x: PAGE_W - MARGIN - font.widthOfTextAtSize(dateLabel, 10),
          y,
          size: 10,
          font,
          color: muted,
        });
        y -= 24;
      }
      page.drawText("IMAGENES DE REFERENCIA", {
        x: MARGIN,
        y,
        size: 8,
        font: fontBold,
        color: muted,
      });
      y -= 15;
      const ref = [
        quote.quoteCode ? `Cotizacion #${quote.quoteCode}` : "Cotizacion",
        formatEntityCode(project.publicCode),
        clientFullName(client),
      ].join(" · ");
      page.drawText(clipText(fontBold, ref, 11, CONTENT_W), {
        x: MARGIN,
        y,
        size: 11,
        font: fontBold,
        color: ink,
      });
      y -= 8;
      page.drawLine({
        start: { x: MARGIN, y },
        end: { x: PAGE_W - MARGIN, y },
        thickness: 0.5,
        color: line,
      });
      y -= 16;
      drawFooter();
    };

    startImagePage();
    // Alto útil de una página de imágenes (bajo el encabezado, sobre el pie).
    const areaH = y - bottom;
    const perPage = embedded.length === 1 ? 1 : 2;

    for (const { image, caption } of embedded) {
      const captionLines = caption ? wrapPdfText(font, caption, captionSize, CONTENT_W) : [];
      const captionH = captionLines.length ? 6 + captionLines.length * captionLine : 0;
      const slotH = (areaH - gap * (perPage - 1)) / perPage;
      const maxImgH = Math.max(80, slotH - captionH);
      const scale = Math.min(CONTENT_W / image.width, maxImgH / image.height);
      const w = image.width * scale;
      const h = image.height * scale;
      if (y - h - captionH < bottom) startImagePage();

      const x = MARGIN + (CONTENT_W - w) / 2;
      page.drawImage(image, { x, y: y - h, width: w, height: h });
      page.drawRectangle({
        x,
        y: y - h,
        width: w,
        height: h,
        borderColor: line,
        borderWidth: 0.5,
      });
      y -= h;
      if (captionLines.length) {
        y -= 6;
        for (const text of captionLines) {
          y -= captionLine - 3;
          const tw = font.widthOfTextAtSize(text, captionSize);
          page.drawText(text, {
            x: MARGIN + (CONTENT_W - tw) / 2,
            y,
            size: captionSize,
            font,
            color: muted,
          });
          y -= 3;
        }
      }
      y -= gap;
    }
  }
}
