/** Fila con interruptor: todo el ancho se puede tocar. */
export function SwitchRow({
  label,
  hint,
  on,
  onToggle,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-4 py-3 text-left text-sm"
    >
      <span>
        <span className={`block ${on ? "text-foreground" : "text-muted"}`}>
          {label}
        </span>
        {hint ? <span className="block text-xs text-muted">{hint}</span> : null}
      </span>
      <span
        aria-hidden
        className={`flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition ${
          on ? "bg-brand" : "bg-muted/40"
        }`}
      >
        <span
          className={`h-5 w-5 rounded-full bg-white shadow transition ${on ? "translate-x-4" : ""}`}
        />
      </span>
    </button>
  );
}
