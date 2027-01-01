"use client";

import { useEffect } from "react";
import { CloseIcon } from "@/components/crm/LineIcons";
import { HELP_TOPICS } from "@/lib/crm/help-guide";

/** Instructivo: qué se hace en cada área. Abre en el área donde está la persona. */
export function HelpModal({
  pathname,
  onClose,
  onNavigate,
}: {
  pathname: string;
  onClose: () => void;
  onNavigate: (href: string) => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const isCurrent = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Instructivo"
      className="fixed inset-0 z-[80] flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label="Cerrar"
        onClick={onClose}
        className="absolute inset-0 bg-[var(--overlay)]"
      />
      <div className="relative z-10 flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold text-foreground">Instructivo</h2>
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
        <div className="crm-scroll min-h-0 flex-1 divide-y divide-border overflow-y-auto px-5">
          {HELP_TOPICS.map((topic) => (
            <details key={topic.href} open={isCurrent(topic.href)}>
              <summary className="cursor-pointer py-3.5 text-sm font-medium text-foreground hover:text-primary-text">
                {topic.title}
              </summary>
              <div className="space-y-2 pb-4 text-sm text-muted-strong">
                {topic.steps.map((step) => (
                  <p key={step}>{step}</p>
                ))}
                {pathname !== topic.href ? (
                  <button
                    type="button"
                    onClick={() => onNavigate(topic.href)}
                    className="font-medium text-primary-text hover:underline"
                  >
                    Ir a {topic.title}
                  </button>
                ) : null}
              </div>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}
