"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EntityCode } from "@/components/crm/EntityCode";
import { PencilIcon } from "@/components/crm/LineIcons";
import { notifyProjectHistoryChanged } from "@/components/crm/ProjectHistoryPanel";
import { projectDisplayName } from "@/lib/crm/project-codes";

/**
 * Nombre del proyecto como título, con lápiz para cambiarlo. Cada cambio queda
 * en el historial del proyecto.
 */
export function ProjectNameEditor({
  projectId,
  title,
  address,
  publicCode,
  compact = false,
  readOnly = false,
  onSaved,
}: {
  projectId: string;
  title: string | null;
  address: string | null;
  publicCode: string;
  /** Tamaño del panel lateral. */
  compact?: boolean;
  readOnly?: boolean;
  /** Se llama con el nombre nuevo. */
  onSaved?: (title: string) => void;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open() {
    setValue(title?.trim() ?? "");
    setError(null);
    setEditing(true);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const next = value.trim();
    if (!next) {
      setError("Escribe un nombre para el proyecto");
      return;
    }
    if (next === title?.trim()) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/name`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: next }),
      });
      const json = (await res.json()) as {
        project?: { title: string };
        error?: string;
      };
      if (!res.ok || !json.project) {
        setError(json.error ?? "No se pudo cambiar el nombre");
        return;
      }
      setEditing(false);
      notifyProjectHistoryChanged(projectId);
      onSaved?.(json.project.title);
      router.refresh();
    } catch {
      setError("Error de red");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <div className="flex min-w-0 items-center gap-2">
        <h2
          className={`min-w-0 font-semibold text-foreground ${
            compact ? "truncate text-lg" : "break-words text-2xl"
          }`}
        >
          {projectDisplayName({ title, address })}
        </h2>
        {!readOnly ? (
          <button
            type="button"
            onClick={open}
            title="Editar nombre del proyecto"
            aria-label="Editar nombre del proyecto"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text"
          >
            <PencilIcon />
          </button>
        ) : null}
        <EntityCode code={publicCode} className={compact ? "" : "text-xs"} />
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void save(e)}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        // Solo cancela la edición: no cierra el panel lateral.
        e.stopPropagation();
        if (!saving) setEditing(false);
      }}
      className={`w-full space-y-2 ${compact ? "mt-1" : "max-w-xl"}`}
    >
      <input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={200}
        placeholder="Ej.: Techo terraza"
        aria-label="Nombre del proyecto"
        className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-base font-semibold text-foreground outline-none focus:border-primary"
      />
      {error ? <p className="text-xs text-danger">{error}</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          Quedará anotado en el historial de cambios.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setEditing(false)}
            disabled={saving}
            className="rounded-full border border-border px-3 py-1.5 text-xs text-muted-strong hover:bg-hover"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover disabled:opacity-60"
          >
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </div>
    </form>
  );
}
