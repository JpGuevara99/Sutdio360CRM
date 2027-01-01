/** Códigos públicos: P-01, P-09, P-120 / C-01, C-120 — módulo seguro para cliente */
const CODE_MIN_DIGITS = 2;

export function formatEntityCode(code: string): string {
  const match = code.trim().match(/^(P|C|L)-(\d+)$/i);
  if (!match) return code;
  const prefix = match[1].toUpperCase() === "L" ? "C" : match[1].toUpperCase();
  const value = Number(match[2]);
  if (!Number.isFinite(value)) return code;
  return `${prefix}-${String(value).padStart(CODE_MIN_DIGITS, "0")}`;
}

export function buildEntityCode(prefix: "P" | "C", sequence: number): string {
  return `${prefix}-${String(sequence).padStart(CODE_MIN_DIGITS, "0")}`;
}

/**
 * Código corto para mostrar en pantalla, sin guion: P12, C08.
 * El código guardado sigue siendo P-12 / C-08 (Drive, PDF, búsquedas).
 */
export function shortEntityCode(code: string): string {
  return formatEntityCode(code).replace(/^([PC])-(\d+)$/, "$1$2");
}

/** Texto para buscar por código en cualquiera de sus formas (P-12, P12, p-0012). */
export function entityCodeSearchText(code: string): string {
  return `${code} ${formatEntityCode(code)} ${shortEntityCode(code)}`.toLowerCase();
}

/** Nombre automático de un proyecto que nace de una cita o lead. */
export function autoVisitTitle(client: {
  firstName: string;
  lastName: string;
}): string {
  return `Visita técnica — ${client.firstName} ${client.lastName}`.trim();
}

/**
 * Nombre visible de un proyecto: su nombre, o la dirección si no tiene,
 * o "Proyecto sin nombre". El código va aparte como etiqueta.
 */
export function projectDisplayName(project: {
  title?: string | null;
  address?: string | null;
}): string {
  return project.title?.trim() || project.address?.trim() || "Proyecto sin nombre";
}
