/** Sincronizaciones con Google que pide el navegador. */

/** Preferencia de este dispositivo: "0" apaga la sincronización automática. */
export const AUTO_SYNC_KEY = "studio360.autoSync";

async function post(
  url: string,
  service: string,
): Promise<Record<string, unknown>> {
  let res: Response;
  let data: Record<string, unknown>;
  try {
    res = await fetch(url, { method: "POST" });
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new Error(`${service}: no se pudo conectar`);
  }
  if (!res.ok || data.error) {
    throw new Error(`${service}: ${String(data.error ?? "no respondió")}`);
  }
  return data;
}

/** Trae las citas de Google Calendar. Lanza con un mensaje para mostrar. */
export async function syncCalendar(): Promise<{
  created: number;
  updated: number;
}> {
  const data = await post("/api/sync/calendar?force=1", "Google Calendar");
  return {
    created: Number(data.created ?? 0),
    updated: Number(data.updated ?? 0),
  };
}

/** Crea las carpetas de Drive que faltan. Lanza con un mensaje para mostrar. */
export async function retryDrive(): Promise<{ retried: number }> {
  const data = await post("/api/sync/drive/retry", "Google Drive");
  return { retried: Number(data.retried ?? 0) };
}
