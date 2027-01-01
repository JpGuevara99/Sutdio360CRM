import { TopBar } from "@/components/crm/TopBar";
import { PageBody } from "@/components/crm/PageBody";
import { WorkCalendarClient } from "@/components/crm/WorkCalendarClient";
import { requirePageSession } from "@/lib/auth/require-page-session";
import { projectPickerOptions } from "@/lib/crm/project-picker-options";
import { dayInChile, serializeExecution } from "@/lib/crm/work-executions";
import { db } from "@/lib/db";

export default async function CalendarPage() {
  await requirePageSession();
  const [projects, executions] = await Promise.all([
    db.listProjects(),
    db.listWorkExecutions(),
  ]);

  return (
    <>
      <TopBar title="Calendario" />
      <PageBody>
        <WorkCalendarClient
          today={dayInChile(new Date())}
          projects={projectPickerOptions(projects)}
          initialExecutions={executions.map(serializeExecution)}
          visits={projects.flatMap((project) =>
            project.visits.map((visit) => ({
              id: visit.id,
              projectId: project.id,
              startAt: visit.scheduledAt.toISOString(),
              endAt: new Date(
                visit.scheduledAt.getTime() + visit.durationMin * 60_000,
              ).toISOString(),
            })),
          )}
        />
      </PageBody>
    </>
  );
}
