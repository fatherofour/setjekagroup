import type { Currency } from './projectMeta';

export type ResourceType = 'MATERIAL' | 'LABOUR' | 'PLANT' | 'SUBCONTRACT' | 'OTHER';
export type TakeoffBasis = 'AREA' | 'VOLUME' | 'LENGTH' | 'COUNT' | 'WEIGHT';
export type CostCodeCategory = 'WORKS' | 'CONSULTANTS' | 'PROCUREMENT' | 'OVERHEADS';

export const RESOURCE_TYPE_LABEL: Record<ResourceType, string> = {
  MATERIAL: 'Material',
  LABOUR: 'Labour',
  PLANT: 'Plant & equipment',
  SUBCONTRACT: 'Subcontract',
  OTHER: 'Other',
};

export const RESOURCE_TYPE_OPTIONS = (Object.keys(RESOURCE_TYPE_LABEL) as ResourceType[]).map((v) => ({ value: v, label: RESOURCE_TYPE_LABEL[v] }));

export const TAKEOFF_BASIS_LABEL: Record<TakeoffBasis, string> = {
  AREA: 'Area (m²)',
  VOLUME: 'Volume (m³)',
  LENGTH: 'Length (m)',
  COUNT: 'Count (no.)',
  WEIGHT: 'Weight (kg)',
};

export const COST_CODE_CATEGORY_LABEL: Record<CostCodeCategory, string> = {
  WORKS: 'Works',
  CONSULTANTS: 'Consultants',
  PROCUREMENT: 'Procurement',
  OVERHEADS: 'Overheads',
};

/** Units Setjeka is likely to use, offered as suggestions (free text). */
export const UNIT_SUGGESTIONS = ['bag', 'no.', 'm', 'm²', 'm³', 'kg', 't', 'L', 'hr', 'day', 'sheet', 'roll', 'trip', 'item', 'sum'];

export interface CostRegion {
  id: string;
  name: string;
  country: string | null;
  currency: Currency;
  notes: string | null;
  isActive: boolean;
  lastPriceUpdate?: string | null;
  _count?: { prices: number; estimates: number };
}

export interface CostCode {
  id: string;
  code: string;
  name: string;
  category: CostCodeCategory;
  sortOrder: number;
  isActive: boolean;
}

export interface CostResource {
  id: string;
  code: string;
  name: string;
  type: ResourceType;
  unit: string;
  category: string | null;
  description: string | null;
  isActive: boolean;
  _count?: { components: number };
  price: { rate: number; source: string | null; effectiveDate: string; updatedAt: string; updatedBy: { fullName: string } | null } | null;
}

export interface BreakdownEntry {
  resourceId: string;
  code: string;
  name: string;
  unit: string;
  type: ResourceType;
  quantityPerUnit: number;
  price: number | null;
  amountPerUnit: number;
}

export interface PricedItem {
  rate: number;
  breakdown: BreakdownEntry[];
  missing: string[];
}

export interface WorkItem {
  id: string;
  code: string;
  name: string;
  unit: string;
  description: string | null;
  costCode: { id: string; code: string; name: string } | null;
  takeoffBasis: TakeoffBasis | null;
  takeoffKeywords: string[];
  takeoffClasses?: string[];
  takeoffDerived?: string | null;
  minThicknessMm?: number | null;
  maxThicknessMm?: number | null;
  tradeSection?: string | null;
  isActive: boolean;
  components: { id: string; quantity: number; wastePct: number; notes: string | null; resource: { id: string; code: string; name: string; unit: string; type: ResourceType } }[];
  priced: PricedItem | null;
}

/** Quantities: up to 3 decimals, no trailing zeros. */
export function formatQty(n: number | null | undefined) {
  if (n == null) return '—';
  return n.toLocaleString('en-GB', { maximumFractionDigits: 3 });
}

/** Money with cents, for rates. */
export function formatRate(n: number | null | undefined, currency?: string | null) {
  if (n == null) return '—';
  return `${currency ? `${currency} ` : ''}${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function costCodeLabel(c: { code: string; name: string } | null | undefined) {
  return c ? `${c.code} · ${c.name}` : 'Not coded';
}

/** Build a CSV file and hand it to the browser. */
export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob([rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Building element classes a model take-off sorts elements into
 * (backend estimates/bim/measure.ts). */
export const ELEMENT_CLASS_LABEL: Record<string, string> = {
  WALL: 'Walls',
  CURTAIN_WALL: 'Curtain walls / shopfronts',
  FLOOR: 'Floors and slabs',
  ROOF: 'Roofs',
  CEILING: 'Ceilings',
  COLUMN: 'Concrete columns',
  BEAM: 'Concrete beams',
  STEEL: 'Structural steel',
  FOUNDATION: 'Foundations',
  STAIR: 'Stairs',
  RAILING: 'Railings',
  RAMP: 'Ramps',
  DOOR: 'Doors',
  WINDOW: 'Windows',
  SANITARY: 'Sanitary fittings',
  RAINWATER: 'Gutters / rainwater',
  MEP: 'Services',
  ROOM: 'Rooms',
  GENERIC: 'Other items',
  FURNITURE: 'Furniture',
};

/** Quantities worked out from an element, which a work item can price. */
export const DERIVED_LABEL: Record<string, string> = {
  FINISH_INT: 'Wall finishes, internal faces',
  FINISH_EXT: 'Wall finishes, external faces',
  FLOOR_FINISH: 'Floor finishes',
  EDGE: 'Slab edges',
  FORMWORK: 'Formwork',
  SKIRTING: 'Skirtings',
  CEILING_FINISH: 'Ceiling finishes (rooms)',
  WALL_FINISH: 'Wall finishes (rooms)',
};

/** Trade sections (backend estimates/bim/standards.ts TradeKey). */
export const TRADE_LABEL: Record<string, string> = {
  PRELIMS: 'Preliminaries',
  EARTHWORKS: 'Earthworks',
  CONCRETE: 'Concrete, formwork and reinforcement',
  MASONRY: 'Masonry / blockwork',
  WATERPROOFING: 'Waterproofing',
  ROOFING: 'Roofing',
  CARPENTRY: 'Carpentry and joinery',
  CEILINGS: 'Ceilings and partitions',
  FLOOR_COVERINGS: 'Floor coverings',
  IRONMONGERY: 'Ironmongery',
  STEELWORK: 'Structural steelwork',
  METALWORK: 'Metalwork',
  PLASTERING: 'Plastering',
  TILING: 'Tiling',
  PLUMBING: 'Plumbing and drainage',
  GLAZING: 'Glazing / windows and doors',
  PAINTWORK: 'Paintwork',
  ELECTRICAL: 'Electrical',
  MECHANICAL: 'Mechanical',
  EXTERNAL: 'External works',
  PROVISIONAL: 'Provisional sums',
};
