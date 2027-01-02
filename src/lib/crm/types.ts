export type ProjectStatus =
  | "RESERVADO"
  | "VISITADO"
  | "COTIZADO"
  | "SEGUIMIENTO"
  | "APROBADO"
  | "RECHAZADO"
  | "PRODUCCION"
  | "INSTALACION"
  | "GARANTIA"
  | "CERRADO";

export type VisitSource =
  | "APPOINTMENT_SCHEDULE"
  | "WHATSAPP"
  | "INSTAGRAM"
  | "PHONE"
  | "MANUAL";

export type StaffRole = "ADMIN" | "COMERCIAL" | "TECNICO";

export type FileKind = "PHOTO" | "SKETCH" | "QUOTE_PDF" | "OTHER";

export type MaterialUnit = "ML" | "M2" | "M3" | "UD" | "D";

export type MaterialCategory = {
  id: string;
  name: string;
  order: number;
  createdAt: Date;
  updatedAt: Date;
};

export type Material = {
  id: string;
  name: string;
  categoryId: string | null;
  unit: MaterialUnit;
  /** Precio de costo por unidad de medida */
  costPrice: number;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Días que un elemento permanece en la papelera antes de descartarse.
 * Coincide con la papelera de Drive, que purga por su cuenta a los 30 días.
 */
export const TRASH_RETENTION_DAYS = 30;

export type Client = {
  id: string;
  /** Código público del cliente, ej. C-01 */
  leadCode: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  driveFolderId: string | null;
  driveFolderUrl: string | null;
  /** Si está en la papelera, cuándo se envió */
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Conclusión comercial al cerrar un proyecto */
export type ProjectClosingOutcome = "APROBADO" | "RECHAZADO";

export type Project = {
  id: string;
  /** Código público del proyecto, ej. P-01 / P-120 */
  publicCode: string;
  clientId: string;
  status: ProjectStatus;
  /** Columna del pipeline Kanban */
  stageId: string | null;
  /** Orden dentro de la columna (menor = más arriba) */
  boardOrder: number;
  title: string | null;
  /** @deprecated Usar projectNotes; se migra a entradas al listar */
  notes: string | null;
  calendarEventId: string | null;
  driveFolderId: string | null;
  driveFolderUrl: string | null;
  driveSyncPending: boolean;
  /** Seguimientos ya cumplidos */
  followUpCount: number;
  /** Cuándo se inició la secuencia de seguimientos */
  followUpStartedAt: Date | null;
  /** Cuándo se cumplió el último seguimiento */
  followUpLastAt: Date | null;
  /** Número del seguimiento agendado (null si no hay uno pendiente) */
  followUpNextNumber: number | null;
  /** Fecha del seguimiento agendado */
  followUpNextAt: Date | null;
  /** Task de Google Tasks del seguimiento agendado */
  followUpTaskId: string | null;
  followUpTaskListId: string | null;
  /** Cierre comercial */
  closedAt: Date | null;
  closingOutcome: ProjectClosingOutcome | null;
  /** Cotización con la que se concretó (o rechazó) el proyecto */
  closedQuoteId: string | null;
  /** Monto confirmado al cerrar */
  closedAmount: number | null;
  /** Si está en la papelera, cuándo se envió */
  deletedAt: Date | null;
  /** Se envió a la papelera arrastrado por su cliente */
  deletedWithClient: boolean;
  createdAt: Date;
  updatedAt: Date;
};

/** Nota independiente en la ficha del proyecto (estilo timeline) */
export type ProjectNote = {
  id: string;
  projectId: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
};

export type ProjectExpenseCategory =
  | "MATERIALES"
  | "MANO_OBRA"
  | "TRANSPORTE"
  | "SUBCONTRATOS"
  | "OTROS";

/** Comprobante de pago de un gasto, guardado en Drive (carpeta Gastos del proyecto). */
export type ExpenseAttachment = {
  driveFileId: string;
  name: string;
  mimeType: string | null;
  webViewLink: string | null;
  uploadedAt: Date;
};

/** Gasto real registrado sobre un proyecto elegible para seguimiento */
export type ProjectExpense = {
  id: string;
  projectId: string;
  amount: number;
  description: string;
  category: ProjectExpenseCategory;
  expenseDate: Date;
  /** N° de factura o boleta, opcional */
  invoiceNumber: string;
  attachments: ExpenseAttachment[];
  createdAt: Date;
  updatedAt: Date;
};

export type ProjectPaymentMethod =
  | "TRANSFERENCIA"
  | "EFECTIVO"
  | "CHEQUE"
  | "TARJETA"
  | "OTRO";

/**
 * Pago (abono) que el cliente hace sobre un proyecto: pie, cuota, saldo final…
 * Lo realmente disponible del proyecto = pagos recibidos − gastos.
 */
export type ProjectPayment = {
  id: string;
  projectId: string;
  amount: number;
  paymentDate: Date;
  method: ProjectPaymentMethod;
  /** Concepto: "Pie inicial", "Cuota 2", N° de transferencia… */
  description: string;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Orden de compra (pre-gasto): materiales y cantidades que se piden a un
 * proveedor, sin precios. Cuando llega la factura se registra el monto real y
 * la orden se convierte en un gasto de Materiales.
 */
export type PurchaseOrderStatus = "PENDIENTE" | "REGISTRADA";
export type PurchaseOrderDeliveryMode = "DESPACHO" | "RETIRO";

export type PurchaseOrderLine = {
  /** Material del catálogo (null si se escribió a mano) */
  materialId: string | null;
  name: string;
  categoryName: string;
  unit: MaterialUnit;
  quantity: number;
};

export type PurchaseOrder = {
  id: string;
  projectId: string;
  /** Correlativo global: 1 → OC-0001 */
  number: number;
  status: PurchaseOrderStatus;
  orderDate: Date;
  /** Proveedor de la lista (null si se escribió a mano) */
  supplierId: string | null;
  /** Proveedor (bloque "Para"): copia al momento de la orden */
  supplierName: string;
  supplierRut: string;
  supplierAddress: string;
  /** Contacto, teléfono, correo o dirección del proveedor */
  supplierDetails: string;
  /** Dirección de entrega (bloque "Enviar a") */
  deliveryAddress: string;
  /** DESPACHO = enviar a la dirección; RETIRO = retiro personal */
  deliveryMode: PurchaseOrderDeliveryMode;
  /** Quién solicita la compra */
  requestedBy: string;
  /** Fecha de entrega solicitada, opcional */
  deliveryDate: Date | null;
  notes: string;
  lines: PurchaseOrderLine[];
  /** Gasto creado al registrar el monto real */
  expenseId: string | null;
  /** Monto real registrado (copia del gasto, para mostrarlo en la orden) */
  actualAmount: number | null;
  /** N° de factura registrado junto al monto */
  invoiceNumber: string;
  registeredAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Compra de la empresa: importada del Registro de Compras del SII o anotada a
 * mano (boletas). Se asigna a un proyecto (crea un gasto ahí) o a gasto general.
 */
export type PurchaseSource = "SII" | "MANUAL";
export type PurchaseAssignment =
  | "PENDIENTE"
  | "PROYECTO"
  | "GENERAL"
  | "DESCARTADA";

export type GeneralExpenseCategory =
  | "ARRIENDO_SERVICIOS"
  | "HERRAMIENTAS"
  | "VEHICULOS"
  | "OFICINA"
  | "SOFTWARE"
  | "MARKETING"
  | "SERVICIOS_PROFESIONALES"
  | "OTROS";

export type Purchase = {
  id: string;
  source: PurchaseSource;
  /** Código de documento del SII ("33", "61"…), "BHE" u "OTRO" */
  docType: string;
  supplierRut: string;
  supplierName: string;
  folio: string;
  issueDate: Date;
  exemptAmount: number;
  netAmount: number;
  vatAmount: number;
  /** Total del documento, siempre positivo (las notas de crédito restan) */
  total: number;
  assignment: PurchaseAssignment;
  projectId: string | null;
  /** Gasto del proyecto enlazado a esta compra */
  expenseId: string | null;
  /** false = el gasto ya existía y solo se enlazó: al desasignar no se borra */
  expenseCreated: boolean;
  projectCategory: ProjectExpenseCategory | null;
  generalCategory: GeneralExpenseCategory | null;
  note: string;
  createdAt: Date;
  updatedAt: Date;
};

/** Proveedor de la lista de proveedores (se usa en las órdenes de compra). */
export type Supplier = {
  id: string;
  /** Nombre completo / razón social */
  name: string;
  rut: string;
  address: string;
  contactName: string;
  phone: string;
  email: string;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Precio que un proveedor ofrece por un material de la lista de materiales.
 * Es distinto del precio de costo de la lista (`Material.costPrice`).
 */
export type SupplierPrice = {
  id: string;
  supplierId: string;
  materialId: string;
  /** Precio por unidad de medida del material, en CLP */
  price: number;
  /** Nota libre (ej. "con IVA", "cotización 12/2026") */
  note: string;
  createdAt: Date;
  updatedAt: Date;
};

/** Datos que se ingresan en el Smart Optimizer (techo de policarbonato). */
export type RoofDraftInput = {
  /** "rect" = medidas; "grid" = forma dibujada en cuadrícula */
  mode: "rect" | "grid";
  /** Ancho total a lo largo del alero (m) */
  width: number;
  /** Caída horizontal por agua (m) */
  run: number;
  /** Pendiente (%) */
  slopePercent: number;
  /** Voladizo sobre el alero (m) */
  overhang: number;
  /** Número de aguas (1 o 2) */
  waters: 1 | 2;
  /** Calibre del alveolar en mm */
  gauge: "6" | "8" | "10";
  /** Traslape lateral (cm) */
  sideOverlapCm: number;
  boltsPerMeter: number;
  boltLines: number;
  /** Unidades de sellador por plancha */
  sealantPerSheet: number;
  /** Proveedor elegido para el detalle (null = el más barato) */
  detailSupplierId: string | null;
  /** Medida de cada cuadro de la cuadrícula (m) */
  gridStep: number;
  /** Hacia dónde cae el agua en el dibujo */
  gridDirection: "down" | "up" | "right" | "left";
  /** Esquinas del dibujo, en cuadros */
  gridPoints: Array<[number, number]>;
  /**
   * Medida real (m) de cada lado del dibujo, del punto i al i+1. null = usar
   * la medida de la cuadrícula. El último lado (el que cierra) se calcula.
   */
  gridLengths?: Array<number | null>;
  gridClosed: boolean;
};

/** Esquema de planchas, en coordenadas de un lienzo de 420 × 260. */
export type RoofDrawing = {
  width: number;
  height: number;
  /** Planchas (rectángulos) */
  sheets: Array<{ x: number; y: number; w: number; h: number }>;
  /** Contorno del techo dibujado (solo modo cuadrícula) */
  outline: Array<[number, number]> | null;
  /** Marco de referencia punteado (solo modo medidas) */
  frame: { x: number; y: number; w: number; h: number } | null;
  /** Cota vertical a la izquierda */
  dimension: { x: number; y1: number; y2: number; label: string } | null;
  /** Textos sueltos */
  labels: Array<{ x: number; y: number; text: string; anchor: "start" | "middle" | "end" }>;
};

/** Línea del resumen de compra de un borrador. */
export type RoofPurchaseRow = {
  /** Ranura del optimizador (ej. sheet:6:5.8) */
  slot: string;
  description: string;
  materialId: string | null;
  quantity: number;
  supplierId: string | null;
  supplierName: string;
  unitPrice: number;
  total: number;
};

/** Imagen adjunta a una cotización (p. ej. un render de SketchUp). */
export type QuoteImage = {
  id: string;
  quoteId: string;
  projectId: string;
  /** Texto opcional bajo la imagen en el PDF */
  caption: string;
  mimeType: "image/jpeg" | "image/png";
  width: number;
  height: number;
  /** Tamaño en bytes del archivo */
  size: number;
  /** Orden dentro de la cotización (menor primero) */
  order: number;
  createdAt: Date;
};

/** Imagen con su contenido (base64), para el PDF y la descarga. */
export type QuoteImageWithData = QuoteImage & { dataBase64: string };

/** Resultado del optimizador guardado junto al borrador. */
export type RoofDraftSnapshot = {
  /** Proveedor usado en el detalle */
  supplierName: string;
  headline: string;
  facts: Array<{ label: string; value: string }>;
  rows: RoofPurchaseRow[];
  total: number;
  drawing: RoofDrawing;
};

/** Borrador de medición de techo (Smart Optimizer). */
export type RoofDraft = {
  id: string;
  title: string;
  projectId: string | null;
  quoteId: string | null;
  /** Si es true, el esquema y el resumen de compra se muestran en la cotización */
  showInQuote: boolean;
  /** Si es true, el resumen de compra en la cotización incluye proveedores y costos */
  showCostsInQuote: boolean;
  /** Dentro del anexo: mostrar el esquema de planchas (por defecto sí) */
  showSchemeInQuote: boolean;
  /** Dentro del anexo: mostrar la lista de materiales (por defecto sí) */
  showMaterialsInQuote: boolean;
  input: RoofDraftInput;
  snapshot: RoofDraftSnapshot | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Qué material de la lista corresponde a cada ranura del optimizador. */
export type RoofOptimizerSettings = {
  slots: Record<string, string>;
  updatedAt: Date;
};

export type PipelineStage = {
  id: string;
  name: string;
  order: number;
  createdAt: Date;
  updatedAt: Date;
};

export type Visit = {
  id: string;
  projectId: string;
  /** Fecha/hora de la visita elegida (Google Appointment u otra) */
  scheduledAt: Date;
  /** Cuándo se agendó / reservó la cita (event.created o registro manual) */
  bookedAt: Date;
  durationMin: number;
  timezone: string;
  source: VisitSource;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type StaffUser = {
  id: string;
  firebaseUid: string;
  email: string;
  displayName: string | null;
  role: StaffRole;
  createdAt: Date;
  updatedAt: Date;
};

export type WorkExecutionStatus = "PENDIENTE" | "REALIZADA";

/**
 * Relación de una ejecución con su evento de Google Calendar:
 * - SYNCED: el evento existe y está al día.
 * - PENDING: falta enviarla (Google sin configurar o falló); se reintenta sola.
 * - REMOVED: alguien borró el evento en Google; la ejecución se conserva.
 */
export type WorkExecutionGoogleSync = "SYNCED" | "PENDING" | "REMOVED";

/** En pantalla: "visita" (ir donde el cliente) o "acción" (cualquier trabajo). */
export type WorkExecutionType = "VISITA" | "ACCION";

/** Visita o acción agendada desde el CRM: qué se hace en un proyecto y cuándo. */
export type WorkExecution = {
  id: string;
  projectId: string;
  type: WorkExecutionType;
  title: string;
  status: WorkExecutionStatus;
  allDay: boolean;
  /** Con `allDay`, mediodía UTC del primer día (mismo día en Chile) */
  startAt: Date;
  /** Con `allDay`, mediodía UTC del último día, inclusive */
  endAt: Date;
  /** Persona o cuadrilla a cargo */
  responsible: string;
  address: string;
  notes: string;
  googleEventId: string | null;
  googleHtmlLink: string | null;
  /** `event.updated` de Google la última vez que ambos lados coincidían */
  googleVersion: string | null;
  googleSync: WorkExecutionGoogleSync;
  createdAt: Date;
  updatedAt: Date;
};

export type TaskStatus =
  | "POR_REALIZAR"
  | "EN_CURSO"
  | "EN_REVISION"
  | "COMPLETADA";

export type TaskPriority = "BAJA" | "MEDIA" | "ALTA" | "URGENTE";

/**
 * Relación de una tarea con Google Tasks:
 * - SYNCED: está en Google y al día.
 * - PENDING: falta enviarla (Google sin configurar o falló); se reintenta sola.
 * - REMOVED: ya no está en Google; la tarea se conserva en el CRM.
 */
export type TaskGoogleSync = "SYNCED" | "PENDING" | "REMOVED";

/** Tarea del equipo. Vive en el CRM y en Google Tasks a la vez. */
export type CrmTask = {
  id: string;
  title: string;
  notes: string;
  /** yyyy-MM-dd; Google Tasks tampoco guarda la hora */
  dueDate: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  responsible: string;
  /** Con proyecto, el cliente es el del proyecto y `clientId` va en null */
  projectId: string | null;
  clientId: string | null;
  googleTaskId: string | null;
  googleTaskListId: string | null;
  googleHtmlLink: string | null;
  /** `updated` de Google la última vez que ambos lados coincidían */
  googleVersion: string | null;
  googleSync: TaskGoogleSync;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Acciones sensibles que quedan registradas con autor y fecha. */
export type AuditAction =
  | "PROJECT_TRASH"
  | "CLIENT_TRASH"
  | "TRASH_RESTORE"
  | "TRASH_RESTORE_ALL"
  | "TRASH_PURGE"
  | "TRASH_PURGE_ALL"
  | "CLIENT_MERGE"
  | "QUOTE_DELETE"
  | "PIPELINE_STAGE_DELETE"
  | "SETTINGS_UPDATE"
  | "PROJECT_RENAME"
  | "CLIENT_UPDATE"
  | "PROJECT_CLOSED_AMOUNT_UPDATE"
  | "PROJECT_CLOSE"
  | "PROJECT_STAGE_CHANGE"
  | "PROJECT_EXPENSE_CREATE"
  | "PROJECT_EXPENSE_UPDATE"
  | "PROJECT_EXPENSE_DELETE"
  | "PROJECT_PAYMENT_CREATE"
  | "PROJECT_PAYMENT_UPDATE"
  | "PROJECT_PAYMENT_DELETE"
  | "PURCHASE_ORDER_CREATE"
  | "PURCHASE_ORDER_UPDATE"
  | "PURCHASE_ORDER_DELETE"
  | "PURCHASE_ORDER_REGISTER"
  | "PROJECT_EXPENSE_ATTACHMENT_ADD"
  | "PROJECT_EXPENSE_ATTACHMENT_DELETE"
  | "SUPPLIER_CREATE"
  | "SUPPLIER_UPDATE"
  | "SUPPLIER_DELETE"
  | "SUPPLIER_PRICE_CREATE"
  | "SUPPLIER_PRICE_UPDATE"
  | "SUPPLIER_PRICE_DELETE"
  | "ROOF_DRAFT_CREATE"
  | "ROOF_DRAFT_UPDATE"
  | "ROOF_DRAFT_DELETE"
  | "ROOF_DRAFT_LINK"
  | "ROOF_DRAFT_QUOTE"
  | "QUOTE_IMAGE_ADD"
  | "QUOTE_IMAGE_UPDATE"
  | "QUOTE_IMAGE_DELETE"
  | "WORK_EXECUTION_CREATE"
  | "WORK_EXECUTION_UPDATE"
  | "WORK_EXECUTION_DELETE"
  | "TASK_CREATE"
  | "TASK_UPDATE"
  | "TASK_DELETE"
  | "PURCHASE_IMPORT"
  | "PURCHASE_CREATE"
  | "PURCHASE_UPDATE"
  | "PURCHASE_DELETE"
  | "PURCHASE_ASSIGN"
  | "PURCHASE_UNASSIGN";

export type AuditLog = {
  id: string;
  action: AuditAction;
  /** Correo de la sesión que ejecutó la acción */
  actorEmail: string;
  /** Identificador de lo afectado (proyecto, cliente, cotización…) */
  target: string | null;
  /** Resumen legible de lo que pasó */
  detail: string | null;
  createdAt: Date;
};

export type FileRef = {
  id: string;
  projectId: string;
  driveFileId: string;
  kind: FileKind;
  name: string;
  mimeType: string | null;
  webViewLink: string | null;
  createdAt: Date;
};

export type ChileAddress = {
  /** Calle, avenida o pasaje */
  street: string;
  /** Número de la propiedad (puede ser s/n) */
  number: string;
  /** Depto, oficina, villa u otro complemento */
  complement: string;
  commune: string;
  region: string;
};

export type CompanySettings = {
  commercialAddress: ChileAddress | null;
  /** Teléfono comercial que aparece en cotizaciones */
  phone: string | null;
  updatedAt: Date;
};

/** Configuración global de la secuencia de seguimientos comerciales */
export type FollowUpSettings = {
  /** Cantidad de seguimientos de la secuencia */
  count: number;
  /** Días de espera antes de cada seguimiento (largo = count) */
  intervalDays: number[];
  updatedAt: Date;
};

export type QuoteStatus = "DRAFT" | "FINAL";

/** Semáforo comercial (independiente de DRAFT/FINAL). */
export type QuoteCommercialStatus =
  | "NONE"
  | "SENT"
  | "ACCEPTED"
  | "REJECTED";

export const QUOTE_IVA_RATE = 0.19;

/**
 * Suma de costos de las líneas agrupada por tipo. Los porcentajes (merma,
 * utilidad, extra, descuento, IVA) se aplican sobre estos tres montos, así que
 * bastan para reconstruir cualquier total de la cotización.
 */
export type QuoteCosts = {
  labor: number;
  logistics: number;
  materials: number;
};

export type Quote = {
  id: string;
  projectId: string;
  /** Código único de cotización, ej. P1201 (sin la palabra "Cotización") */
  quoteCode: string | null;
  title: string;
  status: QuoteStatus;
  /** Estado comercial: sin asignar / enviado / aceptado / rechazado */
  commercialStatus: QuoteCommercialStatus;
  /** % sobre el subtotal de materiales */
  mermaPercent: number;
  /** % sobre Mano de Obra + Logística + Materiales */
  utilidadPercent: number;
  /** % sobre los subtotales anteriores + merma + utilidad */
  extraPercent: number;
  /** % de descuento sobre el subtotal neto */
  discountPercent: number;
  /** Si true, muestra Total + IVA (19%) bajo el total neto */
  includeIva: boolean;
  /** Meses de garantía mostrados en observaciones */
  warrantyMonths: number;
  /** Cantidad de cuotas mostradas en observaciones */
  installmentCount: number;
  /** Si es true, las cuotas se muestran como “Sin Interés” */
  installmentInterestFree: boolean;
  /** Texto libre de observaciones en la cotización (antes del banner) */
  observations: string;
  /** Si es false, no se muestran las observaciones en el documento */
  showObservations: boolean;
  /**
   * Costos por tipo, guardados en la cotización cada vez que cambian sus
   * líneas. Con ellos se calculan los totales sin volver a leer las líneas.
   * `null` = cotización antigua sin el dato (hay que calcularla desde líneas).
   */
  costs: QuoteCosts | null;
  createdAt: Date;
  updatedAt: Date;
};

export type QuoteLine = {
  id: string;
  quoteId: string;
  materialId: string;
  name: string;
  categoryId: string | null;
  categoryName: string;
  unit: MaterialUnit;
  unitCost: number;
  quantity: number;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};

export type QuoteWithLines = Quote & {
  lines: QuoteLine[];
};

export type QuoteWithProject = Quote & {
  project: Project;
  client: Client;
  lines?: QuoteLine[];
};

export type ProjectWithRelations = Project & {
  client: Client;
  visits: Visit[];
  files?: FileRef[];
  projectNotes?: ProjectNote[];
  quotes?: Quote[];
};

export type ClientWithProjects = Client & {
  projects: Project[];
  projectCount: number;
};

export type ClientMatchReason = "email" | "phone" | "email_and_phone";

export type ClientMatchReviewStatus =
  | "pending"
  | "merged"
  | "kept_independent";

/** Coincidencia de correo/teléfono pendiente de que el usuario decida. */
export type ClientMatchReview = {
  id: string;
  newClientId: string;
  existingClientId: string;
  projectId: string | null;
  reason: ClientMatchReason;
  status: ClientMatchReviewStatus;
  createdAt: Date;
  resolvedAt: Date | null;
};

export type ClientMatchReviewWithClients = ClientMatchReview & {
  newClient: Client;
  existingClient: Client;
};

/** Proyecto en la papelera, con su cliente para mostrarlo en la lista */
export type TrashedProject = Project & {
  client: Client | null;
};

/** Cliente en la papelera, con los proyectos que arrastró */
export type TrashedClient = Client & {
  projects: Project[];
};

/** Conexión con el SII a través de SimpleAPI. Los secretos van cifrados. */
export type SiiConnection = {
  companyRut: string;
  userRut: string;
  passwordEnc: string;
  apiKeyEnc: string;
  /** Consultas al mes que incluye el plan de SimpleAPI */
  monthlyLimit: number;
  /** Mes (AAAA-MM) al que corresponde `queryCount` */
  queryMonth: string;
  queryCount: number;
  lastAttemptAt: Date | null;
  lastSuccessAt: Date | null;
  lastError: string | null;
  /** Las credenciales fallaron: no se reintenta hasta guardarlas de nuevo */
  blocked: boolean;
  updatedBy: string;
  updatedAt: Date;
};

export type SiiClaim = "ok" | "missing" | "blocked" | "busy" | "quota";
