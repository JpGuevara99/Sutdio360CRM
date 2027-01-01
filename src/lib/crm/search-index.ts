import { entityCodeSearchText } from "@/lib/crm/project-codes";

/** Buscador de la barra general: módulo sin servidor, lo usan la API y la vista. */

export type SearchKind = "client" | "project" | "task";

export type SearchEntry = {
  kind: SearchKind;
  id: string;
  title: string;
  /** Segunda línea del resultado */
  detail: string;
  /** Código de proyecto o cliente (P-12, C-08) */
  code: string | null;
  href: string;
  /** Otros datos por los que se encuentra: teléfono, correo, dirección… */
  extra: string;
  /** Tareas completadas: van al final */
  done: boolean;
};

export type SearchGroup = {
  kind: SearchKind;
  label: string;
  entries: SearchEntry[];
  /** Cuántos coinciden en total (se muestran los primeros) */
  total: number;
};

const GROUPS: { kind: SearchKind; label: string }[] = [
  { kind: "client", label: "Clientes" },
  { kind: "project", label: "Proyectos" },
  { kind: "task", label: "Tareas" },
];

export const SEARCH_MIN_LENGTH = 2;
const MAX_PER_GROUP = 5;

/** Sin tildes ni mayúsculas. */
function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/** Todas las palabras deben aparecer; primero lo que empieza igual que lo escrito. */
export function searchEntries(
  entries: SearchEntry[],
  query: string,
): SearchGroup[] {
  const text = normalize(query.trim());
  if (text.length < SEARCH_MIN_LENGTH) return [];
  const words = text.split(/\s+/);

  const matches = entries.flatMap((entry) => {
    const title = normalize(entry.title);
    const haystack = `${title} ${normalize(`${entry.detail} ${entry.extra}`)} ${
      entry.code ? entityCodeSearchText(entry.code) : ""
    }`;
    if (!words.every((word) => haystack.includes(word))) return [];
    const rank = title.startsWith(text)
      ? 0
      : words.every((word) => title.includes(word))
        ? 1
        : 2;
    return [{ entry, rank: entry.done ? rank + 3 : rank }];
  });
  // sort es estable: a igual rango se mantiene el orden en que llegaron.
  matches.sort((a, b) => a.rank - b.rank);

  return GROUPS.flatMap(({ kind, label }) => {
    const found = matches.flatMap((m) => (m.entry.kind === kind ? [m.entry] : []));
    return found.length
      ? [{ kind, label, entries: found.slice(0, MAX_PER_GROUP), total: found.length }]
      : [];
  });
}
