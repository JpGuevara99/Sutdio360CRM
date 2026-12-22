import { notFound } from "next/navigation";
import { TopBar } from "@/components/crm/TopBar";
import { PageBody } from "@/components/crm/PageBody";
import { PurchaseOrderPrintView } from "@/components/crm/PurchaseOrderPrintView";
import { projectCrumbs } from "@/lib/crm/breadcrumbs";
import {
  formatPurchaseOrderCode,
  serializePurchaseOrder,
} from "@/lib/crm/purchase-orders";
import { requirePageSession } from "@/lib/auth/require-page-session";
import { db } from "@/lib/db";

export default async function PurchaseOrderPreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; orderId: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  const { id, orderId } = await params;
  const { from } = await searchParams;
  await requirePageSession();

  const [project, order, company] = await Promise.all([
    db.getProjectById(id),
    db.getPurchaseOrderById(orderId),
    db.getCompanySettings(),
  ]);
  if (!project) notFound();
  if (!order || order.projectId !== id) notFound();

  return (
    <>
      <TopBar
        title={`Orden de compra ${formatPurchaseOrderCode(order.number)}`}
        backHref={from === "gastos" ? "/finanzas" : `/proyectos/${id}`}
        crumbs={projectCrumbs(project.client, project)}
      />
      <PageBody className="print:p-0">
        <PurchaseOrderPrintView
          order={serializePurchaseOrder(order)}
          project={{
            id: project.id,
            publicCode: project.publicCode,
            title: project.title,
          }}
          companySettings={{
            commercialAddress: company.commercialAddress,
            phone: company.phone,
          }}
          backHref={from === "gastos" ? "/finanzas" : `/proyectos/${id}#gastos`}
          backLabel={from === "gastos" ? "Volver a Finanzas" : "Volver al proyecto"}
        />
      </PageBody>
    </>
  );
}
