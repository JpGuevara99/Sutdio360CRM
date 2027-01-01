import { z } from "zod";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora inválida");

const fields = {
  type: z.enum(["VISITA", "ACCION"]),
  title: z.string().trim().min(1, "Escribe qué se va a hacer").max(160),
  schedule: z.object({
    allDay: z.boolean(),
    startDate: day,
    startTime: time,
    endDate: day,
    endTime: time,
  }),
  status: z.enum(["PENDIENTE", "REALIZADA"]),
  responsible: z.string().trim().max(160),
  address: z.string().trim().max(300),
  notes: z.string().trim().max(2000),
};

export const executionCreateSchema = z.object({
  projectId: z.string().min(1, "Elige un proyecto"),
  ...fields,
  type: fields.type.default("ACCION"),
  status: fields.status.default("PENDIENTE"),
  responsible: fields.responsible.default(""),
  address: fields.address.default(""),
  notes: fields.notes.default(""),
});

export const executionUpdateSchema = z.object(fields).partial();
