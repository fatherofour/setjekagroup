/** Measurement standards a take-off is measured to (28 Nov 2026, the user:
 * "not only ASAQS standard system, also Nigerian"). Each estimate follows one,
 * chosen in its Settings (South African regions default to ASAQS, Nigerian to
 * NIQS). A standard sets the measuring rules the take-off applies and the
 * trade sections the bill can be grouped into.
 *
 * The rule values are the platform's starting reading of each standard; the
 * estimate can override them, and Setjeka's QS should confirm them
 * (confirm-with-setjeka.md). */

export type StandardId = 'ASAQS' | 'NIQS';

export interface MeasurementRules {
  /** Openings in walls up to this size (m²) are not deducted from the wall. */
  wallVoidMaxM2: number;
  /** Openings up to this size (m²) are not deducted from wall finishes. */
  finishVoidMaxM2: number;
  /** Measure formwork separately (to columns, beams, slab edges). */
  formworkSeparate: boolean;
  /** Steel and reinforcement are billed in tonnes or kilograms. */
  steelUnit: 't' | 'kg';
  /** Density used to turn steel volume into weight (kg/m³). */
  steelDensity: number;
}

export type TradeKey =
  | 'PRELIMS'
  | 'EARTHWORKS'
  | 'CONCRETE'
  | 'MASONRY'
  | 'WATERPROOFING'
  | 'ROOFING'
  | 'CARPENTRY'
  | 'CEILINGS'
  | 'FLOOR_COVERINGS'
  | 'IRONMONGERY'
  | 'STEELWORK'
  | 'METALWORK'
  | 'PLASTERING'
  | 'TILING'
  | 'PLUMBING'
  | 'GLAZING'
  | 'PAINTWORK'
  | 'ELECTRICAL'
  | 'MECHANICAL'
  | 'EXTERNAL'
  | 'PROVISIONAL';

export interface Standard {
  id: StandardId;
  name: string;
  short: string;
  country: string;
  /** Who publishes it, as shown to the user. */
  body: string;
  rules: MeasurementRules;
  /** The bill's trade sections in this standard's order, with its headings. */
  trades: { key: TradeKey; heading: string }[];
  notes: string[];
}

export const STANDARDS: Record<StandardId, Standard> = {
  ASAQS: {
    id: 'ASAQS',
    name: "Standard System of Measuring Builder's Work",
    short: 'ASAQS',
    country: 'South Africa',
    body: 'Association of South African Quantity Surveyors',
    rules: { wallVoidMaxM2: 0.5, finishVoidMaxM2: 0.5, formworkSeparate: true, steelUnit: 't', steelDensity: 7850 },
    trades: [
      { key: 'PRELIMS', heading: 'Preliminaries and general' },
      { key: 'EARTHWORKS', heading: 'Earthworks' },
      { key: 'CONCRETE', heading: 'Concrete, formwork and reinforcement' },
      { key: 'MASONRY', heading: 'Masonry' },
      { key: 'WATERPROOFING', heading: 'Waterproofing' },
      { key: 'ROOFING', heading: 'Roof coverings etc.' },
      { key: 'CARPENTRY', heading: 'Carpentry and joinery' },
      { key: 'CEILINGS', heading: 'Ceilings, partitions and access flooring' },
      { key: 'FLOOR_COVERINGS', heading: 'Floor coverings, wall linings etc.' },
      { key: 'IRONMONGERY', heading: 'Ironmongery' },
      { key: 'STEELWORK', heading: 'Structural steelwork' },
      { key: 'METALWORK', heading: 'Metalwork' },
      { key: 'PLASTERING', heading: 'Plastering' },
      { key: 'TILING', heading: 'Tiling' },
      { key: 'PLUMBING', heading: 'Plumbing and drainage' },
      { key: 'GLAZING', heading: 'Glazing' },
      { key: 'PAINTWORK', heading: 'Paintwork' },
      { key: 'ELECTRICAL', heading: 'Electrical installation' },
      { key: 'MECHANICAL', heading: 'Mechanical installation' },
      { key: 'EXTERNAL', heading: 'External works' },
      { key: 'PROVISIONAL', heading: 'Provisional sums' },
    ],
    notes: [
      'Quantities are net, as fixed in place; waste is in the rates (the build-ups).',
      'Walls in m² of one face; brickwork the full thickness.',
      'Openings up to the threshold are not deducted from walls or their finishes.',
      'Concrete in m³; formwork in m²; steel by weight in tonnes.',
    ],
  },
  NIQS: {
    id: 'NIQS',
    name: 'Building and Engineering Standard Method of Measurement (BESMM4)',
    short: 'NIQS BESMM4',
    country: 'Nigeria',
    body: 'Nigerian Institute of Quantity Surveyors',
    rules: { wallVoidMaxM2: 0.5, finishVoidMaxM2: 0.5, formworkSeparate: true, steelUnit: 'kg', steelDensity: 7850 },
    trades: [
      { key: 'PRELIMS', heading: 'Preliminaries / general conditions' },
      { key: 'EARTHWORKS', heading: 'Excavation and earthwork' },
      { key: 'CONCRETE', heading: 'Concrete work (in situ concrete, formwork, reinforcement)' },
      { key: 'MASONRY', heading: 'Blockwork' },
      { key: 'WATERPROOFING', heading: 'Waterproofing' },
      { key: 'ROOFING', heading: 'Roofing' },
      { key: 'CARPENTRY', heading: 'Carpentry and joinery' },
      { key: 'STEELWORK', heading: 'Structural steelwork' },
      { key: 'METALWORK', heading: 'Metalwork' },
      { key: 'IRONMONGERY', heading: 'Ironmongery' },
      { key: 'GLAZING', heading: 'Windows, doors and glazing' },
      { key: 'CEILINGS', heading: 'Ceilings and partitions' },
      { key: 'PLASTERING', heading: 'Finishings: wall, floor and ceiling (plastering, screeds)' },
      { key: 'FLOOR_COVERINGS', heading: 'Finishings: floor coverings' },
      { key: 'TILING', heading: 'Finishings: tiling' },
      { key: 'PAINTWORK', heading: 'Painting and decorating' },
      { key: 'PLUMBING', heading: 'Plumbing and sanitary installation' },
      { key: 'ELECTRICAL', heading: 'Electrical installation' },
      { key: 'MECHANICAL', heading: 'Mechanical installation' },
      { key: 'EXTERNAL', heading: 'External works' },
      { key: 'PROVISIONAL', heading: 'Provisional sums and prime cost sums' },
    ],
    notes: [
      'Quantities are net, as fixed in place; waste is in the rates (the build-ups).',
      'Blockwork in m² of one face, stating the block size.',
      'Openings up to the threshold are not deducted from walls or their finishes.',
      'Concrete in m³; formwork in m²; reinforcement and steel by weight in kilograms.',
    ],
  },
};

export function standardFor(id: string | null | undefined): Standard {
  return STANDARDS[(id as StandardId) in STANDARDS ? (id as StandardId) : 'ASAQS'];
}

/** The standard a new estimate follows: Nigerian regions measure to NIQS. */
export function defaultStandard(currency: string | null | undefined): StandardId {
  return currency === 'NGN' ? 'NIQS' : 'ASAQS';
}

/** The estimate's rules: the standard's, with any of its own overrides. */
export function rulesFor(id: string | null | undefined, overrides: unknown): MeasurementRules {
  const base = standardFor(id).rules;
  const o = (overrides && typeof overrides === 'object' ? overrides : {}) as Partial<MeasurementRules>;
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
  return {
    wallVoidMaxM2: num(o.wallVoidMaxM2, base.wallVoidMaxM2),
    finishVoidMaxM2: num(o.finishVoidMaxM2, base.finishVoidMaxM2),
    formworkSeparate: typeof o.formworkSeparate === 'boolean' ? o.formworkSeparate : base.formworkSeparate,
    steelUnit: o.steelUnit === 'kg' || o.steelUnit === 't' ? o.steelUnit : base.steelUnit,
    steelDensity: num(o.steelDensity, base.steelDensity),
  };
}

/** A line's trade section from its cost code, where its work item has none. */
export const TRADE_BY_COST_CODE: Record<string, TradeKey> = {
  '01': 'PRELIMS',
  '02': 'EARTHWORKS',
  '03': 'CONCRETE',
  '04': 'CONCRETE',
  '05': 'MASONRY',
  '06': 'ROOFING',
  '07': 'GLAZING',
  '08': 'PLASTERING',
  '09': 'PLUMBING',
  '10': 'ELECTRICAL',
  '11': 'MECHANICAL',
  '12': 'EXTERNAL',
  '13': 'PROVISIONAL',
};
