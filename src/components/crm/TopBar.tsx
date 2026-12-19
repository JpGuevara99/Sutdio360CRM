"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  NAV_HISTORY_EVENT,
  confirmNavigation,
  currentEntry,
  markBackNavigation,
  previousEntry,
} from "@/lib/crm/nav-history";

export type TopBarCrumb = {
  label: string;
  href: string;
  /** Texto completo al pasar el mouse (p. ej. nombre del cliente). */
  title?: string;
};

export function TopBar({
  title,
  backHref,
  crumbs,
}: {
  title: string;
  /**
   * Destino de "Volver" cuando no hay página anterior en esta pestaña (enlace
   * abierto directo, recarga). Sin él, el botón solo aparece si hay historial.
   */
  backHref?: string;
  /** Migas hacia arriba en la jerarquía: Clientes › C-0012 › P-0034. */
  crumbs?: TopBarCrumb[];
}) {
  const { user, logout, configured } = useAuth();
  const router = useRouter();
  const previous = usePreviousPage();
  const backTarget = previous ?? backHref ?? null;

  function goBack(href: string) {
    markBackNavigation(href);
    if (!confirmNavigation(href)) return;
    router.push(href);
  }

  return (
    <header className="print:hidden flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface px-6">
      <div className="flex min-w-0 items-center gap-3">
        {backTarget ? (
          <button
            type="button"
            onClick={() => goBack(backTarget)}
            title="Volver"
            aria-label="Volver a la página anterior"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border text-muted-strong transition hover:border-primary hover:bg-primary-soft/40 hover:text-primary-text"
          >
            <ArrowLeftIcon />
          </button>
        ) : null}
        <nav aria-label="Ubicación" className="flex min-w-0 items-center">
          {crumbs?.map((crumb) => (
            <span
              key={crumb.href}
              className="flex shrink-0 items-center text-sm text-muted"
            >
              <Link
                href={crumb.href}
                title={crumb.title}
                onClick={(event) => {
                  if (
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.button !== 0
                  )
                    return;
                  if (!confirmNavigation(crumb.href)) event.preventDefault();
                }}
                className="rounded px-1 py-0.5 hover:bg-hover hover:text-foreground"
              >
                {crumb.label}
              </Link>
              <span aria-hidden className="px-1 text-muted">
                ›
              </span>
            </span>
          ))}
          <h1 className="truncate text-lg font-medium text-foreground">
            {title}
          </h1>
        </nav>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="hidden text-sm text-muted sm:inline">
          {user?.email ?? (configured ? "Sesión activa" : "Modo desarrollo")}
        </span>
        <button
          type="button"
          onClick={() => void logout()}
          className="rounded-full px-3 py-1.5 text-sm text-primary-text hover:bg-primary-soft"
        >
          Salir
        </button>
      </div>
    </header>
  );
}

/** Página anterior dentro del CRM en esta pestaña (null si no hay). */
function usePreviousPage(): string | null {
  const [previous, setPrevious] = useState<string | null>(null);

  useEffect(() => {
    const update = () => setPrevious(previousEntry(currentEntry()));
    update();
    window.addEventListener(NAV_HISTORY_EVENT, update);
    return () => window.removeEventListener(NAV_HISTORY_EVENT, update);
  }, []);

  return previous;
}

function ArrowLeftIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M19 12H5" />
      <path d="m12 19-7-7 7-7" />
    </svg>
  );
}
