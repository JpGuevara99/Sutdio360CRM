import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import { formatEntityCode } from "@/lib/crm/project-codes";
import {
  MAX_QUOTE_IMAGES,
  parseImageDataUrl,
  quoteImageCreateSchema,
  serializeQuoteImage,
} from "@/lib/crm/quote-images";
import { db } from "@/lib/db";

type Ctx = { params: Promise<{ quoteId: string }> };

export async function GET(request: Request, context: Ctx) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { quoteId } = await context.params;
  const images = await db.listQuoteImages(quoteId);
  return NextResponse.json({ images: images.map(serializeQuoteImage) });
}

/** Agrega una imagen (ya comprimida en el navegador) al final de la cotización. */
export async function POST(request: Request, context: Ctx) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { quoteId } = await context.params;
  const quote = await db.getQuoteById(quoteId);
  if (!quote) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const parsed = quoteImageCreateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "Imagen inválida" }, { status: 400 });
  }
  const file = parseImageDataUrl(parsed.data.dataUrl);
  if (!file.ok) {
    return NextResponse.json({ error: file.error }, { status: 400 });
  }

  const existing = await db.listQuoteImages(quoteId);
  if (existing.length >= MAX_QUOTE_IMAGES) {
    return NextResponse.json(
      { error: `Máximo ${MAX_QUOTE_IMAGES} imágenes por cotización` },
      { status: 400 },
    );
  }

  const image = await db.createQuoteImage({
    quoteId,
    projectId: quote.projectId,
    caption: parsed.data.caption,
    mimeType: file.mimeType,
    width: parsed.data.width,
    height: parsed.data.height,
    size: file.size,
    order: existing.reduce((max, i) => Math.max(max, i.order), -1) + 1,
    dataBase64: file.base64,
  });

  const project = await db.getProjectById(quote.projectId);
  await recordAudit({
    action: "QUOTE_IMAGE_ADD",
    actorEmail: session.email,
    target: quote.projectId,
    detail: `${project ? formatEntityCode(project.publicCode) : "Proyecto"} · cotización ${quote.quoteCode ? `#${quote.quoteCode}` : quote.title}${image.caption ? `: ${image.caption}` : ""}`,
  });
  return NextResponse.json({ image: serializeQuoteImage(image) }, { status: 201 });
}
