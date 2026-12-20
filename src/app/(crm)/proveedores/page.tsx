import { TopBar } from "@/components/crm/TopBar";
import { PageBody } from "@/components/crm/PageBody";
import { SuppliersManager } from "@/components/crm/SuppliersManager";
import { serializeSupplier } from "@/lib/crm/supplier-input";
import { serializeSupplierPrice } from "@/lib/crm/supplier-prices";
import { requirePageSession } from "@/lib/auth/require-page-session";
import { db } from "@/lib/db";

export default async function SuppliersPage() {
  await requirePageSession();
  const [suppliers, prices, materials] = await Promise.all([
    db.listSuppliers(),
    db.listSupplierPrices(),
    db.listMaterials(),
  ]);
  return (
    <>
      <TopBar title="Proveedores" />
      <PageBody>
        <SuppliersManager
          initialSuppliers={suppliers.map(serializeSupplier)}
          initialPrices={prices.map(serializeSupplierPrice)}
          materials={materials.map((m) => ({
            id: m.id,
            name: m.name,
            unit: m.unit,
            costPrice: m.costPrice,
          }))}
        />
      </PageBody>
    </>
  );
}
