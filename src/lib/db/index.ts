import { isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import * as firestoreRepo from "@/lib/db/firestore-repo";
import * as memoryRepo from "@/lib/db/memory-repo";
import { invalidateQueryCache } from "@/lib/db/query-cache";

type Repo = typeof firestoreRepo;

function getRepo(): Repo {
  return (isFirebaseAdminConfigured() ? firestoreRepo : memoryRepo) as Repo;
}

const READ_PREFIXES = ["list", "get", "count", "find", "search", "is", "has"];

const CACHE_KEYS_BY_WRITE: Record<string, readonly string[]> = {
  createProjectExpense: ["collection:projectExpenses"],
  updateProjectExpense: ["collection:projectExpenses"],
  deleteProjectExpense: ["collection:projectExpenses"],
  createProjectPayment: ["collection:projectPayments"],
  updateProjectPayment: ["collection:projectPayments"],
  deleteProjectPayment: ["collection:projectPayments"],
  // Las órdenes de compra se leen por proyecto, sin caché.
  createPurchases: ["collection:purchases"],
  updatePurchase: ["collection:purchases"],
  deletePurchase: ["collection:purchases"],
  createSupplier: ["collection:suppliers"],
  updateSupplier: ["collection:suppliers"],
  deleteSupplier: ["collection:suppliers", "collection:supplierPrices"],
  createSupplierPrice: ["collection:supplierPrices"],
  updateSupplierPrice: ["collection:supplierPrices"],
  deleteSupplierPrice: ["collection:supplierPrices"],
  createWorkExecution: ["collection:workExecutions"],
  updateWorkExecution: ["collection:workExecutions"],
  deleteWorkExecution: ["collection:workExecutions"],
  createTask: ["collection:tasks"],
  importTask: ["collection:tasks"],
  updateTask: ["collection:tasks"],
  deleteTask: ["collection:tasks"],
  createRoofDraft: ["collection:roofDrafts"],
  updateRoofDraft: ["collection:roofDrafts"],
  deleteRoofDraft: ["collection:roofDrafts"],
  updateRoofOptimizerSettings: [],
  setDashboardHidden: [],
  // Las imágenes de la cotización se leen por cotización, sin caché.
  createQuoteImage: [],
  updateQuoteImage: [],
  deleteQuoteImage: [],
  createPurchaseOrder: [],
  updatePurchaseOrder: [],
  deletePurchaseOrder: [],
  createClientRecord: ["collection:clients"],
  upsertClient: ["collection:clients"],
  updateClient: ["collection:clients"],
  promoteTemporaryLeadCode: ["collection:clients"],
  setClientLeadCode: ["collection:clients"],
  deleteClient: ["collection:clients", "collection:clientMatchReviews"],
  setClientTrashed: ["collection:clients"],
  createClientMatchReview: ["collection:clientMatchReviews"],
  updateClientMatchReview: ["collection:clientMatchReviews"],
  createProject: ["collection:projects"],
  updateProject: ["collection:projects"],
  setProjectTrashed: ["collection:projects"],
  setProjectPublicCode: ["collection:projects"],
  reorderProjectsInStage: ["collection:projects"],
  createVisit: ["collection:visits"],
  updateVisit: ["collection:visits"],
  updateVisitNotes: ["collection:visits"],
  hardDeleteProject: [
    "collection:projects",
    "collection:quotes",
    "collection:quoteLines",
    "collection:projectExpenses",
    "collection:projectPayments",
    "collection:purchases",
    "collection:workExecutions",
    "collection:tasks",
    "collection:visits",
  ],
  hardDeleteClient: [
    "collection:tasks",
    "collection:clients",
    "collection:clientMatchReviews",
  ],
  createPipelineStage: ["collection:pipelineStages"],
  updatePipelineStage: ["collection:pipelineStages", "collection:projects"],
  deletePipelineStage: ["collection:pipelineStages", "collection:projects"],
  reorderPipelineStages: ["collection:pipelineStages"],
  createMaterialCategory: ["collection:materialCategories"],
  updateMaterialCategory: ["collection:materialCategories"],
  deleteMaterialCategory: [
    "collection:materialCategories",
    "collection:materials",
  ],
  createMaterial: ["collection:materials"],
  createMaterials: ["collection:materials"],
  updateMaterial: ["collection:materials"],
  deleteMaterial: ["collection:materials"],
  deleteAllMaterials: ["collection:materials"],
  createQuote: ["collection:quotes"],
  setQuoteCosts: ["collection:quotes"],
  updateQuote: ["collection:quotes"],
  deleteQuote: [
    "collection:quotes",
    "collection:quoteLines",
  ],
  addQuoteLines: [
    "collection:quotes",
    "collection:quoteLines",
  ],
  updateQuoteLine: [
    "collection:quotes",
    "collection:quoteLines",
  ],
  deleteQuoteLine: [
    "collection:quotes",
    "collection:quoteLines",
  ],
  cloneQuoteToProject: [
    "collection:quotes",
    "collection:quoteLines",
  ],
  // These writes affect only documents that are not cached here.
  upsertStaffUser: [],
  nextPublicCode: [],
  nextLeadCode: [],
  setCodeSequences: [],
  createProjectNote: [],
  updateProjectNote: [],
  deleteProjectNote: [],
  createAuditLog: [],
  createFileRef: [],
  updateCompanySettings: [],
  // La conexión con el SII se lee siempre directo, sin caché.
  setSiiConnection: [],
  deleteSiiConnection: [],
  updateSiiConnectionStatus: [],
  claimSiiQuery: [],
  updateFollowUpSettings: [],
  setCalendarSyncToken: [],
  setCalendarEventVersions: [],
};

function isReadOperation(name: string): boolean {
  return READ_PREFIXES.some(
    (prefix) =>
      name.startsWith(prefix) &&
      name.length > prefix.length &&
      name[prefix.length] === name[prefix.length].toUpperCase(),
  );
}

function invalidateForWrite(name: string): void {
  const keys = CACHE_KEYS_BY_WRITE[name];
  if (keys === undefined) {
    // Unknown writes retain the conservative behavior until their effects are mapped.
    invalidateQueryCache();
  } else if (keys.length > 0) {
    invalidateQueryCache(...keys);
  }
}

export const db: Repo = new Proxy({} as Repo, {
  get(_target, prop, receiver) {
    const repo = getRepo();
    const value = Reflect.get(repo, prop, receiver);
    if (typeof value !== "function") return value;

    const bound = value.bind(repo);
    if (typeof prop !== "string" || isReadOperation(prop)) return bound;

    // Las escrituras invalidan solo las colecciones que pueden haber cambiado.
    return (...args: unknown[]) => {
      const result = bound(...args);
      if (result instanceof Promise) {
        return result.finally(() => invalidateForWrite(prop));
      }
      invalidateForWrite(prop);
      return result;
    };
  },
});

export function usingFirestore(): boolean {
  return isFirebaseAdminConfigured();
}
