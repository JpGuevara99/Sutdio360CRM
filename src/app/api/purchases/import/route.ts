import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import { linkExistingExpenses } from "@/lib/crm/purchase-assign";
import { serializePurchase } from "@/lib/crm/purchases";
import { parseSiiPurchases } from "@/lib/crm/sii-purchases-csv";
import { db } from "@/lib/db";

const bodySchema = z.object({
  csv: z.string().min(1).max(2_000_000),
  fileName: z.string().max(200).default(""),
});

/** Importa el detalle del Registro de Compras del SII. Repetirlo no duplica. */
export async function POST(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json(
      { error: "El archivo está vacío o pesa más de 2 MB" },
      { status: 400 },
    );
  }
  const parsed = parseSiiPurchases(body.data.csv, body.data.fileName);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const created = await db.createPurchases(parsed.purchases);
  const linked = await linkExistingExpenses(created, session.email);
  const linkedById = new Map(linked.map((p) => [p.id, p]));
  if (created.length > 0) {
    await recordAudit({
      action: "PURCHASE_IMPORT",
      actorEmail: session.email,
      target: null,
      detail: `${created.length} compras nuevas${body.data.fileName ? ` desde ${body.data.fileName}` : ""}`,
    });
  }
  return NextResponse.json({
    purchases: created.map((p) => serializePurchase(linkedById.get(p.id) ?? p)),
    alreadyThere: parsed.purchases.length - created.length,
    linked: linked.length,
    errors: parsed.errors,
  });
}
