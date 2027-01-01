"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { notifyClientMatchReviews } from "@/components/crm/ClientMatchReviewHost";
import { CheckIcon, SyncIcon } from "@/components/crm/LineIcons";
import { readStoredValue } from "@/components/crm/useStoredValue";
import { AUTO_SYNC_KEY, retryDrive, syncCalendar } from "@/lib/crm/google-sync";
import { requestTasksSync } from "@/lib/crm/task-events";

/**
 * Cada sincronización automática relee el dashboard, así que se espacia y solo
 * corre con la pestaña visible: con el plan gratuito de Firestore cada minuto
 * con el dashboard abierto agotaba la cuota diaria de lecturas.
 */
const AUTO_SYNC_MS = 5 * 60_000;
const DONE_MS = 4_000;

// Fuera del componente: al volver al dashboard sin recargar no se repite la
// sincronización si la última fue hace menos de AUTO_SYNC_MS.
let lastSyncStartedAt = 0;

/**
 * Trae lo nuevo de Google (citas, tareas y carpetas de Drive). Con `hidden` no
 * se ve, pero la sincronización automática sigue corriendo.
 */
export function SyncButton({
  hidden = false,
  onError,
}: {
  hidden?: boolean;
  /** Motivo por el que falló lo que pidió la persona; null al reintentar */
  onError: (message: string | null) => void;
}) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const busy = useRef(false);

  const autoSync = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    lastSyncStartedAt = Date.now();
    try {
      const { created, updated } = await syncCalendar();
      // Solo vale la pena releer la página si algo cambió.
      if (created > 0) notifyClientMatchReviews();
      if (created > 0 || updated > 0) router.refresh();
    } catch {
      /* En segundo plano no se avisa: se intenta de nuevo en 5 minutos. */
    } finally {
      busy.current = false;
    }
  }, [router]);

  useEffect(() => {
    const runIfDue = () => {
      if (document.visibilityState !== "visible") return;
      if (readStoredValue(AUTO_SYNC_KEY) === "0") return;
      if (Date.now() - lastSyncStartedAt < AUTO_SYNC_MS) return;
      void autoSync();
    };
    runIfDue();
    const id = window.setInterval(runIfDue, 30_000);
    document.addEventListener("visibilitychange", runIfDue);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", runIfDue);
    };
  }, [autoSync]);

  useEffect(() => {
    if (state !== "done") return;
    const timer = window.setTimeout(() => setState("idle"), DONE_MS);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function syncNow() {
    setState("loading");
    onError(null);
    lastSyncStartedAt = Date.now();
    // Las tareas muestran su propio aviso si Google Tasks falla.
    requestTasksSync();
    // Una a la vez: juntas podrían crear dos veces la misma cita o carpeta.
    while (busy.current) await new Promise((r) => setTimeout(r, 200));
    busy.current = true;
    const errors: string[] = [];
    for (const step of [syncCalendar, retryDrive]) {
      try {
        await step();
      } catch (error) {
        errors.push((error as Error).message);
      }
    }
    busy.current = false;
    notifyClientMatchReviews();
    router.refresh();
    if (errors.length > 0) onError(errors.join(" · "));
    setState(errors.length > 0 ? "idle" : "done");
  }

  if (hidden) return null;

  const label =
    state === "loading"
      ? "Sincronizando…"
      : state === "done"
        ? "Al día"
        : "Sincronizar";
  return (
    <button
      type="button"
      disabled={state === "loading"}
      onClick={() => void syncNow()}
      aria-label={label}
      title="Traer lo nuevo de Google Calendar, Tasks y Drive"
      className="inline-flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-full border border-border bg-surface text-sm font-medium text-muted-strong transition hover:bg-hover hover:text-primary-text sm:px-4"
    >
      {state === "done" ? (
        <span className="text-success">
          <CheckIcon size={16} />
        </span>
      ) : (
        <span className={state === "loading" ? "animate-spin" : ""}>
          <SyncIcon size={16} />
        </span>
      )}
      <span aria-live="polite" className="hidden sm:inline">
        {label}
      </span>
    </button>
  );
}
