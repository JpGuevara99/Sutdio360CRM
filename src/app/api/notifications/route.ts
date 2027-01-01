import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth/api-session";
import { clientFullName } from "@/lib/crm/labels";
import { buildNotifications } from "@/lib/crm/notifications";
import { projectDisplayName } from "@/lib/crm/project-codes";
import { loadTaskItems } from "@/lib/crm/task-items";
import { dayInChile } from "@/lib/crm/work-executions";
import { db } from "@/lib/db";

/** Lo pendiente de hoy y lo atrasado, para la barra general. */
export async function GET(request: Request) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;

  const [projects, executions, tasks] = await Promise.all([
    db.listProjects(),
    db.listWorkExecutions(),
    loadTaskItems(),
  ]);
  const today = dayInChile(new Date());
  return NextResponse.json({
    today,
    notifications: buildNotifications({
      today,
      projects: projects
        .filter((p) => !p.deletedAt)
        .map((p) => ({
          id: p.id,
          name: projectDisplayName({
            title: p.title,
            address: p.client.address,
          }),
          clientName: clientFullName(p.client),
          visits: p.visits,
        })),
      executions,
      tasks,
    }),
  });
}
