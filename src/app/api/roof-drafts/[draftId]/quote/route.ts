import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import {
  buildQuoteCode,
  formatQuoteCodeLabel,
  nextQuoteSequence,
} from "@/lib/crm/quote-codes";
import { roofDraftTitle, serializeRoofDraft } from "@/lib/crm/roof-drafts";
import { db } from "@/lib/db";

const schema = z.union([
  z.object({ mode: z.literal("new") }),
  z.object({ mode: z.literal("existing"), quoteId: z.string().min(1) }),
]);

/**
 * Crea una cotización con los materiales del borrador, o los agrega a una
 * cotización existente del mismo proyecto. Deja el borrador vinculado.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ draftId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { draftId } = await context.params;
  const draft = await db.getRoofDraftById(draftId);
  if (!draft) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!draft.projectId) {
    return NextResponse.json(
      { error: "Primero vincula el borrador a un proyecto" },
      { status: 400 },
    );
  }
  if (!draft.snapshot || draft.snapshot.rows.length === 0) {
    return NextResponse.json(
      { error: "El borrador no tiene un resumen de compra. Revisa las medidas y guárdalo de nuevo." },
      { status: 400 },
    );
  }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }
  const project = await db.getProjectById(draft.projectId);
  if (!project) {
    return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
  }

  let quoteId: string;
  let created = false;
  if (parsed.data.mode === "existing") {
    const quote = await db.getQuoteById(parsed.data.quoteId);
    if (!quote || quote.projectId !== project.id) {
      return NextResponse.json(
        { error: "La cotización no es de este proyecto" },
        { status: 400 },
      );
    }
    quoteId = quote.id;
  } else {
    const existing = await db.listQuotesByProject(project.id);
    const sequence = nextQuoteSequence(
      existing.map((q) => q.quoteCode),
      project.publicCode,
    );
    const quoteCode = buildQuoteCode(project.publicCode, sequence);
    const quote = await db.createQuote({
      projectId: project.id,
      title: formatQuoteCodeLabel(quoteCode),
      quoteCode,
    });
    quoteId = quote.id;
    created = true;
  }

  const [materials, categories, current] = await Promise.all([
    db.listMaterials(),
    db.listMaterialCategories(),
    db.getQuoteById(quoteId),
  ]);
  const byId = new Map(materials.map((m) => [m.id, m]));
  const catById = new Map(categories.map((c) => [c.id, c]));
  const inQuote = new Map((current?.lines ?? []).map((l) => [l.materialId, l]));
  const added = new Set<string>();
  const payload = [];
  const missing: string[] = [];
  /** Materiales que ya estaban: se suma la cantidad del borrador. */
  const merged: string[] = [];
  for (const row of draft.snapshot.rows) {
    const material = row.materialId ? byId.get(row.materialId) : undefined;
    if (!material) {
      missing.push(row.description);
      continue;
    }
    const existingLine = inQuote.get(material.id);
    if (existingLine) {
      await db.updateQuoteLine(existingLine.id, {
        quantity: existingLine.quantity + row.quantity,
      });
      existingLine.quantity += row.quantity;
      merged.push(material.name);
      continue;
    }
    if (added.has(material.id)) continue;
    added.add(material.id);
    const category = material.categoryId ? catById.get(material.categoryId) : null;
    payload.push({
      materialId: material.id,
      name: material.name,
      categoryId: material.categoryId,
      categoryName: category?.name ?? "Sin categoría",
      unit: material.unit,
      unitCost: row.unitPrice,
      quantity: row.quantity,
    });
  }
  if (payload.length > 0) {
    await db.addQuoteLines({ quoteId, materials: payload });
  }
  const showInQuote = created ? true : draft.quoteId === quoteId ? draft.showInQuote : true;
  const updated = await db.updateRoofDraft(draft.id, {
    quoteId,
    showInQuote,
    // Si el anexo vuelve a mostrarse sin ninguna parte visible, se muestran ambas.
    ...(showInQuote && !draft.showSchemeInQuote && !draft.showMaterialsInQuote
      ? { showSchemeInQuote: true, showMaterialsInQuote: true }
      : {}),
  });
  const quote = await db.getQuoteById(quoteId);
  await recordAudit({
    action: "ROOF_DRAFT_QUOTE",
    actorEmail: session.email,
    target: project.id,
    detail: `${roofDraftTitle(draft)} → ${created ? "nueva cotización" : "cotización"} ${quote?.quoteCode ? `#${quote.quoteCode}` : quote?.title ?? ""} (${payload.length} nuevos${merged.length ? `, ${merged.length} sumados` : ""})`,
  });
  return NextResponse.json({
    draft: serializeRoofDraft(updated),
    quoteId,
    projectId: project.id,
    added: payload.length,
    missing,
    merged,
  });
}
