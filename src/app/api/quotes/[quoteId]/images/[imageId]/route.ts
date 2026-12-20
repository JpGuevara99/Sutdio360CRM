import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import { formatEntityCode } from "@/lib/crm/project-codes";
import {
  quoteImageUpdateSchema,
  serializeQuoteImage,
} from "@/lib/crm/quote-images";
import { db } from "@/lib/db";

type Ctx = { params: Promise<{ quoteId: string; imageId: string }> };

async function loadImage(quoteId: string, imageId: string) {
  const image = await db.getQuoteImageById(imageId);
  if (!image || image.quoteId !== quoteId) return null;
  return image;
}

async function quoteLabel(quoteId: string, projectId: string): Promise<string> {
  const [quote, project] = await Promise.all([
    db.getQuoteById(quoteId),
    db.getProjectById(projectId),
  ]);
  const code = project ? formatEntityCode(project.publicCode) : "Proyecto";
  const name = quote?.quoteCode ? `#${quote.quoteCode}` : (quote?.title ?? "");
  return `${code} · cotización ${name}`;
}

/** Devuelve la imagen para mostrarla en el CRM. */
export async function GET(request: Request, context: Ctx) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { quoteId, imageId } = await context.params;
  const image = await loadImage(quoteId, imageId);
  if (!image) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(Buffer.from(image.dataBase64, "base64")), {
    headers: {
      "Content-Type": image.mimeType,
      "X-Content-Type-Options": "nosniff",
      // El contenido de una imagen no cambia: solo se agrega o se borra.
      "Cache-Control": "private, max-age=86400, immutable",
    },
  });
}

/** Cambia el texto bajo la imagen o la mueve una posición. */
export async function PATCH(request: Request, context: Ctx) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { quoteId, imageId } = await context.params;
  const image = await loadImage(quoteId, imageId);
  if (!image) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const parsed = quoteImageUpdateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }
  const { caption, move } = parsed.data;

  if (move) {
    const list = await db.listQuoteImages(quoteId);
    const index = list.findIndex((i) => i.id === imageId);
    const swapWith = move === "up" ? index - 1 : index + 1;
    if (index >= 0 && swapWith >= 0 && swapWith < list.length) {
      // Se renumera todo para que el orden quede limpio aunque haya empates.
      const reordered = [...list];
      [reordered[index], reordered[swapWith]] = [reordered[swapWith], reordered[index]];
      await Promise.all(
        reordered.map((img, order) =>
          img.order === order ? null : db.updateQuoteImage(img.id, { order }),
        ),
      );
    }
  }

  if (caption !== undefined && caption !== image.caption) {
    await db.updateQuoteImage(imageId, { caption });
    await recordAudit({
      action: "QUOTE_IMAGE_UPDATE",
      actorEmail: session.email,
      target: image.projectId,
      detail: `${await quoteLabel(quoteId, image.projectId)}: texto «${image.caption || "sin texto"}» → «${caption || "sin texto"}»`,
    });
  }
  const images = await db.listQuoteImages(quoteId);
  return NextResponse.json({ images: images.map(serializeQuoteImage) });
}

export async function DELETE(request: Request, context: Ctx) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { quoteId, imageId } = await context.params;
  const image = await loadImage(quoteId, imageId);
  if (!image) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await db.deleteQuoteImage(imageId);
  await recordAudit({
    action: "QUOTE_IMAGE_DELETE",
    actorEmail: session.email,
    target: image.projectId,
    detail: `${await quoteLabel(quoteId, image.projectId)}${image.caption ? `: ${image.caption}` : ""}`,
  });
  return NextResponse.json({ ok: true });
}
