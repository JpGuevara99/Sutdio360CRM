/**
 * Bloques del dashboard que cada persona puede mostrar u ocultar. Se guarda lo
 * oculto, así un bloque nuevo aparece para todos.
 */
export const DASHBOARD_BLOCKS = [
  { id: "intro", label: "Texto de introducción" },
  { id: "sync", label: "Botones de sincronización" },
  { id: "stats", label: "Tarjetas de resumen" },
  { id: "tasks", label: "Tareas" },
  { id: "calendar", label: "Mini calendario" },
  { id: "filters", label: "Filtros" },
  { id: "quotes", label: "Cotizaciones por estado" },
  { id: "recent", label: "Proyectos recientes" },
  { id: "weekly", label: "Cantidad y monto por semana" },
  { id: "mix", label: "Mix comercial" },
] as const;

export type DashboardBlockId = (typeof DASHBOARD_BLOCKS)[number]["id"];

/** Descarta repetidos y bloques que ya no existen. */
export function parseHiddenBlocks(hidden: string[]): DashboardBlockId[] {
  return DASHBOARD_BLOCKS.map((b) => b.id).filter((id) => hidden.includes(id));
}
