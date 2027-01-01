/**
 * Smart Optimizer: calcula cuántas planchas de policarbonato alveolar,
 * perfiles H y U, pernos y sellador necesita un techo, compara proveedores y
 * arma el resumen de compra. Es el cálculo del HTML "Studio360 Smart
 * Optimizer", con los precios tomados de Proveedores y de la lista de
 * materiales en vez de valores escritos en el código.
 */
import type {
  Material,
  RoofDraftInput,
  RoofDraftSnapshot,
  RoofDrawing,
  RoofPurchaseRow,
  Supplier,
  SupplierPrice,
} from "@/lib/crm/types";

export const SHEET_WIDTH = 2.1;
export const SHEET_LENGTHS = [2.9, 5.8, 8.7, 11.6] as const;
export const H_LENGTHS = [2.9, 5.8, 8.7, 11.6] as const;
export const GAUGES = ["6", "8", "10"] as const;
export const GRID_COLS = 30;
export const GRID_ROWS = 20;

export const DEFAULT_ROOF_INPUT: RoofDraftInput = {
  mode: "rect",
  width: 6,
  run: 4,
  slopePercent: 10,
  overhang: 0.1,
  waters: 1,
  gauge: "6",
  sideOverlapCm: 0,
  boltsPerMeter: 1,
  boltLines: 2,
  sealantPerSheet: 1.5,
  detailSupplierId: null,
  gridStep: 0.5,
  gridDirection: "down",
  gridPoints: [],
  gridLengths: [],
  gridClosed: false,
};

export const GRID_DIRECTION_LABELS: Record<RoofDraftInput["gridDirection"], string> = {
  down: "abajo",
  up: "arriba",
  right: "la derecha",
  left: "la izquierda",
};

export function fmt(n: number, d = 2): string {
  return n.toLocaleString("es-CL", {
    maximumFractionDigits: d,
    minimumFractionDigits: d,
  });
}

const money = (n: number) => `$${fmt(n, 0)}`;

/* ------------------------------------------------------------------ */
/* Ranuras: qué material de la lista corresponde a cada pieza          */
/* ------------------------------------------------------------------ */

export const sheetSlot = (gauge: string, len: number) => `sheet:${gauge}:${len}`;
export const hSlot = (len: number) => `h:${len}`;
export const uSlot = (gauge: string) => `u:${gauge}`;
export const BOLT_SLOT = "bolt";
export const SEALANT_SLOT = "sealant";

export type RoofSlot = { key: string; label: string; group: string };

export function listRoofSlots(): RoofSlot[] {
  const slots: RoofSlot[] = [];
  for (const g of GAUGES) {
    for (const len of SHEET_LENGTHS) {
      slots.push({
        key: sheetSlot(g, len),
        label: `Plancha alveolar ${g} mm, 2,10 × ${fmt(len)} m`,
        group: "Planchas",
      });
    }
  }
  for (const len of H_LENGTHS) {
    slots.push({ key: hSlot(len), label: `Perfil H clip de ${fmt(len)} m`, group: "Perfiles" });
  }
  for (const g of GAUGES) {
    slots.push({ key: uSlot(g), label: `Perfil U ${g} mm × 2,10 m`, group: "Perfiles" });
  }
  slots.push({ key: BOLT_SLOT, label: "Pernos para techo", group: "Fijaciones" });
  slots.push({ key: SEALANT_SLOT, label: "Sellador poliuretano 580 ml", group: "Fijaciones" });
  return slots;
}

function numbersIn(name: string): number[] {
  return (name.match(/\d+(?:[.,]\d+)?/g) ?? []).map((x) =>
    parseFloat(x.replace(",", ".")),
  );
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.011;

function gaugeIn(name: string): string | null {
  const m = name.match(/(\d+)\s*mm/i);
  if (!m) return null;
  return (GAUGES as readonly string[]).includes(m[1]) ? m[1] : null;
}

/** Ranura que corresponde a un material por su nombre (o null). */
export function guessSlotForMaterial(name: string): string | null {
  const n = name.toLowerCase();
  const nums = numbersIn(n);
  if (/policarbonato|alveolar/.test(n) && nums.some((x) => near(x, SHEET_WIDTH))) {
    const g = gaugeIn(n);
    const len = SHEET_LENGTHS.find((l) => nums.some((x) => near(x, l)));
    if (g && len) return sheetSlot(g, len);
    return null;
  }
  if (/perfil\s*h\b/.test(n)) {
    const len = H_LENGTHS.find((l) => nums.some((x) => near(x, l)));
    return len ? hSlot(len) : null;
  }
  if (/perfil\s*u\b/.test(n) && !/metalcon/.test(n) && nums.some((x) => near(x, SHEET_WIDTH))) {
    const g = gaugeIn(n);
    return g ? uSlot(g) : null;
  }
  if (/(tornillo|perno)/.test(n) && /techo/.test(n)) return BOLT_SLOT;
  if (/sellador|poliuretano/.test(n)) return SEALANT_SLOT;
  return null;
}

/**
 * Material de la lista para cada ranura: primero lo que se eligió a mano en
 * el optimizador, luego lo que se reconoce por el nombre.
 */
export function resolveSlotMaterials(
  materials: Array<Pick<Material, "id" | "name">>,
  overrides: Record<string, string>,
): Record<string, string | null> {
  const ids = new Set(materials.map((m) => m.id));
  const out: Record<string, string | null> = {};
  for (const slot of listRoofSlots()) out[slot.key] = null;
  for (const m of materials) {
    const slot = guessSlotForMaterial(m.name);
    if (slot && out[slot] === null) out[slot] = m.id;
  }
  for (const [slot, materialId] of Object.entries(overrides)) {
    if (slot in out && ids.has(materialId)) out[slot] = materialId;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Fuentes de precio                                                   */
/* ------------------------------------------------------------------ */

export type PriceSource = {
  /** null = lista de materiales */
  supplierId: string | null;
  name: string;
  /** Precio por ranura (solo las que tienen precio) */
  prices: Record<string, number>;
};

export const LIST_SOURCE_NAME = "Lista de materiales";

/**
 * Una fuente por proveedor con precios para las piezas del techo. Si ningún
 * proveedor tiene precios, se usa la lista de materiales como única fuente.
 */
export function buildPriceSources(
  slotMaterials: Record<string, string | null>,
  materials: Array<Pick<Material, "id" | "costPrice">>,
  suppliers: Array<Pick<Supplier, "id" | "name">>,
  prices: Array<Pick<SupplierPrice, "supplierId" | "materialId" | "price">>,
): { sources: PriceSource[]; list: PriceSource } {
  const slotsByMaterial = new Map<string, string[]>();
  for (const [slot, id] of Object.entries(slotMaterials)) {
    if (!id) continue;
    slotsByMaterial.set(id, [...(slotsByMaterial.get(id) ?? []), slot]);
  }
  const list: PriceSource = { supplierId: null, name: LIST_SOURCE_NAME, prices: {} };
  for (const m of materials) {
    for (const slot of slotsByMaterial.get(m.id) ?? []) {
      if (m.costPrice > 0) list.prices[slot] = m.costPrice;
    }
  }
  const bySupplier = new Map<string, PriceSource>();
  for (const s of suppliers) {
    bySupplier.set(s.id, { supplierId: s.id, name: s.name, prices: {} });
  }
  for (const p of prices) {
    const src = bySupplier.get(p.supplierId);
    if (!src || !(p.price > 0)) continue;
    for (const slot of slotsByMaterial.get(p.materialId) ?? []) {
      src.prices[slot] = p.price;
    }
  }
  const sources = [...bySupplier.values()].filter(
    (s) => Object.keys(s.prices).length > 0,
  );
  return { sources: sources.length ? sources : [list], list };
}

/* ------------------------------------------------------------------ */
/* Geometría del techo                                                 */
/* ------------------------------------------------------------------ */

type Interval = [number, number];

type Roof = {
  grid: boolean;
  /** Ancho a lo largo del alero (m) */
  L: number;
  max: () => number;
  area: () => number;
  rows: (n: number, uw: number, w: number) => number[];
  joints: (n: number, uw: number) => number[];
  /** Solo cuadrícula */
  strips?: (n: number, uw: number, w: number) => Interval[][];
  inv?: (X: number, Y: number) => [number, number];
  raw?: Array<[number, number]>;
  RW?: number;
  RH?: number;
};

/**
 * Esquinas del dibujo en metros. Cada lado sigue la dirección dibujada, pero
 * con la medida real ingresada (si la hay); el último lado cierra la forma.
 */
export function gridVertices(input: RoofDraftInput): Array<[number, number]> {
  const st = input.gridStep;
  const p = input.gridPoints;
  if (!p.length) return [];
  const lengths = input.gridLengths ?? [];
  const V: Array<[number, number]> = [[p[0][0] * st, p[0][1] * st]];
  for (let i = 0; i < p.length - 1; i++) {
    const dx = p[i + 1][0] - p[i][0];
    const dy = p[i + 1][1] - p[i][1];
    const d = Math.hypot(dx, dy);
    const real = lengths[i];
    const l = real && real > 0 ? real : d * st;
    const a = V[i];
    V.push(d > 0 ? [a[0] + (dx / d) * l, a[1] + (dy / d) * l] : [a[0], a[1]]);
  }
  return V;
}

/**
 * Lado que cierra la forma: su medida y cuánto se desvía (grados) de la
 * dirección dibujada. Una desviación grande indica medidas que no calzan.
 */
export function gridClosingSide(input: RoofDraftInput): { length: number; deviation: number } | null {
  const p = input.gridPoints;
  const n = p.length;
  if (!input.gridClosed || n < 3) return null;
  const V = gridVertices(input);
  const a = V[n - 1];
  const b = V[0];
  const o = Math.atan2(p[0][1] - p[n - 1][1], p[0][0] - p[n - 1][0]);
  const q = Math.atan2(b[1] - a[1], b[0] - a[0]);
  let df = (Math.abs(o - q) * 180) / Math.PI;
  df = Math.min(df, 360 - df);
  return { length: Math.hypot(a[0] - b[0], a[1] - b[1]), deviation: df };
}

function rectRoof(input: RoofDraftInput): Roof | null {
  const L = input.width;
  const D = input.run;
  if (!(L > 0 && D > 0)) return null;
  const p = input.slopePercent / 100;
  const k = Math.sqrt(1 + p * p);
  const len = D * k + (input.overhang || 0);
  return {
    grid: false,
    L,
    max: () => len,
    area: () => len * L,
    rows: (n) => Array.from({ length: n }, () => len),
    joints: (n) => Array.from({ length: Math.max(n - 1, 0) }, () => len),
  };
}

function gridRoof(input: RoofDraftInput): Roof | null {
  if (!input.gridClosed || input.gridPoints.length < 3) return null;
  const p = input.slopePercent / 100;
  const V = input.overhang || 0;
  const k = Math.sqrt(1 + p * p);
  const d = input.gridDirection;
  const T: Record<string, (x: number, y: number) => [number, number]> = {
    down: (x, y) => [x, y],
    up: (x, y) => [x, -y],
    right: (x, y) => [y, x],
    left: (x, y) => [y, -x],
  };
  const Ti: Record<string, (x: number, y: number) => [number, number]> = {
    down: (x, y) => [x, y],
    up: (x, y) => [x, -y],
    right: (x, y) => [y, x],
    left: (x, y) => [-y, x],
  };
  const raw = gridVertices(input);
  const tp = raw.map((q) => T[d](q[0], q[1]));
  const mx = Math.min(...tp.map((q) => q[0]));
  const my = Math.min(...tp.map((q) => q[1]));
  const rx = Math.min(...raw.map((q) => q[0]));
  const ry = Math.min(...raw.map((q) => q[1]));
  const P = tp.map((q) => [q[0] - mx, q[1] - my] as [number, number]);
  const W = Math.max(...P.map((q) => q[0]));
  const H = Math.max(...P.map((q) => q[1]));
  const inv = (X: number, Y: number): [number, number] => {
    const o = Ti[d](X + mx, Y + my);
    return [o[0] - rx, o[1] - ry];
  };
  if (!(W > 0 && H > 0)) return null;
  const ints = (xIn: number): Interval[] => {
    const x = Math.min(Math.max(xIn, 1e-6), W - 1e-6);
    const ys: number[] = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i];
      const b = P[(i + 1) % P.length];
      if ((a[0] <= x && b[0] > x) || (b[0] <= x && a[0] > x)) {
        ys.push(a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]));
      }
    }
    ys.sort((a, b) => a - b);
    const o: Interval[] = [];
    for (let i = 0; i + 1 < ys.length; i += 2) o.push([ys[i], ys[i + 1]]);
    return o;
  };
  const strip = (x0: number, x1: number): Interval[] => {
    const xs = [x0, x1, ...P.map((q) => q[0]).filter((x) => x > x0 && x < x1)];
    for (let i = 1; i < 12; i++) xs.push(x0 + ((x1 - x0) * i) / 12);
    const iv: Interval[] = [];
    xs.forEach((x) => iv.push(...ints(x)));
    iv.sort((a, b) => a[0] - b[0]);
    const m: Interval[] = [];
    iv.forEach((v) => {
      const l = m[m.length - 1];
      if (l && v[0] <= l[1] + 1e-9) l[1] = Math.max(l[1], v[1]);
      else m.push([v[0], v[1]]);
    });
    return m.filter((v) => v[1] - v[0] > 0.02);
  };
  const sl = (v: Interval) => (v[1] - v[0]) * k + V;
  const S2 = (n: number, uw: number, w: number) =>
    Array.from({ length: n }, (_, i) => strip(i * uw, Math.min(i * uw + w, W)));
  return {
    grid: true,
    L: W,
    inv,
    raw: raw.map((q) => [q[0] - rx, q[1] - ry] as [number, number]),
    RW: Math.max(...raw.map((q) => q[0])) - rx,
    RH: Math.max(...raw.map((q) => q[1])) - ry,
    strips: S2,
    rows: (n, uw, w) => S2(n, uw, w).flatMap((s) => s.map(sl)),
    joints: (n, uw) =>
      Array.from({ length: Math.max(n - 1, 0) }, (_, i) =>
        ints(Math.min((i + 1) * uw, W)).map(sl),
      ).flat(),
    max: () => {
      let m = 0;
      for (let i = 0; i <= 40; i++) {
        const x0 = Math.min((i / 40) * W, Math.max(W - SHEET_WIDTH, 0));
        strip(x0, Math.min(x0 + SHEET_WIDTH, W)).forEach((v) => {
          m = Math.max(m, sl(v));
        });
      }
      return m;
    },
    area: () => {
      let s = 0;
      const N = 400;
      const dx = W / N;
      for (let i = 0; i < N; i++) {
        s += ints((i + 0.5) * dx).reduce((a, v) => a + sl(v), 0) * dx;
      }
      return s;
    },
  };
}

/* ------------------------------------------------------------------ */
/* Corte de planchas y perfiles                                        */
/* ------------------------------------------------------------------ */

/** Cuántas barras de largo `len` hacen falta (primer ajuste decreciente). */
function pack(pieces: number[], len: number): number {
  const bins: number[] = [];
  [...pieces]
    .sort((a, b) => b - a)
    .forEach((p) => {
      const i = bins.findIndex((x) => x + p <= len + 1e-9);
      if (i < 0) bins.push(p);
      else bins[i] += p;
    });
  return bins.length;
}

function packMix(pcs: number[], Ls: number[], pr: Record<number, number>) {
  const bins: Array<{ len: number; rem: number }> = [];
  for (const p of [...pcs].sort((a, b) => b - a)) {
    let bi = -1;
    bins.forEach((b, i) => {
      if (b.rem + 1e-9 >= p && (bi < 0 || b.rem < bins[bi].rem)) bi = i;
    });
    if (bi >= 0) {
      bins[bi].rem -= p;
      continue;
    }
    const c = Ls.filter((l) => l >= p - 1e-9);
    if (!c.length) return null;
    const l = c.reduce((a, x) => (pr[x] < pr[a] ? x : a));
    bins.push({ len: l, rem: l - p });
  }
  const counts: Record<string, number> = {};
  bins.forEach((b) => {
    counts[b.len] = (counts[b.len] ?? 0) + 1;
  });
  return {
    sheets: bins.length,
    bought: bins.reduce((a, b) => a + b.len * SHEET_WIDTH, 0),
    cost: bins.reduce((a, b) => a + pr[b.len], 0),
    counts,
  };
}

export type SheetOption = {
  /** Largos comprados: largo → unidades */
  counts: Record<string, number>;
  label: string;
  rows: number;
  Sr: number[];
  sheets: number;
  bought: number;
  waste: number;
  cost: number;
};

export type HOption = { l: number; n: number; m: number; cost: number };

export type SupplierPlan =
  | { source: PriceSource; err: string }
  | {
      source: PriceSource;
      err?: undefined;
      res: SheetOption[];
      b: SheetOption;
      H: { J: number; S: number; all: number[]; o: HOption[]; t: HOption | null; cost: number };
      /** De dónde salió cada precio prestado (pieza → proveedor) */
      from: Record<string, string>;
      nU: number;
      uPrice: number;
      uCost: number;
      pp: string;
      ptot: number;
      boltPrice: number;
      bCost: number;
      sU: number;
      sealPrice: number;
      sCost: number;
      total: number;
      /** Piezas sin precio en este proveedor (se usó otro para comparar) */
      borrowed: string[];
    };

export type OkPlan = Extract<SupplierPlan, { res: SheetOption[] }>;

export function isOkPlan(p: SupplierPlan | undefined | null): p is OkPlan {
  return Boolean(p && "res" in p);
}

const sheetLabel = (counts: Record<string, number>) => {
  const keys = Object.keys(counts).sort((a, b) => +a - +b);
  if (keys.length === 1) return `${fmt(+keys[0])} m`;
  return `mixto (${keys.map((k) => `${counts[k]}×${fmt(+k)}`).join(" + ")}) m`;
};

/** Precio de una pieza en la fuente, o el más barato de las demás. */
function priceOf(
  slot: string,
  src: PriceSource,
  all: PriceSource[],
  list: PriceSource,
): { price: number; borrowed: boolean; from: string } {
  if (src.prices[slot] > 0) return { price: src.prices[slot], borrowed: false, from: src.name };
  let best: PriceSource | null = null;
  for (const s of all) {
    if (s.prices[slot] > 0 && (!best || s.prices[slot] < best.prices[slot])) best = s;
  }
  if (best) return { price: best.prices[slot], borrowed: true, from: best.name };
  if (list.prices[slot] > 0) return { price: list.prices[slot], borrowed: true, from: list.name };
  return { price: 0, borrowed: true, from: "" };
}

type CalcContext = {
  input: RoofDraftInput;
  R: Roof;
  L: number;
  A: number;
  so: number;
  S: number;
  area: number;
};

function planFor(
  src: PriceSource,
  c: CalcContext,
  all: PriceSource[],
  list: PriceSource,
): SupplierPlan {
  const g = c.input.gauge;
  const pr: Record<number, number> = {};
  const Ls = SHEET_LENGTHS.filter((len) => src.prices[sheetSlot(g, len)] > 0);
  Ls.forEach((len) => {
    pr[len] = src.prices[sheetSlot(g, len)];
  });
  const w = SHEET_WIDTH;
  const uw = w - c.so;
  if (!Ls.length || uw <= 0) {
    return { source: src, err: `Sin precios de planchas de ${g} mm.` };
  }
  const rows = c.L <= w ? 1 : Math.ceil((c.L - w) / uw) + 1;
  const Sr = c.R.rows(rows, uw, w);
  const allPieces: number[] = [];
  for (let a = 0; a < c.A; a++) allPieces.push(...Sr);
  const maxSr = Math.max(...Sr);
  const res: SheetOption[] = [];
  Ls.forEach((len) => {
    if (len < maxSr - 1e-9) return;
    const sheets = pack(allPieces, len);
    const bought = sheets * w * len;
    const counts = { [String(len)]: sheets };
    res.push({
      counts,
      label: sheetLabel(counts),
      rows,
      Sr,
      sheets,
      bought,
      waste: 1 - c.area / bought,
      cost: sheets * pr[len],
    });
  });
  if (new Set(Sr.map((v) => v.toFixed(3))).size > 1 && Ls.length > 1) {
    const mx = packMix(allPieces, [...Ls], pr);
    if (mx) {
      res.push({
        counts: mx.counts,
        label: sheetLabel(mx.counts),
        rows,
        Sr,
        sheets: mx.sheets,
        bought: mx.bought,
        waste: 1 - c.area / mx.bought,
        cost: mx.cost,
      });
    }
  }
  if (!res.length) {
    return {
      source: src,
      err: `La caída del techo (${fmt(c.S)} m) es mayor que la plancha más larga de ${src.name} (${fmt(Math.max(...Ls))} m). Como las planchas no se pueden unir de punta sin filtraciones, reduce la caída o divide el techo en dos planos.`,
    };
  }
  res.sort((a, b) => a.cost - b.cost || a.sheets - b.sheets);
  const b = res[0];
  const borrowed: string[] = [];
  let hFrom = src.name;

  // Perfiles H: una unión entre cada par de hileras, del largo de la caída.
  const js = c.R.joints(b.rows, uw);
  const allJ: number[] = [];
  for (let a = 0; a < c.A; a++) allJ.push(...js);
  let H: OkPlan["H"] = { J: 0, S: 0, all: [], o: [], t: null, cost: 0 };
  if (allJ.length >= 1) {
    const S = Math.max(...allJ);
    const optionsFor = (borrow: boolean) => {
      const o: Array<HOption & { from: string }> = [];
      for (const l of H_LENGTHS) {
        if (l < S - 1e-9) continue;
        const pr = priceOf(hSlot(l), src, all, list);
        if (!(pr.price > 0) || (pr.borrowed && !borrow)) continue;
        const n = pack(allJ, l);
        o.push({ l, n, m: n * l, cost: n * pr.price, from: pr.from });
      }
      return o;
    };
    // Primero los largos que vende este proveedor; si ninguno alcanza, otros.
    let o = optionsFor(false);
    if (!o.length) {
      o = optionsFor(true);
      if (o.length) borrowed.push("perfil H");
    }
    if (!o.length) {
      return {
        source: src,
        err: `No hay precio de perfil H que alcance ${fmt(S)} m.`,
      };
    }
    o.sort((x, y) => x.cost - y.cost || x.m - y.m);
    hFrom = o[0].from;
    H = { J: allJ.length, S, all: allJ, o, t: o[0], cost: o[0].cost };
  }

  const nU = b.Sr.length * c.A;
  const from: Record<string, string> = { h: hFrom };
  const u = priceOf(uSlot(g), src, all, list);
  from.u = u.from;
  if (u.borrowed) borrowed.push("perfil U");
  const uCost = nU * u.price;

  const pl = c.input.boltLines || 0;
  const pm = c.input.boltsPerMeter || 0;
  const pps = b.Sr.map((s) => Math.ceil(pm * s - 1e-9) * pl);
  const ptot = pps.reduce((a, x) => a + x, 0) * c.A;
  const pp =
    Math.min(...pps) === Math.max(...pps)
      ? String(pps[0])
      : `${Math.min(...pps)} a ${Math.max(...pps)}`;
  const bolt = priceOf(BOLT_SLOT, src, all, list);
  from.bolt = bolt.from;
  if (bolt.borrowed) borrowed.push("pernos");
  const bCost = ptot * bolt.price;

  const sU = Math.ceil((c.input.sealantPerSheet || 0) * b.Sr.length * c.A - 1e-9);
  const seal = priceOf(SEALANT_SLOT, src, all, list);
  from.sealant = seal.from;
  if (seal.borrowed && sU > 0) borrowed.push("sellador");
  const sCost = sU * seal.price;

  return {
    source: src,
    res,
    b,
    H,
    nU,
    uPrice: u.price,
    uCost,
    pp,
    ptot,
    boltPrice: bolt.price,
    bCost,
    sU,
    sealPrice: seal.price,
    sCost,
    total: b.cost + H.cost + uCost + bCost + sCost,
    borrowed,
    from,
  };
}

/* ------------------------------------------------------------------ */
/* Esquema                                                             */
/* ------------------------------------------------------------------ */

const DW = 420;
const DH = 260;

function drawingFor(b: SheetOption, c: CalcContext): RoofDrawing {
  const m = 10;
  const uw = SHEET_WIDTH - c.so;
  if (c.R.grid && c.R.strips && c.R.inv && c.R.raw && c.R.RW && c.R.RH) {
    const sc = Math.min((DW - 2 * m) / c.R.RW, (DH - 2 * m - 14) / c.R.RH);
    const sheets: RoofDrawing["sheets"] = [];
    c.R.strips(b.rows, uw, SHEET_WIDTH).forEach((st, i) => {
      const x0 = i * uw;
      const x1 = Math.min(x0 + SHEET_WIDTH, c.R.L);
      st.forEach((v) => {
        const a = c.R.inv!(x0, v[0]);
        const e = c.R.inv!(x1, v[1]);
        sheets.push({
          x: m + Math.min(a[0], e[0]) * sc,
          y: m + Math.min(a[1], e[1]) * sc,
          w: Math.abs(e[0] - a[0]) * sc,
          h: Math.abs(e[1] - a[1]) * sc,
        });
      });
    });
    return {
      width: DW,
      height: DH,
      sheets,
      outline: c.R.raw.map((q) => [m + q[0] * sc, m + q[1] * sc]),
      frame: null,
      dimension: null,
      labels: [
        {
          x: DW - m,
          y: DH - 4,
          text: `El agua cae hacia ${GRID_DIRECTION_LABELS[c.input.gridDirection]}`,
          anchor: "end",
        },
      ],
    };
  }
  const ox = 34;
  const sc = Math.min((DW - 2 * m - ox) / c.L, (DH - 2 * m - 16) / c.S);
  const sheets: RoofDrawing["sheets"] = [];
  for (let r = 0; r < b.rows; r++) {
    const x0 = r * uw;
    const x1 = Math.min(x0 + SHEET_WIDTH, c.L);
    sheets.push({ x: ox + m + x0 * sc, y: m, w: (x1 - x0) * sc, h: b.Sr[r] * sc });
  }
  const real = b.Sr.every((v) => Math.abs(v - c.S) < 1e-6);
  return {
    width: DW,
    height: DH,
    sheets,
    outline: null,
    frame: { x: ox + m, y: m, w: c.L * sc, h: c.S * sc },
    dimension: {
      x: 26,
      y1: m,
      y2: m + c.S * sc,
      label: `${real ? "Caída real" : "Caída máx."} ${fmt(c.S)} m`,
    },
    labels: [
      { x: ox + m + (c.L * sc) / 2, y: DH - 1, text: `${fmt(c.L)} m`, anchor: "middle" },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Cálculo completo                                                    */
/* ------------------------------------------------------------------ */

export type RoofCalculation =
  | { ok: false; error: string }
  | {
      ok: true;
      /** Ancho a lo largo del alero (m) */
      L: number;
      S: number;
      area: number;
      plans: SupplierPlan[];
      /** Planes sin error, del total más bajo al más alto */
      ranked: OkPlan[];
      /** Plan del detalle (proveedor elegido o el más barato) */
      detail: SupplierPlan;
      purchase: RoofPurchaseRow[];
      purchaseTotal: number;
      drawing: RoofDrawing | null;
    };

export function calculateRoof(
  input: RoofDraftInput,
  sources: PriceSource[],
  list: PriceSource,
  slotMaterials: Record<string, string | null>,
): RoofCalculation {
  const R = input.mode === "grid" ? gridRoof(input) : rectRoof(input);
  if (input.mode === "grid" && !R) {
    return {
      ok: false,
      error:
        'Dibuja el techo en la cuadrícula con al menos 3 puntos. Luego toca el primer punto o "Cerrar forma".',
    };
  }
  if (!R) {
    return {
      ok: false,
      error: "Revisa los datos: el ancho y la caída deben ser números mayores que cero.",
    };
  }
  const A = input.waters === 2 ? 2 : 1;
  const c: CalcContext = {
    input,
    R,
    L: R.L,
    A,
    so: (input.sideOverlapCm || 0) / 100,
    S: R.max(),
    area: R.area() * A,
  };
  const plans = sources.map((s) => planFor(s, c, sources, list));
  const ranked = plans.filter(isOkPlan).sort((a, b) => a.total - b.total);
  const chosen = plans.find((p) => p.source.supplierId === input.detailSupplierId);
  const detail = chosen ?? ranked[0] ?? plans[0];
  const purchase = ranked.length ? purchaseRows(ranked, input.gauge, slotMaterials) : [];
  const purchaseTotal = purchase.reduce((a, r) => a + r.total, 0);
  const drawing = isOkPlan(detail) ? drawingFor(detail.b, c) : null;
  return { ok: true, L: c.L, S: c.S, area: c.area, plans, ranked, detail, purchase, purchaseTotal, drawing };
}

/** Cada material al proveedor más barato (resumen de compra). */
function purchaseRows(
  ok: OkPlan[],
  gauge: string,
  slotMaterials: Record<string, string | null>,
): RoofPurchaseRow[] {
  const pick = (f: (p: OkPlan) => number, has: (p: OkPlan) => boolean = () => true) => {
    const cand = ok.filter(has);
    return [...(cand.length ? cand : ok)].sort(
      (a, b) => f(a) - f(b) || (a === ok[0] ? -1 : b === ok[0] ? 1 : 0),
    )[0];
  };
  const pS = pick((x) => x.b.cost);
  const pH = pick((x) => x.H.cost, (x) => !x.borrowed.includes("perfil H"));
  const pU = pick((x) => x.uCost, (x) => !x.borrowed.includes("perfil U"));
  const pB = pick((x) => x.boltPrice, (x) => !x.borrowed.includes("pernos"));
  const pSe = pick((x) => x.sealPrice, (x) => !x.borrowed.includes("sellador"));
  const row = (
    slot: string,
    description: string,
    quantity: number,
    plan: OkPlan,
    unitPrice: number,
    fromName: string,
  ): RoofPurchaseRow => {
    const owner =
      fromName === plan.source.name
        ? plan.source
        : null;
    return {
      slot,
      description,
      materialId: slotMaterials[slot] ?? null,
      quantity,
      supplierId: owner ? owner.supplierId : supplierIdByName.get(fromName) ?? null,
      supplierName: fromName || "Sin precio",
      unitPrice,
      total: quantity * unitPrice,
    };
  };
  const supplierIdByName = new Map(ok.map((p) => [p.source.name, p.source.supplierId]));
  const rows: RoofPurchaseRow[] = [];
  for (const [len, n] of Object.entries(pS.b.counts).sort((a, b) => +a[0] - +b[0])) {
    const slot = sheetSlot(gauge, +len);
    rows.push(
      row(slot, `Plancha alveolar ${gauge} mm, 2,10 × ${fmt(+len)} m`, n, pS, pS.source.prices[slot], pS.source.name),
    );
  }
  if (pH.H.J && pH.H.t) {
    rows.push(
      row(hSlot(pH.H.t.l), `Perfil H clip de ${fmt(pH.H.t.l)} m`, pH.H.t.n, pH, pH.H.t.cost / pH.H.t.n, pH.from.h),
    );
  }
  rows.push(row(uSlot(gauge), `Perfil U ${gauge} mm × 2,10 m`, pU.nU, pU, pU.uPrice, pU.from.u));
  if (pB.ptot > 0) {
    rows.push(row(BOLT_SLOT, "Pernos para techo", pB.ptot, pB, pB.boltPrice, pB.from.bolt));
  }
  if (pSe.sU > 0) {
    rows.push(row(SEALANT_SLOT, "Sellador poliuretano 580 ml", pSe.sU, pSe, pSe.sealPrice, pSe.from.sealant));
  }
  return rows;
}

/** Lo que se guarda con el borrador y se muestra en la cotización. */
export function buildSnapshot(
  input: RoofDraftInput,
  calc: RoofCalculation,
): RoofDraftSnapshot | null {
  if (!calc.ok || !isOkPlan(calc.detail) || !calc.drawing) return null;
  const p = calc.detail;
  const b = p.b;
  return {
    supplierName: p.source.name,
    headline: `${b.sheets} planchas de ${input.gauge} mm, ${fmt(SHEET_WIDTH)} × ${b.label}`,
    facts: [
      { label: "Ancho", value: `${fmt(calc.L)} m` },
      { label: "Caída máxima", value: `${fmt(calc.S)} m` },
      { label: "Pendiente", value: `${fmt(input.slopePercent, 0)} %` },
      { label: "Aguas", value: String(input.waters) },
      { label: "Superficie del techo", value: `${fmt(calc.area)} m²` },
      { label: "Material comprado", value: `${fmt(b.bought)} m²` },
      { label: "Pérdida", value: `${fmt(b.waste * 100, 1)} %` },
      { label: "Hileras por agua", value: String(b.rows) },
    ],
    rows: calc.purchase,
    total: calc.purchaseTotal,
    drawing: calc.drawing,
  };
}

export { money as formatRoofMoney };
