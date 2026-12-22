import { clientFullName } from "@/lib/crm/labels";
import { shortEntityCode } from "@/lib/crm/project-codes";
import { db } from "@/lib/db";

/** Datos que necesita la pantalla del Smart Optimizer. */
export async function loadRoofOptimizerData() {
  const [materials, suppliers, prices, settings, projects] = await Promise.all([
    db.listMaterials(),
    db.listSuppliers(),
    db.listSupplierPrices(),
    db.getRoofOptimizerSettings(),
    db.listProjects(),
  ]);
  return {
    materials: materials.map((m) => ({ id: m.id, name: m.name, costPrice: m.costPrice })),
    suppliers: suppliers.map((s) => ({ id: s.id, name: s.name })),
    prices: prices.map((p) => ({
      supplierId: p.supplierId,
      materialId: p.materialId,
      price: p.price,
    })),
    slotOverrides: settings.slots,
    projects: projects
      .filter((p) => !p.deletedAt)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((p) => ({
        id: p.id,
        label: `${[clientFullName(p.client), p.title?.trim()]
          .filter(Boolean)
          .join(" · ")} (${shortEntityCode(p.publicCode)})`,
        clientName: clientFullName(p.client),
        title: p.title?.trim() ?? "",
        publicCode: p.publicCode,
        status: p.status,
        address: p.client.address ?? "",
        createdAt: p.createdAt.toISOString(),
      })),
  };
}
