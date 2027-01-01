import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/api-session";
import { parseHiddenBlocks } from "@/lib/crm/dashboard-blocks";
import { db } from "@/lib/db";

const bodySchema = z.object({ hidden: z.array(z.string()).max(50) });

/** Guarda qué bloques del dashboard oculta la persona que tiene la sesión. */
export async function PUT(request: Request) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }
  const hidden = parseHiddenBlocks(parsed.data.hidden);
  await db.setDashboardHidden(auth.session.uid, hidden);
  return NextResponse.json({ hidden });
}
