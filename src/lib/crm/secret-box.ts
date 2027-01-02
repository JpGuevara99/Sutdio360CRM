import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "crypto";
import { normalizePemPrivateKey, readEnv } from "@/lib/env";

/**
 * Cifra secretos que se guardan en la base de datos (AES-256-GCM). La llave no
 * está en la base: sale de CRM_SECRETS_KEY o, si no existe, de la llave de
 * Firebase del servidor. Una copia de la base sola no permite leerlos.
 */
function encryptionKey(): Buffer {
  const material =
    readEnv("CRM_SECRETS_KEY") ??
    normalizePemPrivateKey(process.env.FIREBASE_PRIVATE_KEY);
  if (!material) {
    throw new Error("Falta CRM_SECRETS_KEY para cifrar los datos del SII");
  }
  return Buffer.from(
    hkdfSync("sha256", material, "studio360-crm", "secretos-v1", 32),
  );
}

/** `label` ata el valor a su uso: no se puede mover de un campo a otro. */
export function encryptSecret(value: string, label: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(label));
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), data]
    .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
    .join(".");
}

/** null si no se puede descifrar, por ejemplo porque cambió la llave. */
export function decryptSecret(value: string, label: string): string | null {
  try {
    const [version, iv, tag, data] = value.split(".");
    if (version !== "v1") return null;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      Buffer.from(iv, "base64url"),
      { authTagLength: 16 },
    );
    decipher.setAAD(Buffer.from(label));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(data, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
