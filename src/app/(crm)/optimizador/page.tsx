import { TopBar } from "@/components/crm/TopBar";
import { PageBody } from "@/components/crm/PageBody";
import { RoofDraftsList } from "@/components/crm/RoofDraftsList";
import { clientFullName } from "@/lib/crm/labels";
import { formatEntityCode } from "@/lib/crm/project-codes";
import { roofDraftTitle } from "@/lib/crm/roof-drafts";
import { requirePageSession } from "@/lib/auth/require-page-session";
import { db } from "@/lib/db";

export default async function RoofDraftsPage() {
  await requirePageSession();
  const [drafts, projects] = await Promise.all([db.listRoofDrafts(), db.listProjects()]);
  const projectById = new Map(projects.map((p) => [p.id, p]));
  return (
    <>
      <TopBar title="Smart Optimizer" />
      <PageBody>
        <RoofDraftsList
          drafts={drafts.map((d) => {
            const project = d.projectId ? projectById.get(d.projectId) : undefined;
            return {
              id: d.id,
              title: roofDraftTitle(d),
              headline: d.snapshot?.headline ?? "Sin resultado",
              total: d.snapshot?.total ?? null,
              projectId: project?.id ?? null,
              projectLabel: project
                ? `${formatEntityCode(project.publicCode)} · ${clientFullName(project.client)}`
                : null,
              hasQuote: Boolean(d.quoteId),
              updatedAt: d.updatedAt.toISOString(),
            };
          })}
        />
      </PageBody>
    </>
  );
}
