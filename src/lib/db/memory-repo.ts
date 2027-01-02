import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { createId } from "@/lib/db/serialize";
import type {
  CrmTask,
  WorkExecution,
  AuditAction,
  AuditLog,
  ChileAddress,
  Client,
  ClientWithProjects,
  CompanySettings,
  SiiClaim,
  SiiConnection,
  FileRef,
  FollowUpSettings,
  ProjectClosingOutcome,
  Material,
  MaterialCategory,
  MaterialUnit,
  PipelineStage,
  Project,
  Purchase,
  PurchaseOrder,
  Supplier,
  SupplierPrice,
  RoofDraft,
  QuoteImage,
  QuoteImageWithData,
  RoofOptimizerSettings,
  ProjectExpense,
  ProjectExpenseCategory,
  ProjectPayment,
  ProjectPaymentMethod,
  ProjectNote,
  ProjectStatus,
  ProjectWithRelations,
  Quote,
  QuoteCosts,
  QuoteLine,
  QuoteStatus,
  QuoteWithLines,
  QuoteWithProject,
  StaffUser,
  TrashedClient,
  TrashedProject,
  Visit,
  VisitSource,
  ClientMatchReason,
  ClientMatchReview,
} from "@/lib/crm/types";
import { evaluateSiiClaim, type SiiClaimRequest } from "@/lib/crm/sii-claim";
import {
  CLOSED_STAGE_NAME,
  DEFAULT_PIPELINE_STAGES,
  isClosedStageName,
  sortStages,
} from "@/lib/crm/pipeline";
import {
  DEFAULT_FOLLOW_UP_SETTINGS,
  sanitizeFollowUpSettings,
} from "@/lib/crm/follow-ups";
import {
  DEFAULT_MATERIAL_CATEGORIES,
  DUPLICATE_CATEGORY_NAME_ERROR,
  isDuplicateCategoryName,
  sortMaterialCategories,
} from "@/lib/crm/material-categories";
import { buildEntityCode } from "@/lib/crm/project-codes";
import {
  UNASSIGNED_PURCHASE,
  type PurchaseInput,
  type PurchasePatch,
} from "@/lib/crm/purchases";
import { sanitizeChileAddress } from "@/lib/crm/chile-address";
import { quoteCostsFromLines } from "@/lib/crm/quote-summary";

type StoreShape = {
  clients: Client[];
  clientMatchReviews: ClientMatchReview[];
  projects: Project[];
  visits: Visit[];
  files: FileRef[];
  auditLogs: AuditLog[];
  projectNotes: ProjectNote[];
  projectExpenses: ProjectExpense[];
  projectPayments: ProjectPayment[];
  purchaseOrders: PurchaseOrder[];
  purchaseOrderValue: number;
  purchases: Purchase[];
  suppliers: Supplier[];
  supplierPrices: SupplierPrice[];
  roofDrafts: RoofDraft[];
  workExecutions: WorkExecution[];
  tasks: CrmTask[];
  quoteImages: QuoteImageWithData[];
  roofOptimizerSettings: RoofOptimizerSettings | null;
  quotes: Quote[];
  quoteLines: QuoteLine[];
  staff: StaffUser[];
  stages: PipelineStage[];
  materials: Material[];
  materialCategories: MaterialCategory[];
  projectCodeValue: number;
  leadCodeValue: number;
  calendarSyncToken: string | null;
  calendarEventVersions?: Record<string, string>;
  companySettings: CompanySettings | null;
  siiConnection?: SiiConnection | null;
  followUpSettings: FollowUpSettings | null;
  dashboardHidden?: Record<string, string[]>;
};

const DATA_PATH = path.join(process.cwd(), ".data", "store.json");

function normalizeQuoteCosts(value: unknown): QuoteCosts | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  const labor = Number(data.labor);
  const logistics = Number(data.logistics);
  const materials = Number(data.materials);
  if (
    !Number.isFinite(labor) ||
    !Number.isFinite(logistics) ||
    !Number.isFinite(materials)
  ) {
    return null;
  }
  return { labor, logistics, materials };
}

const globalStore = globalThis as unknown as {
  studio360Memory?: StoreShape;
};

function emptyStore(): StoreShape {
  return {
    clients: [],
    clientMatchReviews: [],
    projects: [],
    visits: [],
    files: [],
    auditLogs: [],
    projectNotes: [],
    projectExpenses: [],
    projectPayments: [],
    purchaseOrders: [],
    purchaseOrderValue: 0,
    purchases: [],
    suppliers: [],
    supplierPrices: [],
    roofDrafts: [],
    workExecutions: [],
    tasks: [],
    quoteImages: [],
    roofOptimizerSettings: null,
    quotes: [],
    quoteLines: [],
    staff: [],
    stages: [],
    materials: [],
    materialCategories: [],
    projectCodeValue: 0,
    leadCodeValue: 0,
    calendarSyncToken: null,
    companySettings: null,
    followUpSettings: null,
  };
}

async function load(): Promise<StoreShape> {
  if (globalStore.studio360Memory) return globalStore.studio360Memory;
  try {
    const raw = await readFile(DATA_PATH, "utf8");
    const parsed = JSON.parse(raw) as StoreShape;
    parsed.clients = parsed.clients.map((c) => ({
      ...c,
      leadCode: normalizeClientCode(c.leadCode || `TMP-${c.id.slice(-6)}`),
      driveFolderId: c.driveFolderId ?? null,
      driveFolderUrl: c.driveFolderUrl ?? null,
      deletedAt: c.deletedAt ? new Date(c.deletedAt) : null,
      createdAt: new Date(c.createdAt),
      updatedAt: new Date(c.updatedAt),
    }));
    parsed.clientMatchReviews = (parsed.clientMatchReviews ?? []).map((r) => ({
      ...r,
      createdAt: new Date(r.createdAt),
      resolvedAt: r.resolvedAt ? new Date(r.resolvedAt) : null,
    }));
    if (parsed.leadCodeValue == null) parsed.leadCodeValue = 0;
    parsed.stages = (parsed.stages ?? []).map((s) => ({
      ...s,
      createdAt: new Date(s.createdAt),
      updatedAt: new Date(s.updatedAt),
    }));
    parsed.materials = (parsed.materials ?? []).map((m) => ({
      ...m,
      categoryId: m.categoryId ?? null,
      costPrice: Number(m.costPrice ?? 0),
      createdAt: new Date(m.createdAt),
      updatedAt: new Date(m.updatedAt),
    }));
    parsed.materialCategories = (parsed.materialCategories ?? []).map((c) => ({
      ...c,
      createdAt: new Date(c.createdAt),
      updatedAt: new Date(c.updatedAt),
    }));
    parsed.projects = parsed.projects.map((p) => {
      const createdAt = new Date(p.createdAt);
      const followUpCount = Math.max(
        0,
        Math.floor(Number(p.followUpCount ?? 0)) || 0,
      );
      const nextNumber = Number(p.followUpNextNumber);
      return {
        ...p,
        stageId: p.stageId ?? null,
        boardOrder:
          typeof p.boardOrder === "number" ? p.boardOrder : -createdAt.getTime(),
        notes: p.notes ?? null,
        followUpCount,
        followUpStartedAt: p.followUpStartedAt
          ? new Date(p.followUpStartedAt)
          : null,
        followUpLastAt: p.followUpLastAt ? new Date(p.followUpLastAt) : null,
        followUpNextNumber:
          Number.isFinite(nextNumber) && nextNumber > 0
            ? Math.floor(nextNumber)
            : null,
        followUpNextAt: p.followUpNextAt ? new Date(p.followUpNextAt) : null,
        followUpTaskId: p.followUpTaskId ?? null,
        followUpTaskListId: p.followUpTaskListId ?? null,
        closedAt: p.closedAt ? new Date(p.closedAt) : null,
        closingOutcome:
          p.closingOutcome === "APROBADO" || p.closingOutcome === "RECHAZADO"
            ? (p.closingOutcome as ProjectClosingOutcome)
            : null,
        closedQuoteId: p.closedQuoteId ?? null,
        closedAmount:
          p.closedAmount == null ? null : Number(p.closedAmount) || 0,
        deletedAt: p.deletedAt ? new Date(p.deletedAt) : null,
        deletedWithClient: Boolean(p.deletedWithClient),
        createdAt,
        updatedAt: new Date(p.updatedAt),
      };
    });
    parsed.visits = parsed.visits.map((v) => {
      const createdAt = new Date(v.createdAt);
      return {
        ...v,
        scheduledAt: new Date(v.scheduledAt),
        bookedAt: v.bookedAt ? new Date(v.bookedAt) : createdAt,
        createdAt,
        updatedAt: new Date(v.updatedAt),
      };
    });
    parsed.projectNotes = (parsed.projectNotes ?? []).map((n) => ({
      ...n,
      createdAt: new Date(n.createdAt),
      updatedAt: new Date(n.updatedAt ?? n.createdAt),
    }));
    parsed.projectExpenses = (parsed.projectExpenses ?? []).map((e) => ({
      ...e,
      amount: Number(e.amount ?? 0),
      description: String(e.description ?? ""),
      category: e.category ?? "OTROS",
      expenseDate: new Date(e.expenseDate ?? e.createdAt),
      invoiceNumber: String(e.invoiceNumber ?? ""),
      attachments: (e.attachments ?? []).map((a) => ({
        ...a,
        uploadedAt: new Date(a.uploadedAt),
      })),
      createdAt: new Date(e.createdAt),
      updatedAt: new Date(e.updatedAt ?? e.createdAt),
    }));
    parsed.projectPayments = (parsed.projectPayments ?? []).map((p) => ({
      ...p,
      amount: Number(p.amount ?? 0),
      paymentDate: new Date(p.paymentDate ?? p.createdAt),
      method: p.method ?? "TRANSFERENCIA",
      description: String(p.description ?? ""),
      createdAt: new Date(p.createdAt),
      updatedAt: new Date(p.updatedAt ?? p.createdAt),
    }));
    parsed.purchases = (parsed.purchases ?? []).map((p) => ({
      ...p,
      issueDate: new Date(p.issueDate),
      createdAt: new Date(p.createdAt),
      updatedAt: new Date(p.updatedAt ?? p.createdAt),
    }));
    parsed.suppliers = (parsed.suppliers ?? []).map((s) => ({
      ...s,
      createdAt: new Date(s.createdAt),
      updatedAt: new Date(s.updatedAt ?? s.createdAt),
    }));
    parsed.supplierPrices = (parsed.supplierPrices ?? []).map((p) => ({
      ...p,
      price: Number(p.price ?? 0),
      note: String(p.note ?? ""),
      createdAt: new Date(p.createdAt),
      updatedAt: new Date(p.updatedAt ?? p.createdAt),
    }));
    parsed.workExecutions = (parsed.workExecutions ?? []).map((e) => ({
      ...e,
      type: e.type ?? "ACCION",
      startAt: new Date(e.startAt),
      endAt: new Date(e.endAt),
      createdAt: new Date(e.createdAt),
      updatedAt: new Date(e.updatedAt ?? e.createdAt),
    }));
    parsed.tasks = (parsed.tasks ?? []).map((t) => ({
      ...t,
      completedAt: t.completedAt ? new Date(t.completedAt) : null,
      createdAt: new Date(t.createdAt),
      updatedAt: new Date(t.updatedAt ?? t.createdAt),
    }));
    parsed.roofDrafts = (parsed.roofDrafts ?? []).map((d) => ({
      ...d,
      projectId: d.projectId ?? null,
      quoteId: d.quoteId ?? null,
      showInQuote: Boolean(d.showInQuote),
      showCostsInQuote: Boolean(d.showCostsInQuote),
      showSchemeInQuote: d.showSchemeInQuote !== false,
      showMaterialsInQuote: d.showMaterialsInQuote !== false,
      snapshot: d.snapshot ?? null,
      createdAt: new Date(d.createdAt),
      updatedAt: new Date(d.updatedAt ?? d.createdAt),
    }));
    parsed.quoteImages = (parsed.quoteImages ?? []).map((img) => ({
      ...img,
      caption: String(img.caption ?? ""),
      order: Number(img.order ?? 0),
      createdAt: new Date(img.createdAt),
    }));
    parsed.roofOptimizerSettings = parsed.roofOptimizerSettings
      ? {
          slots: parsed.roofOptimizerSettings.slots ?? {},
          updatedAt: new Date(parsed.roofOptimizerSettings.updatedAt),
        }
      : null;
    parsed.purchaseOrders = (parsed.purchaseOrders ?? []).map((o) => ({
      ...o,
      supplierId: o.supplierId ?? null,
      deliveryMode: o.deliveryMode === "RETIRO" ? "RETIRO" : "DESPACHO",
      supplierRut: o.supplierRut ?? "",
      supplierAddress: o.supplierAddress ?? "",
      invoiceNumber: o.invoiceNumber ?? "",
      lines: o.lines ?? [],
      orderDate: new Date(o.orderDate ?? o.createdAt),
      deliveryDate: o.deliveryDate ? new Date(o.deliveryDate) : null,
      registeredAt: o.registeredAt ? new Date(o.registeredAt) : null,
      createdAt: new Date(o.createdAt),
      updatedAt: new Date(o.updatedAt ?? o.createdAt),
    }));
    parsed.purchaseOrderValue = Number(parsed.purchaseOrderValue ?? 0);
    parsed.quotes = (parsed.quotes ?? []).map((q) => ({
      ...q,
      quoteCode:
        typeof q.quoteCode === "string" && q.quoteCode.trim()
          ? q.quoteCode.trim()
          : null,
      commercialStatus:
        q.commercialStatus === "SENT" ||
        q.commercialStatus === "ACCEPTED" ||
        q.commercialStatus === "REJECTED"
          ? q.commercialStatus
          : "NONE",
      mermaPercent: Number(q.mermaPercent ?? 0),
      utilidadPercent: Number(q.utilidadPercent ?? 0),
      extraPercent: Number(q.extraPercent ?? 0),
      discountPercent: Number(q.discountPercent ?? 0),
      includeIva: Boolean(q.includeIva),
      warrantyMonths: Number(q.warrantyMonths ?? 0),
      installmentCount: Number(q.installmentCount ?? 0),
      installmentInterestFree: Boolean(q.installmentInterestFree),
      observations:
        typeof q.observations === "string" ? q.observations : "",
      showObservations: q.showObservations !== false,
      costs: normalizeQuoteCosts(q.costs),
      createdAt: new Date(q.createdAt),
      updatedAt: new Date(q.updatedAt),
    }));
    parsed.quoteLines = (parsed.quoteLines ?? []).map((l) => ({
      ...l,
      createdAt: new Date(l.createdAt),
      updatedAt: new Date(l.updatedAt),
    }));
    parsed.files = (parsed.files ?? []).map((f) => ({
      ...f,
      createdAt: new Date(f.createdAt),
    }));
    parsed.auditLogs = (parsed.auditLogs ?? []).map((a) => ({
      ...a,
      createdAt: new Date(a.createdAt),
    }));
    parsed.companySettings = parsed.companySettings
      ? {
          commercialAddress: parsed.companySettings.commercialAddress
            ? sanitizeChileAddress(parsed.companySettings.commercialAddress)
            : null,
          phone:
            typeof parsed.companySettings.phone === "string" &&
            parsed.companySettings.phone.trim()
              ? parsed.companySettings.phone.trim()
              : null,
          updatedAt: new Date(parsed.companySettings.updatedAt),
        }
      : null;
    parsed.followUpSettings = parsed.followUpSettings
      ? sanitizeFollowUpSettings(parsed.followUpSettings)
      : null;
    globalStore.studio360Memory = parsed;
    return parsed;
  } catch {
    const store = emptyStore();
    globalStore.studio360Memory = store;
    return store;
  }
}

async function save(store: StoreShape) {
  globalStore.studio360Memory = store;
  await mkdir(path.dirname(DATA_PATH), { recursive: true });
  await writeFile(DATA_PATH, JSON.stringify(store, null, 2), "utf8");
}

function preferPersonName(incoming: string, current: string): string {
  const next = (incoming || "").trim();
  const prev = (current || "").trim();
  if (!next) return prev;
  if (/^studio\s*360$/i.test(next)) return prev || next;
  if (/^studio\s*360$/i.test(prev)) return next;
  return next || prev;
}

function normalizeClientCode(code: string): string {
  if (code.startsWith("L-")) return `C-${code.slice(2)}`;
  return code;
}

export async function nextPublicCode(): Promise<string> {
  const store = await load();
  store.projectCodeValue += 1;
  await save(store);
  return buildEntityCode("P", store.projectCodeValue);
}

export async function nextLeadCode(): Promise<string> {
  const store = await load();
  store.leadCodeValue += 1;
  await save(store);
  return buildEntityCode("C", store.leadCodeValue);
}

export async function createClientRecord(input: {
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
}): Promise<Client> {
  const store = await load();
  const email = input.email?.trim().toLowerCase() || null;
  const phone = input.phone?.trim() || null;
  const client: Client = {
    id: createId("cli"),
    leadCode: await nextLeadCode(),
    firstName: input.firstName,
    lastName: input.lastName,
    email,
    phone,
    address: input.address ?? null,
    driveFolderId: null,
    driveFolderUrl: null,
    deletedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  store.clients.push(client);
  await save(store);
  return client;
}

/** Ya no fusiona por email/teléfono: siempre crea una ficha nueva. */
export async function upsertClient(input: {
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
}): Promise<Client> {
  return createClientRecord(input);
}

function matchReviews(store: StoreShape): ClientMatchReview[] {
  if (!store.clientMatchReviews) store.clientMatchReviews = [];
  return store.clientMatchReviews;
}

export async function listClientMatchReviews(): Promise<ClientMatchReview[]> {
  const store = await load();
  return [...matchReviews(store)].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  );
}

export async function listPendingClientMatchReviews(): Promise<
  ClientMatchReview[]
> {
  const reviews = await listClientMatchReviews();
  return reviews.filter((review) => review.status === "pending");
}

export async function getClientMatchReviewById(
  id: string,
): Promise<ClientMatchReview | null> {
  const store = await load();
  return matchReviews(store).find((review) => review.id === id) ?? null;
}

export async function createClientMatchReview(input: {
  newClientId: string;
  existingClientId: string;
  projectId?: string | null;
  reason: ClientMatchReason;
}): Promise<ClientMatchReview> {
  const store = await load();
  const review: ClientMatchReview = {
    id: createId("cmr"),
    newClientId: input.newClientId,
    existingClientId: input.existingClientId,
    projectId: input.projectId ?? null,
    reason: input.reason,
    status: "pending",
    createdAt: new Date(),
    resolvedAt: null,
  };
  matchReviews(store).push(review);
  await save(store);
  return review;
}

export async function updateClientMatchReview(
  id: string,
  data: Partial<Pick<ClientMatchReview, "status" | "resolvedAt">>,
): Promise<ClientMatchReview> {
  const store = await load();
  const review = matchReviews(store).find((item) => item.id === id);
  if (!review) throw new Error("Match review not found");
  if (data.status !== undefined) review.status = data.status;
  if (data.resolvedAt !== undefined) review.resolvedAt = data.resolvedAt;
  await save(store);
  return review;
}

function removeMatchReviewsForClient(store: StoreShape, clientId: string) {
  store.clientMatchReviews = matchReviews(store).filter(
    (review) =>
      review.newClientId !== clientId && review.existingClientId !== clientId,
  );
}

export async function updateClient(
  id: string,
  data: Partial<{
    firstName: string;
    lastName: string;
    email: string | null;
    phone: string | null;
    address: string | null;
    driveFolderId: string | null;
    driveFolderUrl: string | null;
  }>,
): Promise<Client> {
  const store = await load();
  const client = store.clients.find((c) => c.id === id);
  if (!client) throw new Error("Client not found");
  if (data.firstName !== undefined) {
    client.firstName = preferPersonName(data.firstName, client.firstName);
  }
  if (data.lastName !== undefined) {
    client.lastName = preferPersonName(data.lastName || "", client.lastName);
  }
  if (data.email !== undefined) {
    client.email = data.email?.trim() || null;
  }
  if (data.phone !== undefined) {
    client.phone = data.phone?.trim() || null;
  }
  if (data.address !== undefined) {
    client.address = data.address?.trim() || null;
  }
  if (data.driveFolderId !== undefined) {
    client.driveFolderId = data.driveFolderId;
  }
  if (data.driveFolderUrl !== undefined) {
    client.driveFolderUrl = data.driveFolderUrl;
  }
  // Códigos permanentes no se reasignan aquí. Solo L- → C- (mismo número).
  if (client.leadCode.startsWith("L-")) {
    client.leadCode = normalizeClientCode(client.leadCode);
  }
  client.updatedAt = new Date();
  await save(store);
  return client;
}

export async function promoteTemporaryLeadCode(id: string): Promise<Client> {
  const store = await load();
  const client = store.clients.find((c) => c.id === id);
  if (!client) throw new Error("Client not found");
  if (client.leadCode && !client.leadCode.startsWith("TMP-")) {
    client.leadCode = normalizeClientCode(client.leadCode);
    client.updatedAt = new Date();
    await save(store);
    return client;
  }
  client.leadCode = await nextLeadCode();
  client.updatedAt = new Date();
  await save(store);
  return client;
}

export async function setClientLeadCode(
  id: string,
  leadCode: string,
): Promise<Client> {
  const store = await load();
  const client = store.clients.find((c) => c.id === id);
  if (!client) throw new Error("Client not found");
  client.leadCode = leadCode;
  client.updatedAt = new Date();
  await save(store);
  return client;
}

export async function setProjectPublicCode(
  id: string,
  publicCode: string,
): Promise<Project> {
  const store = await load();
  const project = store.projects.find((p) => p.id === id);
  if (!project) throw new Error("Project not found");
  project.publicCode = publicCode;
  project.updatedAt = new Date();
  await save(store);
  return project;
}

export async function setCodeSequences(options: {
  projectValue: number;
  leadValue: number;
}): Promise<void> {
  const store = await load();
  store.projectCodeValue = options.projectValue;
  store.leadCodeValue = options.leadValue;
  await save(store);
}

export async function updateVisitNotes(
  visitId: string,
  notes: string | null,
): Promise<void> {
  const store = await load();
  const visit = store.visits.find((v) => v.id === visitId);
  if (!visit) return;
  visit.notes = notes;
  visit.updatedAt = new Date();
  await save(store);
}

export async function updateVisit(
  visitId: string,
  data: Partial<Pick<Visit, "bookedAt" | "scheduledAt" | "notes">>,
): Promise<void> {
  const store = await load();
  const visit = store.visits.find((v) => v.id === visitId);
  if (!visit) return;
  Object.assign(visit, data, { updatedAt: new Date() });
  await save(store);
}

export async function getClientById(id: string): Promise<Client | null> {
  const store = await load();
  return store.clients.find((c) => c.id === id) ?? null;
}

export async function listClients(): Promise<ClientWithProjects[]> {
  const store = await load();
  return store.clients
    .filter((client) => !client.deletedAt)
    .map((client) => {
      const projects = store.projects
        .filter((p) => p.clientId === client.id && !p.deletedAt)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return {
        ...client,
        projects: projects.slice(0, 5),
        projectCount: projects.length,
      };
    })
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

export async function getClientWithProjects(
  id: string,
): Promise<ClientWithProjects | null> {
  const client = await getClientById(id);
  if (!client) return null;
  const store = await load();
  const projects = store.projects
    .filter((p) => p.clientId === id && !p.deletedAt)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return { ...client, projects, projectCount: projects.length };
}

export async function deleteClient(id: string): Promise<void> {
  const store = await load();
  const stillHas = store.projects.some(
    (p) => p.clientId === id && !p.deletedAt,
  );
  if (stillHas) {
    throw new Error("Client still has projects");
  }
  store.clients = store.clients.filter((c) => c.id !== id);
  removeMatchReviewsForClient(store, id);
  await save(store);
}

export async function setProjectTrashed(
  id: string,
  input: { deletedAt: Date | null; deletedWithClient?: boolean },
): Promise<Project> {
  const store = await load();
  const project = store.projects.find((p) => p.id === id);
  if (!project) throw new Error("Project not found");
  project.deletedAt = input.deletedAt;
  project.deletedWithClient = input.deletedAt
    ? Boolean(input.deletedWithClient)
    : false;
  project.updatedAt = new Date();
  await save(store);
  return project;
}

export async function setClientTrashed(
  id: string,
  deletedAt: Date | null,
): Promise<Client> {
  const store = await load();
  const client = store.clients.find((c) => c.id === id);
  if (!client) throw new Error("Client not found");
  client.deletedAt = deletedAt;
  client.updatedAt = new Date();
  await save(store);
  return client;
}

export async function listProjectsByClientId(
  clientId: string,
  options?: { includeDeleted?: boolean },
): Promise<Project[]> {
  const store = await load();
  return store.projects
    .filter(
      (p) =>
        p.clientId === clientId &&
        (options?.includeDeleted ? true : !p.deletedAt),
    )
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export async function listTrashedProjects(): Promise<TrashedProject[]> {
  const store = await load();
  return store.projects
    .filter((p) => Boolean(p.deletedAt))
    .sort(
      (a, b) => (b.deletedAt?.getTime() ?? 0) - (a.deletedAt?.getTime() ?? 0),
    )
    .map((project) => ({
      ...project,
      client: store.clients.find((c) => c.id === project.clientId) ?? null,
    }));
}

export async function listTrashedClients(): Promise<TrashedClient[]> {
  const store = await load();
  return store.clients
    .filter((c) => Boolean(c.deletedAt))
    .sort(
      (a, b) => (b.deletedAt?.getTime() ?? 0) - (a.deletedAt?.getTime() ?? 0),
    )
    .map((client) => ({
      ...client,
      projects: store.projects
        .filter((p) => p.clientId === client.id)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
    }));
}

export async function hardDeleteProject(id: string): Promise<void> {
  const store = await load();
  const quoteIds = store.quotes
    .filter((q) => q.projectId === id)
    .map((q) => q.id);
  store.quoteLines = store.quoteLines.filter(
    (l) => !quoteIds.includes(l.quoteId),
  );
  store.quotes = store.quotes.filter((q) => q.projectId !== id);
  store.quoteImages = store.quoteImages.filter((i) => i.projectId !== id);
  store.projectNotes = store.projectNotes.filter((n) => n.projectId !== id);
  store.projectExpenses = store.projectExpenses.filter(
    (e) => e.projectId !== id,
  );
  store.projectPayments = store.projectPayments.filter(
    (p) => p.projectId !== id,
  );
  store.purchaseOrders = store.purchaseOrders.filter(
    (o) => o.projectId !== id,
  );
  // Las compras son de la empresa: quedan, pero vuelven a estar por asignar.
  store.purchases = store.purchases.map((p) =>
    p.projectId === id
      ? { ...p, ...UNASSIGNED_PURCHASE, updatedAt: new Date() }
      : p,
  );
  store.workExecutions = store.workExecutions.filter(
    (e) => e.projectId !== id,
  );
  store.tasks = store.tasks.filter((t) => t.projectId !== id);
  store.visits = store.visits.filter((v) => v.projectId !== id);
  store.files = store.files.filter((f) => f.projectId !== id);
  store.projects = store.projects.filter((p) => p.id !== id);
  await save(store);
}

export async function hardDeleteClient(id: string): Promise<void> {
  const store = await load();
  store.clients = store.clients.filter((c) => c.id !== id);
  store.tasks = store.tasks.filter((t) => t.clientId !== id);
  removeMatchReviewsForClient(store, id);
  await save(store);
}

export async function createProject(input: {
  publicCode: string;
  clientId: string;
  status?: ProjectStatus;
  stageId?: string | null;
  title?: string | null;
  calendarEventId?: string | null;
  driveFolderId?: string | null;
  driveFolderUrl?: string | null;
  driveSyncPending?: boolean;
}): Promise<Project> {
  const stageId = input.stageId ?? (await getFirstPipelineStageId());
  const store = await load();
  const now = new Date();
  const project: Project = {
    id: createId("prj"),
    publicCode: input.publicCode,
    clientId: input.clientId,
    status: input.status ?? "RESERVADO",
    stageId,
    boardOrder: -now.getTime(),
    title: input.title ?? null,
    notes: null,
    calendarEventId: input.calendarEventId ?? null,
    driveFolderId: input.driveFolderId ?? null,
    driveFolderUrl: input.driveFolderUrl ?? null,
    driveSyncPending: input.driveSyncPending ?? false,
    followUpCount: 0,
    followUpStartedAt: null,
    followUpLastAt: null,
    followUpNextNumber: null,
    followUpNextAt: null,
    followUpTaskId: null,
    followUpTaskListId: null,
    closedAt: null,
    closingOutcome: null,
    closedQuoteId: null,
    closedAmount: null,
    deletedAt: null,
    deletedWithClient: false,
    createdAt: now,
    updatedAt: now,
  };
  store.projects.push(project);
  await save(store);
  return project;
}

export async function reorderProjectsInStage(
  stageId: string,
  orderedIds: string[],
  status?: Project["status"],
): Promise<void> {
  const store = await load();
  const now = new Date();
  orderedIds.forEach((id, index) => {
    const project = store.projects.find((p) => p.id === id);
    if (project) {
      const previousStageId = project.stageId;
      project.stageId = stageId;
      project.boardOrder = index;
      if (status && previousStageId !== stageId) {
        project.status = status;
      }
      project.updatedAt = now;
    }
  });
  await save(store);
}

export async function updateProject(
  id: string,
  data: Partial<
    Pick<
      Project,
      | "clientId"
      | "status"
      | "stageId"
      | "boardOrder"
      | "title"
      | "notes"
      | "driveFolderId"
      | "driveFolderUrl"
      | "driveSyncPending"
      | "calendarEventId"
      | "followUpCount"
      | "followUpStartedAt"
      | "followUpLastAt"
      | "followUpNextNumber"
      | "followUpNextAt"
      | "followUpTaskId"
      | "followUpTaskListId"
      | "closedAt"
      | "closingOutcome"
      | "closedQuoteId"
      | "closedAmount"
    >
  >,
): Promise<Project> {
  const store = await load();
  const project = store.projects.find((p) => p.id === id);
  if (!project) throw new Error("Project not found");
  Object.assign(project, data, { updatedAt: new Date() });
  await save(store);
  return project;
}

async function withRelations(project: Project): Promise<ProjectWithRelations | null> {
  const store = await load();
  const client = store.clients.find((c) => c.id === project.clientId);
  if (!client) return null;
  const visits = store.visits
    .filter((v) => v.projectId === project.id)
    .sort((a, b) => b.scheduledAt.getTime() - a.scheduledAt.getTime());
  const files = store.files
    .filter((f) => f.projectId === project.id)
    .map((f) => ({
      ...f,
      mimeType: f.mimeType ?? null,
      webViewLink: f.webViewLink ?? null,
    }))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const projectNotes = await listProjectNotes(project.id);
  return { ...project, client, visits, files, projectNotes };
}

export async function listProjectNotes(
  projectId: string,
): Promise<ProjectNote[]> {
  const store = await load();
  let notes = store.projectNotes
    .filter((n) => n.projectId === projectId)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  if (notes.length === 0) {
    const project = store.projects.find((p) => p.id === projectId);
    const legacy = project?.notes?.trim() ?? "";
    if (legacy) {
      const migrated = await createProjectNote({ projectId, body: legacy });
      const storeAfter = await load();
      const projectAfter = storeAfter.projects.find((p) => p.id === projectId);
      if (projectAfter) {
        projectAfter.notes = null;
        projectAfter.updatedAt = new Date();
        await save(storeAfter);
      }
      notes = [migrated];
    }
  }

  return notes;
}

export async function createProjectNote(input: {
  projectId: string;
  body: string;
}): Promise<ProjectNote> {
  const store = await load();
  const now = new Date();
  const note: ProjectNote = {
    id: createId("note"),
    projectId: input.projectId,
    body: input.body.trim(),
    createdAt: now,
    updatedAt: now,
  };
  store.projectNotes.push(note);
  await save(store);
  return note;
}

export async function updateProjectNote(
  noteId: string,
  body: string,
): Promise<ProjectNote> {
  const store = await load();
  const note = store.projectNotes.find((n) => n.id === noteId);
  if (!note) throw new Error("Note not found");
  const now = new Date();
  note.body = body.trim();
  note.createdAt = now;
  note.updatedAt = now;
  await save(store);
  return note;
}

export async function deleteProjectNote(noteId: string): Promise<void> {
  const store = await load();
  store.projectNotes = store.projectNotes.filter((n) => n.id !== noteId);
  await save(store);
}

export async function getProjectNoteById(
  noteId: string,
): Promise<ProjectNote | null> {
  const store = await load();
  return store.projectNotes.find((n) => n.id === noteId) ?? null;
}

export async function listAllProjectExpenses(): Promise<ProjectExpense[]> {
  const store = await load();
  return [...store.projectExpenses].sort(
    (a, b) => b.expenseDate.getTime() - a.expenseDate.getTime(),
  );
}

export async function listProjectExpenses(
  projectId: string,
): Promise<ProjectExpense[]> {
  const store = await load();
  return store.projectExpenses
    .filter((e) => e.projectId === projectId)
    .sort((a, b) => b.expenseDate.getTime() - a.expenseDate.getTime());
}

export async function createProjectExpense(input: {
  projectId: string;
  amount: number;
  description: string;
  category: ProjectExpenseCategory;
  expenseDate: Date;
  invoiceNumber?: string;
}): Promise<ProjectExpense> {
  const store = await load();
  const now = new Date();
  const expense: ProjectExpense = {
    id: createId("exp"),
    projectId: input.projectId,
    amount: input.amount,
    description: input.description.trim(),
    category: input.category,
    expenseDate: input.expenseDate,
    invoiceNumber: (input.invoiceNumber ?? "").trim(),
    attachments: [],
    createdAt: now,
    updatedAt: now,
  };
  store.projectExpenses.push(expense);
  await save(store);
  return expense;
}

export async function updateProjectExpense(
  expenseId: string,
  data: Partial<
    Pick<
      ProjectExpense,
      | "amount"
      | "description"
      | "category"
      | "expenseDate"
      | "invoiceNumber"
      | "attachments"
    >
  >,
): Promise<ProjectExpense> {
  const store = await load();
  const expense = store.projectExpenses.find((e) => e.id === expenseId);
  if (!expense) throw new Error("Expense not found");
  if (data.amount !== undefined) expense.amount = data.amount;
  if (data.description !== undefined) expense.description = data.description.trim();
  if (data.category !== undefined) expense.category = data.category;
  if (data.expenseDate !== undefined) expense.expenseDate = data.expenseDate;
  if (data.invoiceNumber !== undefined) {
    expense.invoiceNumber = data.invoiceNumber.trim();
  }
  if (data.attachments !== undefined) {
    expense.attachments = data.attachments.map((a) => ({ ...a }));
  }
  expense.updatedAt = new Date();
  await save(store);
  return expense;
}

export async function deleteProjectExpense(expenseId: string): Promise<void> {
  const store = await load();
  store.projectExpenses = store.projectExpenses.filter((e) => e.id !== expenseId);
  await save(store);
}

export async function getProjectExpenseById(
  expenseId: string,
): Promise<ProjectExpense | null> {
  const store = await load();
  return store.projectExpenses.find((e) => e.id === expenseId) ?? null;
}

export async function listAllProjectPayments(): Promise<ProjectPayment[]> {
  const store = await load();
  return [...store.projectPayments].sort(
    (a, b) => b.paymentDate.getTime() - a.paymentDate.getTime(),
  );
}

export async function listProjectPayments(
  projectId: string,
): Promise<ProjectPayment[]> {
  const store = await load();
  return store.projectPayments
    .filter((p) => p.projectId === projectId)
    .sort((a, b) => b.paymentDate.getTime() - a.paymentDate.getTime());
}

export async function createProjectPayment(input: {
  projectId: string;
  amount: number;
  paymentDate: Date;
  method: ProjectPaymentMethod;
  description: string;
}): Promise<ProjectPayment> {
  const store = await load();
  const now = new Date();
  const payment: ProjectPayment = {
    id: createId("pay"),
    projectId: input.projectId,
    amount: input.amount,
    paymentDate: input.paymentDate,
    method: input.method,
    description: input.description.trim(),
    createdAt: now,
    updatedAt: now,
  };
  store.projectPayments.push(payment);
  await save(store);
  return payment;
}

export async function updateProjectPayment(
  paymentId: string,
  data: Partial<
    Pick<ProjectPayment, "amount" | "paymentDate" | "method" | "description">
  >,
): Promise<ProjectPayment> {
  const store = await load();
  const payment = store.projectPayments.find((p) => p.id === paymentId);
  if (!payment) throw new Error("Payment not found");
  if (data.amount !== undefined) payment.amount = data.amount;
  if (data.paymentDate !== undefined) payment.paymentDate = data.paymentDate;
  if (data.method !== undefined) payment.method = data.method;
  if (data.description !== undefined) {
    payment.description = data.description.trim();
  }
  payment.updatedAt = new Date();
  await save(store);
  return payment;
}

export async function deleteProjectPayment(paymentId: string): Promise<void> {
  const store = await load();
  store.projectPayments = store.projectPayments.filter(
    (p) => p.id !== paymentId,
  );
  await save(store);
}

export async function getProjectPaymentById(
  paymentId: string,
): Promise<ProjectPayment | null> {
  const store = await load();
  return store.projectPayments.find((p) => p.id === paymentId) ?? null;
}

/** Referencia registrada en el CRM para un archivo de Drive (o null). */
export async function getFileRefByDriveFileId(
  driveFileId: string,
): Promise<FileRef | null> {
  const store = await load();
  return store.files.find((f) => f.driveFileId === driveFileId) ?? null;
}

export async function createAuditLog(input: {
  action: AuditAction;
  actorEmail: string;
  target?: string | null;
  detail?: string | null;
}): Promise<AuditLog> {
  const store = await load();
  const entry: AuditLog = {
    id: createId("audit"),
    action: input.action,
    actorEmail: input.actorEmail,
    target: input.target ?? null,
    detail: input.detail ?? null,
    createdAt: new Date(),
  };
  store.auditLogs.push(entry);
  await save(store);
  return entry;
}

export async function listAuditLogs(limit = 100): Promise<AuditLog[]> {
  const store = await load();
  return [...store.auditLogs]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, limit);
}

export async function listAuditLogsByTarget(
  target: string,
  limit = 200,
): Promise<AuditLog[]> {
  const store = await load();
  return store.auditLogs
    .filter((log) => log.target === target)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, limit);
}

export async function createFileRef(input: {
  projectId: string;
  driveFileId: string;
  kind: import("@/lib/crm/types").FileKind;
  name: string;
  mimeType?: string | null;
  webViewLink?: string | null;
}): Promise<FileRef> {
  const store = await load();
  const file: FileRef = {
    id: createId("file"),
    projectId: input.projectId,
    driveFileId: input.driveFileId,
    kind: input.kind,
    name: input.name,
    mimeType: input.mimeType ?? null,
    webViewLink: input.webViewLink ?? null,
    createdAt: new Date(),
  };
  store.files.push(file);
  await save(store);
  return file;
}

export async function getProjectById(
  id: string,
): Promise<ProjectWithRelations | null> {
  const store = await load();
  const project = store.projects.find((p) => p.id === id);
  if (!project) return null;
  return withRelations(project);
}

export async function getProjectByCalendarEventId(
  calendarEventId: string,
): Promise<ProjectWithRelations | null> {
  const store = await load();
  const project = store.projects.find(
    (p) => p.calendarEventId === calendarEventId,
  );
  if (!project) return null;
  return withRelations(project);
}

export async function listProjects(options?: {
  status?: ProjectStatus;
}): Promise<ProjectWithRelations[]> {
  const store = await load();
  const projects = store.projects
    .filter((p) => !p.deletedAt)
    .filter((p) => (options?.status ? p.status === options.status : true))
    .sort((a, b) => {
      if (a.boardOrder !== b.boardOrder) return a.boardOrder - b.boardOrder;
      return b.createdAt.getTime() - a.createdAt.getTime();
    });
  const result: ProjectWithRelations[] = [];
  for (const project of projects) {
    const full = await withRelations(project);
    if (full) result.push(full);
  }
  return result;
}

export async function createVisit(input: {
  projectId: string;
  scheduledAt: Date;
  bookedAt?: Date;
  durationMin?: number;
  timezone?: string;
  source: VisitSource;
  notes?: string | null;
}): Promise<Visit> {
  const store = await load();
  const now = new Date();
  const visit: Visit = {
    id: createId("vis"),
    projectId: input.projectId,
    scheduledAt: input.scheduledAt,
    bookedAt: input.bookedAt ?? now,
    durationMin: input.durationMin ?? 60,
    timezone: input.timezone ?? "America/Santiago",
    source: input.source,
    notes: input.notes ?? null,
    createdAt: now,
    updatedAt: now,
  };
  store.visits.push(visit);
  await save(store);
  return visit;
}

export async function countVisitsBetween(
  start: Date,
  end: Date,
): Promise<number> {
  const store = await load();
  return store.visits.filter(
    (v) =>
      v.scheduledAt.getTime() >= start.getTime() &&
      v.scheduledAt.getTime() <= end.getTime(),
  ).length;
}

export async function countProjectsByStatus(
  status: ProjectStatus,
): Promise<number> {
  const store = await load();
  return store.projects.filter((p) => p.status === status && !p.deletedAt)
    .length;
}

export async function listPendingDriveProjects(): Promise<Project[]> {
  const store = await load();
  return store.projects
    .filter((p) => p.driveSyncPending && !p.deletedAt)
    .slice(0, 50);
}

export async function getCompanySettings(): Promise<CompanySettings> {
  const store = await load();
  return (
    store.companySettings ?? {
      commercialAddress: null,
      phone: null,
      updatedAt: new Date(0),
    }
  );
}

export async function updateCompanySettings(input: {
  commercialAddress?: ChileAddress | null;
  phone?: string | null;
}): Promise<CompanySettings> {
  const store = await load();
  const existing = store.companySettings ?? {
    commercialAddress: null,
    phone: null,
    updatedAt: new Date(0),
  };
  const commercialAddress =
    input.commercialAddress !== undefined
      ? input.commercialAddress
        ? sanitizeChileAddress(input.commercialAddress)
        : null
      : existing.commercialAddress;
  const phone =
    input.phone !== undefined
      ? input.phone?.trim() || null
      : existing.phone;
  const next: CompanySettings = {
    commercialAddress:
      commercialAddress &&
      (commercialAddress.street ||
        commercialAddress.number ||
        commercialAddress.commune ||
        commercialAddress.region)
        ? commercialAddress
        : null,
    phone,
    updatedAt: new Date(),
  };
  store.companySettings = next;
  await save(store);
  return next;
}

export async function getFollowUpSettings(): Promise<FollowUpSettings> {
  const store = await load();
  return store.followUpSettings ?? DEFAULT_FOLLOW_UP_SETTINGS;
}

export async function updateFollowUpSettings(input: {
  count: number;
  intervalDays: number[];
}): Promise<FollowUpSettings> {
  const store = await load();
  const next = sanitizeFollowUpSettings({
    count: input.count,
    intervalDays: input.intervalDays,
    updatedAt: new Date(),
  });
  store.followUpSettings = next;
  await save(store);
  return next;
}

export async function getSiiConnection(): Promise<SiiConnection | null> {
  const saved = (await load()).siiConnection;
  if (!saved) return null;
  const date = (value: Date | null) => (value ? new Date(value) : null);
  return {
    ...saved,
    lastAttemptAt: date(saved.lastAttemptAt),
    lastSuccessAt: date(saved.lastSuccessAt),
    updatedAt: new Date(saved.updatedAt),
  };
}

export async function setSiiConnection(
  connection: SiiConnection,
): Promise<void> {
  const store = await load();
  store.siiConnection = connection;
  await save(store);
}

export async function deleteSiiConnection(): Promise<void> {
  const store = await load();
  store.siiConnection = null;
  await save(store);
}

export async function updateSiiConnectionStatus(
  savedAt: Date,
  patch: Partial<Pick<SiiConnection, "lastSuccessAt" | "lastError" | "blocked">>,
): Promise<void> {
  const current = await getSiiConnection();
  if (current?.updatedAt.getTime() !== savedAt.getTime()) return;
  await setSiiConnection({ ...current, ...patch });
}

export async function claimSiiQuery(
  request: SiiClaimRequest,
): Promise<SiiClaim> {
  const current = await getSiiConnection();
  const { claim, patch } = evaluateSiiClaim(current, request);
  if (current && patch) await setSiiConnection({ ...current, ...patch });
  return claim;
}

export async function getCalendarSyncToken(): Promise<string | null> {
  const store = await load();
  return store.calendarSyncToken;
}

export async function setCalendarSyncToken(syncToken: string): Promise<void> {
  const store = await load();
  store.calendarSyncToken = syncToken;
  await save(store);
}

export async function getCalendarEventVersions(): Promise<
  Record<string, string>
> {
  const store = await load();
  return { ...(store.calendarEventVersions ?? {}) };
}

export async function setCalendarEventVersions(
  versions: Record<string, string>,
): Promise<void> {
  const store = await load();
  store.calendarEventVersions = { ...versions };
  await save(store);
}

export async function upsertStaffUser(input: {
  firebaseUid: string;
  email: string;
  displayName?: string | null;
}): Promise<StaffUser> {
  const store = await load();
  const existing = store.staff.find((s) => s.firebaseUid === input.firebaseUid);
  if (existing) {
    existing.email = input.email;
    existing.displayName = input.displayName ?? existing.displayName;
    existing.updatedAt = new Date();
    await save(store);
    return existing;
  }
  const staff: StaffUser = {
    id: input.firebaseUid,
    firebaseUid: input.firebaseUid,
    email: input.email,
    displayName: input.displayName ?? null,
    role: "COMERCIAL",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  store.staff.push(staff);
  await save(store);
  return staff;
}

export async function listPipelineStages(): Promise<PipelineStage[]> {
  const store = await load();
  if (store.stages.length === 0) {
    return ensureDefaultPipelineStages();
  }
  if (!store.stages.some((s) => isClosedStageName(s.name))) {
    const now = new Date();
    store.stages.push({
      id: createId("stg"),
      name: CLOSED_STAGE_NAME,
      order: store.stages.length,
      createdAt: now,
      updatedAt: now,
    });
    await save(store);
  }
  const stages = sortStages(store.stages);
  const firstId = stages[0]?.id ?? null;
  if (firstId) {
    let changed = false;
    for (const project of store.projects) {
      if (!project.stageId) {
        project.stageId = firstId;
        changed = true;
      }
    }
    if (changed) await save(store);
  }
  return stages;
}

export async function ensureDefaultPipelineStages(): Promise<PipelineStage[]> {
  const store = await load();
  if (store.stages.length > 0) return sortStages(store.stages);
  const now = new Date();
  store.stages = DEFAULT_PIPELINE_STAGES.map((name, index) => ({
    id: createId("stg"),
    name,
    order: index,
    createdAt: now,
    updatedAt: now,
  }));
  const firstId = store.stages[0]?.id ?? null;
  if (firstId) {
    for (const project of store.projects) {
      if (!project.stageId) project.stageId = firstId;
    }
  }
  await save(store);
  return store.stages;
}

export async function getFirstPipelineStageId(): Promise<string | null> {
  const stages = await listPipelineStages();
  return stages[0]?.id ?? null;
}

export async function createPipelineStage(input: {
  name: string;
}): Promise<PipelineStage> {
  const store = await load();
  await listPipelineStages();
  const stage: PipelineStage = {
    id: createId("stg"),
    name: input.name.trim(),
    order: store.stages.length,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  store.stages.push(stage);
  await save(store);
  return stage;
}

export async function updatePipelineStage(
  id: string,
  data: Partial<Pick<PipelineStage, "name" | "order">>,
): Promise<PipelineStage> {
  const store = await load();
  const stage = store.stages.find((s) => s.id === id);
  if (!stage) throw new Error("Stage not found");
  if (data.name !== undefined && isClosedStageName(stage.name)) {
    throw new Error("La etapa Cerrado es fija y no se puede renombrar");
  }
  if (data.name !== undefined) stage.name = data.name.trim();
  if (data.order !== undefined) stage.order = data.order;
  stage.updatedAt = new Date();
  await save(store);
  return stage;
}

export async function deletePipelineStage(id: string): Promise<void> {
  const store = await load();
  if (store.stages.length <= 1) {
    throw new Error("Debe existir al menos una etapa en el pipeline");
  }
  const target = store.stages.find((s) => s.id === id);
  if (target && isClosedStageName(target.name)) {
    throw new Error("La etapa Cerrado es fija y no se puede eliminar");
  }
  const fallback = store.stages.find((s) => s.id !== id);
  if (!fallback) throw new Error("No hay etapa de destino");
  for (const project of store.projects) {
    if (project.stageId === id) project.stageId = fallback.id;
  }
  store.stages = store.stages.filter((s) => s.id !== id);
  store.stages
    .sort((a, b) => a.order - b.order)
    .forEach((stage, index) => {
      stage.order = index;
    });
  await save(store);
}

export async function reorderPipelineStages(
  orderedIds: string[],
): Promise<PipelineStage[]> {
  const store = await load();
  // "Cerrado" queda siempre al final, sin importar el orden recibido.
  const closedIds = store.stages
    .filter((s) => isClosedStageName(s.name))
    .map((s) => s.id);
  const finalOrder = [
    ...orderedIds.filter((id) => !closedIds.includes(id)),
    ...closedIds,
  ];
  finalOrder.forEach((id, index) => {
    const stage = store.stages.find((s) => s.id === id);
    if (stage) {
      stage.order = index;
      stage.updatedAt = new Date();
    }
  });
  await save(store);
  return sortStages(store.stages);
}

export async function listMaterialCategories(): Promise<MaterialCategory[]> {
  const store = await load();
  if (store.materialCategories.length === 0) {
    return ensureDefaultMaterialCategories();
  }
  return sortMaterialCategories(store.materialCategories);
}

export async function ensureDefaultMaterialCategories(): Promise<
  MaterialCategory[]
> {
  const store = await load();
  if (store.materialCategories.length > 0) {
    return sortMaterialCategories(store.materialCategories);
  }
  const now = new Date();
  store.materialCategories = DEFAULT_MATERIAL_CATEGORIES.map((name, index) => ({
    id: createId("mcg"),
    name,
    order: index,
    createdAt: now,
    updatedAt: now,
  }));
  await save(store);
  return store.materialCategories;
}

export async function createMaterialCategory(input: {
  name: string;
}): Promise<MaterialCategory> {
  const store = await load();
  await listMaterialCategories();
  if (isDuplicateCategoryName(input.name, store.materialCategories)) {
    throw new Error(DUPLICATE_CATEGORY_NAME_ERROR);
  }
  const category: MaterialCategory = {
    id: createId("mcg"),
    name: input.name.trim(),
    order: store.materialCategories.length,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  store.materialCategories.push(category);
  await save(store);
  return category;
}

export async function updateMaterialCategory(
  id: string,
  data: Partial<Pick<MaterialCategory, "name" | "order">>,
): Promise<MaterialCategory> {
  const store = await load();
  const category = store.materialCategories.find((c) => c.id === id);
  if (!category) throw new Error("Category not found");
  if (data.name !== undefined) {
    if (isDuplicateCategoryName(data.name, store.materialCategories, id)) {
      throw new Error(DUPLICATE_CATEGORY_NAME_ERROR);
    }
    category.name = data.name.trim();
  }
  if (data.order !== undefined) category.order = data.order;
  category.updatedAt = new Date();
  await save(store);
  return category;
}

export async function deleteMaterialCategory(id: string): Promise<void> {
  const store = await load();
  const exists = store.materialCategories.some((c) => c.id === id);
  if (!exists) throw new Error("Categoría no encontrada");
  for (const material of store.materials) {
    if (material.categoryId === id) material.categoryId = null;
  }
  store.materialCategories = store.materialCategories.filter((c) => c.id !== id);
  store.materialCategories
    .sort((a, b) => a.order - b.order)
    .forEach((category, index) => {
      category.order = index;
    });
  await save(store);
}

export async function listMaterials(): Promise<Material[]> {
  await listMaterialCategories();
  const store = await load();
  return [...store.materials].sort((a, b) =>
    a.name.localeCompare(b.name, "es"),
  );
}

export async function createMaterial(input: {
  name: string;
  categoryId?: string | null;
  unit: MaterialUnit;
  costPrice: number;
}): Promise<Material> {
  const categories = await listMaterialCategories();
  const store = await load();
  const material: Material = {
    id: createId("mat"),
    name: input.name.trim(),
    categoryId:
      input.categoryId === undefined
        ? (categories[0]?.id ?? null)
        : input.categoryId,
    unit: input.unit,
    costPrice: input.costPrice,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  store.materials.push(material);
  await save(store);
  return material;
}

export async function createMaterials(
  inputs: Array<{
    name: string;
    categoryId?: string | null;
    unit: MaterialUnit;
    costPrice: number;
  }>,
): Promise<Material[]> {
  if (inputs.length === 0) return [];
  const categories = await listMaterialCategories();
  const store = await load();
  const fallbackCategoryId = categories[0]?.id ?? null;
  const now = new Date();
  const created: Material[] = inputs.map((input) => ({
    id: createId("mat"),
    name: input.name.trim(),
    categoryId: input.categoryId ?? fallbackCategoryId,
    unit: input.unit,
    costPrice: input.costPrice,
    createdAt: now,
    updatedAt: now,
  }));
  store.materials.push(...created);
  await save(store);
  return created;
}

export async function updateMaterial(
  id: string,
  data: Partial<Pick<Material, "name" | "categoryId" | "unit" | "costPrice">>,
): Promise<Material> {
  const store = await load();
  const material = store.materials.find((m) => m.id === id);
  if (!material) throw new Error("Material not found");
  if (data.name !== undefined) material.name = data.name.trim();
  if (data.categoryId !== undefined) material.categoryId = data.categoryId;
  if (data.unit !== undefined) material.unit = data.unit;
  if (data.costPrice !== undefined) material.costPrice = data.costPrice;
  material.updatedAt = new Date();
  await save(store);
  return material;
}

export async function deleteMaterial(id: string): Promise<void> {
  const store = await load();
  store.materials = store.materials.filter((m) => m.id !== id);
  await save(store);
}

export async function deleteAllMaterials(): Promise<number> {
  const store = await load();
  const count = store.materials.length;
  store.materials = [];
  await save(store);
  return count;
}

export async function listQuotesByProject(
  projectId: string,
): Promise<Quote[]> {
  const store = await load();
  return store.quotes
    .filter((q) => q.projectId === projectId)
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

export async function listQuotesByProjectIds(
  projectIds: string[],
): Promise<Quote[]> {
  const store = await load();
  const projectIdSet = new Set(projectIds);
  return store.quotes
    .filter((quote) => projectIdSet.has(quote.projectId))
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

export async function listRecentQuotes(
  limit = 50,
): Promise<QuoteWithProject[]> {
  const store = await load();
  const liveProjectIds = new Set(
    store.projects.filter((p) => !p.deletedAt).map((p) => p.id),
  );
  const quotes = [...store.quotes]
    .filter((q) => liveProjectIds.has(q.projectId))
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, limit);
  const result: QuoteWithProject[] = [];
  for (const quote of quotes) {
    const project = await getProjectById(quote.projectId);
    if (!project) continue;
    result.push({ ...quote, project, client: project.client });
  }
  return result;
}

/** Cotizaciones modificadas desde `since` (igual que en Firestore). */
export async function listQuotesUpdatedSince(since: Date): Promise<Quote[]> {
  const store = await load();
  return store.quotes
    .filter((q) => q.updatedAt.getTime() >= since.getTime())
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

export async function listAllQuotes(): Promise<Quote[]> {
  const store = await load();
  return [...store.quotes].sort(
    (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
  );
}

export async function listAllQuoteLines(): Promise<QuoteLine[]> {
  const store = await load();
  return [...store.quoteLines];
}

/** Líneas de un conjunto acotado de cotizaciones (evita leer la colección). */
export async function listQuoteLinesByQuoteIds(
  quoteIds: string[],
): Promise<QuoteLine[]> {
  if (quoteIds.length === 0) return [];
  const store = await load();
  const wanted = new Set(quoteIds);
  return store.quoteLines.filter((line) => wanted.has(line.quoteId));
}

export async function getQuoteById(
  quoteId: string,
): Promise<QuoteWithLines | null> {
  const store = await load();
  const quote = store.quotes.find((q) => q.id === quoteId);
  if (!quote) return null;
  const lines = store.quoteLines
    .filter((l) => l.quoteId === quoteId)
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder || a.createdAt.getTime() - b.createdAt.getTime(),
    );
  return { ...quote, lines };
}

export async function getQuoteByCode(
  code: string,
): Promise<QuoteWithProject | null> {
  const normalized = code.trim().replace(/^#/, "").toUpperCase();
  if (!normalized) return null;
  const store = await load();
  const quote = store.quotes.find(
    (q) =>
      q.quoteCode &&
      q.quoteCode.trim().replace(/^#/, "").toUpperCase() === normalized,
  );
  if (!quote) return null;
  const project = await getProjectById(quote.projectId);
  if (!project) return null;
  return { ...quote, project, client: project.client };
}

export async function createQuote(input: {
  projectId: string;
  title?: string;
  quoteCode?: string;
}): Promise<Quote> {
  const store = await load();
  const now = new Date();
  const quoteCode = input.quoteCode?.trim() || null;
  const quote: Quote = {
    id: createId("quote"),
    projectId: input.projectId,
    quoteCode,
    title:
      input.title?.trim() ||
      (quoteCode ? `Cotización #${quoteCode}` : "Presupuesto de costos"),
    status: "DRAFT",
    commercialStatus: "NONE",
    mermaPercent: 0,
    utilidadPercent: 0,
    extraPercent: 0,
    discountPercent: 0,
    includeIva: false,
    warrantyMonths: 0,
    installmentCount: 0,
    installmentInterestFree: false,
    observations: "",
    showObservations: true,
    costs: { labor: 0, logistics: 0, materials: 0 },
    createdAt: now,
    updatedAt: now,
  };
  store.quotes.push(quote);
  await save(store);
  return quote;
}

/** Recalcula y guarda los costos de la cotización desde sus líneas. */
export async function setQuoteCosts(
  quoteId: string,
  costs: QuoteCosts,
): Promise<void> {
  const store = await load();
  const quote = store.quotes.find((q) => q.id === quoteId);
  if (!quote) return;
  quote.costs = costs;
  await save(store);
}

function refreshQuoteCosts(store: StoreShape, quoteId: string) {
  const quote = store.quotes.find((q) => q.id === quoteId);
  if (!quote) return;
  quote.costs = quoteCostsFromLines(
    store.quoteLines.filter((l) => l.quoteId === quoteId),
  );
}

export async function updateQuote(
  quoteId: string,
  data: Partial<
    Pick<
      Quote,
      | "title"
      | "status"
      | "commercialStatus"
      | "mermaPercent"
      | "utilidadPercent"
      | "extraPercent"
      | "discountPercent"
      | "includeIva"
      | "warrantyMonths"
      | "installmentCount"
      | "installmentInterestFree"
      | "observations"
      | "showObservations"
    >
  >,
): Promise<Quote> {
  const store = await load();
  const quote = store.quotes.find((q) => q.id === quoteId);
  if (!quote) throw new Error("Quote not found");
  if (data.title !== undefined) quote.title = data.title.trim();
  if (data.status !== undefined) quote.status = data.status;
  if (data.commercialStatus !== undefined) {
    quote.commercialStatus = data.commercialStatus;
  }
  if (data.mermaPercent !== undefined) quote.mermaPercent = data.mermaPercent;
  if (data.utilidadPercent !== undefined) {
    quote.utilidadPercent = data.utilidadPercent;
  }
  if (data.extraPercent !== undefined) quote.extraPercent = data.extraPercent;
  if (data.discountPercent !== undefined) {
    quote.discountPercent = data.discountPercent;
  }
  if (data.includeIva !== undefined) quote.includeIva = data.includeIva;
  if (data.warrantyMonths !== undefined) {
    quote.warrantyMonths = data.warrantyMonths;
  }
  if (data.installmentCount !== undefined) {
    quote.installmentCount = data.installmentCount;
  }
  if (data.installmentInterestFree !== undefined) {
    quote.installmentInterestFree = data.installmentInterestFree;
  }
  if (data.observations !== undefined) {
    quote.observations = data.observations;
  }
  if (data.showObservations !== undefined) {
    quote.showObservations = data.showObservations;
  }
  quote.updatedAt = new Date();
  await save(store);
  return quote;
}

export async function deleteQuote(quoteId: string): Promise<void> {
  const store = await load();
  store.quotes = store.quotes.filter((q) => q.id !== quoteId);
  store.quoteLines = store.quoteLines.filter((l) => l.quoteId !== quoteId);
  store.quoteImages = store.quoteImages.filter((i) => i.quoteId !== quoteId);
  await save(store);
}

export async function addQuoteLines(input: {
  quoteId: string;
  materials: Array<{
    materialId: string;
    name: string;
    categoryId: string | null;
    categoryName: string;
    unit: MaterialUnit;
    unitCost: number;
    quantity?: number;
  }>;
}): Promise<QuoteLine[]> {
  const store = await load();
  const existing = store.quoteLines.filter((l) => l.quoteId === input.quoteId);
  let sortOrder = existing.length;
  const now = new Date();
  const created: QuoteLine[] = [];
  const existingIds = new Set(existing.map((l) => l.materialId));

  for (const material of input.materials) {
    if (existingIds.has(material.materialId)) continue;
    const line: QuoteLine = {
      id: createId("qline"),
      quoteId: input.quoteId,
      materialId: material.materialId,
      name: material.name,
      categoryId: material.categoryId,
      categoryName: material.categoryName,
      unit: material.unit,
      unitCost: material.unitCost,
      quantity: material.quantity ?? 1,
      sortOrder,
      createdAt: now,
      updatedAt: now,
    };
    store.quoteLines.push(line);
    created.push(line);
    sortOrder += 1;
  }

  const quote = store.quotes.find((q) => q.id === input.quoteId);
  if (quote) quote.updatedAt = now;
  refreshQuoteCosts(store, input.quoteId);
  await save(store);
  return created;
}

export async function updateQuoteLine(
  lineId: string,
  data: Partial<Pick<QuoteLine, "quantity" | "sortOrder" | "unitCost" | "unit">>,
): Promise<QuoteLine> {
  const store = await load();
  const line = store.quoteLines.find((l) => l.id === lineId);
  if (!line) throw new Error("Quote line not found");
  if (data.quantity !== undefined) line.quantity = data.quantity;
  if (data.sortOrder !== undefined) line.sortOrder = data.sortOrder;
  if (data.unitCost !== undefined) line.unitCost = data.unitCost;
  if (data.unit !== undefined) line.unit = data.unit;
  line.updatedAt = new Date();
  const quote = store.quotes.find((q) => q.id === line.quoteId);
  if (quote) quote.updatedAt = line.updatedAt;
  refreshQuoteCosts(store, line.quoteId);
  await save(store);
  return line;
}

export async function deleteQuoteLine(lineId: string): Promise<void> {
  const store = await load();
  const line = store.quoteLines.find((l) => l.id === lineId);
  if (!line) return;
  store.quoteLines = store.quoteLines.filter((l) => l.id !== lineId);
  const quote = store.quotes.find((q) => q.id === line.quoteId);
  if (quote) quote.updatedAt = new Date();
  refreshQuoteCosts(store, line.quoteId);
  await save(store);
}

export async function getQuoteLineById(
  lineId: string,
): Promise<QuoteLine | null> {
  const store = await load();
  return store.quoteLines.find((l) => l.id === lineId) ?? null;
}

export async function cloneQuoteToProject(input: {
  sourceQuoteId: string;
  targetProjectId: string;
  quoteCode: string;
  title?: string;
}): Promise<QuoteWithLines> {
  const store = await load();
  const source = store.quotes.find((q) => q.id === input.sourceQuoteId);
  if (!source) throw new Error("Quote not found");
  const sourceLines = store.quoteLines
    .filter((l) => l.quoteId === source.id)
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder || a.createdAt.getTime() - b.createdAt.getTime(),
    );

  const now = new Date();
  const quoteCode = input.quoteCode.trim();
  const quote: Quote = {
    id: createId("quote"),
    projectId: input.targetProjectId,
    quoteCode,
    title: input.title?.trim() || `Cotización #${quoteCode}`,
    status: "DRAFT",
    commercialStatus: "NONE",
    mermaPercent: source.mermaPercent,
    utilidadPercent: source.utilidadPercent,
    extraPercent: source.extraPercent,
    discountPercent: source.discountPercent,
    includeIva: source.includeIva,
    warrantyMonths: source.warrantyMonths,
    installmentCount: source.installmentCount,
    installmentInterestFree: source.installmentInterestFree,
    observations: source.observations,
    showObservations: source.showObservations,
    costs: source.costs ?? quoteCostsFromLines(sourceLines),
    createdAt: now,
    updatedAt: now,
  };
  store.quotes.push(quote);

  const lines: QuoteLine[] = sourceLines.map((line) => ({
    id: createId("qline"),
    quoteId: quote.id,
    materialId: line.materialId,
    name: line.name,
    categoryId: line.categoryId,
    categoryName: line.categoryName,
    unit: line.unit,
    unitCost: line.unitCost,
    quantity: line.quantity,
    sortOrder: line.sortOrder,
    createdAt: now,
    updatedAt: now,
  }));
  store.quoteLines.push(...lines);
  await save(store);
  return { ...quote, lines };
}

export type PurchaseOrderInput = Pick<
  PurchaseOrder,
  | "orderDate"
  | "supplierId"
  | "supplierName"
  | "supplierRut"
  | "supplierAddress"
  | "supplierDetails"
  | "deliveryAddress"
  | "deliveryMode"
  | "requestedBy"
  | "deliveryDate"
  | "notes"
  | "lines"
>;

export type PurchaseOrderPatch = Partial<
  PurchaseOrderInput &
    Pick<
      PurchaseOrder,
      | "status"
      | "expenseId"
      | "actualAmount"
      | "registeredAt"
      | "invoiceNumber"
    >
>;

export async function listPurchaseOrdersByProject(
  projectId: string,
): Promise<PurchaseOrder[]> {
  const store = await load();
  return store.purchaseOrders
    .filter((o) => o.projectId === projectId)
    .sort((a, b) => b.number - a.number);
}

export async function getPurchaseOrderById(
  orderId: string,
): Promise<PurchaseOrder | null> {
  const store = await load();
  return store.purchaseOrders.find((o) => o.id === orderId) ?? null;
}

export async function findPurchaseOrderByExpenseId(
  expenseId: string,
): Promise<PurchaseOrder | null> {
  const store = await load();
  return store.purchaseOrders.find((o) => o.expenseId === expenseId) ?? null;
}

export async function createPurchaseOrder(
  input: PurchaseOrderInput & { projectId: string },
): Promise<PurchaseOrder> {
  const store = await load();
  store.purchaseOrderValue += 1;
  const now = new Date();
  const order: PurchaseOrder = {
    id: createId("oc"),
    projectId: input.projectId,
    number: store.purchaseOrderValue,
    status: "PENDIENTE",
    orderDate: input.orderDate,
    supplierId: input.supplierId,
    supplierName: input.supplierName.trim(),
    supplierRut: input.supplierRut.trim(),
    supplierAddress: input.supplierAddress.trim(),
    supplierDetails: input.supplierDetails.trim(),
    deliveryAddress: input.deliveryAddress.trim(),
    deliveryMode: input.deliveryMode,
    requestedBy: input.requestedBy.trim(),
    deliveryDate: input.deliveryDate,
    notes: input.notes.trim(),
    lines: input.lines.map((line) => ({ ...line })),
    expenseId: null,
    actualAmount: null,
    invoiceNumber: "",
    registeredAt: null,
    createdAt: now,
    updatedAt: now,
  };
  store.purchaseOrders.push(order);
  await save(store);
  return { ...order };
}

export async function updatePurchaseOrder(
  orderId: string,
  data: PurchaseOrderPatch,
): Promise<PurchaseOrder> {
  const store = await load();
  const index = store.purchaseOrders.findIndex((o) => o.id === orderId);
  if (index < 0) throw new Error("Purchase order not found");
  const patch = Object.fromEntries(
    Object.entries(data).filter(([, value]) => value !== undefined),
  ) as PurchaseOrderPatch;
  const next: PurchaseOrder = {
    ...store.purchaseOrders[index],
    ...patch,
    updatedAt: new Date(),
  };
  store.purchaseOrders[index] = next;
  await save(store);
  return { ...next };
}

export async function deletePurchaseOrder(orderId: string): Promise<void> {
  const store = await load();
  store.purchaseOrders = store.purchaseOrders.filter((o) => o.id !== orderId);
  await save(store);
}

export type SupplierInput = Pick<
  Supplier,
  "name" | "rut" | "address" | "contactName" | "phone" | "email"
>;

export async function listSuppliers(): Promise<Supplier[]> {
  const store = await load();
  return [...store.suppliers].sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export async function getSupplierById(id: string): Promise<Supplier | null> {
  const store = await load();
  return store.suppliers.find((s) => s.id === id) ?? null;
}

export async function createSupplier(input: SupplierInput): Promise<Supplier> {
  const store = await load();
  const now = new Date();
  const supplier: Supplier = {
    id: createId("sup"),
    ...input,
    createdAt: now,
    updatedAt: now,
  };
  store.suppliers.push(supplier);
  await save(store);
  return { ...supplier };
}

export async function updateSupplier(
  id: string,
  input: SupplierInput,
): Promise<Supplier> {
  const store = await load();
  const index = store.suppliers.findIndex((s) => s.id === id);
  if (index < 0) throw new Error("Supplier not found");
  const next = { ...store.suppliers[index], ...input, updatedAt: new Date() };
  store.suppliers[index] = next;
  await save(store);
  return { ...next };
}

export async function deleteSupplier(id: string): Promise<void> {
  const store = await load();
  store.suppliers = store.suppliers.filter((s) => s.id !== id);
  store.supplierPrices = store.supplierPrices.filter((p) => p.supplierId !== id);
  await save(store);
}

export type SupplierPriceInput = Pick<
  SupplierPrice,
  "supplierId" | "materialId" | "price" | "note"
>;

export async function listSupplierPrices(): Promise<SupplierPrice[]> {
  const store = await load();
  return store.supplierPrices.map((p) => ({ ...p }));
}

export async function getSupplierPriceById(
  id: string,
): Promise<SupplierPrice | null> {
  const store = await load();
  const found = store.supplierPrices.find((p) => p.id === id);
  return found ? { ...found } : null;
}

export async function createSupplierPrice(
  input: SupplierPriceInput,
): Promise<SupplierPrice> {
  const store = await load();
  const now = new Date();
  const price: SupplierPrice = {
    id: createId("sprice"),
    ...input,
    createdAt: now,
    updatedAt: now,
  };
  store.supplierPrices.push(price);
  await save(store);
  return { ...price };
}

export async function updateSupplierPrice(
  id: string,
  input: Pick<SupplierPrice, "price" | "note">,
): Promise<SupplierPrice> {
  const store = await load();
  const index = store.supplierPrices.findIndex((p) => p.id === id);
  if (index < 0) throw new Error("Supplier price not found");
  const next = { ...store.supplierPrices[index], ...input, updatedAt: new Date() };
  store.supplierPrices[index] = next;
  await save(store);
  return { ...next };
}

export async function deleteSupplierPrice(id: string): Promise<void> {
  const store = await load();
  store.supplierPrices = store.supplierPrices.filter((p) => p.id !== id);
  await save(store);
}

export type RoofDraftWrite = Pick<
  RoofDraft,
  | "title"
  | "projectId"
  | "quoteId"
  | "showInQuote"
  | "showCostsInQuote"
  | "showSchemeInQuote"
  | "showMaterialsInQuote"
  | "input"
  | "snapshot"
>;

export async function listRoofDrafts(): Promise<RoofDraft[]> {
  const store = await load();
  return store.roofDrafts
    .map((d) => ({ ...d }))
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

export async function getRoofDraftById(id: string): Promise<RoofDraft | null> {
  const store = await load();
  const found = store.roofDrafts.find((d) => d.id === id);
  return found ? { ...found } : null;
}

export async function createRoofDraft(input: RoofDraftWrite): Promise<RoofDraft> {
  const store = await load();
  const now = new Date();
  const draft: RoofDraft = {
    id: createId("roof"),
    ...input,
    createdAt: now,
    updatedAt: now,
  };
  store.roofDrafts.push(draft);
  await save(store);
  return { ...draft };
}

export async function updateRoofDraft(
  id: string,
  input: Partial<RoofDraftWrite>,
): Promise<RoofDraft> {
  const store = await load();
  const index = store.roofDrafts.findIndex((d) => d.id === id);
  if (index < 0) throw new Error("Roof draft not found");
  const next = { ...store.roofDrafts[index], ...input, updatedAt: new Date() };
  store.roofDrafts[index] = next;
  await save(store);
  return { ...next };
}

export async function deleteRoofDraft(id: string): Promise<void> {
  const store = await load();
  store.roofDrafts = store.roofDrafts.filter((d) => d.id !== id);
  await save(store);
}

export async function getRoofOptimizerSettings(): Promise<RoofOptimizerSettings> {
  const store = await load();
  return store.roofOptimizerSettings
    ? { ...store.roofOptimizerSettings }
    : { slots: {}, updatedAt: new Date(0) };
}

export async function updateRoofOptimizerSettings(
  slots: Record<string, string>,
): Promise<RoofOptimizerSettings> {
  const store = await load();
  store.roofOptimizerSettings = { slots: { ...slots }, updatedAt: new Date() };
  await save(store);
  return { ...store.roofOptimizerSettings };
}

/** Bloques del dashboard que ocultó cada persona. */
export async function getDashboardHidden(uid: string): Promise<string[]> {
  const store = await load();
  return [...(store.dashboardHidden?.[uid] ?? [])];
}

export async function setDashboardHidden(
  uid: string,
  hidden: string[],
): Promise<void> {
  const store = await load();
  store.dashboardHidden = { ...store.dashboardHidden, [uid]: [...hidden] };
  await save(store);
}

// Imágenes de la cotización ------------------------------------------------

function withoutData(image: QuoteImageWithData): QuoteImage {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { dataBase64, ...rest } = image;
  return { ...rest };
}

function sortQuoteImages<T extends QuoteImage>(list: T[]): T[] {
  return list.sort(
    (a, b) => a.order - b.order || a.createdAt.getTime() - b.createdAt.getTime(),
  );
}

export async function listQuoteImages(quoteId: string): Promise<QuoteImage[]> {
  const store = await load();
  return sortQuoteImages(
    store.quoteImages.filter((i) => i.quoteId === quoteId).map(withoutData),
  );
}

export async function listQuoteImagesWithData(
  quoteId: string,
): Promise<QuoteImageWithData[]> {
  const store = await load();
  return sortQuoteImages(
    store.quoteImages.filter((i) => i.quoteId === quoteId).map((i) => ({ ...i })),
  );
}

export async function getQuoteImageById(
  id: string,
): Promise<QuoteImageWithData | null> {
  const store = await load();
  const found = store.quoteImages.find((i) => i.id === id);
  return found ? { ...found } : null;
}

export async function createQuoteImage(
  input: Omit<QuoteImageWithData, "id" | "createdAt">,
): Promise<QuoteImage> {
  const store = await load();
  const image: QuoteImageWithData = {
    ...input,
    id: createId("qim"),
    createdAt: new Date(),
  };
  store.quoteImages.push(image);
  await save(store);
  return withoutData(image);
}

export async function updateQuoteImage(
  id: string,
  data: Partial<Pick<QuoteImage, "caption" | "order">>,
): Promise<QuoteImage> {
  const store = await load();
  const index = store.quoteImages.findIndex((i) => i.id === id);
  if (index < 0) throw new Error("Quote image not found");
  const next = {
    ...store.quoteImages[index],
    ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)),
  };
  store.quoteImages[index] = next;
  await save(store);
  return withoutData(next);
}

export async function deleteQuoteImage(id: string): Promise<void> {
  const store = await load();
  store.quoteImages = store.quoteImages.filter((i) => i.id !== id);
  await save(store);
}

export type WorkExecutionWrite = Omit<
  WorkExecution,
  "id" | "createdAt" | "updatedAt"
>;

export async function listWorkExecutions(): Promise<WorkExecution[]> {
  const store = await load();
  return store.workExecutions
    .map((e) => ({ ...e }))
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
}

export async function getWorkExecutionById(
  id: string,
): Promise<WorkExecution | null> {
  const store = await load();
  const found = store.workExecutions.find((e) => e.id === id);
  return found ? { ...found } : null;
}

export async function createWorkExecution(
  input: WorkExecutionWrite,
): Promise<WorkExecution> {
  const store = await load();
  const now = new Date();
  const execution: WorkExecution = {
    id: createId("exe"),
    ...input,
    createdAt: now,
    updatedAt: now,
  };
  store.workExecutions.push(execution);
  await save(store);
  return { ...execution };
}

export async function updateWorkExecution(
  id: string,
  data: Partial<WorkExecutionWrite>,
): Promise<WorkExecution> {
  const store = await load();
  const index = store.workExecutions.findIndex((e) => e.id === id);
  if (index < 0) throw new Error("Work execution not found");
  const next = {
    ...store.workExecutions[index],
    ...data,
    updatedAt: new Date(),
  };
  store.workExecutions[index] = next;
  await save(store);
  return { ...next };
}

export async function deleteWorkExecution(id: string): Promise<void> {
  const store = await load();
  store.workExecutions = store.workExecutions.filter((e) => e.id !== id);
  await save(store);
}

export type TaskWrite = Omit<CrmTask, "id" | "createdAt" | "updatedAt">;

export async function listTasks(): Promise<CrmTask[]> {
  return (await load()).tasks.map((t) => ({ ...t }));
}

export async function getTaskById(id: string): Promise<CrmTask | null> {
  const found = (await load()).tasks.find((t) => t.id === id);
  return found ? { ...found } : null;
}

export async function createTask(input: TaskWrite): Promise<CrmTask> {
  return (await importTask(createId("tsk"), input))!;
}

/** Con id fijo: si otra sincronización ya la trajo, devuelve null. */
export async function importTask(
  id: string,
  input: TaskWrite,
): Promise<CrmTask | null> {
  const store = await load();
  if (store.tasks.some((t) => t.id === id)) return null;
  const now = new Date();
  const task: CrmTask = { id, ...input, createdAt: now, updatedAt: now };
  store.tasks.push(task);
  await save(store);
  return { ...task };
}

export async function updateTask(
  id: string,
  data: Partial<TaskWrite>,
): Promise<CrmTask> {
  const store = await load();
  const index = store.tasks.findIndex((t) => t.id === id);
  if (index < 0) throw new Error("Task not found");
  const next = { ...store.tasks[index], ...data, updatedAt: new Date() };
  store.tasks[index] = next;
  await save(store);
  return { ...next };
}

export async function deleteTask(id: string): Promise<void> {
  const store = await load();
  store.tasks = store.tasks.filter((t) => t.id !== id);
  await save(store);
}

export async function listPurchases(): Promise<Purchase[]> {
  const store = await load();
  return store.purchases
    .map((p) => ({ ...p }))
    .sort((a, b) => b.issueDate.getTime() - a.issueDate.getTime());
}

export async function getPurchaseById(id: string): Promise<Purchase | null> {
  const store = await load();
  const found = store.purchases.find((p) => p.id === id);
  return found ? { ...found } : null;
}

export async function findPurchaseByExpenseId(
  expenseId: string,
): Promise<Purchase | null> {
  const store = await load();
  const found = store.purchases.find((p) => p.expenseId === expenseId);
  return found ? { ...found } : null;
}

/** Crea las compras que aún no existen; nunca pisa las ya guardadas. */
export async function createPurchases(
  inputs: PurchaseInput[],
): Promise<Purchase[]> {
  const store = await load();
  const known = new Set(store.purchases.map((p) => p.id));
  const now = new Date();
  const created = inputs
    .filter((p) => !known.has(p.id))
    .map((p): Purchase => ({ ...p, createdAt: now, updatedAt: now }));
  store.purchases.push(...created);
  await save(store);
  return created.map((p) => ({ ...p }));
}

export async function updatePurchase(
  id: string,
  data: PurchasePatch,
): Promise<Purchase> {
  const store = await load();
  const index = store.purchases.findIndex((p) => p.id === id);
  if (index < 0) throw new Error("Purchase not found");
  const next = { ...store.purchases[index], ...data, updatedAt: new Date() };
  store.purchases[index] = next;
  await save(store);
  return { ...next };
}

export async function deletePurchase(id: string): Promise<void> {
  const store = await load();
  store.purchases = store.purchases.filter((p) => p.id !== id);
  await save(store);
}
