"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { GeneralSearch } from "@/components/crm/GeneralSearch";
import { HelpModal } from "@/components/crm/HelpModal";
import {
  AlarmIcon,
  BellIcon,
  CloseIcon,
  HelpIcon,
} from "@/components/crm/LineIcons";
import { PreferencesModal } from "@/components/crm/PreferencesModal";
import { useNotifications } from "@/components/crm/useNotifications";
import { confirmNavigation } from "@/lib/crm/nav-history";
import { NOTIFICATION_GROUPS } from "@/lib/crm/notifications";
import { openTaskHere } from "@/lib/crm/task-events";

type Panel = "search" | "notifications" | "profile";

const PILL =
  "h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-2.5 text-sm font-medium text-muted-strong transition hover:bg-hover hover:text-primary-text md:bg-surface-muted @4xl:px-3.5";
/** El texto de los botones aparece solo si la barra tiene espacio. */
const PILL_LABEL = "hidden @4xl:inline";

/** Barra general, arriba de todas las páginas del CRM. */
export function GeneralBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, configured } = useAuth();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  const bar = useRef<HTMLDivElement>(null);
  const {
    items,
    loading,
    failed,
    read,
    unread,
    markRead,
    refresh,
    remindersOn,
    toggleReminders,
    reminders,
    dismissReminder,
  } = useNotifications();

  if (pathname !== lastPath) {
    setLastPath(pathname);
    setPanel(null);
  }

  useEffect(() => {
    if (!panel) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!bar.current?.contains(event.target as Node)) setPanel(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPanel(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [panel]);

  const closePreferences = useCallback(() => setPreferencesOpen(false), []);
  const closeHelp = useCallback(() => setHelpOpen(false), []);

  function go(href: string) {
    setPanel(null);
    const taskId = href.startsWith("/tareas?")
      ? new URLSearchParams(href.split("?")[1]).get("tarea")
      : null;
    if (taskId && openTaskHere(taskId)) return;
    // Una página con cambios sin guardar pide confirmación por su cuenta.
    if (confirmNavigation(href)) router.push(href);
  }

  function toggle(next: Panel) {
    if (panel === next) {
      setPanel(null);
      return;
    }
    setPanel(next);
    if (next === "notifications") void refresh();
  }

  const email = user?.email ?? (configured ? "Sesión activa" : "Modo desarrollo");
  const unreadText = unread > 99 ? "99+" : String(unread);
  const remindersLabel = `Recordatorios: ${remindersOn ? "Sí" : "No"}`;
  const remindersHint =
    "Avisa 30 minutos antes de cada visita o acción, y una vez al día lo pendiente, mientras el CRM está abierto.";

  return (
    <>
      <div
        ref={bar}
        className="print:hidden relative z-40 shrink-0 px-4 pt-3 md:px-6 md:pt-4"
      >
        <div className="@container md:rounded-2xl md:bg-surface md:p-2.5 md:shadow-card">
          <div className="flex items-center gap-2 @4xl:gap-3">
            <GeneralSearch
              open={panel === "search"}
              onOpen={() => setPanel("search")}
              onClose={() => setPanel(null)}
              onSelect={go}
            />

            <button
              type="button"
              aria-pressed={remindersOn}
              aria-label={remindersLabel}
              title={`${remindersLabel}. ${remindersHint}`}
              onClick={toggleReminders}
              className={`hidden md:inline-flex ${PILL}`}
            >
              <span className={remindersOn ? "text-primary-text" : "text-muted"}>
                <AlarmIcon size={18} />
              </span>
              <span className={PILL_LABEL}>{remindersLabel}</span>
            </button>

            <button
              type="button"
              aria-expanded={panel === "notifications"}
              aria-label={`Notificaciones, ${unread} sin leer`}
              title="Notificaciones"
              onClick={() => toggle("notifications")}
              className={`relative inline-flex ${PILL}`}
            >
              <BellIcon size={18} />
              <span className={PILL_LABEL}>Notificaciones</span>
              {unread > 0 ? (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-semibold tabular-nums text-white @4xl:static">
                  {unreadText}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              aria-label="Instructivo"
              title="Instructivo"
              onClick={() => {
                setPanel(null);
                setHelpOpen(true);
              }}
              className={`hidden md:inline-flex ${PILL}`}
            >
              <HelpIcon size={18} />
              <span className={PILL_LABEL}>Instructivo</span>
            </button>

            <button
              type="button"
              aria-expanded={panel === "profile"}
              aria-label="Tu cuenta"
              title={email}
              onClick={() => toggle("profile")}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary-text transition hover:brightness-95"
            >
              {initials(user?.displayName, user?.email)}
            </button>
          </div>
        </div>

        {panel === "notifications" ? (
          <section
            aria-label="Notificaciones"
            className="absolute inset-x-4 top-full mt-2 flex max-h-[min(70dvh,36rem)] flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xl md:left-auto md:right-6 md:w-[26rem]"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">
                Notificaciones
              </h2>
              {unread > 0 ? (
                <button
                  type="button"
                  onClick={() => markRead(items.map((i) => i.key))}
                  className="text-xs font-medium text-primary-text hover:underline"
                >
                  Marcar todas como leídas
                </button>
              ) : null}
            </div>
            <div className="crm-scroll min-h-0 flex-1 overflow-y-auto p-2">
              {failed ? (
                <p role="alert" className="px-3 py-3 text-sm text-danger">
                  No se pudieron cargar las notificaciones.{" "}
                  <button
                    type="button"
                    onClick={() => void refresh()}
                    className="underline"
                  >
                    Reintentar
                  </button>
                </p>
              ) : null}
              {items.length === 0 && !failed ? (
                <p className="px-3 py-6 text-center text-sm text-muted">
                  {loading ? "Cargando…" : "Nada pendiente para hoy."}
                </p>
              ) : null}
              {NOTIFICATION_GROUPS.map((group) => {
                const list = items.filter((i) => i.group === group.id);
                if (list.length === 0) return null;
                return (
                  <div key={group.id}>
                    <h3
                      className={`px-3 pb-1 pt-2 text-xs font-medium ${
                        group.id === "late" ? "text-danger" : "text-muted"
                      }`}
                    >
                      {group.label} ({list.length})
                    </h3>
                    <ul>
                      {list.map((item) => {
                        const isRead = read.has(item.key);
                        return (
                          <li key={item.key}>
                            <button
                              type="button"
                              onClick={() => {
                                markRead([item.key]);
                                go(item.href);
                              }}
                              className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left hover:bg-hover"
                            >
                              <span
                                aria-hidden
                                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                                  isRead ? "" : "bg-brand"
                                }`}
                              />
                              <span className="min-w-0 flex-1">
                                <span
                                  className={`block break-words text-sm ${
                                    isRead
                                      ? "text-muted-strong"
                                      : "font-medium text-foreground"
                                  }`}
                                >
                                  {item.title}
                                  {isRead ? null : (
                                    <span className="sr-only"> (sin leer)</span>
                                  )}
                                </span>
                                <span className="block truncate text-xs text-muted">
                                  {item.detail}
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
            <div className="shrink-0 border-t border-border p-2 md:hidden">
              <button
                type="button"
                aria-pressed={remindersOn}
                onClick={toggleReminders}
                className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left"
              >
                <span className={remindersOn ? "text-primary-text" : "text-muted"}>
                  <AlarmIcon size={18} />
                </span>
                <span>
                  <span className="block text-sm font-medium text-foreground">
                    {remindersLabel}
                  </span>
                  <span className="block text-xs text-muted">{remindersHint}</span>
                </span>
              </button>
            </div>
          </section>
        ) : null}

        {panel === "profile" ? (
          <section
            aria-label="Tu cuenta"
            className="absolute right-4 top-full mt-2 w-64 rounded-xl border border-border bg-surface p-2 shadow-xl md:right-6"
          >
            <div className="px-3 py-2">
              {user?.displayName ? (
                <p className="truncate text-sm font-medium text-foreground">
                  {user.displayName}
                </p>
              ) : null}
              <p className="truncate text-xs text-muted">{email}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPanel(null);
                setHelpOpen(true);
              }}
              className="w-full rounded-lg px-3 py-2.5 text-left text-sm text-foreground hover:bg-hover md:hidden"
            >
              Instructivo
            </button>
            <button
              type="button"
              onClick={() => {
                setPanel(null);
                setPreferencesOpen(true);
              }}
              className="w-full rounded-lg px-3 py-2.5 text-left text-sm text-foreground hover:bg-hover"
            >
              Preferencias
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-primary-text hover:bg-hover"
            >
              Salir
            </button>
          </section>
        ) : null}
      </div>

      {reminders.length > 0 ? (
        <div
          role="status"
          className="print:hidden fixed inset-x-4 top-20 z-[85] space-y-2 md:left-auto md:right-6 md:top-24 md:w-96"
        >
          {reminders.slice(-3).map((reminder) => (
            <div
              key={reminder.key}
              className="flex items-start gap-3 rounded-xl border border-border bg-surface p-4 shadow-xl"
            >
              <span className="mt-0.5 text-primary-text">
                <AlarmIcon size={18} />
              </span>
              <button
                type="button"
                onClick={() => {
                  dismissReminder(reminder.key);
                  if (reminder.href) go(reminder.href);
                  else setPanel("notifications");
                }}
                className="min-w-0 flex-1 text-left"
              >
                <span className="block break-words text-sm font-medium text-foreground">
                  {reminder.title}
                </span>
                <span className="block text-xs text-muted">{reminder.detail}</span>
              </button>
              <button
                type="button"
                aria-label="Cerrar aviso"
                title="Cerrar aviso"
                onClick={() => dismissReminder(reminder.key)}
                className="-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-hover"
              >
                <CloseIcon />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {preferencesOpen ? <PreferencesModal onClose={closePreferences} /> : null}

      {helpOpen ? (
        <HelpModal
          pathname={pathname}
          onClose={closeHelp}
          onNavigate={(href) => {
            closeHelp();
            go(href);
          }}
        />
      ) : null}
    </>
  );
}

/** "Juan Guevara" → JG; sin nombre, las dos primeras letras del correo. */
function initials(name?: string | null, email?: string | null): string {
  const words = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (words.length > 1) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return (words[0] ?? email ?? "YO").slice(0, 2).toUpperCase();
}
