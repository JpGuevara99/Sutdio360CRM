import { TopBar } from "@/components/crm/TopBar";
import { PageBody } from "@/components/crm/PageBody";
import { RoofOptimizerEditor } from "@/components/crm/RoofOptimizerEditor";
import { loadRoofOptimizerData } from "@/lib/crm/roof-optimizer-page-data";
import { requirePageSession } from "@/lib/auth/require-page-session";

export default async function NewRoofDraftPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string }>;
}) {
  await requirePageSession();
  const { projectId } = await searchParams;
  const data = await loadRoofOptimizerData();
  const initialProjectId =
    projectId && data.projects.some((p) => p.id === projectId) ? projectId : null;
  return (
    <>
      <TopBar
        title="Nuevo borrador de techo"
        backHref={initialProjectId ? `/proyectos/${initialProjectId}` : "/optimizador"}
        crumbs={[{ label: "Smart Optimizer", href: "/optimizador" }]}
      />
      <PageBody>
        <RoofOptimizerEditor draft={null} initialProjectId={initialProjectId} {...data} />
      </PageBody>
    </>
  );
}
