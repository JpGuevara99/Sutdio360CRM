import { formatInTimeZone } from "date-fns-tz";
import { siiQueriesUsed } from "@/lib/crm/sii-claim";
import type { SiiConnection } from "@/lib/crm/types";

const TZ = "America/Santiago";
const HOUR = 3_600_000;
/** Consultas que la actualización automática deja para el botón. */
export const AUTO_RESERVE = 2;
/** Un intento automático fallido no se repite el mismo día. */
export const AUTO_RETRY_MS = 20 * HOUR;

/** Lo que puede ver el navegador: nunca incluye la clave ni la API key. */
export type SiiStatus = {
  configured: boolean;
  monthlyLimit: number;
  used: number;
  lastSuccessAt: string | null;
  lastError: string | null;
  blocked: boolean;
  /** Toca actualizar sola */
  due: boolean;
};

export function siiMonth(date: Date): string {
  return formatInTimeZone(date, TZ, "yyyy-MM");
}

export function previousMonth(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 2, 15)).toISOString().slice(0, 7);
}

/** Hasta el día 10 todavía llegan facturas del mes anterior. */
export function autoSyncMonth(now: Date): string {
  const month = siiMonth(now);
  return Number(formatInTimeZone(now, TZ, "d")) <= 10
    ? previousMonth(month)
    : month;
}

/** Con el plan gratis (10 al mes), cada 4 días. Con uno mayor, cada día. */
function autoIntervalMs(monthlyLimit: number): number {
  return monthlyLimit >= 60 ? 20 * HOUR : 95 * HOUR;
}

export function siiStatus(
  connection: SiiConnection | null,
  now = new Date(),
): SiiStatus {
  if (!connection) {
    return {
      configured: false,
      monthlyLimit: 0,
      used: 0,
      lastSuccessAt: null,
      lastError: null,
      blocked: false,
      due: false,
    };
  }
  const used = siiQueriesUsed(connection, siiMonth(now));
  const since = (date: Date | null) => now.getTime() - (date?.getTime() ?? 0);
  return {
    configured: true,
    monthlyLimit: connection.monthlyLimit,
    used,
    lastSuccessAt: connection.lastSuccessAt?.toISOString() ?? null,
    lastError: connection.lastError,
    blocked: connection.blocked,
    due:
      !connection.blocked &&
      used < connection.monthlyLimit - AUTO_RESERVE &&
      since(connection.lastSuccessAt) >= autoIntervalMs(connection.monthlyLimit) &&
      since(connection.lastAttemptAt) >= AUTO_RETRY_MS,
  };
}
