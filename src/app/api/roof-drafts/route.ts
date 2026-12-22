import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import {
  roofDraftCreateSchema,
  roofDraftTitle,
  serializeRoofDraft,
} from "@/lib/crm/roof-drafts";
import { db } from "@/lib/db";

export async function GET(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const projectId = new URL(request.url).searchParams.get("projectId");
  const drafts = await db.listRoofDrafts();
  return NextResponse.json({
    drafts: drafts
      .filter((d) => !projectId || d.projectId === projectId)
      .map(serializeRoofDraft),
  });
}

export async function POST(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = roofDraftCreateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      { status: 400 },
    );
  }
  const { projectId } = parsed.data;
  if (projectId && !(await db.getProjectById(projectId))) {
    return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
  }
  const draft = await db.createRoofDraft({
    ...parsed.data,
    quoteId: null,
    showInQuote: false,
    showCostsInQuote: false,
    showSchemeInQuote: true,
    showMaterialsInQuote: true,
  });
  await recordAudit({
    action: "ROOF_DRAFT_CREATE",
    actorEmail: session.email,
    target: projectId ?? draft.id,
    detail: `${roofDraftTitle(draft)}${draft.snapshot ? ` · ${draft.snapshot.headline}` : ""}`,
  });
  return NextResponse.json({ draft: serializeRoofDraft(draft) }, { status: 201 });
}
