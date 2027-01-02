import { PageBody } from "@/components/crm/PageBody";
import { PurchasesClient } from "@/components/crm/PurchasesClient";
import { TopBar } from "@/components/crm/TopBar";
import { requirePageSession } from "@/lib/auth/require-page-session";
import { projectPickerOptions } from "@/lib/crm/project-picker-options";
import { listExpenseProjects } from "@/lib/crm/purchase-assign";
import { serializePurchase } from "@/lib/crm/purchases";
import { siiMonth, siiStatus } from "@/lib/crm/sii-status";
import { db } from "@/lib/db";

export default async function PurchasesPage() {
  await requirePageSession();
  const [purchases, assignable, projects, connection] = await Promise.all([
    db.listPurchases(),
    listExpenseProjects(),
    db.listProjects(),
    db.getSiiConnection(),
  ]);

  return (
    <>
      <TopBar title="Compras" />
      <PageBody>
        <PurchasesClient
          initialPurchases={purchases.map(serializePurchase)}
          assignableProjects={projectPickerOptions(assignable)}
          siiStatus={siiStatus(connection)}
          currentMonth={siiMonth(new Date())}
          projects={projectPickerOptions(projects)}
        />
      </PageBody>
    </>
  );
}
