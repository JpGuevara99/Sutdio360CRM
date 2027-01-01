import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/api-session";
import { PROJECT_NAME_MAX, renameProject } from "@/lib/crm/rename-project";

const bodySchema = z.object({
  title: z.string().trim().min(1).max(PROJECT_NAME_MAX),
});

/** Cambia el nombre del proyecto y lo deja en el historial. */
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
      { error: `Escribe un nombre de hasta ${PROJECT_NAME_MAX} caracteres` },
      { status: 400 },
    );
  }

  try {
    const project = await renameProject({
      projectId: id,
      title: parsed.data.title,
      actorEmail: auth.session.email,
    });
    revalidatePath("/proyectos");
    revalidatePath(`/proyectos/${id}`);
    return NextResponse.json({ project });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo cambiar el nombre";
    const status = message.includes("no encontrado") ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
