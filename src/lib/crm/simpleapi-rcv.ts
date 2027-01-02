import { z } from "zod";
import type { PurchaseInput } from "@/lib/crm/purchases";
import { cleanRut } from "@/lib/crm/rut";
import { buildSiiPurchase } from "@/lib/crm/sii-purchases-csv";
import { readEnv } from "@/lib/env";

/**
 * Registro de Compras del SII a través de SimpleAPI, con RUT y clave.
 * Documentación: https://documentacion.simpleapi.cl (Registro Compras y Ventas).
 * Es el único archivo que conoce al proveedor: para cambiarlo, se reemplaza.
 */

const amount = z.number().nullish();
const responseSchema = z.object({
  compras: z.object({
    detalleCompras: z
      .array(
        z.object({
          tipoDTE: z.number(),
          rutProveedor: z.string(),
          razonSocial: z.string().nullish(),
          folio: z.number(),
          fechaEmision: z.string(),
          montoExento: amount,
          montoNeto: amount,
          montoIvaRecuperable: amount,
          montoIvaNoRecuperable: amount,
          ivaUsoComun: amount,
          montoTotal: z.number(),
          estado: z.string().nullish(),
        }),
      )
      .nullish(),
  }),
});

export type RcvResult =
  | { ok: true; purchases: PurchaseInput[]; errors: string[] }
  /** `block`: no reintentar solo, el SII bloquea la clave tras varios fallos */
  | { ok: false; error: string; block: boolean };

const apiRut = (rut: string) => {
  const clean = cleanRut(rut);
  return `${clean.slice(0, -1)}-${clean.slice(-1)}`;
};

/** Mensaje del proveedor, sin nada que pueda repetir las credenciales. */
function providerMessage(body: string, secrets: string[]): string {
  let text = "";
  try {
    const json = JSON.parse(body) as Record<string, unknown>;
    const raw = json.Mensaje ?? json.mensaje ?? json.error;
    if (typeof raw === "string") text = raw;
  } catch {
    // Sin JSON no hay mensaje útil
  }
  for (const secret of secrets) text = text.replaceAll(secret, "•••");
  return text.slice(0, 200);
}

export async function fetchSiiPurchases(input: {
  companyRut: string;
  userRut: string;
  password: string;
  apiKey: string;
  /** AAAA-MM */
  month: string;
}): Promise<RcvResult> {
  const base = readEnv("SIMPLEAPI_BASE_URL") ?? "https://servicios.simpleapi.cl";
  const [year, month] = input.month.split("-");
  const form = new FormData();
  form.set(
    "input",
    JSON.stringify({
      RutEmpresa: apiRut(input.companyRut),
      RutUsuario: apiRut(input.userRut),
      PasswordSII: input.password,
      Ambiente: 1,
    }),
  );

  let status: number;
  let body: string;
  try {
    const res = await fetch(
      `${base}/api/rcv-clavesii/compras/${month}/${year}`,
      {
        method: "POST",
        headers: { Authorization: input.apiKey },
        body: form,
        // No reenviar las credenciales a otra dirección
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(50_000),
      },
    );
    status = res.status;
    body = await res.text();
  } catch {
    return {
      ok: false,
      block: false,
      error: "SimpleAPI no respondió. Intenta más tarde.",
    };
  }

  if (status !== 200) {
    const message = providerMessage(body, [input.password, input.apiKey]);
    if (/l[ií]mite/i.test(message) || status === 429) {
      return {
        ok: false,
        block: false,
        error: "SimpleAPI avisó que se alcanzó el límite de consultas.",
      };
    }
    if (status === 401 || status === 403) {
      return {
        ok: false,
        block: true,
        error: `SimpleAPI rechazó la API key${message ? `: ${message}` : ""}`,
      };
    }
    if (status >= 500 || /intermitencia/i.test(message)) {
      return {
        ok: false,
        block: false,
        error: "El SII está con intermitencias. Intenta más tarde.",
      };
    }
    return {
      ok: false,
      block: true,
      error: `No se pudo entrar al SII${message ? `: ${message}` : ". Revisa el RUT y la clave."}`,
    };
  }

  let json: unknown = null;
  try {
    json = JSON.parse(body);
  } catch {
    // Lo informa la validación de abajo
  }
  const parsed = responseSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      block: false,
      error: "SimpleAPI respondió con un formato que no reconozco.",
    };
  }

  const byId = new Map<string, PurchaseInput>();
  const errors: string[] = [];
  for (const row of parsed.data.compras.detalleCompras ?? []) {
    // Los reclamados fueron rechazados por la empresa: no son compras.
    if (/reclamad/i.test(row.estado ?? "")) continue;
    const built = buildSiiPurchase({
      docType: String(row.tipoDTE),
      rut: row.rutProveedor,
      name: row.razonSocial?.trim() ?? "",
      folio: String(row.folio),
      date: row.fechaEmision,
      exempt: String(row.montoExento ?? 0),
      net: String(row.montoNeto ?? 0),
      vat: [
        row.montoIvaRecuperable,
        row.montoIvaNoRecuperable,
        row.ivaUsoComun,
      ].map((value) => String(value ?? 0)),
      total: String(row.montoTotal),
    });
    if ("error" in built) errors.push(`Folio ${row.folio}: ${built.error}`);
    else byId.set(built.purchase.id, built.purchase);
  }
  return { ok: true, purchases: [...byId.values()], errors };
}
