import { notFound } from "next/navigation";
import { TopBar } from "@/components/crm/TopBar";
import { PageBody } from "@/components/crm/PageBody";
import { QuotePrintView } from "@/components/crm/QuotePrintView";
import { formatEntityCode } from "@/lib/crm/project-codes";
import { projectCrumbs } from "@/lib/crm/breadcrumbs";
import { parseQuoteVariant } from "@/lib/crm/quote-priced-lines";
import { requirePageSession } from "@/lib/auth/require-page-session";
import { db } from "@/lib/db";
import { loadQuoteRoofAnnexes } from "@/lib/crm/quote-roof-annexes";
import { serializeQuoteImage } from "@/lib/crm/quote-images";

export default async function QuotePreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; quoteId: string }>;
  searchParams: Promise<{ from?: string; variant?: string }>;
}) {
  const { id, quoteId } = await params;
  const { from, variant: variantParam } = await searchParams;
  const entryFrom = from === "cotizador" ? "cotizador" : "proyecto";
  const variant = parseQuoteVariant(variantParam);

  await requirePageSession();

  const [project, quote, company, roofAnnexes, images] = await Promise.all([
    db.getProjectById(id),
    db.getQuoteById(quoteId),
    db.getCompanySettings(),
    loadQuoteRoofAnnexes(quoteId),
    db.listQuoteImages(quoteId),
  ]);

  if (!project) notFound();
  if (!quote || quote.projectId !== id) notFound();

  const variantLabel =
    variant === "detailed" ? "Detallado" : "Sin detalles";

  return (
    <>
      <TopBar
        title={`Vista previa · ${formatEntityCode(project.publicCode)} · ${variantLabel}`}
        backHref={`/proyectos/${id}/cotizador/${quoteId}?from=${entryFrom}`}
        crumbs={projectCrumbs(project.client, project)}
      />
      <PageBody className="print:p-0">
        <QuotePrintView
          quote={quote}
          project={project}
          client={project.client}
          companySettings={{
            commercialAddress: company.commercialAddress,
            phone: company.phone,
          }}
          entryFrom={entryFrom}
          variant={variant}
          roofAnnexes={roofAnnexes}
          images={images.map(serializeQuoteImage)}
        />
      </PageBody>
    </>
  );
}
