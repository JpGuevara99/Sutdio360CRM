import { NextResponse } from "next/server";
import { isValidCronSecret } from "@/lib/auth/cron-secret";
import { SII_AUTO_ACTOR, syncSiiPurchases } from "@/lib/crm/sii-sync";

export const maxDuration = 60;

/** La llama Vercel una vez al día (vercel.json). Solo consulta si corresponde. */
export async function GET(request: Request) {
  const header = request.headers.get("authorization");
  if (!isValidCronSecret(header?.replace(/^Bearer /, "") ?? null)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await syncSiiPurchases({ actorEmail: SII_AUTO_ACTOR });
  return NextResponse.json({
    ok: result.ok,
    created: result.ok && !result.skipped ? result.purchases.length : 0,
  });
}
