import { db } from "@/lib/db";
import { recordAudit } from "@/lib/crm/audit";
import { syncProjectDriveFolderName } from "@/lib/crm/drive-sync";

export const PROJECT_NAME_MAX = 200;

/**
 * Cambia el nombre del proyecto y lo deja en su historial de cambios. También
 * actualiza la carpeta en Drive; si Drive falla, el cambio en el CRM se conserva
 * y `driveError` lo avisa. Guardar otra vez el mismo nombre reintenta la carpeta.
 */
export async function renameProject(input: {
  projectId: string;
  title: string;
  actorEmail: string;
}): Promise<{ id: string; title: string; driveError: boolean }> {
  const project = await db.getProjectById(input.projectId);
  if (!project || project.deletedAt) throw new Error("Proyecto no encontrado");

  const title = input.title.trim().replace(/\s+/g, " ");
  if (!title) throw new Error("Escribe un nombre para el proyecto");
  const previous = project.title?.trim() || null;
  if (previous !== title) {
    await db.updateProject(project.id, { title });
    await recordAudit({
      action: "PROJECT_RENAME",
      actorEmail: input.actorEmail,
      target: project.id,
      detail: `${project.publicCode}: ${previous ? `“${previous}”` : "sin nombre"} → “${title}”`,
    });
  }

  let driveError = false;
  try {
    await syncProjectDriveFolderName({ ...project, title });
  } catch (error) {
    driveError = true;
    console.error("renameProject: Drive folder rename failed", error);
  }

  return { id: project.id, title, driveError };
}
