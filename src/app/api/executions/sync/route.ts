import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/api-session";
import { syncExecutionsWithGoogle } from "@/lib/crm/work-execution-sync";
import { dayToNoonUtc, serializeExecution } from "@/lib/crm/work-executions";
import { db } from "@/lib/db";
import { formatGoogleAuthError, isGoogleConfigured } from "@/lib/google/auth";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const schema = z
  .object({ from: day, to: day })
  .refine(({ from, to }) => {
    const span = dayToNoonUtc(to).getTime() - dayToNoonUtc(from).getTime();
    return span >= 0 && span <= 62 * 86_400_000;
  });

/** Sincroniza con Google los días visibles del calendario. */
export async function POST(request: Request) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Rango inválido" }, { status: 400 });
  }
  if (!isGoogleConfigured()) {
    return NextResponse.json({ configured: false, external: [] });
  }
  try {
    const { external } = await syncExecutionsWithGoogle(
      parsed.data.from,
      parsed.data.to,
    );
    const executions = await db.listWorkExecutions();
    return NextResponse.json({
      configured: true,
      external,
      executions: executions.map(serializeExecution),
    });
  } catch (error) {
    console.error("POST /api/executions/sync failed", error);
    return NextResponse.json(
      { error: formatGoogleAuthError(error) },
      { status: 502 },
    );
  }
}
