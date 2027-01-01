"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "@/components/crm/LineIcons";
import {
  DASHBOARD_BLOCKS,
  type DashboardBlockId,
} from "@/lib/crm/dashboard-blocks";

/** Elegir qué se ve en el dashboard. Cada cambio se aplica al instante. */
export function DashboardCustomizeModal({
  hidden,
  error,
  onChange,
  onClose,
}: {
  hidden: ReadonlySet<DashboardBlockId>;
  error: string | null;
  onChange: (hidden: ReadonlySet<DashboardBlockId>) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function toggle(id: DashboardBlockId) {
    const next = new Set(hidden);
    if (!next.delete(id)) next.add(id);
    onChange(next);
  }

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/35"
        aria-label="Cerrar"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Personalizar dashboard"
        className="modal-sheet relative z-10 flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-xl border border-border bg-surface shadow-xl sm:rounded-xl"
      >
        <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-5">
          <div>
            <h3 className="text-base font-semibold text-foreground">
              Personalizar dashboard
            </h3>
            <p className="mt-0.5 text-sm text-muted">
              Solo cambia lo que ves tú.
            </p>
          </div>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            aria-label="Cerrar ventana"
            title="Cerrar"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text"
          >
            <CloseIcon />
          </button>
        </div>

        <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto px-5">
          {DASHBOARD_BLOCKS.map(({ id, label }) => {
            const on = !hidden.has(id);
            return (
              <li key={id}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  onClick={() => toggle(id)}
                  className="flex w-full items-center justify-between gap-4 py-3 text-left text-sm"
                >
                  <span className={on ? "text-foreground" : "text-muted"}>
                    {label}
                  </span>
                  <span
                    aria-hidden
                    className={`flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition ${
                      on ? "bg-brand" : "bg-muted/40"
                    }`}
                  >
                    <span
                      className={`h-5 w-5 rounded-full bg-white shadow transition ${on ? "translate-x-4" : ""}`}
                    />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="border-t border-border px-5 py-3">
          {error ? (
            <p role="alert" className="mb-2 text-sm text-danger">
              {error}
            </p>
          ) : null}
          <button
            type="button"
            disabled={hidden.size === 0}
            onClick={() => onChange(new Set())}
            className="text-sm font-medium text-primary-text hover:underline disabled:text-muted disabled:no-underline"
          >
            Mostrar todo
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
