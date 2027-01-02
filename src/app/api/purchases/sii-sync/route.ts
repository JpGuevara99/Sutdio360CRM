import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/api-session";
import { siiMonth, siiStatus } from "@/lib/crm/sii-status";
import { SII_AUTO_ACTOR, syncSiiPurchases } from "@/lib/crm/sii-sync";
import { db } from "@/lib/db";

// El SII puede tardar cerca de un minuto en responder.
export const maxDuration = 60;

/** Sin `month`: actualización automática, el servidor decide si corresponde. */
const bodySchema = z.object({
  month: z
    .string()
    .regex(/^20\d{2}-(0[1-9]|1[0-2])$/)
    .optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (
    !body.success ||
    (body.data.month && body.data.month > siiMonth(new Date()))
  ) {
    return NextResponse.json({ error: "Mes inválido" }, { status: 400 });
  }

  const result = await syncSiiPurchases({
    month: body.data.month,
    actorEmail: body.data.month ? auth.session.email : SII_AUTO_ACTOR,
  });
  const status = siiStatus(await db.getSiiConnection());
  return NextResponse.json(
    { ...result, status },
    { status: result.ok ? 200 : 409 },
  );
}
