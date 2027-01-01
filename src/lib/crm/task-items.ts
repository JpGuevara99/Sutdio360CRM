import { clientFullName } from "@/lib/crm/labels";
import { isFollowUpStopped } from "@/lib/crm/follow-ups";
import { projectDisplayName } from "@/lib/crm/project-codes";
import type { TaskItem, TaskLink } from "@/lib/crm/tasks";
import type { Client, CrmTask, Project } from "@/lib/crm/types";
import { dayInChile } from "@/lib/crm/work-executions";
import { db } from "@/lib/db";

type ProjectWithClient = Project & { client: Client };

/** Proyectos y clientes que no están en la papelera. */
export type TaskContext = {
  projects: Map<string, ProjectWithClient>;
  clients: Map<string, Client>;
};

export async function loadTaskContext(): Promise<TaskContext> {
  const [projects, clients] = await Promise.all([
    db.listProjects(),
    db.listClients(),
  ]);
  return {
    projects: new Map(
      projects.filter((p) => !p.deletedAt).map((p) => [p.id, p]),
    ),
    clients: new Map(clients.map((c) => [c.id, c])),
  };
}

/** false si su proyecto o cliente está en la papelera (o ya no existe). */
export function isTaskVisible(task: CrmTask, context: TaskContext): boolean {
  if (task.projectId) return context.projects.has(task.projectId);
  if (task.clientId) return context.clients.has(task.clientId);
  return true;
}

function projectLink(project: ProjectWithClient): TaskLink {
  return {
    kind: "project",
    id: project.id,
    name: projectDisplayName({
      title: project.title,
      address: project.client.address,
    }),
    clientName: clientFullName(project.client),
    code: project.publicCode,
  };
}

export function taskLink(task: CrmTask, context: TaskContext): TaskLink | null {
  const project = task.projectId ? context.projects.get(task.projectId) : null;
  if (project) return projectLink(project);
  const client = task.clientId ? context.clients.get(task.clientId) : null;
  if (!client) return null;
  return {
    kind: "client",
    id: client.id,
    name: clientFullName(client),
    clientName: null,
    code: client.leadCode,
  };
}

export function toTaskItem(task: CrmTask, context: TaskContext): TaskItem {
  return {
    id: task.id,
    kind: "task",
    title: task.title,
    notes: task.notes,
    dueDate: task.dueDate,
    status: task.status,
    priority: task.priority,
    responsible: task.responsible,
    link: taskLink(task, context),
    googleHtmlLink: task.googleHtmlLink,
    googleSync: task.googleSync,
    completedAt: task.completedAt?.toISOString() ?? null,
  };
}

/** Todas las tareas que se ven: las del CRM y Google, más los seguimientos. */
export async function loadTaskItems(
  filter: { projectId?: string | null; clientId?: string | null } = {},
): Promise<TaskItem[]> {
  const [context, tasks] = await Promise.all([
    loadTaskContext(),
    db.listTasks(),
  ]);
  const projects = [...context.projects.values()];
  const followUpTaskIds = new Set(
    projects.flatMap((p) => (p.followUpTaskId ? [p.followUpTaskId] : [])),
  );
  const ofClient = (projectId: string | null, clientId: string | null) =>
    (projectId ? context.projects.get(projectId)?.clientId : clientId) ===
    filter.clientId;

  const items = tasks
    .filter(
      (t) =>
        isTaskVisible(t, context) &&
        // El seguimiento vigente ya se muestra como tal.
        !(t.googleTaskId && followUpTaskIds.has(t.googleTaskId)) &&
        (!filter.projectId || t.projectId === filter.projectId) &&
        (!filter.clientId || ofClient(t.projectId, t.clientId)),
    )
    .map((t) => toTaskItem(t, context));

  const followUps = projects.flatMap((p): TaskItem[] =>
    p.followUpNextAt &&
    p.followUpNextNumber &&
    !isFollowUpStopped(p.status) &&
    (!filter.projectId || p.id === filter.projectId) &&
    (!filter.clientId || p.clientId === filter.clientId)
      ? [
          {
            id: `followup-${p.id}`,
            kind: "followUp",
            title: `Seguimiento ${p.followUpNextNumber} · ${clientFullName(p.client)}`,
            notes: "",
            dueDate: dayInChile(p.followUpNextAt),
            status: "POR_REALIZAR",
            priority: null,
            responsible: "",
            link: projectLink(p),
            googleHtmlLink: null,
            googleSync: p.followUpTaskId ? "SYNCED" : "PENDING",
            completedAt: null,
          },
        ]
      : [],
  );
  return [...items, ...followUps];
}
