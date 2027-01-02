import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionFromRequest } from "@/lib/auth/session";
import { importPurchases } from "@/lib/crm/purchase-import";
import { parseSiiPurchases } from "@/lib/crm/sii-purchases-csv";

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

  return NextResponse.json(
    await importPurchases(parsed.purchases, {
      actorEmail: session.email,
      origin: body.data.fileName,
      errors: parsed.errors,
    }),
  );
}
