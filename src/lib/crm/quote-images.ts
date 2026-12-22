import { z } from "zod";
import type { QuoteImage } from "@/lib/crm/types";

/** Máximo de imágenes por cotización. */
export const MAX_QUOTE_IMAGES = 8;
/**
 * Tamaño máximo de cada imagen ya comprimida. Firestore admite documentos de
 * hasta 1 MiB y el base64 ocupa un tercio más.
 */
export const MAX_QUOTE_IMAGE_BYTES = 700 * 1024;
export const MAX_QUOTE_IMAGE_CAPTION = 300;

export const quoteImageCreateSchema = z.object({
  caption: z.string().trim().max(MAX_QUOTE_IMAGE_CAPTION).default(""),
  /** data:image/jpeg;base64,... o data:image/png;base64,... */
  dataUrl: z.string().min(32),
  width: z.number().int().positive().max(20000),
  height: z.number().int().positive().max(20000),
});

export const quoteImageUpdateSchema = z.object({
  caption: z.string().trim().max(MAX_QUOTE_IMAGE_CAPTION).optional(),
  /** Mover una posición antes o después */
  move: z.enum(["up", "down"]).optional(),
});

export type SerializedQuoteImage = Omit<QuoteImage, "createdAt"> & {
  createdAt: string;
};

export function serializeQuoteImage(image: QuoteImage): SerializedQuoteImage {
  return {
    id: image.id,
    quoteId: image.quoteId,
    projectId: image.projectId,
    caption: image.caption,
    mimeType: image.mimeType,
    width: image.width,
    height: image.height,
    size: image.size,
    order: image.order,
    createdAt: image.createdAt.toISOString(),
  };
}

/** URL para mostrar la imagen en el CRM (vista previa y cotizador). */
export function quoteImageUrl(image: Pick<QuoteImage, "id" | "quoteId">): string {
  return `/api/quotes/${image.quoteId}/images/${image.id}`;
}

/**
 * Lee un data URL y revisa que el contenido sea de verdad JPEG o PNG (por los
 * primeros bytes, no por lo que diga el texto).
 */
export function parseImageDataUrl(
  dataUrl: string,
):
  | { ok: true; mimeType: "image/jpeg" | "image/png"; base64: string; size: number }
  | { ok: false; error: string } {
  const match = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return { ok: false, error: "La imagen debe ser JPG o PNG" };
  const base64 = match[2];
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0) return { ok: false, error: "La imagen está vacía" };
  if (bytes.length > MAX_QUOTE_IMAGE_BYTES) {
    return {
      ok: false,
      error: `La imagen supera ${Math.round(MAX_QUOTE_IMAGE_BYTES / 1024)} KB después de comprimirla`,
    };
  }
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng =
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (!isJpeg && !isPng) return { ok: false, error: "La imagen debe ser JPG o PNG" };
  return {
    ok: true,
    mimeType: isPng ? "image/png" : "image/jpeg",
    base64,
    size: bytes.length,
  };
}
