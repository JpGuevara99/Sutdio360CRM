import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import { listRoofSlots } from "@/lib/crm/roof-optimizer";
import { db } from "@/lib/db";

const schema = z.object({
  slots: z.record(z.string(), z.string()),
});

/** Guarda qué material de la lista usa el optimizador para cada pieza. */
export async function PUT(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }
  const valid = new Set(listRoofSlots().map((s) => s.key));
  const slots: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed.data.slots)) {
    if (valid.has(key) && value) slots[key] = value;
  }
  const settings = await db.updateRoofOptimizerSettings(slots);
  await recordAudit({
    action: "SETTINGS_UPDATE",
    actorEmail: session.email,
    detail: "Materiales del Smart Optimizer",
  });
  return NextResponse.json({ slots: settings.slots });
}
