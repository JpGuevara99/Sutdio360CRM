import { es } from "date-fns/locale";
import { formatInTimeZone } from "date-fns-tz";
import { addDaysToDay, dayToNoonUtc } from "@/lib/crm/work-executions";

/** Lo que comparten el Calendario y el mini calendario del dashboard. */
export type CalendarView = "month" | "week";

export const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/* Los días son texto yyyy-MM-dd y se formatean en UTC: no dependen de la zona
   horaria del computador. */
export function formatDay(day: string, pattern: string): string {
  return formatInTimeZone(dayToNoonUtc(day), "UTC", pattern, { locale: es });
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function weekStart(day: string): string {
  return addDaysToDay(day, -((dayToNoonUtc(day).getUTCDay() + 6) % 7));
}

export function addMonths(day: string, delta: number): string {
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1))
    .toISOString()
    .slice(0, 10);
}

/** Días visibles: semanas completas (lunes a domingo). */
export function visibleDays(cursor: string, view: CalendarView): string[] {
  if (view === "week") {
    const start = weekStart(cursor);
    return Array.from({ length: 7 }, (_, i) => addDaysToDay(start, i));
  }
  const start = weekStart(`${cursor.slice(0, 7)}-01`);
  const nextMonth = addMonths(cursor, 1);
  const days: string[] = [];
  for (
    let day = start;
    day < nextMonth || days.length % 7 !== 0;
    day = addDaysToDay(day, 1)
  ) {
    days.push(day);
  }
  return days;
}
