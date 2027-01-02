/** Corre una vez al arrancar cada instancia del servidor. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Solo producción: las vistas previas pueden compartir la base de datos.
  if (process.env.VERCEL_ENV !== "production") return;

  try {
    const { isFirebaseAdminConfigured } = await import("@/lib/firebase/admin");
    if (!isFirebaseAdminConfigured()) return;
    const { migratePaymentConcept } = await import(
      "@/lib/db/migrate-payment-concept"
    );
    const updated = await migratePaymentConcept();
    if (updated !== null) {
      console.log(`[migración] pagos "Pie inicial" → "Anticipo": ${updated}`);
    }
  } catch (error) {
    // Nunca impide el arranque; se reintenta en el siguiente.
    console.error("[migración] conceptos de pago falló", error);
  }
}
