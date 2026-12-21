import { formatEntityCode, shortEntityCode } from "@/lib/crm/project-codes";

/**
 * Etiqueta chica y suave con el código de un proyecto o cliente (P12, C08).
 * El nombre va como título; el código queda en segundo plano.
 */
export function EntityCode({
  code,
  className = "",
}: {
  code: string;
  className?: string;
}) {
  const full = formatEntityCode(code);
  const kind = full.startsWith("C") ? "cliente" : "proyecto";
  return (
    <span
      title={`Código de ${kind} ${full}`}
      className={`inline-flex shrink-0 items-center rounded-md bg-primary-soft px-1.5 py-px align-middle text-[11px] font-semibold leading-4 tracking-wide text-primary-text tabular-nums ${className}`.trim()}
    >
      {shortEntityCode(code)}
    </span>
  );
}
