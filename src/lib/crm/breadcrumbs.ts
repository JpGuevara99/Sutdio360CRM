import type { TopBarCrumb } from "@/components/crm/TopBar";
import { clientFullName } from "@/lib/crm/labels";
import {
  formatEntityCode,
  projectDisplayName,
  shortEntityCode,
} from "@/lib/crm/project-codes";

type CrumbClient = Parameters<typeof clientFullName>[0] & {
  id: string;
  leadCode: string;
  address?: string | null;
};

type CrumbProject = {
  id: string;
  publicCode: string;
  title?: string | null;
};

/**
 * Migas de un proyecto y sus subpáginas, con nombres reales:
 * Clientes › Constructora Pérez › Techo terraza.
 * El código (C08 / P12) queda en el texto al pasar el mouse.
 * Sin `project`, termina en el cliente (para la ficha del proyecto, cuyo
 * título ya es el nombre del proyecto).
 */
export function projectCrumbs(
  client: CrumbClient,
  project?: CrumbProject,
): TopBarCrumb[] {
  const clientName = clientFullName(client) || shortEntityCode(client.leadCode);
  const crumbs: TopBarCrumb[] = [
    { label: "Clientes", href: "/clientes" },
    {
      label: clientName,
      href: `/clientes/${client.id}`,
      title: `Ficha del cliente · ${formatEntityCode(client.leadCode)}`,
    },
  ];
  if (project) {
    crumbs.push({
      label: projectDisplayName({
        title: project.title,
        address: client.address,
      }),
      href: `/proyectos/${project.id}`,
      title: `Ficha del proyecto · ${formatEntityCode(project.publicCode)}`,
    });
  }
  return crumbs;
}
