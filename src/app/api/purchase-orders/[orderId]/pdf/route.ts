import { NextResponse } from "next/server";
import { formatInTimeZone } from "date-fns-tz";
import { getSessionFromRequest } from "@/lib/auth/session";
import { buildPurchaseOrderPdfBuffer } from "@/lib/crm/purchase-order-pdf";
import { formatPurchaseOrderCode } from "@/lib/crm/purchase-orders";
import { formatEntityCode } from "@/lib/crm/project-codes";
import { db } from "@/lib/db";

const TZ = "America/Santiago";

export async function GET(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orderId } = await context.params;
  const order = await db.getPurchaseOrderById(orderId);
  if (!order) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const [project, company] = await Promise.all([
    db.getProjectById(order.projectId),
    db.getCompanySettings(),
  ]);
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const buffer = await buildPurchaseOrderPdfBuffer({
    order,
    project,
    companySettings: {
      commercialAddress: company.commercialAddress,
      phone: company.phone,
    },
  });
  const stamp = formatInTimeZone(new Date(), TZ, "yyyyMMdd-HHmm");
  const fileName = `Orden-de-compra-${formatPurchaseOrderCode(order.number)}-${formatEntityCode(project.publicCode)}-${stamp}.pdf`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
