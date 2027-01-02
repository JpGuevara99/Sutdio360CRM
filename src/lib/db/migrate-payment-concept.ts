import { describePaymentChanges } from "@/lib/crm/project-payments";
import { createId } from "@/lib/db/serialize";
import { mapProjectPayment } from "@/lib/db/firestore-repo";
import { getAdminDb } from "@/lib/firebase/admin";

const LEGACY_CONCEPT = /^pie inicial$/i;
const NEW_CONCEPT = "Anticipo";

/**
 * Cambio único: los pagos guardados como "Pie inicial" pasan a "Anticipo" y
 * cada cambio queda en el historial de su proyecto. Todo va en una transacción
 * con una marca en `meta`, así que corre una sola vez aunque arranquen varias
 * instancias juntas. Devuelve cuántos pagos cambió, o null si ya se había hecho.
 */
export async function migratePaymentConcept(): Promise<number | null> {
  const db = getAdminDb();
  const doneRef = db.collection("meta").doc("migrationPaymentConceptAnticipo");

  // Lectura suelta: en los arranques siguientes cuesta un solo documento.
  if ((await doneRef.get()).exists) return null;

  return db.runTransaction(async (tx) => {
    if ((await tx.get(doneRef)).exists) return null;

    const payments = (await tx.get(db.collection("projectPayments"))).docs
      .map((doc) => ({ ref: doc.ref, payment: mapProjectPayment(doc.id, doc.data()) }))
      .filter(({ payment }) => LEGACY_CONCEPT.test(payment.description.trim()));

    const projectIds = [...new Set(payments.map((p) => p.payment.projectId))];
    const codes = new Map<string, string>();
    if (projectIds.length > 0) {
      const projects = await tx.getAll(
        ...projectIds.map((id) => db.collection("projects").doc(id)),
      );
      for (const project of projects) {
        codes.set(project.id, String(project.data()?.publicCode ?? "Proyecto"));
      }
    }

    const now = new Date();
    for (const { ref, payment } of payments) {
      tx.update(ref, { description: NEW_CONCEPT, updatedAt: now });
      const changes = describePaymentChanges(payment, {
        ...payment,
        description: NEW_CONCEPT,
      });
      tx.set(db.collection("auditLogs").doc(createId("audit")), {
        action: "PROJECT_PAYMENT_UPDATE",
        actorEmail: "sistema",
        target: payment.projectId,
        detail: `${codes.get(payment.projectId) ?? "Proyecto"}: ${changes}`,
        createdAt: now,
      });
    }
    tx.set(doneRef, { updated: payments.length, doneAt: now });
    return payments.length;
  });
}
