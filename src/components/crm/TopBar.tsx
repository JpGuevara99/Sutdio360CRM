"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { EntityCode } from "@/components/crm/EntityCode";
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
  code,
  backHref,
  crumbs,
}: {
  title: string;
  /** Código del proyecto o cliente, como etiqueta chica junto al título (P12). */
  code?: string;
  /**
   * Destino de "Volver" cuando no hay página anterior en esta pestaña (enlace
   * abierto directo, recarga). Sin él, el botón solo aparece si hay historial.
   */
  backHref?: string;
  /** Migas hacia arriba en la jerarquía: Clientes › Constructora Pérez › Techo terraza. */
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
    <header className="print:hidden flex h-14 shrink-0 items-center justify-between gap-3 bg-background px-4 pt-1 md:h-16 md:gap-4 md:px-6 md:pt-2">
      <div className="flex min-w-0 items-center gap-3">
        {backTarget ? (
          <button
            type="button"
            onClick={() => goBack(backTarget)}
            title="Volver"
            aria-label="Volver a la página anterior"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-muted-strong shadow-card transition hover:bg-primary-soft hover:text-primary-text"
          >
            <ArrowLeftIcon />
          </button>
        ) : null}
        <nav aria-label="Ubicación" className="flex min-w-0 items-center">
          {crumbs?.map((crumb) => (
            <span
              key={crumb.href}
              className="hidden min-w-0 shrink items-center text-sm text-muted sm:flex"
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
                className="max-w-[14rem] truncate rounded px-1 py-0.5 hover:bg-hover hover:text-foreground"
              >
                {crumb.label}
              </Link>
              <span aria-hidden className="shrink-0 px-1 text-muted">
                ›
              </span>
            </span>
          ))}
          <h1 className="min-w-0 truncate text-lg font-semibold text-foreground md:text-xl">
            {title}
          </h1>
          {code ? <EntityCode code={code} className="ml-2" /> : null}
        </nav>
      </div>
      <div className="hidden shrink-0 items-center gap-3 md:flex">
        <span className="hidden text-sm text-muted sm:inline">
          {user?.email ?? (configured ? "Sesión activa" : "Modo desarrollo")}
        </span>
        <button
          type="button"
          onClick={() => void logout()}
          className="rounded-lg bg-surface px-3.5 py-2 text-sm font-medium text-primary-text shadow-card hover:bg-primary-soft"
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
