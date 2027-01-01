"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { CalendarChip, type CalendarItem } from "@/components/crm/CalendarChip";
import { CloseIcon, PlusIcon } from "@/components/crm/LineIcons";

const GROUPS: Array<{ kind: CalendarItem["kind"]; label: string }> = [
  { kind: "visit", label: "Visitas" },
  { kind: "action", label: "Acciones" },
  { kind: "task", label: "Tareas" },
  { kind: "google", label: "Otros eventos de Google" },
];

/** Ventana de un día: todo lo que hay en la agenda y el botón para agendar. */
export function CalendarDayModal({
  title,
  day,
  items,
  covered,
  onOpenItem,
  onAdd,
  onAddTask,
  onClose,
}: {
  title: string;
  day: string;
  items: CalendarItem[];
  /** El formulario está abierto encima: Escape es suyo */
  covered: boolean;
  onOpenItem: (item: CalendarItem) => void;
  onAdd: () => void;
  onAddTask: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (covered) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [covered, onClose]);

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
        aria-label={title}
        className="modal-sheet relative z-10 flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-xl border border-border bg-surface shadow-xl sm:rounded-xl"
      >
        <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5">
          <h3 className="text-base font-semibold text-foreground">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            title="Cerrar"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="min-h-24 flex-1 space-y-4 overflow-y-auto px-5 pb-4">
          {items.length === 0 ? (
            <p className="text-sm text-muted">No hay nada agendado este día.</p>
          ) : (
            GROUPS.map(({ kind, label }) => {
              const group = items.filter((item) => item.kind === kind);
              if (group.length === 0) return null;
              return (
                <section key={kind} aria-label={label}>
                  <h4 className="mb-1.5 text-xs font-semibold text-muted">
                    {label} ({group.length})
                  </h4>
                  <div className="space-y-1.5">
                    {group.map((item) => (
                      <CalendarChip
                        key={item.key}
                        item={item}
                        day={day}
                        onOpen={() => onOpenItem(item)}
                        wrap
                      />
                    ))}
                  </div>
                </section>
              );
            })
          )}
        </div>

        <div className="flex gap-2 border-t border-border px-5 py-3">
          <button
            type="button"
            autoFocus
            onClick={onAdd}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-brand px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-hover"
          >
            <PlusIcon />
            Agendar visita/acción
          </button>
          <button
            type="button"
            onClick={onAddTask}
            className="flex items-center justify-center gap-1.5 rounded-full border border-border px-4 py-2.5 text-sm font-medium text-muted-strong hover:bg-hover"
          >
            <PlusIcon />
            Tarea
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
