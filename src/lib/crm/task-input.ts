import { z } from "zod";

const id = z.string().min(1).max(200).nullable();

const fields = {
  title: z.string().trim().min(1, "Escribe la tarea").max(1000, "El nombre es muy largo"),
  // Google acepta 8192; el resto queda para el enlace al CRM.
  notes: z.string().trim().max(7500, "Las notas son muy largas"),
  dueDate: z.iso.date("Fecha inválida").nullable(),
  status: z.enum(["POR_REALIZAR", "EN_CURSO", "EN_REVISION", "COMPLETADA"]),
  priority: z.enum(["BAJA", "MEDIA", "ALTA", "URGENTE"]),
  responsible: z.string().trim().max(160),
  projectId: id,
  clientId: id,
};

export const taskCreateSchema = z.object({
  title: fields.title,
  notes: fields.notes.default(""),
  dueDate: fields.dueDate.default(null),
  status: fields.status.default("POR_REALIZAR"),
  priority: fields.priority.default("MEDIA"),
  responsible: fields.responsible.default(""),
  projectId: fields.projectId.default(null),
  clientId: fields.clientId.default(null),
});

export const taskUpdateSchema = z.object(fields).partial();
