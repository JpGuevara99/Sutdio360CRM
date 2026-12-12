import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/api-session";
import { updateClosedAmount } from "@/lib/crm/update-closed-amount";

const bodySchema = z.object({
  amount: z.number().finite().min(0),
  reason: z.string().trim().min(3).max(500),
});

/** Corrige el monto de cierre de un proyecto y lo deja en el historial. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Indica un monto válido y el motivo del cambio" },
      { status: 400 },
    );
  }

  try {
    const project = await updateClosedAmount({
      projectId: id,
      amount: parsed.data.amount,
      reason: parsed.data.reason,
      actorEmail: auth.session.email,
    });
    return NextResponse.json({
      project: { id: project.id, closedAmount: project.closedAmount },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo actualizar el monto";
    const status = message.includes("no encontrado") ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
