import { notFound } from "next/navigation";
import { TopBar } from "@/components/crm/TopBar";
import { PageBody } from "@/components/crm/PageBody";
import { QuoteBuilder } from "@/components/crm/QuoteBuilder";
import { formatEntityCode } from "@/lib/crm/project-codes";
import { projectCrumbs } from "@/lib/crm/breadcrumbs";
import { requirePageSession } from "@/lib/auth/require-page-session";
import { db } from "@/lib/db";
import { buildMaterialPriceOptions } from "@/lib/crm/supplier-prices";
import { roofDraftTitle } from "@/lib/crm/roof-drafts";
import { serializeQuoteImage } from "@/lib/crm/quote-images";

export default async function QuoteEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; quoteId: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  const { id, quoteId } = await params;
  const { from } = await searchParams;
  const entryFrom = from === "cotizador" ? "cotizador" : "proyecto";

  await requirePageSession();

  const [project, quote, materials, categories, suppliers, supplierPrices, drafts, images] =
    await Promise.all([
      db.getProjectById(id),
      db.getQuoteById(quoteId),
      db.listMaterials(),
      db.listMaterialCategories(),
      db.listSuppliers(),
      db.listSupplierPrices(),
      db.listRoofDrafts(),
      db.listQuoteImages(quoteId),
    ]);
  const priceOptions = Object.fromEntries(
    buildMaterialPriceOptions(materials, supplierPrices, suppliers),
  );
  const roofDrafts = drafts
    .filter((d) => d.quoteId === quoteId)
    .map((d) => ({
      id: d.id,
      title: roofDraftTitle(d),
      showInQuote: d.showInQuote,
      showCostsInQuote: d.showCostsInQuote,
      // Lo que ve el usuario: una parte cuenta como visible solo si el anexo se muestra.
      showSchemeInQuote: d.showInQuote && d.showSchemeInQuote,
      showMaterialsInQuote: d.showInQuote && d.showMaterialsInQuote,
      total: d.snapshot?.total ?? 0,
      headline: d.snapshot?.headline ?? "",
    }));

  if (!project) notFound();
  if (!quote || quote.projectId !== id) notFound();

  return (
    <>
      <TopBar
        title={`Cotizador ${formatEntityCode(project.publicCode)}`}
        backHref={entryFrom === "cotizador" ? "/cotizador" : `/proyectos/${id}`}
        crumbs={projectCrumbs(project.client, project)}
      />
      <PageBody>
        <QuoteBuilder
          project={project}
          client={project.client}
          initialQuote={quote}
          materials={materials}
          categories={categories}
          entryFrom={entryFrom}
          priceOptions={priceOptions}
          roofDrafts={roofDrafts}
          images={images.map(serializeQuoteImage)}
        />
      </PageBody>
    </>
  );
}
