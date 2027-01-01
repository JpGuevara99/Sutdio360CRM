"use client";

import Link from "next/link";
import { PencilIcon } from "@/components/crm/LineIcons";
import type { TaskItem } from "@/lib/crm/tasks";
import type { SerializedExecution } from "@/lib/crm/work-executions";

/** Algo que se ve en el calendario, venga del CRM o de Google. */
export type CalendarItem = {
  key: string;
  kind: "visit" | "action" | "task" | "google";
  first: string;
  last: string;
  time: string | null;
  title: string;
  detail: string;
  done: boolean;
  /** Solo lo agendado desde el CRM: se edita aquí mismo */
  execution?: SerializedExecution;
  /** Tarea que se edita aquí mismo */
  task?: TaskItem;
  href?: string;
};

const CHIP: Record<string, string> = {
  visit: "bg-foreground/10 text-foreground",
  action: "bg-primary-soft text-primary-text",
  task: "bg-warning-soft text-warning",
  done: "bg-success-soft text-success",
  google: "border border-border bg-surface-muted text-muted-strong",
};

export const CALENDAR_DOT: Record<string, string> = {
  visit: "bg-foreground",
  action: "bg-brand",
  task: "bg-warning-solid",
  done: "bg-success-solid",
  google: "bg-muted",
};

export const calendarTone = (item: CalendarItem) =>
  item.done ? "done" : item.kind;

export function CalendarChip({
  item,
  day,
  onOpen,
  wrap = false,
}: {
  item: CalendarItem;
  day: string;
  onOpen: () => void;
  /** Con espacio: título completo y detalle del proyecto */
  wrap?: boolean;
}) {
  // La hora de inicio solo en el primer día de un trabajo de varios días.
  const time = item.first === day ? item.time : null;
  const editable = Boolean(item.execution ?? item.task);
  const className = `pointer-events-auto relative block w-full min-w-0 rounded-md px-1.5 text-left text-xs ${
    wrap ? "py-1.5" : "truncate py-0.5"
  } ${CHIP[calendarTone(item)]}`;
  const content = (
    <>
      <span className={wrap ? "block break-words pr-4 font-medium" : "font-medium"}>
        {time ? <span className="tabular-nums opacity-80">{time} </span> : null}
        {item.title}
      </span>
      {wrap && item.detail ? (
        <span className="block break-words opacity-80">{item.detail}</span>
      ) : null}
      {wrap && editable ? (
        <span aria-hidden className="absolute right-1.5 top-1.5">
          <PencilIcon size={12} />
        </span>
      ) : null}
    </>
  );
  const tooltip = [time, item.title, item.detail].filter(Boolean).join(" · ");

  if (editable) {
    return (
      <button type="button" title={`Editar: ${tooltip}`} onClick={onOpen} className={`${className} hover:ring-1 hover:ring-primary`}>
        {content}
      </button>
    );
  }
  if (!item.href) {
    return (
      <div title={tooltip} className={className}>
        {content}
      </div>
    );
  }
  return item.kind !== "google" ? (
    <Link href={item.href} title={tooltip} className={`${className} hover:ring-1 hover:ring-primary`}>
      {content}
    </Link>
  ) : (
    <a href={item.href} target="_blank" rel="noreferrer" title={tooltip} className={`${className} hover:ring-1 hover:ring-primary`}>
      {content}
    </a>
  );
}
