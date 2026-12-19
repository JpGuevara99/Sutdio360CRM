import type { TopBarCrumb } from "@/components/crm/TopBar";
import { clientFullName } from "@/lib/crm/labels";
import { formatEntityCode } from "@/lib/crm/project-codes";

type CrumbClient = Parameters<typeof clientFullName>[0] & {
  id: string;
  leadCode: Parameters<typeof formatEntityCode>[0];
};

/**
 * Migas de un proyecto y sus subpáginas: Clientes › C-0012 › P-0034.
 * Sin `project`, termina en el cliente (para la ficha del proyecto, cuyo
 * título ya es el código P-xxxx).
 */
export function projectCrumbs(
  client: CrumbClient,
  project?: { id: string; publicCode: Parameters<typeof formatEntityCode>[0] },
): TopBarCrumb[] {
  const crumbs: TopBarCrumb[] = [
    { label: "Clientes", href: "/clientes" },
    {
      label: formatEntityCode(client.leadCode),
      href: `/clientes/${client.id}`,
      title: `Ficha del cliente · ${clientFullName(client)}`,
    },
  ];
  if (project) {
    crumbs.push({
      label: formatEntityCode(project.publicCode),
      href: `/proyectos/${project.id}`,
      title: "Ficha del proyecto",
    });
  }
  return crumbs;
}
