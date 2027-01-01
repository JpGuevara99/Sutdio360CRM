"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  parseStoredList,
  readStoredValue,
  useStoredValue,
  writeStoredValue,
} from "@/components/crm/useStoredValue";
import type { NotificationItem } from "@/lib/crm/notifications";
import { TASKS_CHANGED_EVENT } from "@/lib/crm/task-events";
import { dayInChile } from "@/lib/crm/work-executions";

const READ_KEY = "studio360.notificationsRead";
const REMINDERS_KEY = "studio360.reminders";
const REMINDED_KEY = "studio360.reminded";

/** Leer la base cuesta cuota (plan gratuito): no más seguido que esto. */
const REFRESH_EVERY_MS = 5 * 60_000;
const REMIND_BEFORE_MS = 30 * 60_000;
const TICK_MS = 30_000;

export type Reminder = { key: string; title: string; detail: string; href: string | null };

/** Pendientes de hoy, cuáles ya se leyeron en este dispositivo y recordatorios. */
export function useNotifications() {
  const pathname = usePathname();
  const [data, setData] = useState<{
    today: string;
    notifications: NotificationItem[];
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const lastLoadAt = useRef(0);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++request.current;
    lastLoadAt.current = Date.now();
    try {
      const res = await fetch("/api/notifications");
      if (!res.ok) throw new Error();
      const json = await res.json();
      // Una respuesta vieja no pisa a una más nueva.
      if (id !== request.current) return;
      setData(json);
      setFailed(false);
    } catch {
      if (id === request.current) setFailed(true);
    }
  }, []);

  // Al entrar, al cambiar de página y al volver a la pestaña, si ya toca.
  useEffect(() => {
    const refreshIfDue = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastLoadAt.current < REFRESH_EVERY_MS) return;
      void refresh();
    };
    const timer = window.setTimeout(refreshIfDue, 0);
    document.addEventListener("visibilitychange", refreshIfDue);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshIfDue);
    };
  }, [pathname, refresh]);

  useEffect(() => {
    const onChanged = () => void refresh();
    window.addEventListener(TASKS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(TASKS_CHANGED_EVENT, onChanged);
  }, [refresh]);

  const items = useMemo(() => data?.notifications ?? [], [data]);

  const readRaw = useStoredValue(READ_KEY);
  const read = useMemo(() => new Set(parseStoredList(readRaw)), [readRaw]);
  const markRead = useCallback(
    (keys: string[]) => {
      const before = parseStoredList(readStoredValue(READ_KEY));
      // Solo se recuerda lo que sigue vigente: la lista no crece sin fin.
      const current = new Set(items.map((i) => i.key));
      writeStoredValue(
        READ_KEY,
        JSON.stringify(
          [...new Set([...before, ...keys])].filter((key) => current.has(key)),
        ),
      );
    },
    [items],
  );

  const remindersOn = useStoredValue(REMINDERS_KEY) === "1";

  useEffect(() => {
    if (!remindersOn || !data) return;
    const check = () => {
      const now = Date.now();
      // Pestaña abierta de un día para otro.
      if (dayInChile(new Date(now)) !== data.today) {
        if (now - lastLoadAt.current >= REFRESH_EVERY_MS) void refresh();
        return;
      }
      const shown = parseStoredList(readStoredValue(REMINDED_KEY));
      const fresh: Reminder[] = [];

      const dayKey = `day:${data.today}`;
      if (!shown.includes(dayKey) && data.notifications.length > 0) {
        fresh.push({
          key: dayKey,
          title: "Pendientes de hoy",
          detail: summarize(data.notifications),
          href: null,
        });
      }
      for (const item of data.notifications) {
        if (!item.startAt || shown.includes(item.key)) continue;
        const left = new Date(item.startAt).getTime() - now;
        if (left <= 0 || left > REMIND_BEFORE_MS) continue;
        fresh.push({
          key: item.key,
          title: `En ${Math.max(1, Math.round(left / 60_000))} min: ${item.title}`,
          detail: item.detail,
          href: item.href,
        });
      }
      if (fresh.length === 0) return;
      writeStoredValue(
        REMINDED_KEY,
        JSON.stringify([...shown, ...fresh.map((r) => r.key)].slice(-100)),
      );
      setReminders((list) => [...list, ...fresh]);
      fresh.forEach(showDeviceNotification);
    };
    const first = window.setTimeout(check, 0);
    const timer = window.setInterval(check, TICK_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [remindersOn, data, refresh]);

  const toggleReminders = useCallback(() => {
    writeStoredValue(REMINDERS_KEY, remindersOn ? "0" : "1");
    if (remindersOn) {
      setReminders([]);
    } else if ("Notification" in window && Notification.permission === "default") {
      // Sin permiso, los avisos se ven igual dentro del CRM.
      void Notification.requestPermission();
    }
  }, [remindersOn]);

  const dismissReminder = useCallback(
    (key: string) => setReminders((list) => list.filter((r) => r.key !== key)),
    [],
  );

  return {
    items,
    loading: data === null && !failed,
    failed,
    read,
    unread: items.filter((i) => !read.has(i.key)).length,
    markRead,
    refresh,
    remindersOn,
    toggleReminders,
    reminders,
    dismissReminder,
  };
}

function summarize(items: NotificationItem[]): string {
  const count = (group: NotificationItem["group"]) =>
    items.filter((i) => i.group === group).length;
  const part = (n: number, one: string, many: string) =>
    n > 0 ? [`${n} ${n === 1 ? one : many}`] : [];
  return [
    ...part(count("agenda"), "visita o acción", "visitas o acciones"),
    ...part(count("today"), "tarea para hoy", "tareas para hoy"),
    ...part(count("late"), "tarea atrasada", "tareas atrasadas"),
  ].join(" · ");
}

/** Aviso del computador cuando el CRM está abierto pero en segundo plano. */
function showDeviceNotification(reminder: Reminder) {
  if (document.visibilityState === "visible") return;
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try {
    const notification = new Notification(reminder.title, {
      body: reminder.detail,
      tag: reminder.key,
      icon: "/apple-icon.png",
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  } catch {
    // Chrome en Android no permite crearlos así; queda el aviso en pantalla.
  }
}
