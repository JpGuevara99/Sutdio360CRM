import { z } from "zod";
import type { RoofDraft } from "@/lib/crm/types";

const point = z.tuple([z.number().int().min(0).max(60), z.number().int().min(0).max(40)]);

export const roofDraftInputSchema = z.object({
  mode: z.enum(["rect", "grid"]),
  width: z.number().finite().min(0).max(200),
  run: z.number().finite().min(0).max(100),
  slopePercent: z.number().finite().min(0).max(200),
  overhang: z.number().finite().min(0).max(10),
  waters: z.union([z.literal(1), z.literal(2)]),
  gauge: z.enum(["6", "8", "10"]),
  sideOverlapCm: z.number().finite().min(0).max(100),
  boltsPerMeter: z.number().finite().min(0).max(50),
  boltLines: z.number().finite().min(0).max(50),
  sealantPerSheet: z.number().finite().min(0).max(50),
  detailSupplierId: z.string().nullable(),
  gridStep: z.number().finite().positive().max(5),
  gridDirection: z.enum(["down", "up", "right", "left"]),
  gridPoints: z.array(point).max(200),
  gridLengths: z.array(z.number().finite().positive().max(500).nullable()).max(200).optional(),
  gridClosed: z.boolean(),
});

/** El resultado lo calcula el navegador; aquí solo se revisa la forma. */
export const roofDraftSnapshotSchema = z
  .object({
    supplierName: z.string().max(200),
    headline: z.string().max(400),
    facts: z.array(z.object({ label: z.string().max(80), value: z.string().max(80) })).max(30),
    rows: z
      .array(
        z.object({
          slot: z.string().max(40),
          description: z.string().max(200),
          materialId: z.string().nullable(),
          quantity: z.number().finite().min(0),
          supplierId: z.string().nullable(),
          supplierName: z.string().max(200),
          unitPrice: z.number().finite().min(0),
          total: z.number().finite().min(0),
        }),
      )
      .max(40),
    total: z.number().finite().min(0),
    drawing: z.object({
      width: z.number(),
      height: z.number(),
      sheets: z.array(z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })).max(500),
      outline: z.array(z.tuple([z.number(), z.number()])).max(200).nullable(),
      frame: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).nullable(),
      dimension: z
        .object({ x: z.number(), y1: z.number(), y2: z.number(), label: z.string().max(80) })
        .nullable(),
      labels: z
        .array(
          z.object({
            x: z.number(),
            y: z.number(),
            text: z.string().max(120),
            anchor: z.enum(["start", "middle", "end"]),
          }),
        )
        .max(20),
    }),
  })
  .nullable();

export const roofDraftCreateSchema = z.object({
  title: z.string().trim().max(200).default(""),
  projectId: z.string().trim().min(1).nullable().default(null),
  input: roofDraftInputSchema,
  snapshot: roofDraftSnapshotSchema,
});

export const roofDraftUpdateSchema = z.object({
  title: z.string().trim().max(200).optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
  input: roofDraftInputSchema.optional(),
  snapshot: roofDraftSnapshotSchema.optional(),
  showInQuote: z.boolean().optional(),
  showCostsInQuote: z.boolean().optional(),
  showSchemeInQuote: z.boolean().optional(),
  showMaterialsInQuote: z.boolean().optional(),
});

export type SerializedRoofDraft = Omit<RoofDraft, "createdAt" | "updatedAt"> & {
  createdAt: string;
  updatedAt: string;
};

export function serializeRoofDraft(d: RoofDraft): SerializedRoofDraft {
  return {
    ...d,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  };
}

export function roofDraftTitle(d: Pick<RoofDraft, "title" | "createdAt">): string {
  if (d.title.trim()) return d.title.trim();
  return `Borrador del ${d.createdAt.toLocaleDateString("es-CL", { timeZone: "America/Santiago" })}`;
}
