import { parseCsv } from "@/lib/crm/materials-csv";
import {
  UNASSIGNED_PURCHASE,
  purchaseDocumentId,
  type PurchaseInput,
} from "@/lib/crm/purchases";
import { formatRut, isValidRut } from "@/lib/crm/rut";

/**
 * Lee el detalle de compras que se descarga del Registro de Compras y Ventas
 * del SII (CSV separado por punto y coma). Las columnas se buscan por nombre,
 * porque el SII cambia el orden y agrega campos según la sección.
 */

export type SiiCsvResult =
  | { ok: false; error: string }
  | { ok: true; purchases: PurchaseInput[]; errors: string[] };

const DOWNLOAD_HINT =
  "Descarga el detalle desde Registro de Compras y Ventas, en la pestaña Compras.";

function headerKey(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Montos en pesos: "119000", "119.000" o "119000,00". null si no es un número. */
function parseAmount(raw: string): number | null {
  const text = raw.replace(/[$\s]/g, "");
  if (!text) return 0;
  if (!/^-?(\d+|\d{1,3}([.,]\d{3})+)([.,]\d{1,2})?$/.test(text)) return null;
  const integer = text.replace(/[.,]\d{1,2}$/, "").replace(/[.,]/g, "");
  return Number(integer);
}

/** "05/12/2026", con o sin hora. Mediodía UTC, como el resto de los gastos. */
function parseDate(raw: string): Date | null {
  const text = raw.trim().split(/[ T]/)[0];
  const latin = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const [year, month, day] = latin
    ? [latin[3], latin[2], latin[1]].map(Number)
    : iso
      ? [iso[1], iso[2], iso[3]].map(Number)
      : [0, 0, 0];
  if (!year) return null;
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date
    : null;
}

export type SiiRow = {
  docType: string;
  rut: string;
  name: string;
  folio: string;
  date: string;
  exempt: string;
  net: string;
  vat: string[];
  total: string;
};

/** Valida un documento del SII, venga del archivo o de la conexión. */
export function buildSiiPurchase(
  row: SiiRow,
): { purchase: PurchaseInput } | { error: string } {
  const docType = row.docType.replace(/\D/g, "");
  const issueDate = parseDate(row.date);
  const total = parseAmount(row.total);
  const exempt = parseAmount(row.exempt);
  const net = parseAmount(row.net);
  const vat = row.vat.map(parseAmount);
  const id = purchaseDocumentId({
    supplierRut: row.rut,
    docType,
    folio: row.folio,
  });
  if (!isValidRut(row.rut)) {
    return { error: `RUT inválido (${row.rut || "vacío"})` };
  }
  if (!id || !docType) {
    return { error: "falta el folio o el tipo de documento" };
  }
  if (!issueDate) return { error: `fecha inválida (${row.date || "vacía"})` };
  if (total == null || exempt == null || net == null || vat.includes(null)) {
    return { error: "monto inválido" };
  }
  return {
    purchase: {
      ...UNASSIGNED_PURCHASE,
      id,
      source: "SII",
      docType,
      supplierRut: formatRut(row.rut),
      supplierName: row.name || formatRut(row.rut),
      folio: row.folio,
      issueDate,
      exemptAmount: Math.abs(exempt),
      netAmount: Math.abs(net),
      vatAmount: vat.reduce<number>((sum, v) => sum + Math.abs(v ?? 0), 0),
      total: Math.abs(total),
      note: "",
    },
  };
}

export function parseSiiPurchases(text: string, fileName = ""): SiiCsvResult {
  if (/reclamad/i.test(fileName)) {
    return {
      ok: false,
      error:
        "Este archivo es de documentos reclamados, que no cuentan como compras. Descarga la sección Registro.",
    };
  }
  const clean = text.replace(/^\uFEFF/, "");
  if (clean.startsWith("PK") || clean.includes("\u0000")) {
    return {
      ok: false,
      error: `El archivo no es un CSV. ${DOWNLOAD_HINT}`,
    };
  }
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const delimiter =
    [";", "\t", ","].find((candidate) => firstLine.includes(candidate)) ?? ";";
  const rows = parseCsv(clean, delimiter);
  const header = (rows[0] ?? []).map(headerKey);
  const column = (...names: string[]) =>
    header.findIndex((cell) => names.includes(cell));

  const idx = {
    docType: column("tipodoc", "tipodocumento"),
    rut: column("rutproveedor"),
    name: column("razonsocial"),
    folio: column("folio"),
    date: column("fechadocto", "fechadocumento"),
    exempt: column("montoexento"),
    net: column("montoneto"),
    total: column("montototal"),
  };
  if (idx.rut < 0 && column("rutcliente") >= 0) {
    return {
      ok: false,
      error: `Este archivo es de ventas, no de compras. ${DOWNLOAD_HINT}`,
    };
  }
  if (
    [idx.docType, idx.rut, idx.name, idx.folio, idx.date, idx.total].some(
      (i) => i < 0,
    )
  ) {
    return {
      ok: false,
      error: `No reconozco las columnas del archivo. ${DOWNLOAD_HINT}`,
    };
  }
  const vatColumns = [
    column("montoivarecuperable"),
    column("montoivanorecuperable"),
    column("ivausocomun"),
    column("montoiva"),
  ].filter((i) => i >= 0);

  const errors: string[] = [];
  const byId = new Map<string, PurchaseInput>();
  rows.slice(1).forEach((row, index) => {
    const cell = (i: number) => (i >= 0 ? (row[i] ?? "") : "");
    const folio = cell(idx.folio);
    const rut = cell(idx.rut);
    // Filas de continuación (otros impuestos del mismo documento) o totales.
    if (!folio && !rut) return;

    const built = buildSiiPurchase({
      docType: cell(idx.docType),
      rut,
      name: cell(idx.name),
      folio,
      date: cell(idx.date),
      exempt: cell(idx.exempt),
      net: cell(idx.net),
      vat: vatColumns.map(cell),
      total: cell(idx.total),
    });
    if ("error" in built) {
      errors.push(`Fila ${index + 2}: ${built.error}`);
    } else if (!byId.has(built.purchase.id)) {
      byId.set(built.purchase.id, built.purchase);
    }
  });
  return { ok: true, purchases: [...byId.values()], errors };
}
