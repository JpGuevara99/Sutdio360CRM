"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EntityCode } from "@/components/crm/EntityCode";
import { CheckIcon, CloseIcon, SearchIcon } from "@/components/crm/LineIcons";
import { NavIcon } from "@/components/crm/Sidebar";
import {
  SEARCH_MIN_LENGTH,
  searchEntries,
  type SearchEntry,
} from "@/lib/crm/search-index";

/** Dentro de este plazo se reutiliza la lista ya pedida. */
const INDEX_FRESH_MS = 60_000;

const KIND_ICON = {
  client: "clients",
  project: "projects",
  task: "tasks",
} as const;

export function GeneralSearch({
  open,
  onOpen,
  onClose,
  onSelect,
}: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSelect: (href: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [entries, setEntries] = useState<SearchEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const loadedAt = useRef(0);
  const loading = useRef(false);

  async function loadIndex() {
    if (loading.current || Date.now() - loadedAt.current < INDEX_FRESH_MS) return;
    loading.current = true;
    try {
      const res = await fetch("/api/search-index");
      if (!res.ok) throw new Error();
      setEntries(((await res.json()) as { entries: SearchEntry[] }).entries);
      setFailed(false);
      loadedAt.current = Date.now();
    } catch {
      setFailed(true);
    } finally {
      loading.current = false;
    }
  }

  // Ctrl+K / Cmd+K lleva al buscador desde cualquier página.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const groups = useMemo(
    () => (entries ? searchEntries(entries, query) : []),
    [entries, query],
  );
  const flat = groups.flatMap((g) => g.entries);
  const ready = query.trim().length >= SEARCH_MIN_LENGTH;
  const showPanel = open && ready;
  const optionId = (entry: SearchEntry) => `search-${entry.kind}-${entry.id}`;

  function choose(entry: SearchEntry) {
    setQuery("");
    setActive(0);
    input.current?.blur();
    onClose();
    onSelect(entry.href);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      onClose();
      input.current?.blur();
    } else if (!showPanel || flat.length === 0) {
      return;
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : flat.length - 1;
      const next = (active + step) % flat.length;
      setActive(next);
      document.getElementById(optionId(flat[next]))?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(flat[active] ?? flat[0]);
    }
  }

  return (
    <div className="min-w-0 flex-1 md:relative">
      <div className="flex h-10 items-center gap-2.5 rounded-xl border border-border bg-surface px-3.5 text-muted transition focus-within:border-primary md:bg-surface-muted">
        <SearchIcon size={18} />
        <input
          ref={input}
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          role="combobox"
          aria-label="Buscar clientes, proyectos y tareas"
          aria-expanded={showPanel}
          aria-controls="general-search-results"
          aria-activedescendant={
            showPanel && flat[active] ? optionId(flat[active]) : undefined
          }
          value={query}
          placeholder="Buscar clientes, proyectos, tareas…"
          onFocus={() => {
            onOpen();
            void loadIndex();
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            onOpen();
            void loadIndex();
          }}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 truncate bg-transparent text-sm text-foreground outline-none placeholder:text-muted"
        />
        {query ? (
          <button
            type="button"
            aria-label="Borrar búsqueda"
            title="Borrar búsqueda"
            onClick={() => {
              setQuery("");
              input.current?.focus();
            }}
            className="-mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-hover"
          >
            <CloseIcon />
          </button>
        ) : null}
      </div>

      {showPanel ? (
        <div
          id="general-search-results"
          role="listbox"
          aria-label="Resultados"
          className="crm-scroll absolute inset-x-4 top-full z-10 mt-2 max-h-[min(70dvh,32rem)] overflow-y-auto rounded-xl border border-border bg-surface p-2 shadow-xl md:inset-x-0"
        >
          {flat.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted">
              {entries
                ? `Sin resultados para “${query.trim()}”.`
                : failed
                  ? "No se pudo buscar. Revisa tu conexión y vuelve a escribir."
                  : "Buscando…"}
            </p>
          ) : (
            groups.map((group) => (
              <div key={group.kind} role="group" aria-label={group.label}>
                <p className="px-3 pb-1 pt-2 text-xs font-medium text-muted">
                  {group.label}
                  {group.total > group.entries.length
                    ? ` · ${group.entries.length} de ${group.total}`
                    : ""}
                </p>
                {group.entries.map((entry) => {
                  const index = flat.indexOf(entry);
                  return (
                    <div
                      key={entry.id}
                      id={optionId(entry)}
                      role="option"
                      aria-selected={index === active}
                      onMouseMove={() => setActive(index)}
                      onClick={() => choose(entry)}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${
                        index === active ? "bg-hover" : ""
                      }`}
                    >
                      <span className={entry.done ? "text-success" : "text-muted"}>
                        {entry.done ? (
                          <CheckIcon size={20} />
                        ) : (
                          <NavIcon name={KIND_ICON[entry.kind]} />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">
                          {entry.title}
                        </span>
                        {entry.detail ? (
                          <span className="block truncate text-xs text-muted">
                            {entry.detail}
                          </span>
                        ) : null}
                      </span>
                      {entry.code ? <EntityCode code={entry.code} /> : null}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
