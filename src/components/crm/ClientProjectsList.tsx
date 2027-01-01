"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { EntityCode } from "@/components/crm/EntityCode";
import { PencilIcon } from "@/components/crm/LineIcons";
import { ProjectDrawer } from "@/components/crm/ProjectDrawer";
import { StatusBadge } from "@/components/crm/StatusBadge";
import { projectDisplayName } from "@/lib/crm/project-codes";
import type {
  FollowUpSettings,
  PipelineStage,
  ProjectStatus,
} from "@/lib/crm/types";

/**
 * Proyectos en la ficha del cliente. La fila abre la ficha del proyecto y el
 * lápiz lo edita aquí mismo, en el panel lateral del tablero.
 */
export function ClientProjectsList({
  projects,
  address,
  stages: initialStages,
  followUpSettings: initialFollowUpSettings,
}: {
  projects: Array<{
    id: string;
    publicCode: string;
    title: string | null;
    status: ProjectStatus;
  }>;
  address: string | null;
  stages: Array<Pick<PipelineStage, "id" | "name" | "order">>;
  followUpSettings: FollowUpSettings;
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Referencias fijas: refrescar la página no debe recargar el panel abierto.
  const [stages] = useState(initialStages);
  const [followUpSettings] = useState(initialFollowUpSettings);
  const close = useCallback(() => setSelectedId(null), []);

  return (
    <>
      <ul className="divide-y divide-border">
        {projects.map((project) => {
          const name = projectDisplayName({ title: project.title, address });
          return (
            <li
              key={project.id}
              className="flex items-center gap-1 pr-3 hover:bg-surface-muted"
            >
              <Link
                href={`/proyectos/${project.id}`}
                className="flex min-w-0 flex-1 items-center justify-between gap-3 py-4 pl-5 pr-2"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-medium text-foreground">
                    <span className="min-w-0 break-words">{name}</span>
                    <EntityCode code={project.publicCode} />
                  </p>
                  {project.title?.trim() && address ? (
                    <p className="text-sm text-muted">{address}</p>
                  ) : null}
                </div>
                <StatusBadge status={project.status} />
              </Link>
              <button
                type="button"
                onClick={() => setSelectedId(project.id)}
                title="Editar proyecto"
                aria-label={`Editar ${name}`}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text"
              >
                <PencilIcon />
              </button>
            </li>
          );
        })}
      </ul>
      <ProjectDrawer
        projectId={selectedId}
        stages={stages}
        followUpSettings={followUpSettings}
        onClose={close}
        onStageChanged={() => router.refresh()}
        // El editor del nombre ya refresca la página al guardar.
        onRenamed={() => {}}
        onFollowUpChanged={() => router.refresh()}
      />
    </>
  );
}
