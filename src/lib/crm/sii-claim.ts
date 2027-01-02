import type { SiiClaim, SiiConnection } from "@/lib/crm/types";

export type SiiClaimRequest = {
  now: Date;
  /** Mes en curso, AAAA-MM, en hora de Chile */
  month: string;
  /** Tiempo mínimo desde el intento anterior */
  minGapMs: number;
  /** Consultas que se dejan libres (para el botón manual) */
  reserve: number;
};

/** Consultas usadas en el mes: el contador parte de cero cada mes. */
export function siiQueriesUsed(
  connection: Pick<SiiConnection, "queryMonth" | "queryCount">,
  month: string,
): number {
  return connection.queryMonth === month ? connection.queryCount : 0;
}

/**
 * Decide si se puede consultar ahora. Ambos repositorios la llaman dentro de
 * su transacción, para que dos personas a la vez no gasten dos consultas.
 */
export function evaluateSiiClaim(
  connection: SiiConnection | null,
  request: SiiClaimRequest,
): { claim: SiiClaim; patch?: Partial<SiiConnection> } {
  if (!connection) return { claim: "missing" };
  if (connection.blocked) return { claim: "blocked" };
  const used = siiQueriesUsed(connection, request.month);
  if (used >= connection.monthlyLimit - request.reserve) {
    return { claim: "quota" };
  }
  const last = connection.lastAttemptAt?.getTime() ?? 0;
  if (request.now.getTime() - last < request.minGapMs) return { claim: "busy" };
  return {
    claim: "ok",
    patch: {
      queryMonth: request.month,
      queryCount: used + 1,
      lastAttemptAt: request.now,
    },
  };
}
