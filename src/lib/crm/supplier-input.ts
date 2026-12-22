import { z } from "zod";
import { formatRut, isValidRut } from "@/lib/crm/rut";
import type { Supplier } from "@/lib/crm/types";

export const supplierSchema = z.object({
  name: z.string().trim().min(1, "Falta el nombre").max(200),
  rut: z
    .string()
    .trim()
    .max(20)
    .default("")
    .refine((v) => !v || isValidRut(v), "RUT inválido"),
  address: z.string().trim().max(400).default(""),
  contactName: z.string().trim().max(120).default(""),
  phone: z.string().trim().max(60).default(""),
  email: z.string().trim().max(200).default(""),
});

export function normalizeSupplierInput(data: z.infer<typeof supplierSchema>) {
  return { ...data, rut: data.rut ? formatRut(data.rut) : "" };
}

export function describeSupplier(s: Pick<Supplier, "name" | "rut">): string {
  return s.rut ? `${s.name} (${s.rut})` : s.name;
}

export type SerializedSupplier = Omit<Supplier, "createdAt" | "updatedAt"> & {
  createdAt: string;
  updatedAt: string;
};

export function serializeSupplier(s: Supplier): SerializedSupplier {
  return {
    ...s,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  };
}
