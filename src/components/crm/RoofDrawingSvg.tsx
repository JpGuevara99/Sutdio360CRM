import type { RoofDrawing } from "@/lib/crm/types";

/**
 * Esquema de planchas del Smart Optimizer. `tone="app"` usa los colores del
 * CRM (claro/oscuro); `tone="document"` usa colores fijos para la cotización.
 */
export function RoofDrawingSvg({
  drawing,
  tone = "app",
  className = "",
}: {
  drawing: RoofDrawing;
  tone?: "app" | "document";
  className?: string;
}) {
  const doc = tone === "document";
  const sheetFill = doc ? "#f3e8ea" : undefined;
  const sheetStroke = doc ? "#c62828" : undefined;
  const ink = doc ? "#1f1f1f" : undefined;
  const mutedInk = doc ? "#6b6b6b" : undefined;
  return (
    <svg
      viewBox={`0 0 ${drawing.width} ${drawing.height}`}
      role="img"
      aria-label="Esquema de distribución de planchas"
      className={`block h-auto w-full ${className}`.trim()}
    >
      {drawing.frame ? (
        <rect
          x={drawing.frame.x}
          y={drawing.frame.y}
          width={drawing.frame.w}
          height={drawing.frame.h}
          fill="none"
          strokeWidth={1}
          strokeDasharray="3 3"
          stroke={mutedInk}
          className={doc ? undefined : "stroke-muted"}
        />
      ) : null}
      {drawing.sheets.map((s, i) => (
        <rect
          key={i}
          x={s.x}
          y={s.y}
          width={s.w}
          height={s.h}
          fill={sheetFill}
          stroke={sheetStroke}
          fillOpacity={doc ? 1 : 0.85}
          strokeWidth={1.2}
          className={doc ? undefined : "fill-primary-soft stroke-brand"}
        />
      ))}
      {drawing.outline ? (
        <polygon
          points={drawing.outline.map((q) => q.join(",")).join(" ")}
          fill="none"
          strokeWidth={1.5}
          stroke={ink}
          className={doc ? undefined : "stroke-foreground"}
        />
      ) : null}
      {drawing.dimension ? (
        <g stroke={ink} strokeWidth={1.2} className={doc ? undefined : "stroke-foreground"}>
          <line
            x1={drawing.dimension.x}
            x2={drawing.dimension.x}
            y1={drawing.dimension.y1}
            y2={drawing.dimension.y2}
          />
          <line
            x1={drawing.dimension.x - 5}
            x2={drawing.dimension.x + 5}
            y1={drawing.dimension.y1}
            y2={drawing.dimension.y1}
          />
          <line
            x1={drawing.dimension.x - 5}
            x2={drawing.dimension.x + 5}
            y1={drawing.dimension.y2}
            y2={drawing.dimension.y2}
          />
        </g>
      ) : null}
      {drawing.dimension ? (
        <text
          transform={`translate(14 ${(drawing.dimension.y1 + drawing.dimension.y2) / 2}) rotate(-90)`}
          textAnchor="middle"
          fontSize={12}
          fontWeight={600}
          fill={ink}
          className={doc ? undefined : "fill-foreground"}
        >
          {drawing.dimension.label}
        </text>
      ) : null}
      {drawing.labels.map((l, i) => (
        <text
          key={i}
          x={l.x}
          y={l.y}
          textAnchor={l.anchor}
          fontSize={11}
          fill={mutedInk}
          className={doc ? undefined : "fill-muted"}
        >
          {l.text}
        </text>
      ))}
    </svg>
  );
}
