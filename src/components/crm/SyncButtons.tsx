"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { notifyClientMatchReviews } from "@/components/crm/ClientMatchReviewHost";

/**
 * Cada sincronización automática relee el dashboard, así que se espacia y solo
 * corre con la pestaña visible: con el plan gratuito de Firestore cada minuto
 * con el dashboard abierto agotaba la cuota diaria de lecturas.
 */
const AUTO_SYNC_MS = 5 * 60_000;

// Fuera del componente: al volver al dashboard sin recargar no se repite la
// sincronización si la última fue hace menos de AUTO_SYNC_MS.
let lastSyncStartedAt = 0;

/** Con `hidden` no se ve, pero la sincronización automática sigue corriendo. */
export function SyncButtons({ hidden = false }: { hidden?: boolean }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [autoEnabled, setAutoEnabled] = useState(true);
  const busyRef = useRef(false);

  const runCalendarSync = useCallback(
    async (silent = false) => {
      if (busyRef.current) return;
      busyRef.current = true;
      lastSyncStartedAt = Date.now();
      if (!silent) {
        setLoading(true);
        setMessage(null);
      }

      try {
        const res = await fetch("/api/sync/calendar?force=1", { method: "POST" });
        const data = (await res.json()) as Record<string, unknown>;
        const now = new Date();
        setLastSync(now);

        if (!res.ok) {
          if (!silent) {
            setMessage(String(data.error ?? "Error al sincronizar Calendar"));
          }
          return;
        }

        const created = Number(data.created ?? 0);
        const updated = Number(data.updated ?? 0);
        const scanned = Number(data.scanned ?? 0);
        const skipped = Number(data.skipped ?? 0);
        const label = silent ? "Auto" : "Calendar";
        let message = `${label}: ${created} nuevos · ${scanned} leídos · ${skipped} omitidos · ${now.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}`;

        if (!silent) {
          const driveRes = await fetch("/api/sync/drive/retry", {
            method: "POST",
          });
          const driveData = (await driveRes.json()) as Record<string, unknown>;
          if (!driveRes.ok && driveData.error) {
            message += ` · Drive: ${String(driveData.error)}`;
          } else {
            const retried = Number(driveData.retried ?? 0);
            const clients = Number(driveData.clientsEnsured ?? 0);
            message += ` · Drive: ${clients} clientes · ${retried} proyectos`;
          }
        }

        setMessage(message);

        // Solo hay revisiones nuevas de clientes al crear proyectos, y solo
        // vale la pena releer la página si algo cambió.
        if (created > 0 || !silent) notifyClientMatchReviews();
        if (created > 0 || updated > 0 || !silent) router.refresh();
      } catch {
        if (!silent) setMessage("No se pudo sincronizar Calendar");
      } finally {
        busyRef.current = false;
        setLoading(false);
      }
    },
    [router],
  );

  useEffect(() => {
    if (!autoEnabled) return;

    const runIfDue = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastSyncStartedAt < AUTO_SYNC_MS) return;
      void runCalendarSync(true);
    };

    runIfDue();
    const id = window.setInterval(runIfDue, 30_000);
    document.addEventListener("visibilitychange", runIfDue);

    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", runIfDue);
    };
  }, [autoEnabled, runCalendarSync]);

  async function runDriveRetry() {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/sync/drive/retry", { method: "POST" });
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        setMessage(String(data.error ?? "Error en Drive"));
      } else {
        setMessage(
          `Drive: ${String(data.clientsEnsured ?? 0)} clientes · ${String(data.retried ?? 0)} proyectos${
            data.error ? ` · ${String(data.error)}` : ""
          }`,
        );
      }
      router.refresh();
    } catch {
      setMessage("No se pudo reintentar Drive");
    } finally {
      setLoading(false);
    }
  }

  if (hidden) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={loading}
          onClick={() => void runCalendarSync(false)}
          className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
        >
          Sincronizar ahora
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => void runDriveRetry()}
          className="rounded-full border border-border bg-surface px-4 py-2 text-sm text-muted-strong hover:bg-surface-muted disabled:opacity-60"
        >
          Reintentar Drive
        </button>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={autoEnabled}
            onChange={(e) => setAutoEnabled(e.target.checked)}
            className="accent-brand"
          />
          Auto cada 5 min
        </label>
      </div>
      {message ? (
        <p className="max-w-3xl text-sm text-muted">{message}</p>
      ) : lastSync ? (
        <p className="text-sm text-muted">
          Última sync:{" "}
          {lastSync.toLocaleTimeString("es-CL", {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </p>
      ) : null}
    </div>
  );
}
