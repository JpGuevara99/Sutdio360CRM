import { clientFullName } from "@/lib/crm/labels";
import { shortEntityCode } from "@/lib/crm/project-codes";
import type { ProjectWithRelations } from "@/lib/crm/types";

/** Proyectos para `ProjectPicker`, del más reciente al más antiguo. */
export function projectPickerOptions(projects: ProjectWithRelations[]) {
  return projects
    .filter((p) => !p.deletedAt)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((p) => ({
      id: p.id,
      label: `${[clientFullName(p.client), p.title?.trim()]
        .filter(Boolean)
        .join(" · ")} (${shortEntityCode(p.publicCode)})`,
      clientName: clientFullName(p.client),
      title: p.title?.trim() ?? "",
      publicCode: p.publicCode,
      status: p.status,
      address: p.client.address ?? "",
      createdAt: p.createdAt.toISOString(),
    }));
}
