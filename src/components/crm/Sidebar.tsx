"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { useTheme } from "@/components/theme/ThemeProvider";

export type NavIconName =
  | "optimizer"
  | "dashboard"
  | "projects"
  | "calendar"
  | "tasks"
  | "clients"
  | "materials"
  | "quotes"
  | "finance"
  | "purchases"
  | "suppliers"
  | "trash";

export const NAV: { href: string; label: string; icon: NavIconName }[] = [
  { href: "/", label: "Dashboard", icon: "dashboard" },
  { href: "/proyectos", label: "Proyectos", icon: "projects" },
  { href: "/calendario", label: "Calendario", icon: "calendar" },
  { href: "/tareas", label: "Tareas", icon: "tasks" },
  { href: "/clientes", label: "Clientes", icon: "clients" },
  { href: "/materiales", label: "Lista de Materiales", icon: "materials" },
  { href: "/cotizador", label: "Cotizador", icon: "quotes" },
  { href: "/optimizador", label: "Smart Optimizer", icon: "optimizer" },
  { href: "/finanzas", label: "Finanzas", icon: "finance" },
  { href: "/compras", label: "Compras", icon: "purchases" },
  { href: "/proveedores", label: "Proveedores", icon: "suppliers" },
  { href: "/papelera", label: "Papelera de Reciclaje", icon: "trash" },
];

const STORAGE_KEY = "studio360.sidebarCollapsed";

export function Sidebar({ driveUrl }: { driveUrl: string }) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      // Sin preferencia guardada: en tablet (< 1024 px) parte contraído.
      setCollapsed(
        stored === null ? window.innerWidth < 1024 : stored === "1",
      );
    } catch {
      /* ignore */
    }
    setReady(true);
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  return (
    <div
      className={`relative z-30 hidden h-full shrink-0 md:flex transition-[width] duration-200 ${
        collapsed ? "w-[76px]" : "w-64"
      } ${ready ? "" : "w-64"}`}
    >
      <aside className="flex h-full w-full flex-col overflow-y-auto overflow-x-hidden bg-sidebar shadow-card">
        <div
          className={`flex items-center py-6 ${collapsed ? "justify-center px-2" : "px-6"}`}
        >
          <Link
            href="/"
            title="Studio360"
            className="inline-flex items-center justify-center"
          >
            <BrandLogo
              size={collapsed ? "sm" : "md"}
              className={collapsed ? "h-7" : "h-9"}
              priority
              adaptToTheme
            />
          </Link>
        </div>

      <nav
        className={`flex flex-1 flex-col gap-1 pb-4 ${collapsed ? "px-2" : "px-4"}`}
      >
        {NAV.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              title={item.label}
              className={`flex items-center rounded-lg text-sm font-medium transition ${
                collapsed ? "justify-center px-0 py-2.5" : "gap-3 px-3.5 py-2.5"
              } ${
                active
                  ? "bg-brand text-white shadow-sm"
                  : "text-muted hover:bg-hover hover:text-primary-text"
              }`}
            >
              <NavIcon name={item.icon} />
              {!collapsed ? (
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              ) : null}
              {!collapsed && active ? <ChevronIcon direction="right" /> : null}
            </Link>
          );
        })}
      </nav>

      <div className={`pb-3 ${collapsed ? "px-2" : "px-4"}`}>
        <Link
          href="/leads/nuevo"
          title="Nuevo Lead / Proyecto"
          aria-label="Nuevo Lead / Proyecto"
          className={`flex items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-[#c58af0] to-[#4623e9] text-sm font-medium text-white shadow-sm transition hover:brightness-110 ${
            collapsed ? "h-11 w-11 mx-auto" : "px-4 py-3.5"
          }`}
        >
          <PlusIcon />
          {!collapsed ? <span>Nuevo Lead / Proyecto</span> : null}
        </Link>
      </div>

      <div className={`pb-2 ${collapsed ? "px-2" : "px-3"}`}>
        <div
          className={`flex ${
            collapsed ? "flex-col items-center gap-0.5" : "gap-0.5"
          }`}
        >
          <ShortcutLink href={driveUrl} label="Google Drive">
            <DriveIcon />
          </ShortcutLink>
          <ShortcutLink href="https://tasks.google.com/" label="Google Tasks">
            <TasksIcon />
          </ShortcutLink>
          <ShortcutLink
            href="https://calendar.google.com/"
            label="Google Calendar"
          >
            <CalendarIcon />
          </ShortcutLink>
        </div>
      </div>

      <div
        className={`border-t border-border p-3 ${collapsed ? "px-2" : "px-4"}`}
      >
        <button
          type="button"
          onClick={toggleTheme}
          className={`flex w-full items-center rounded-lg px-3 py-2 text-sm text-muted-strong transition hover:bg-hover ${
            collapsed ? "justify-center px-0" : "gap-2.5"
          }`}
          aria-label={
            theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"
          }
          title={
            theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"
          }
        >
          {theme === "dark" ? <SunIcon /> : <MoonIcon />}
          {!collapsed ? (
            <span>{theme === "dark" ? "Modo claro" : "Modo oscuro"}</span>
          ) : null}
        </button>
      </div>
      </aside>
      <button
        type="button"
        onClick={toggleCollapsed}
        className="absolute top-8 right-0 z-40 flex h-7 w-7 -translate-y-1/2 translate-x-1/2 items-center justify-center rounded-full bg-brand text-white shadow-md ring-2 ring-background transition hover:bg-brand-hover"
        aria-label={collapsed ? "Mostrar menú" : "Ocultar menú"}
        title={collapsed ? "Mostrar menú" : "Ocultar menú"}
      >
        <ChevronIcon direction={collapsed ? "right" : "left"} />
      </button>
    </div>
  );
}

function ShortcutLink({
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
      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent transition hover:border-border hover:bg-hover"
    >
      {children}
    </a>
  );
}

export function DriveIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 87.3 78" aria-hidden>
      <path
        d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z"
        fill="#0066da"
      />
      <path
        d="m43.65 25.35-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44c-.8 1.4-1.2 2.95-1.2 4.5h27.5z"
        fill="#00a6f0"
      />
      <path
        d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.4-12.8c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.85 11.5z"
        fill="#00832d"
      />
      <path
        d="m43.65 25.35 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z"
        fill="#00832d"
      />
      <path
        d="m59.8 53.25h27.5c0-1.55-.4-3.1-1.2-4.5l-7.4-12.8-1.6-2.75c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8z"
        fill="#ea4335"
      />
      <path
        d="m59.8 53.25-5.85-11.5-10.3-20.4-10.3 20.4-5.85 11.5z"
        fill="#2684fc"
      />
    </svg>
  );
}

export function TasksIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      <path
        d="M4.5 12.6 8.4 16.5l11.1-11.1a1.6 1.6 0 0 0-2.3-2.3L8.4 12l-1.6-1.7a1.6 1.6 0 0 0-2.3 2.3z"
        fill="#1a73e8"
      />
      <path
        d="M8.4 16.5 4.5 20.4a1.6 1.6 0 0 1-2.3-2.3l2.3-2.3z"
        fill="#4285f4"
      />
      <circle cx="19" cy="19" r="3" fill="#fbbc04" />
    </svg>
  );
}

export function CalendarIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      <rect x="3" y="4" width="18" height="17" rx="2.5" fill="#ffffff" />
      <path
        d="M3 6.5A2.5 2.5 0 0 1 5.5 4h13A2.5 2.5 0 0 1 21 6.5V8H3z"
        fill="#1a73e8"
      />
      <rect
        x="3.75"
        y="4.75"
        width="16.5"
        height="15.5"
        rx="2"
        fill="none"
        stroke="#4285f4"
        strokeWidth="1.5"
      />
      <text
        x="12"
        y="17.5"
        textAnchor="middle"
        fontSize="9"
        fontWeight="700"
        fill="#1a73e8"
        fontFamily="Arial, sans-serif"
      >
        31
      </text>
    </svg>
  );
}

function ChevronIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={direction === "right" ? "rotate-180" : undefined}
    >
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

export function MoonIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
      className="text-muted-strong"
    >
      <path d="M12.1 2.1a1 1 0 0 1 .9 1.5A8 8 0 1 0 20.4 14a1 1 0 0 1 1.5.9A10 10 0 1 1 11.2 2a1 1 0 0 1 .9.1z" />
    </svg>
  );
}

export function SunIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden
      className="text-muted-strong"
    >
      <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

export function PlusIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

const NAV_ICON_PATHS: Record<NavIconName, React.ReactNode> = {
  optimizer: (
    <>
      <path d="M3 17 17 3l4 4L7 21Z" />
      <path d="M7 13l2 2M10 10l2 2M13 7l2 2" />
    </>
  ),
  dashboard: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="2" />
      <rect x="14" y="3" width="7" height="7" rx="2" />
      <rect x="3" y="14" width="7" height="7" rx="2" />
      <rect x="14" y="14" width="7" height="7" rx="2" />
    </>
  ),
  projects: (
    <>
      <rect x="3" y="4" width="5" height="16" rx="1.5" />
      <rect x="10" y="4" width="5" height="11" rx="1.5" />
      <rect x="17" y="4" width="4" height="7" rx="1.5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2.5" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  tasks: (
    <>
      <path d="M20 12v6.5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-13A2.5 2.5 0 0 1 6.5 3H15" />
      <path d="M8.5 11l3.5 3.5L21 5" />
    </>
  ),
  clients: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.8.7 3 2.4 3.5 5.2" />
    </>
  ),
  materials: (
    <>
      <path d="M4 7l8-4 8 4-8 4-8-4z" />
      <path d="M4 7v10l8 4 8-4V7" />
      <path d="M12 11v10" />
    </>
  ),
  quotes: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </>
  ),
  finance: (
    <>
      <path d="M3 20h18" />
      <path d="M6 16v-5M10 16V8M14 16v-3M18 16V5" />
    </>
  ),
  purchases: (
    <>
      <path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2Z" />
      <path d="M9 8h6M9 12h6" />
    </>
  ),
  suppliers: (
    <>
      <path d="M2 7h11v9H2zM13 10h4l3 3v3h-7" />
      <circle cx="6" cy="17.5" r="1.8" />
      <circle cx="17" cy="17.5" r="1.8" />
    </>
  ),
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
};

export function NavIcon({ name }: { name: NavIconName }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="shrink-0"
    >
      {NAV_ICON_PATHS[name]}
    </svg>
  );
}
