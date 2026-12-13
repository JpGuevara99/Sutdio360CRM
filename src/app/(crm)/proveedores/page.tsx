import { TopBar } from "@/components/crm/TopBar";
import { PageBody } from "@/components/crm/PageBody";
import { SuppliersManager } from "@/components/crm/SuppliersManager";
import { serializeSupplier } from "@/lib/crm/supplier-input";
import { requirePageSession } from "@/lib/auth/require-page-session";
import { db } from "@/lib/db";

export default async function SuppliersPage() {
  await requirePageSession();
  const suppliers = await db.listSuppliers();
  return (
    <>
      <TopBar title="Proveedores" />
      <PageBody>
        <SuppliersManager initialSuppliers={suppliers.map(serializeSupplier)} />
      </PageBody>
    </>
  );
}
