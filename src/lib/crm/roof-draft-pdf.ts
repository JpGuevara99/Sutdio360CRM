import { degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { fmt } from "@/lib/crm/roof-optimizer";
import type { RoofDraftSnapshot } from "@/lib/crm/types";

const ink = rgb(0.12, 0.12, 0.12);
const muted = rgb(0.42, 0.42, 0.42);
const line = rgb(0.82, 0.82, 0.82);
const headerBg = rgb(0.18, 0.18, 0.18);
const sheetFill = rgb(0.953, 0.91, 0.918);
const sheetStroke = rgb(0.78, 0.16, 0.16);

/** Quita tildes y caracteres que la fuente estándar del PDF no tiene. */
function safe(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\u00a0|\u202f/g, " ")
    .replace(/–|—/g, "-")
    .replace(/→/g, "->");
}

/**
 * Anexo de la cotización: esquema de planchas y resumen de compra de un
 * borrador del Smart Optimizer. Dibuja desde `top` hacia abajo y devuelve la
 * altura de y donde terminó.
 */
export function drawRoofAnnex(options: {
  page: PDFPage;
  font: PDFFont;
  fontBold: PDFFont;
  left: number;
  width: number;
  top: number;
  title: string;
  snapshot: RoofDraftSnapshot;
  showCosts: boolean;
  /** Mostrar el esquema de planchas (por defecto sí) */
  showScheme?: boolean;
  /** Mostrar el resumen de compra (por defecto sí) */
  showMaterials?: boolean;
}): number {
  const { page, font, fontBold, left, width, snapshot, showCosts } = options;
  const showScheme = options.showScheme !== false;
  const showMaterials = options.showMaterials !== false;
  let y = options.top;

  page.drawText(safe("MEDICION DEL TECHO"), { x: left, y, size: 8, font: fontBold, color: muted });
  y -= 16;
  page.drawText(safe(options.title), { x: left, y, size: 13, font: fontBold, color: ink });
  y -= 15;
  page.drawText(safe(snapshot.headline), { x: left, y, size: 10, font, color: ink });
  y -= 14;
  const facts = snapshot.facts.map((f) => `${f.label}: ${f.value}`).join("   ·   ");
  for (const chunk of wrap(font, safe(facts), 8, width)) {
    page.drawText(chunk, { x: left, y, size: 8, font, color: muted });
    y -= 11;
  }
  y -= 6;

  if (showScheme) y = drawScheme(page, font, fontBold, left, width, y, snapshot);
  if (!showMaterials) return y;

  return drawSummary(page, font, fontBold, left, width, y, snapshot, showCosts);
}

/** Esquema de planchas a escala. Devuelve la y donde terminó. */
function drawScheme(
  page: PDFPage,
  font: PDFFont,
  fontBold: PDFFont,
  left: number,
  width: number,
  y: number,
  snapshot: RoofDraftSnapshot,
): number {
  const d = snapshot.drawing;
  const maxH = 280;
  const scale = Math.min(width / d.width, maxH / d.height);
  const ox = left + (width - d.width * scale) / 2;
  const top = y;
  const X = (v: number) => ox + v * scale;
  const Y = (v: number) => top - v * scale;
  if (d.frame) {
    page.drawRectangle({
      x: X(d.frame.x),
      y: Y(d.frame.y + d.frame.h),
      width: d.frame.w * scale,
      height: d.frame.h * scale,
      borderColor: muted,
      borderWidth: 0.6,
      borderDashArray: [3, 3],
    });
  }
  for (const s of d.sheets) {
    page.drawRectangle({
      x: X(s.x),
      y: Y(s.y + s.h),
      width: s.w * scale,
      height: s.h * scale,
      color: sheetFill,
      borderColor: sheetStroke,
      borderWidth: 1,
    });
  }
  if (d.outline && d.outline.length > 1) {
    for (let i = 0; i < d.outline.length; i++) {
      const a = d.outline[i];
      const b = d.outline[(i + 1) % d.outline.length];
      page.drawLine({
        start: { x: X(a[0]), y: Y(a[1]) },
        end: { x: X(b[0]), y: Y(b[1]) },
        thickness: 1.3,
        color: ink,
      });
    }
  }
  if (d.dimension) {
    const dx = X(d.dimension.x);
    page.drawLine({ start: { x: dx, y: Y(d.dimension.y1) }, end: { x: dx, y: Y(d.dimension.y2) }, thickness: 1, color: ink });
    for (const yy of [d.dimension.y1, d.dimension.y2]) {
      page.drawLine({ start: { x: dx - 5, y: Y(yy) }, end: { x: dx + 5, y: Y(yy) }, thickness: 1, color: ink });
    }
    const label = safe(d.dimension.label);
    const lw = fontBold.widthOfTextAtSize(label, 9);
    page.drawText(label, {
      x: X(14) + 3,
      y: (Y(d.dimension.y1) + Y(d.dimension.y2)) / 2 - lw / 2,
      size: 9,
      font: fontBold,
      color: ink,
      rotate: degrees(90),
    });
  }
  for (const l of d.labels) {
    const text = safe(l.text);
    const tw = font.widthOfTextAtSize(text, 8);
    const x = l.anchor === "middle" ? X(l.x) - tw / 2 : l.anchor === "end" ? X(l.x) - tw : X(l.x);
    page.drawText(text, { x, y: Y(l.y), size: 8, font, color: muted });
  }
  return top - d.height * scale - 18;
}

/** Tabla del resumen de compra. Devuelve la y donde terminó. */
function drawSummary(
  page: PDFPage,
  font: PDFFont,
  fontBold: PDFFont,
  left: number,
  width: number,
  startY: number,
  snapshot: RoofDraftSnapshot,
  showCosts: boolean,
): number {
  let y = startY;
  page.drawText("RESUMEN DE COMPRA", { x: left, y, size: 8, font: fontBold, color: muted });
  y -= 8;
  const colQty = 70;
  const colSup = showCosts ? 110 : 0;
  const colCost = showCosts ? 80 : 0;
  const colName = width - colQty - colSup - colCost;
  const rowH = 18;
  page.drawRectangle({ x: left, y: y - rowH, width, height: rowH, color: headerBg });
  const head = (text: string, x: number, w: number, right = false) => {
    const tw = fontBold.widthOfTextAtSize(text, 8);
    page.drawText(text, {
      x: right ? x + w - 6 - tw : x + 6,
      y: y - rowH + 6,
      size: 8,
      font: fontBold,
      color: rgb(1, 1, 1),
    });
  };
  head("Material", left, colName);
  head("Cantidad", left + colName, colQty, true);
  if (showCosts) {
    head("Proveedor", left + colName + colQty, colSup);
    head("Costo", left + colName + colQty + colSup, colCost, true);
  }
  y -= rowH;
  const cell = (text: string, x: number, w: number, right = false, bold = false) => {
    const f = bold ? fontBold : font;
    let t = safe(text);
    while (t.length > 1 && f.widthOfTextAtSize(t, 9) > w - 12) t = t.slice(0, -1);
    const tw = f.widthOfTextAtSize(t, 9);
    page.drawText(t, { x: right ? x + w - 6 - tw : x + 6, y: y - rowH + 6, size: 9, font: f, color: ink });
  };
  for (const r of snapshot.rows) {
    cell(r.description, left, colName);
    cell(`${fmt(r.quantity, 0)} un.`, left + colName, colQty, true);
    if (showCosts) {
      cell(r.supplierName, left + colName + colQty, colSup);
      cell(`$${fmt(r.total, 0)}`, left + colName + colQty + colSup, colCost, true);
    }
    page.drawLine({ start: { x: left, y: y - rowH }, end: { x: left + width, y: y - rowH }, thickness: 0.5, color: line });
    y -= rowH;
  }
  if (showCosts) {
    cell("Total materiales", left, colName, false, true);
    cell(`$${fmt(snapshot.total, 0)}`, left + colName + colQty + colSup, colCost, true, true);
    y -= rowH;
  }
  y -= 8;
  page.drawText(
    safe("Calculo referencial: las cantidades se confirman en terreno antes de comprar."),
    { x: left, y, size: 7, font, color: muted },
  );
  return y - 10;
}

function wrap(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let current = "";
  for (const w of words) {
    const next = current ? `${current} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) current = next;
    else {
      if (current) out.push(current);
      current = w;
    }
  }
  if (current) out.push(current);
  return out;
}
