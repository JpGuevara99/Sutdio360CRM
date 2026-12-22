"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useTheme } from "@/components/theme/ThemeProvider";
import {
  CalendarIcon,
  DriveIcon,
  MoonIcon,
  NAV,
  NavIcon,
  PlusIcon,
  SunIcon,
  TasksIcon,
} from "@/components/crm/Sidebar";

/** Accesos de la barra inferior: lo que más se usa en una visita técnica. */
const TABS: { href: string; label: string; icon: (typeof NAV)[number]["icon"] }[] = [
  { href: "/", label: "Inicio", icon: "dashboard" },
  { href: "/proyectos", label: "Proyectos", icon: "projects" },
  { href: "/cotizador", label: "Cotizador", icon: "quotes" },
  { href: "/optimizador", label: "Optimizer", icon: "optimizer" },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  // Una cotización vive bajo /proyectos/[id]/cotizador: cuenta como Cotizador.
  const inQuote = /^\/proyectos\/[^/]+\/cotizador/.test(pathname);
  if (href === "/cotizador") return inQuote || pathname.startsWith(href);
  if (href === "/proyectos" && inQuote) return false;
  return pathname.startsWith(href);
}

/**
 * Navegación en celular (pantallas < md): barra inferior con los accesos
 * principales y "Más", que abre una hoja con el resto del menú. En tablet y
 * escritorio se usa el Sidebar.
 */
export function MobileNav({ driveUrl }: { driveUrl: string }) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const { user, logout, configured } = useAuth();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);

  // Cerrar la hoja al cambiar de página.
  if (pathname !== lastPath) {
    setLastPath(pathname);
    if (open) setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const tabHrefs = new Set(TABS.map((t) => t.href));
  const moreItems = NAV.filter((item) => !tabHrefs.has(item.href));
  const moreActive = moreItems.some((item) => isActive(pathname, item.href));

  return (
    <>
      <nav
        aria-label="Menú principal"
        className="mobile-tabbar print:hidden z-30 flex shrink-0 items-stretch border-t border-border bg-sidebar md:hidden"
      >
        {TABS.map((tab) => {
          const active = isActive(pathname, tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition ${
                active ? "text-primary-text" : "text-muted"
              }`}
            >
              <span
                className={`flex h-8 w-12 items-center justify-center rounded-full transition ${
                  active ? "bg-primary-soft" : ""
                }`}
              >
                <NavIcon name={tab.icon} />
              </span>
              <span className="truncate">{tab.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition ${
            moreActive || open ? "text-primary-text" : "text-muted"
          }`}
        >
          <span
            className={`flex h-8 w-12 items-center justify-center rounded-full transition ${
              moreActive || open ? "bg-primary-soft" : ""
            }`}
          >
            <MenuIcon />
          </span>
          <span>Más</span>
        </button>
      </nav>

      {open ? (
        <div className="fixed inset-0 z-[90] md:hidden" role="dialog" aria-modal="true" aria-label="Menú">
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-[var(--overlay)]"
          />
          <div className="mobile-sheet absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-2xl bg-surface px-4 pt-2 shadow-xl">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-border" aria-hidden />

            <Link
              href="/leads/nuevo"
              className="mb-3 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-[#c58af0] to-[#4623e9] px-4 py-3.5 text-sm font-medium text-white shadow-sm"
            >
              <PlusIcon />
              <span>Nuevo Lead / Proyecto</span>
            </Link>

            <ul className="grid grid-cols-1 gap-1">
              {moreItems.map((item) => {
                const active = isActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-lg px-3.5 py-3 text-sm font-medium ${
                        active
                          ? "bg-brand text-white"
                          : "text-muted-strong active:bg-hover"
                      }`}
                    >
                      <NavIcon name={item.icon} />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>

            <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
              <SheetShortcut href={driveUrl} label="Google Drive">
                <DriveIcon />
              </SheetShortcut>
              <SheetShortcut href="https://tasks.google.com/" label="Google Tasks">
                <TasksIcon />
              </SheetShortcut>
              <SheetShortcut href="https://calendar.google.com/" label="Google Calendar">
                <CalendarIcon />
              </SheetShortcut>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
                title={theme === "dark" ? "Modo claro" : "Modo oscuro"}
                className="ml-auto inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border"
              >
                {theme === "dark" ? <SunIcon /> : <MoonIcon />}
              </button>
            </div>

            <div className="mt-3 flex items-center justify-between gap-3 border-t border-border py-3">
              <span className="min-w-0 truncate text-xs text-muted">
                {user?.email ?? (configured ? "Sesión activa" : "Modo desarrollo")}
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className="shrink-0 rounded-lg bg-surface-muted px-4 py-2 text-sm font-medium text-primary-text"
              >
                Salir
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function SheetShortcut({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      title={label}
      aria-label={label}
      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border"
    >
      {children}
    </a>
  );
}

function MenuIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}
