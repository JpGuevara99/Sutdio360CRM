"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CloseIcon } from "@/components/crm/LineIcons";
import { SiiConnectionSection } from "@/components/crm/SiiConnectionSection";
import { SwitchRow } from "@/components/crm/SwitchRow";
import {
  useStoredValue,
  writeStoredValue,
} from "@/components/crm/useStoredValue";
import { AUTO_SYNC_KEY, retryDrive } from "@/lib/crm/google-sync";

/** Preferencias: lo que casi nunca se toca. Se abre desde el círculo de la cuenta. */
export function PreferencesModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const autoSync = useStoredValue(AUTO_SYNC_KEY) !== "0";
  const [retrying, setRetrying] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function runDrive() {
    setRetrying(true);
    setResult(null);
    try {
      const { retried } = await retryDrive();
      setResult({
        ok: true,
        text:
          retried === 0
            ? "No había carpetas pendientes."
            : `Listo: ${retried} ${retried === 1 ? "proyecto revisado" : "proyectos revisados"}.`,
      });
      router.refresh();
    } catch (error) {
      setResult({ ok: false, text: (error as Error).message });
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Preferencias"
      className="fixed inset-0 z-[80] flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label="Cerrar"
        onClick={onClose}
        className="absolute inset-0 bg-[var(--overlay)]"
      />
      <div className="relative z-10 flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold text-foreground">
            Preferencias
          </h2>
          <button
            type="button"
            autoFocus
            aria-label="Cerrar"
            title="Cerrar"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-hover"
          >
            <CloseIcon size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          <h3 className="pt-1 text-xs font-medium text-muted">
            Sincronización con Google
          </h3>
          <div className="divide-y divide-border">
            <SwitchRow
              label="Sincronizar automáticamente"
              hint="Busca citas nuevas cada 5 minutos con el dashboard abierto. Se guarda en este dispositivo."
              on={autoSync}
              onToggle={() =>
                writeStoredValue(AUTO_SYNC_KEY, autoSync ? "0" : "1")
              }
            />
            <div className="py-3">
              <div className="flex items-center justify-between gap-4">
                <div className="text-sm">
                  <p className="text-foreground">Carpetas de Drive</p>
                  <p className="text-xs text-muted">
                    Crea las que no se pudieron crear antes.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={retrying}
                  onClick={() => void runDrive()}
                  className="shrink-0 rounded-full border border-border px-4 py-2 text-sm font-medium text-muted-strong hover:bg-hover disabled:opacity-60"
                >
                  {retrying ? "Reintentando…" : "Reintentar"}
                </button>
              </div>
              {result ? (
                <p
                  role="status"
                  className={`mt-2 break-words text-sm ${result.ok ? "text-success" : "text-danger"}`}
                >
                  {result.text}
                </p>
              ) : null}
            </div>
          </div>
          <SiiConnectionSection />
        </div>
      </div>
    </div>
  );
}
