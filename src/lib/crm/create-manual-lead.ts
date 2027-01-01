import { db } from "@/lib/db";
import type { VisitSource } from "@/lib/crm/types";
import { ensureProjectDriveFolder } from "@/lib/crm/drive-sync";
import { autoVisitTitle } from "@/lib/crm/project-codes";
import { queueClientMatchReviews } from "@/lib/crm/client-match";
import { createIndependentClient } from "@/lib/crm/upsert-client";

export type ManualLeadInput = {
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  scheduledAt: Date;
  durationMin?: number;
  source: VisitSource;
  notes?: string | null;
  title?: string | null;
};

export async function createManualLead(input: ManualLeadInput) {
  const client = await createIndependentClient({
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    phone: input.phone,
    address: input.address,
  });

  const publicCode = await db.nextPublicCode();

  const project = await db.createProject({
    publicCode,
    clientId: client.id,
    status: "RESERVADO",
    title:
      input.title ?? autoVisitTitle(client),
  });

  const bookedAt = new Date();
  await db.createVisit({
    projectId: project.id,
    scheduledAt: input.scheduledAt,
    bookedAt,
    durationMin: input.durationMin ?? 60,
    timezone: "America/Santiago",
    source: input.source,
    notes: input.notes ?? null,
  });

  try {
    await ensureProjectDriveFolder(project.id);
  } catch (error) {
    console.error("createManualLead: Drive folder failed", error);
  }

  const full = await db.getProjectById(project.id);
  if (!full) {
    throw new Error("No se pudo cargar el proyecto creado");
  }

  try {
    await queueClientMatchReviews({
      client,
      projectId: project.id,
    });
  } catch (error) {
    console.error("createManualLead: client match review failed", error);
  }

  return full;
}
