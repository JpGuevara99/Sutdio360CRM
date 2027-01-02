import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/api-session";
import { recordAudit } from "@/lib/crm/audit";
import { formatRut, isValidRut } from "@/lib/crm/rut";
import { encryptSecret } from "@/lib/crm/secret-box";
import { siiStatus } from "@/lib/crm/sii-status";
import type { SiiConnection } from "@/lib/crm/types";
import { db } from "@/lib/db";

const rut = z.string().trim().max(20).refine(isValidRut, "RUT inválido");
const bodySchema = z.object({
  companyRut: rut,
  userRut: rut,
  /** Vacíos: se mantienen los guardados */
  password: z.string().max(100).default(""),
  apiKey: z.string().trim().max(200).default(""),
  monthlyLimit: z.union([z.literal(10), z.literal(100), z.literal(1000)]),
});

/** Los secretos no salen del servidor: solo se informa que existen. */
function adminView(connection: SiiConnection | null) {
  return {
    canEdit: true,
    status: siiStatus(connection),
    companyRut: connection?.companyRut ?? "",
    userRut: connection?.userRut ?? "",
  };
}

export async function GET(request: Request) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;
  const connection = await db.getSiiConnection();
  return NextResponse.json(
    auth.session.role === "ADMIN"
      ? adminView(connection)
      : { canEdit: false, status: siiStatus(connection) },
  );
}

export async function PUT(request: Request) {
  const auth = await requireApiSession(request, { admin: true });
  if (!auth.ok) return auth.response;
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    const field = body.error.issues[0]?.path[0];
    return NextResponse.json(
      {
        error:
          field === "companyRut"
            ? "Revisa el RUT de la empresa"
            : field === "userRut"
              ? "Revisa el RUT del usuario"
              : "Datos inválidos",
      },
      { status: 400 },
    );
  }
  const { password, apiKey } = body.data;
  // Va en un encabezado HTTP: solo caracteres visibles.
  if (apiKey && !/^[\x21-\x7e]+$/.test(apiKey)) {
    return NextResponse.json({ error: "Revisa la API key" }, { status: 400 });
  }
  const existing = await db.getSiiConnection();
  if (!existing && (!password || !apiKey)) {
    return NextResponse.json(
      { error: "Ingresa la clave y la API key" },
      { status: 400 },
    );
  }

  let secrets: Pick<SiiConnection, "passwordEnc" | "apiKeyEnc">;
  try {
    secrets = {
      passwordEnc: password
        ? encryptSecret(password, "sii.password")
        : existing!.passwordEnc,
      apiKeyEnc: apiKey
        ? encryptSecret(apiKey, "sii.apiKey")
        : existing!.apiKeyEnc,
    };
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 },
    );
  }

  const connection: SiiConnection = {
    companyRut: formatRut(body.data.companyRut),
    userRut: formatRut(body.data.userRut),
    ...secrets,
    monthlyLimit: body.data.monthlyLimit,
    queryMonth: existing?.queryMonth ?? "",
    queryCount: existing?.queryCount ?? 0,
    lastAttemptAt: null,
    lastSuccessAt: existing?.lastSuccessAt ?? null,
    lastError: null,
    blocked: false,
    updatedBy: auth.session.email,
    updatedAt: new Date(),
  };
  await db.setSiiConnection(connection);
  await recordAudit({
    action: "SETTINGS_UPDATE",
    actorEmail: auth.session.email,
    target: "sii",
    detail: existing
      ? "Conexión con el SII actualizada"
      : "Conexión con el SII creada",
  });
  return NextResponse.json(adminView(connection));
}

export async function DELETE(request: Request) {
  const auth = await requireApiSession(request, { admin: true });
  if (!auth.ok) return auth.response;
  await db.deleteSiiConnection();
  await recordAudit({
    action: "SETTINGS_UPDATE",
    actorEmail: auth.session.email,
    target: "sii",
    detail: "Conexión con el SII eliminada, con su clave",
  });
  return NextResponse.json(adminView(null));
}
