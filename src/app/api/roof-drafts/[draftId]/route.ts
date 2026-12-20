import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import { formatEntityCode } from "@/lib/crm/project-codes";
import {
  roofDraftTitle,
  roofDraftUpdateSchema,
  serializeRoofDraft,
} from "@/lib/crm/roof-drafts";
import { db } from "@/lib/db";

type Ctx = { params: Promise<{ draftId: string }> };

export async function GET(request: Request, context: Ctx) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { draftId } = await context.params;
  const draft = await db.getRoofDraftById(draftId);
  if (!draft) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ draft: serializeRoofDraft(draft) });
}

export async function PATCH(request: Request, context: Ctx) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { draftId } = await context.params;
  const existing = await db.getRoofDraftById(draftId);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const parsed = roofDraftUpdateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      { status: 400 },
    );
  }
  const data = parsed.data;
  // El anexo se muestra si tiene al menos una parte visible (esquema o materiales).
  if (data.showSchemeInQuote !== undefined || data.showMaterialsInQuote !== undefined) {
    const scheme = data.showSchemeInQuote ?? existing.showSchemeInQuote;
    const materials = data.showMaterialsInQuote ?? existing.showMaterialsInQuote;
    data.showInQuote = scheme || materials;
  }
  const projectChanged =
    data.projectId !== undefined && data.projectId !== existing.projectId;
  let projectLabel = "";
  if (projectChanged && data.projectId) {
    const project = await db.getProjectById(data.projectId);
    if (!project) {
      return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
    }
    projectLabel = formatEntityCode(project.publicCode);
  }
  // Al cambiar de proyecto, la cotización vinculada deja de corresponder.
  const draft = await db.updateRoofDraft(draftId, {
    ...data,
    ...(projectChanged ? { quoteId: null, showInQuote: false } : {}),
  });
  const title = roofDraftTitle(draft);
  if (projectChanged) {
    if (existing.projectId) {
      await recordAudit({
        action: "ROOF_DRAFT_LINK",
        actorEmail: session.email,
        target: existing.projectId,
        detail: `${title}: desvinculado de este proyecto`,
      });
    }
    if (draft.projectId) {
      await recordAudit({
        action: "ROOF_DRAFT_LINK",
        actorEmail: session.email,
        target: draft.projectId,
        detail: `${title}: vinculado a ${projectLabel}`,
      });
    }
  }
  if (data.input !== undefined || data.title !== undefined) {
    await recordAudit({
      action: "ROOF_DRAFT_UPDATE",
      actorEmail: session.email,
      target: draft.projectId ?? draft.id,
      detail: `${title}${draft.snapshot ? ` · ${draft.snapshot.headline}` : ""}`,
    });
  }
  const visibility: string[] = [];
  const wasVisible = (part: "showSchemeInQuote" | "showMaterialsInQuote") =>
    existing.showInQuote && existing[part];
  const isVisible = (part: "showSchemeInQuote" | "showMaterialsInQuote") =>
    draft.showInQuote && draft[part];
  if (wasVisible("showSchemeInQuote") !== isVisible("showSchemeInQuote")) {
    visibility.push(isVisible("showSchemeInQuote") ? "esquema visible" : "esquema oculto");
  }
  if (wasVisible("showMaterialsInQuote") !== isVisible("showMaterialsInQuote")) {
    visibility.push(isVisible("showMaterialsInQuote") ? "materiales visibles" : "materiales ocultos");
  }
  if (draft.showCostsInQuote !== existing.showCostsInQuote) {
    visibility.push(draft.showCostsInQuote ? "con proveedores y costos" : "sin proveedores ni costos");
  }
  if (visibility.length > 0) {
    await recordAudit({
      action: "ROOF_DRAFT_UPDATE",
      actorEmail: session.email,
      target: draft.projectId ?? draft.id,
      detail: `${title} en la cotización: ${visibility.join(", ")}`,
    });
  }
  return NextResponse.json({ draft: serializeRoofDraft(draft) });
}

export async function DELETE(request: Request, context: Ctx) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { draftId } = await context.params;
  const existing = await db.getRoofDraftById(draftId);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await db.deleteRoofDraft(draftId);
  await recordAudit({
    action: "ROOF_DRAFT_DELETE",
    actorEmail: session.email,
    target: existing.projectId ?? existing.id,
    detail: roofDraftTitle(existing),
  });
  return NextResponse.json({ ok: true });
}
