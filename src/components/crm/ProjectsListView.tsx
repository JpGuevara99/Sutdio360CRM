"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { StatusBadge } from "@/components/crm/StatusBadge";
import {
  ListPagination,
  usePagination,
} from "@/components/crm/ListPagination";
import { PROJECT_STATUS_LABELS, formatClp } from "@/lib/crm/labels";
import { projectDisplayName } from "@/lib/crm/project-codes";
import { EntityCode } from "@/components/crm/EntityCode";
import type { ProjectStatus } from "@/lib/crm/types";
import type { BoardProject } from "@/components/crm/ProjectsPipeline";

const TZ = "America/Santiago";

type Period = "all" | "30d" | "90d" | "year";

const PERIOD_LABELS: Record<Period, string> = {
  all: "Todos",
  "30d": "Últimos 30 días",
  "90d": "Últimos 90 días",
  year: "Este año",
};

const PERIOD_DAYS: Record<Exclude<Period, "all" | "year">, number> = {
  "30d": 30,
  "90d": 90,
};

/**
 * Proyectos como lista (alternativa al Kanban). Usa los mismos datos del
 * tablero: el lápiz abre el panel lateral y "Abrir ficha" la ficha completa.
 */
export function ProjectsListView({
  projects,
  stages,
  onEdit,
}: {
  /** Ya filtrados por la búsqueda del tablero */
  projects: BoardProject[];
  stages: { id: string; name: string }[];
  onEdit: (projectId: string) => void;
}) {
  const [status, setStatus] = useState<ProjectStatus | "all">("all");
  const [stageId, setStageId] = useState<string>("all");
  const [period, setPeriod] = useState<Period>("all");
  // Momento de referencia para los períodos (se fija al abrir la vista).
  const [now] = useState(() => Date.now());

  const stageName = useMemo(
    () => new Map(stages.map((stage) => [stage.id, stage.name])),
    [stages],
  );

  const statuses = useMemo(() => {
    const present = new Set(projects.map((p) => p.status));
    return (Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[]).filter(
      (key) => present.has(key),
    );
  }, [projects]);

  const rows = useMemo(() => {
    const yearStart = new Date(new Date(now).getFullYear(), 0, 1).getTime();
    return projects
      .filter((p) => status === "all" || p.status === status)
      .filter((p) =>
        stageId === "all"
          ? true
          : stageId === "__none__"
            ? !p.stageId || !stageName.has(p.stageId)
            : p.stageId === stageId,
      )
      .filter((p) => {
        if (period === "all") return true;
        const ref = p.bookedAt ?? p.visitAt;
        if (!ref) return false;
        const time = new Date(ref).getTime();
        if (period === "year") return time >= yearStart;
        return now - time <= PERIOD_DAYS[period] * 86_400_000;
      })
      .sort((a, b) =>
        (b.bookedAt ?? b.visitAt ?? "").localeCompare(
          a.bookedAt ?? a.visitAt ?? "",
        ),
      );
  }, [projects, status, stageId, period, stageName, now]);

  const pagination = usePagination(rows, {
    initialPageSize: 20,
    resetKey: `${status}|${stageId}|${period}|${projects.length}`,
  });

  const filtersActive = status !== "all" || stageId !== "all" || period !== "all";

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-surface">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-5 py-3">
        <FilterSelect
          label="Estado"
          value={status}
          onChange={(v) => setStatus(v as ProjectStatus | "all")}
          options={[
            { value: "all", label: "Todos" },
            ...statuses.map((key) => ({
              value: key,
              label: PROJECT_STATUS_LABELS[key],
            })),
          ]}
        />
        <FilterSelect
          label="Etapa"
          value={stageId}
          onChange={setStageId}
          options={[
            { value: "all", label: "Todas" },
            ...stages.map((stage) => ({ value: stage.id, label: stage.name })),
            { value: "__none__", label: "Sin etapa" },
          ]}
        />
        <FilterSelect
          label="Período"
          value={period}
          onChange={(v) => setPeriod(v as Period)}
          options={(Object.keys(PERIOD_LABELS) as Period[]).map((key) => ({
            value: key,
            label: PERIOD_LABELS[key],
          }))}
        />
        {filtersActive ? (
          <button
            type="button"
            onClick={() => {
              setStatus("all");
              setStageId("all");
              setPeriod("all");
            }}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-primary-text hover:bg-primary-soft"
          >
            Limpiar filtros
          </button>
        ) : null}
      </div>

      <div className="crm-scroll min-h-0 flex-1 overflow-auto">
        <div className="px-5 pt-4 pb-1">
          <h2 className="text-sm font-semibold text-foreground">
            Proyectos ({rows.length})
          </h2>
        </div>
        {rows.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-muted">
            No hay proyectos con estos filtros.
          </p>
        ) : (
          <table className="w-full min-w-[860px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left text-[11px] font-semibold uppercase tracking-wide text-muted">
                <th scope="col" className="w-[30%] border-b border-border px-5 py-3 font-semibold">
                  Proyecto
                </th>
                <th scope="col" className="w-[18%] border-b border-border px-3 py-3 font-semibold">
                  Cliente
                </th>
                <th scope="col" className="w-[15%] border-b border-border px-3 py-3 font-semibold">
                  Etapa
                </th>
                <th scope="col" className="w-[11%] border-b border-border px-3 py-3 font-semibold">
                  Visita
                </th>
                <th scope="col" className="w-[10%] border-b border-border px-3 py-3 text-right font-semibold">
                  Monto
                </th>
                <th scope="col" className="w-[11%] border-b border-border px-3 py-3 font-semibold">
                  Estado
                </th>
                <th scope="col" className="border-b border-border px-5 py-3">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pagination.pageItems.map((project) => (
                <tr key={project.id} className="group hover:bg-surface-muted">
                  <td className="border-b border-border px-5 py-3 align-middle">
                    <p className="flex items-center gap-2 font-medium text-foreground">
                      <span>{projectDisplayName(project)}</span>
                      <EntityCode code={project.publicCode} />
                    </p>
                    {project.title?.trim() && project.address ? (
                      <p className="mt-0.5 text-xs text-muted">
                        {project.address}
                      </p>
                    ) : null}
                  </td>
                  <td className="border-b border-border px-3 py-3 align-middle text-muted-strong">
                    {project.clientName}
                  </td>
                  <td className="border-b border-border px-3 py-3 align-middle text-muted-strong">
                    {(project.stageId && stageName.get(project.stageId)) ||
                      "Sin etapa"}
                  </td>
                  <td className="border-b border-border px-3 py-3 align-middle tabular-nums text-muted-strong">
                    {project.visitAt
                      ? formatInTimeZone(
                          new Date(project.visitAt),
                          TZ,
                          "dd/MM/yyyy",
                        )
                      : "—"}
                  </td>
                  <td className="border-b border-border px-3 py-3 text-right align-middle tabular-nums text-muted-strong">
                    {project.lastQuoteAmount != null
                      ? formatClp(project.lastQuoteAmount)
                      : "—"}
                  </td>
                  <td className="border-b border-border px-3 py-3 align-middle">
                    <StatusBadge status={project.status} />
                  </td>
                  <td className="border-b border-border px-5 py-3 align-middle">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => onEdit(project.id)}
                        title="Editar en el panel lateral"
                        aria-label={`Editar ${projectDisplayName(project)}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary-text"
                      >
                        <PencilIcon />
                      </button>
                      <Link
                        href={`/proyectos/${project.id}`}
                        className="whitespace-nowrap rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-strong hover:border-primary hover:text-primary-text"
                      >
                        Abrir ficha
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {rows.length > 0 ? (
        <div className="shrink-0 px-5 pb-3">
          <ListPagination
            pagination={pagination}
            itemLabel="proyectos"
            pageSizes={[20, 50, 100]}
          />
        </div>
      ) : null}
    </section>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface pl-3 pr-1 text-xs text-muted focus-within:border-primary">
      <span>{label}:</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-full cursor-pointer rounded-lg bg-transparent pr-1 text-xs font-medium text-foreground outline-none"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function PencilIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M4 20h4L19 9l-4-4L4 16v4z" />
      <path d="M13.5 6.5l4 4" />
    </svg>
  );
}
