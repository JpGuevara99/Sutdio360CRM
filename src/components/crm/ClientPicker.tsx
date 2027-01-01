"use client";

import { useEffect, useRef, useState } from "react";
import { EntityCode } from "@/components/crm/EntityCode";
import { entityCodeSearchText } from "@/lib/crm/project-codes";

export type ClientOption = { id: string; name: string; code: string };

const LIMIT = 40;

function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/** Selector de cliente con búsqueda por nombre o código. */
export function ClientPicker({
  clients,
  value,
  onChange,
  labelledBy,
}: {
  clients: ClientOption[];
  value: string | null;
  onChange: (id: string) => void;
  labelledBy?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const selected = clients.find((c) => c.id === value) ?? null;

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    function onDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const words = normalize(query).split(/\s+/).filter(Boolean);
  const filtered = clients
    .filter((c) => {
      const text = normalize(`${c.name} ${entityCodeSearchText(c.code)}`);
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => a.name.localeCompare(b.name, "es"));

  function choose(id: string) {
    onChange(id);
    setOpen(false);
    setQuery("");
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={labelledBy}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full min-w-0 items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-left text-sm text-foreground outline-none hover:border-primary focus:border-primary"
      >
        {selected ? (
          <>
            <span className="min-w-0 flex-1 truncate">{selected.name}</span>
            <EntityCode code={selected.code} />
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-muted">
            Elegir cliente…
          </span>
        )}
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="Elegir cliente"
          className="absolute left-0 right-0 z-40 mt-1 flex max-h-72 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xl"
        >
          <div className="border-b border-border p-3">
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (filtered[0]) choose(filtered[0].id);
              }}
              placeholder="Buscar por nombre o código…"
              aria-label="Buscar cliente"
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </div>
          <ul className="flex-1 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <li className="px-3 py-4 text-center text-sm text-muted">
                Ningún cliente coincide.
              </li>
            ) : null}
            {filtered.slice(0, LIMIT).map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => choose(c.id)}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-hover ${c.id === value ? "bg-primary-soft" : ""}`}
                >
                  <span className="min-w-0 truncate">{c.name}</span>
                  <EntityCode code={c.code} />
                </button>
              </li>
            ))}
            {filtered.length > LIMIT ? (
              <li className="px-3 py-2 text-xs text-muted">
                Escribe para acotar: hay {filtered.length - LIMIT} más.
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
