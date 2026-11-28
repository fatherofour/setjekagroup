import type { MeasurementRules } from './standards.js';

/** The take-off measured the way a quantity surveyor measures (28 Nov 2026).
 *
 * The converter returns one row per Revit/IFC object: placed elements, but
 * also element types, views, sheets, tags, materials and settings, with
 * lengths in millimetres. This keeps the placed building elements only,
 * converts units, sorts them into building element classes, applies the
 * estimate's measurement standard (openings not deducted below a size;
 * formwork and steel weight measured separately) and works out the
 * quantities a bill needs that the model doesn't hold directly: wall
 * finishes on the right faces, slab edges, formwork, steel weight, room
 * finishes. Everything left out is reported, so nothing disappears
 * silently. */

export type ElementClass =
  | 'WALL'
  | 'CURTAIN_WALL'
  | 'FLOOR'
  | 'ROOF'
  | 'CEILING'
  | 'COLUMN'
  | 'BEAM'
  | 'STEEL'
  | 'FOUNDATION'
  | 'STAIR'
  | 'RAILING'
  | 'RAMP'
  | 'DOOR'
  | 'WINDOW'
  | 'SANITARY'
  | 'RAINWATER'
  | 'MEP'
  | 'ROOM'
  | 'GENERIC'
  | 'FURNITURE';

/** A quantity worked out from an element rather than the element itself. */
export type Derived = 'FINISH_INT' | 'FINISH_EXT' | 'FLOOR_FINISH' | 'EDGE' | 'FORMWORK' | 'SKIRTING' | 'CEILING_FINISH' | 'WALL_FINISH';

export const CLASS_LABEL: Record<ElementClass, string> = {
  WALL: 'Walls',
  CURTAIN_WALL: 'Curtain walls and shopfronts',
  FLOOR: 'Floors and slabs',
  ROOF: 'Roofs',
  CEILING: 'Ceilings',
  COLUMN: 'Concrete columns',
  BEAM: 'Concrete beams',
  STEEL: 'Structural steel',
  FOUNDATION: 'Foundations',
  STAIR: 'Stairs',
  RAILING: 'Balustrades and railings',
  RAMP: 'Ramps',
  DOOR: 'Doors',
  WINDOW: 'Windows',
  SANITARY: 'Sanitary fittings',
  RAINWATER: 'Gutters and rainwater goods',
  MEP: 'Services (mechanical, electrical, plumbing)',
  ROOM: 'Rooms (for finishes)',
  GENERIC: 'Other modelled items (check)',
  FURNITURE: 'Furniture and loose fittings (usually excluded)',
};

export const DERIVED_LABEL: Record<Derived, string> = {
  FINISH_INT: 'internal face finishes',
  FINISH_EXT: 'external face finishes',
  FLOOR_FINISH: 'floor finish',
  EDGE: 'slab edges',
  FORMWORK: 'formwork',
  SKIRTING: 'skirting',
  CEILING_FINISH: 'ceiling finish',
  WALL_FINISH: 'wall finishes',
};

// Revit categories (OST_*) and IFC entities to element classes. Anything not
// here is not a building element (views, tags, sheets, materials, grids...).
const CATEGORY_CLASS: Record<string, ElementClass> = {
  ost_walls: 'WALL',
  ost_stackedwalls: 'WALL',
  ifcwall: 'WALL',
  ifcwallstandardcase: 'WALL',
  ost_floors: 'FLOOR',
  ifcslab: 'FLOOR',
  ost_roofs: 'ROOF',
  ifcroof: 'ROOF',
  ost_ceilings: 'CEILING',
  ifccovering: 'CEILING',
  ost_columns: 'COLUMN',
  ost_structuralcolumns: 'COLUMN',
  ifccolumn: 'COLUMN',
  ost_structuralframing: 'BEAM',
  ifcbeam: 'BEAM',
  ifcmember: 'STEEL',
  ost_structuralfoundation: 'FOUNDATION',
  ifcfooting: 'FOUNDATION',
  ifcpile: 'FOUNDATION',
  ost_stairs: 'STAIR',
  ifcstair: 'STAIR',
  ifcstairflight: 'STAIR',
  ost_stairsrailing: 'RAILING',
  ost_railings: 'RAILING',
  ifcrailing: 'RAILING',
  ost_ramps: 'RAMP',
  ifcramp: 'RAMP',
  ost_doors: 'DOOR',
  ifcdoor: 'DOOR',
  ost_windows: 'WINDOW',
  ifcwindow: 'WINDOW',
  ost_plumbingfixtures: 'SANITARY',
  ifcsanitaryterminal: 'SANITARY',
  ifcflowterminal: 'SANITARY',
  ost_gutter: 'RAINWATER',
  ost_fascia: 'RAINWATER',
  ost_mechanicalequipment: 'MEP',
  ost_electricalequipment: 'MEP',
  ost_electricalfixtures: 'MEP',
  ost_lightingfixtures: 'MEP',
  ost_lightingdevices: 'MEP',
  ost_pipecurves: 'MEP',
  ost_ductcurves: 'MEP',
  ost_cabletray: 'MEP',
  ost_conduit: 'MEP',
  ost_sprinklers: 'MEP',
  ost_firealarmdevices: 'MEP',
  ost_communicationdevices: 'MEP',
  ifcpipesegment: 'MEP',
  ifcductsegment: 'MEP',
  ifccablecarriersegment: 'MEP',
  ifclightfixture: 'MEP',
  ost_rooms: 'ROOM',
  ost_areas: 'ROOM',
  ifcspace: 'ROOM',
  ost_genericmodel: 'GENERIC',
  ifcbuildingelementproxy: 'GENERIC',
  ost_casework: 'GENERIC',
  ost_specialityequipment: 'GENERIC',
  ost_furniture: 'FURNITURE',
  ost_furnituresystems: 'FURNITURE',
  ifcfurnishingelement: 'FURNITURE',
};

// Parts of something measured elsewhere: counting them too would double count.
const COMPONENT_OF: Record<string, string> = {
  ost_curtainwallpanels: 'the curtain walls they belong to (measured as walls)',
  ost_curtainwallmullions: 'the curtain walls they belong to (measured as walls)',
  ost_stairsruns: 'the stairs they belong to',
  ost_stairslandings: 'the stairs they belong to',
  ost_stairsrailingbaluster: 'the railings they belong to',
  ost_railingtoprail: 'the railings they belong to',
  ost_railinghandrail: 'the railings they belong to',
  ost_iosmodelgroups: 'the elements in the group (measured one by one)',
};

// Steel sections by name: RHS/SHS/CHS/PFC, IPE/HEA/HEB, zed purlins,
// W-shapes, or three-figure sizes like 100x50x3.
const STEEL_SECTION = /(rhs|shs|chs|pfc|ipe|hea|heb|zee|purlin)|^w\d+x\d|^\d+x\d+x[\d.]+/i;

export interface MeasuredItem {
  type: string;
  material: string;
  count: number;
  area_m2: number;
  volume_m3: number;
  length_m: number;
  weight_kg: number;
  /** Wall thickness, slab depth etc. in millimetres, where the model has it. */
  thickness_mm: number | null;
  derived: Derived | null;
  /** How it was worked out, for the person checking. */
  note: string | null;
}

export interface MeasuredGroup {
  category: string;
  cls: ElementClass;
  items: MeasuredItem[];
  totals: { count: number; volume_m3: number; area_m2: number; length_m: number; weight_kg: number };
}

export interface MeasureMeta {
  standard: string;
  rules: MeasurementRules;
  lengthUnit: 'mm' | 'm';
  rows: number;
  placed: number;
  measured: number;
  /** Placed building elements with no quantity at all. */
  unmeasured: { category: string; type: string; count: number }[];
  /** What was left out and why, by category. */
  excluded: { category: string; count: number; reason: string }[];
  /** Openings not deducted under the standard's threshold. */
  openingsAddedBack: { wall: string; count: number; area_m2: number }[];
}

type Row = Record<string, unknown>;
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/[^\d.eE+-]/g, '')) : NaN;
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown): string => (v == null ? '' : String(v)).trim();
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const normalised = <T,>(m: Record<string, T>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [key(k), v])) as Record<string, T>;
const CLASS_BY_KEY = normalised(CATEGORY_CLASS);
const COMPONENT_BY_KEY = normalised(COMPONENT_OF);

/** "Area=14.08 m²; ...; Volume=0.28 m³" from a "material - X" column. */
function materialQty(v: unknown): { area: number; volume: number } {
  const s = str(v);
  const a = /Area=([\d.eE+-]+)/.exec(s);
  const vol = /Volume=([\d.eE+-]+)/.exec(s);
  return { area: a ? Number(a[1]) || 0 : 0, volume: vol ? Number(vol[1]) || 0 : 0 };
}

function materials(r: Row): { name: string; area: number; volume: number }[] {
  return Object.keys(r)
    .filter((k) => k.startsWith('material - '))
    .map((k) => ({ name: k.slice('material - '.length), ...materialQty(r[k]) }))
    .filter((m) => m.area > 0 || m.volume > 0);
}

/** Lengths in the model's own unit: the DDC Revit export writes millimetres.
 * Checked against walls: area ≈ length × height in the same unit. */
function detectLengthUnit(rows: Row[], format: string): 'mm' | 'm' {
  const votes = { mm: 0, m: 0 };
  for (const r of rows) {
    const a = num(r.area);
    const l = num(r.length);
    const h = num(r['unconnected height']) || num(r.height);
    if (a > 0 && l > 0 && h > 0) {
      const ratio = a / (l * h);
      if (ratio > 0.3e-6 && ratio < 3e-6) votes.mm++;
      else if (ratio > 0.3 && ratio < 3) votes.m++;
    }
  }
  if (votes.mm || votes.m) return votes.mm >= votes.m ? 'mm' : 'm';
  return format === 'rvt' || format === 'rfa' ? 'mm' : 'm';
}

/** "200 x 300mm" or "475 x 610mmNone" → [0.2, 0.3] metres. */
function sectionOf(type: string): [number, number] | null {
  const m = /(\d{2,4})\s*[x×]\s*(\d{2,4})\s*mm/i.exec(type);
  return m ? [Number(m[1]) / 1000, Number(m[2]) / 1000] : null;
}

function classify(r: Row): ElementClass | null {
  const cat = key(str(r.category) || str(r['ifc entity']) || str(r.ifcclass));
  const cls = CLASS_BY_KEY[cat];
  if (!cls) return null;
  const type = str(r['type name']) || str(r.type) || str(r.name);
  const family = str(r['family name']).toLowerCase();
  if (cls === 'WALL' && (family.includes('curtain') || /storefront|curtain/i.test(type))) return 'CURTAIN_WALL';
  if ((cls === 'BEAM' || cls === 'COLUMN') && (STEEL_SECTION.test(type) || /steel/i.test(str(r['[type] structural material']) || str(r['structural material'])))) return 'STEEL';
  return cls;
}

/** A placed element (not a type, view or setting). Revit rows of placed
 * elements carry their type's id; types don't. Without that column (IFC and
 * CAD exports) a row with any quantity counts as placed. */
function isPlaced(r: Row, hasTypeIds: boolean) {
  if (hasTypeIds) return r['type id'] != null && str(r['type id']) !== '';
  return num(r.area) > 0 || num(r.volume) > 0 || num(r.length) > 0 || num(r.count) > 0;
}

export function measure(rows: Row[], format: string, standard: string, rules: MeasurementRules): { groups: MeasuredGroup[]; meta: MeasureMeta; total: number } {
  const hasTypeIds = rows.some((r) => r['type id'] != null);
  const unit = detectLengthUnit(rows, format);
  const L = unit === 'mm' ? 0.001 : 1;
  const excluded = new Map<string, { count: number; reason: string }>();
  const exclude = (category: string, reason: string) => {
    const e = excluded.get(category) ?? { count: 0, reason };
    e.count++;
    excluded.set(category, e);
  };

  // Openings by host wall type: width × height in m², for the standard's rule.
  const openings = new Map<string, number[]>();
  const placed: { r: Row; cls: ElementClass }[] = [];
  let placedCount = 0;
  for (const r of rows) {
    const category = str(r.category) || str(r['ifc entity']) || 'Uncategorised';
    if (!isPlaced(r, hasTypeIds)) continue;
    placedCount++;
    const component = COMPONENT_BY_KEY[key(category)];
    if (component) {
      exclude(category, `Part of ${component}`);
      continue;
    }
    const cls = classify(r);
    if (!cls) {
      exclude(category, 'Not a building element (views, sheets, tags, levels, settings)');
      continue;
    }
    placed.push({ r, cls });
    if (cls === 'DOOR' || cls === 'WINDOW') {
      const host = str(r['host id']);
      const w = (num(r['[type] width']) || num(r.width) || num(r['rough width'])) * L;
      const h = (num(r['[type] height']) || num(r.height) || num(r['rough height'])) * L;
      if (host && w > 0 && h > 0) openings.set(host, [...(openings.get(host) ?? []), w * h]);
    }
  }

  type Acc = MeasuredItem & { cls: ElementClass };
  const acc = new Map<string, Acc>();
  const add = (cls: ElementClass, type: string, derived: Derived | null, q: Partial<MeasuredItem>) => {
    const k = `${cls}|${type}|${derived ?? ''}`;
    const a =
      acc.get(k) ??
      ({ cls, type, derived, material: q.material ?? '', count: 0, area_m2: 0, volume_m3: 0, length_m: 0, weight_kg: 0, thickness_mm: q.thickness_mm ?? null, note: q.note ?? null } as Acc);
    a.count += q.count ?? 0;
    a.area_m2 += q.area_m2 ?? 0;
    a.volume_m3 += q.volume_m3 ?? 0;
    a.length_m += q.length_m ?? 0;
    a.weight_kg += q.weight_kg ?? 0;
    if (!a.material && q.material) a.material = q.material;
    if (a.thickness_mm == null && q.thickness_mm != null) a.thickness_mm = q.thickness_mm;
    if (q.note) a.note = q.note;
    acc.set(k, a);
  };

  for (const { r, cls } of placed) {
    const type = str(r['type name']) || str(r.type) || str(r.name) || 'Unnamed';
    const area = num(r.area);
    const volume = num(r.volume);
    const length = num(r.length) * L;
    const mats = materials(r);
    const material = str(r['[type] structural material']) || str(r['structural material']) || mats.sort((a, b) => b.volume - a.volume)[0]?.name || '';
    const thick = (num(r['[type] width']) || num(r.thickness) || num(r['[type] default thickness']) || num(r['[type] thickness'])) * L;
    const thickness_mm = thick > 0 ? Math.round(thick * 1000) : null;

    switch (cls) {
      case 'WALL': {
        add(cls, type, null, { count: 1, area_m2: area, volume_m3: volume, length_m: length, material, thickness_mm });
        // Finishes: the model's plaster area where it has one (both faces of
        // an internal wall), else the wall's own area on each face. External
        // walls (Revit function 1) are finished inside and out separately.
        const exterior = num(r['[type] function']) === 1 || num(r.function) === 1;
        if (exterior) {
          add(cls, type, 'FINISH_INT', { area_m2: area, note: 'Internal face of external walls' });
          add(cls, type, 'FINISH_EXT', { area_m2: area, note: 'External face (render, cladding or face brick)' });
        } else {
          const plaster = mats.find((m) => /plaster|render|paint/i.test(m.name))?.area ?? 0;
          add(cls, type, 'FINISH_INT', { area_m2: plaster > 0 ? plaster : area * 2, note: plaster > 0 ? 'Both faces, from the plaster in the model' : 'Both faces' });
        }
        break;
      }
      case 'CURTAIN_WALL':
        add(cls, type, null, { count: 1, area_m2: area, length_m: length, material: 'Aluminium and glass', note: 'Gross area; its panels and mullions are not counted again' });
        break;
      case 'FLOOR': {
        add(cls, type, null, { count: 1, area_m2: area, volume_m3: volume, material, thickness_mm });
        add(cls, type, 'FLOOR_FINISH', { area_m2: area, note: 'Finish on the slab area' });
        const perimeter = num(r.perimeter) * L;
        if (perimeter > 0) add(cls, type, 'EDGE', { length_m: perimeter, note: 'Slab edges (perimeter)' });
        break;
      }
      case 'ROOF':
        add(cls, type, null, { count: 1, area_m2: area, volume_m3: volume, material, thickness_mm, note: 'Area on slope' });
        break;
      case 'CEILING':
        add(cls, type, null, { count: 1, area_m2: area, material });
        break;
      case 'COLUMN':
      case 'BEAM': {
        const sec = sectionOf(type);
        const len = length > 0 ? length : sec && volume > 0 ? volume / (sec[0] * sec[1]) : 0;
        add(cls, type, null, { count: 1, volume_m3: volume, length_m: len, material });
        if (rules.formworkSeparate && sec && len > 0) {
          const girth = cls === 'COLUMN' ? 2 * (sec[0] + sec[1]) : sec[0] + 2 * sec[1];
          add(cls, type, 'FORMWORK', { area_m2: girth * len, note: cls === 'COLUMN' ? 'Formwork to four sides' : 'Formwork to soffit and two sides' });
        }
        break;
      }
      case 'STEEL':
        add(cls, type, null, { count: 1, length_m: length, volume_m3: volume, weight_kg: volume * rules.steelDensity, material: material || 'Steel', note: `Weight from volume × ${rules.steelDensity} kg/m³` });
        break;
      case 'FOUNDATION':
        add(cls, type, null, { count: 1, area_m2: area, volume_m3: volume, length_m: length, material, thickness_mm });
        break;
      case 'STAIR':
        add(cls, type, null, { count: 1, area_m2: area, volume_m3: volume, note: num(r['actual number of risers']) ? `${num(r['actual number of risers'])} risers per flight` : null });
        break;
      case 'RAILING':
      case 'RAINWATER':
        add(cls, type, null, { count: 1, length_m: length });
        break;
      case 'ROOM': {
        const name = str(r.name) || type;
        const perimeter = num(r.perimeter) * L;
        const height = (num(r['unbounded height']) || num(r['limit offset'])) * L;
        add(cls, name, 'FLOOR_FINISH', { count: 1, area_m2: area });
        add(cls, name, 'CEILING_FINISH', { area_m2: area });
        if (perimeter > 0) add(cls, name, 'SKIRTING', { length_m: perimeter });
        if (perimeter > 0 && height > 0) add(cls, name, 'WALL_FINISH', { area_m2: perimeter * height, note: 'Room perimeter × height' });
        break;
      }
      default:
        add(cls, type, null, { count: 1, area_m2: area, volume_m3: volume, length_m: length, material });
    }
  }

  // The standard's rule: openings up to the threshold are not deducted.
  // Revit's wall areas already have every opening cut out, so the small
  // ones are added back to the wall, and to its finishes.
  const addedBack: MeasureMeta['openingsAddedBack'] = [];
  for (const [host, areas] of openings) {
    const small = areas.filter((a) => a <= rules.wallVoidMaxM2);
    const smallFinish = areas.filter((a) => a <= rules.finishVoidMaxM2);
    const wall = acc.get(`WALL|${host}|`);
    if (!wall) continue;
    const back = small.reduce((s, a) => s + a, 0);
    if (back > 0) {
      wall.area_m2 += back;
      wall.note = `Includes ${small.length} opening(s) up to ${rules.wallVoidMaxM2} m² not deducted`;
      addedBack.push({ wall: host, count: small.length, area_m2: Math.round(back * 100) / 100 });
    }
    const backF = smallFinish.reduce((s, a) => s + a, 0);
    const fi = acc.get(`WALL|${host}|FINISH_INT`);
    const fe = acc.get(`WALL|${host}|FINISH_EXT`);
    if (backF > 0) {
      if (fe) {
        fe.area_m2 += backF;
        if (fi) fi.area_m2 += backF;
      } else if (fi) fi.area_m2 += backF * 2;
    }
  }

  const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
  const byClass = new Map<ElementClass, MeasuredItem[]>();
  const unmeasured: MeasureMeta['unmeasured'] = [];
  for (const a of acc.values()) {
    const item: MeasuredItem = {
      type: a.derived ? `${a.type} · ${DERIVED_LABEL[a.derived]}` : a.type,
      material: a.material,
      count: a.count,
      area_m2: round(a.area_m2),
      volume_m3: round(a.volume_m3),
      length_m: round(a.length_m),
      weight_kg: round(a.weight_kg, 1),
      thickness_mm: a.thickness_mm,
      derived: a.derived,
      note: a.note,
    };
    const hasQty = item.area_m2 > 0 || item.volume_m3 > 0 || item.length_m > 0 || item.weight_kg > 0;
    const countOnly = ['DOOR', 'WINDOW', 'SANITARY', 'STAIR', 'MEP', 'GENERIC', 'FURNITURE', 'RAMP'].includes(a.cls);
    if (!hasQty && !countOnly) {
      unmeasured.push({ category: CLASS_LABEL[a.cls], type: a.type, count: a.count });
      continue;
    }
    if (!hasQty && a.derived) continue;
    byClass.set(a.cls, [...(byClass.get(a.cls) ?? []), item]);
  }
  const order = Object.keys(CLASS_LABEL) as ElementClass[];
  const groups: MeasuredGroup[] = order
    .filter((c) => byClass.has(c))
    .map((cls) => {
      const items = byClass.get(cls)!.sort((a, b) => a.type.localeCompare(b.type));
      const main = items.filter((i) => !i.derived);
      return {
        category: CLASS_LABEL[cls],
        cls,
        items,
        totals: {
          count: main.reduce((s, i) => s + i.count, 0),
          area_m2: round(main.reduce((s, i) => s + i.area_m2, 0)),
          volume_m3: round(main.reduce((s, i) => s + i.volume_m3, 0)),
          length_m: round(main.reduce((s, i) => s + i.length_m, 0)),
          weight_kg: round(main.reduce((s, i) => s + i.weight_kg, 0), 1),
        },
      };
    });
  const measured = groups.reduce((s, g) => s + g.totals.count, 0);
  return {
    groups,
    total: measured,
    meta: {
      standard,
      rules,
      lengthUnit: unit,
      rows: rows.length,
      placed: placedCount,
      measured,
      unmeasured: unmeasured.sort((a, b) => b.count - a.count),
      excluded: [...excluded.entries()].map(([category, e]) => ({ category, ...e })).sort((a, b) => b.count - a.count),
      openingsAddedBack: addedBack,
    },
  };
}
