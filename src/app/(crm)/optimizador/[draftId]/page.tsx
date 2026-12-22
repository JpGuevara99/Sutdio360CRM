import { notFound } from "next/navigation";
import { TopBar } from "@/components/crm/TopBar";
import { PageBody } from "@/components/crm/PageBody";
import { RoofOptimizerEditor } from "@/components/crm/RoofOptimizerEditor";
import { roofDraftTitle, serializeRoofDraft } from "@/lib/crm/roof-drafts";
import { loadRoofOptimizerData } from "@/lib/crm/roof-optimizer-page-data";
import { requirePageSession } from "@/lib/auth/require-page-session";
import { db } from "@/lib/db";

export default async function RoofDraftPage({
  params,
}: {
  params: Promise<{ draftId: string }>;
}) {
  await requirePageSession();
  const { draftId } = await params;
  const [draft, data] = await Promise.all([
    db.getRoofDraftById(draftId),
    loadRoofOptimizerData(),
  ]);
  if (!draft) notFound();
  return (
    <>
      <TopBar
        title={roofDraftTitle(draft)}
        backHref={draft.projectId ? `/proyectos/${draft.projectId}` : "/optimizador"}
        crumbs={[{ label: "Smart Optimizer", href: "/optimizador" }]}
      />
      <PageBody>
        <RoofOptimizerEditor key={draft.id} draft={serializeRoofDraft(draft)} {...data} />
      </PageBody>
    </>
  );
}
