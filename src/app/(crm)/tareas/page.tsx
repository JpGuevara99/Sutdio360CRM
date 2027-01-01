import { PageBody } from "@/components/crm/PageBody";
import { TasksClient } from "@/components/crm/TasksClient";
import { TopBar } from "@/components/crm/TopBar";
import { requirePageSession } from "@/lib/auth/require-page-session";
import { clientPickerOptions } from "@/lib/crm/client-picker-options";
import { projectPickerOptions } from "@/lib/crm/project-picker-options";
import { loadTaskItems } from "@/lib/crm/task-items";
import { dayInChile } from "@/lib/crm/work-executions";
import { db } from "@/lib/db";

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ tarea?: string | string[] }>;
}) {
  await requirePageSession();
  const [{ tarea }, tasks, projects, clients] = await Promise.all([
    searchParams,
    loadTaskItems(),
    db.listProjects(),
    db.listClients(),
  ]);

  return (
    <>
      <TopBar title="Tareas" />
      <PageBody fill>
        <TasksClient
          today={dayInChile(new Date())}
          initialTasks={tasks}
          projects={projectPickerOptions(projects)}
          clients={clientPickerOptions(clients)}
          openTaskId={typeof tarea === "string" ? tarea : null}
        />
      </PageBody>
    </>
  );
}
