import {
  importPurchases,
  type PurchaseImportResult,
} from "@/lib/crm/purchase-import";
import { decryptSecret } from "@/lib/crm/secret-box";
import {
  AUTO_RESERVE,
  AUTO_RETRY_MS,
  autoSyncMonth,
  siiMonth,
  siiStatus,
} from "@/lib/crm/sii-status";
import { fetchSiiPurchases } from "@/lib/crm/simpleapi-rcv";
import { db } from "@/lib/db";

export const SII_AUTO_ACTOR = "Actualización automática del SII";

export type SiiSyncResult =
  | { ok: true; skipped: true }
  | ({ ok: true; skipped: false } & PurchaseImportResult)
  | { ok: false; error: string };

const CLAIM_ERRORS = {
  missing: "Falta conectar el SII en Preferencias.",
  blocked:
    "La conexión está en pausa porque falló el ingreso. Un administrador debe revisarla en Preferencias.",
  busy: "Hay una consulta en curso o recién hecha. Espera un minuto.",
  quota: "Ya se usaron las consultas de este mes. Puedes importar el archivo.",
} as const;

/**
 * Trae las compras de un mes. Sin `month` es la actualización automática, que
 * solo corre si corresponde y deja consultas libres para el botón.
 */
export async function syncSiiPurchases(input: {
  month?: string;
  actorEmail: string;
}): Promise<SiiSyncResult> {
  const now = new Date();
  const auto = !input.month;
  const connection = await db.getSiiConnection();
  if (!connection) return { ok: false, error: CLAIM_ERRORS.missing };
  if (auto && !siiStatus(connection, now).due) return { ok: true, skipped: true };

  const password = decryptSecret(connection.passwordEnc, "sii.password");
  const apiKey = decryptSecret(connection.apiKeyEnc, "sii.apiKey");
  if (!password || !apiKey) {
    const error =
      "No se pudo leer la clave guardada. Un administrador debe ingresarla de nuevo en Preferencias.";
    await db.updateSiiConnectionStatus(connection.updatedAt, {
      lastError: error,
      blocked: true,
    });
    return { ok: false, error };
  }

  const claim = await db.claimSiiQuery({
    now,
    month: siiMonth(now),
    minGapMs: auto ? AUTO_RETRY_MS : 60_000,
    reserve: auto ? AUTO_RESERVE : 0,
  });
  if (claim !== "ok") {
    return auto
      ? { ok: true, skipped: true }
      : { ok: false, error: CLAIM_ERRORS[claim] };
  }

  const month = input.month ?? autoSyncMonth(now);
  const result = await fetchSiiPurchases({
    companyRut: connection.companyRut,
    userRut: connection.userRut,
    password,
    apiKey,
    month,
  });
  if (!result.ok) {
    await db.updateSiiConnectionStatus(connection.updatedAt, {
      lastError: result.error,
      blocked: result.block,
    });
    return { ok: false, error: result.error };
  }

  const imported = await importPurchases(result.purchases, {
    actorEmail: input.actorEmail,
    origin: `el SII (${month})`,
    errors: result.errors,
  });
  await db.updateSiiConnectionStatus(connection.updatedAt, {
    lastError: null,
    lastSuccessAt: new Date(),
  });
  return { ok: true, skipped: false, ...imported };
}
