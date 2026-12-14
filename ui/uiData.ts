// Awatif model -> UI data builders (tree nodes, inspector groups, load selection options, id parsing).

export const TEMPLATE_NAMES: Record<string, string> = {
  "line-mesh": "Line mesh",
  "triangle-mesh": "Triangle mesh",
  "point-load": "Point load",
  "distributed-load": "Distributed load",
  "self-weight": "Self-weight",
  "point-support": "Point support",
  releases: "Releases",
  "local-axes": "Local axes",
  imperfections: "Imperfections",
  "load-case": "Load case",
  "load-combination": "Load combination",
  "grid-system": "Grid system",
  "generic-member": "Generic frame",
  "generic-shell": "Generic shell",
  "concrete-member": "Concrete frame",
  "steel-member": "Steel frame",
  "timber-member": "Timber frame",
};

const GEOMETRY_KIND: Record<string, string> = {
  "point-load": "Points",
  "point-support": "Points",
  "distributed-load": "Lines",
  releases: "Lines",
  "local-axes": "Lines",
  imperfections: "Lines",
  "line-mesh": "Lines",
  "generic-member": "Lines",
  "concrete-member": "Lines",
  "steel-member": "Lines",
  "timber-member": "Lines",
  "triangle-mesh": "Polygons",
  "generic-shell": "Polygons",
};

export const UNITS: Record<string, string> = {
  w: "kN/m",
  Fx: "kN",
  Fy: "kN",
  Fz: "kN",
  Mx: "kN·m",
  My: "kN·m",
  Mz: "kN·m",
  width: "mm",
  depth: "mm",
  cover: "mm",
  thickness: "mm",
  steelArea: "mm²",
  stirrupArea: "mm²/m",
  elasticity: "MPa",
  shearModulus: "MPa",
  area: "cm²",
  momentInertiaY: "cm⁴",
  momentInertiaZ: "cm⁴",
  torsionalConstant: "cm⁴",
  unitWeight: "kN/m³",
  theta0: "rad",
  angle: "°",
};

const LABELS: Record<string, string> = {
  momentInertiaY: "Moment of inertia Y",
  momentInertiaZ: "Moment of inertia Z",
  torsionalConstant: "Torsional constant",
  unitWeight: "Unit weight",
  theta0: "θ₀",
  bowRatioDenominator: "Bow ratio denominator",
  globalInclination: "Global inclination",
  localBow: "Local bow",
  lengthFactor: "Buckling length factor (l₀/l)",
};

const range = (prefix: string, nums: number[]) => nums.map((n) => `${prefix} ${n}`);
const IPE = [80, 100, 120, 140, 160, 180, 200, 220, 240, 270, 300, 330, 360, 400, 450, 500, 550, 600];
const HA = [100, 120, 140, 160, 180, 200, 220, 240, 260, 280, 300, 320, 340, 360, 400, 450, 500, 550, 600];

export const ENUMS: Record<string, string[]> = {
  "distributed-load.direction": ["local-y", "local-z", "global-x", "global-y", "global-z"],
  "point-support.type": ["fixed", "pinned", "x-roller", "y-roller", "z-roller"],
  "releases.type": ["both-ends", "start", "end"],
  "imperfections.direction": ["y-positive", "y-negative", "z-positive", "z-negative"],
  "concrete-member.concreteGrade": [
    "C12", "C16", "C20", "C25", "C30", "C35", "C40", "C45", "C50", "C55", "C60", "C70", "C80", "C90",
  ],
  "steel-member.steelGrade": ["S235", "S275", "S355", "S460"],
  "steel-member.profile": [...range("IPE", IPE), ...range("HEA", HA), ...range("HEB", HA)],
  "timber-member.timberClass": [
    "C14", "C16", "C18", "C20", "C22", "C24", "C27", "C30", "C35", "C40", "C45", "C50", "GL24h", "GL28h", "GL32h",
  ],
  "timber-member.serviceClass": ["1", "2", "3"],
  "timber-member.loadDurationClass": ["permanent", "long-term", "medium-term", "short-term", "instantaneous"],
};

const COMPONENT_FIELD_LABELS: [string, string][] = [
  ["gridLines", "Grid lines"],
  ["loads", "Loads"],
  ["supports", "Supports"],
  ["releases", "Releases"],
  ["localAxes", "Local axes"],
  ["imperfections", "Imperfections"],
  ["mesh", "Mesh"],
  ["design", "Sections"],
];

export type TreeNode = {
  id: string;
  label: string;
  group?: boolean;
  meta?: string | number;
  children?: TreeNode[];
};

export type SelectOption =
  | string
  | { value: string; label: string }
  | { label: string; options: (string | { value: string; label: string })[] };

export type PropertyRow = {
  label: string;
  value: unknown;
  unit?: string;
  key?: string;
  numeric?: boolean;
  editable?: boolean;
  control?: "input" | "select" | "checkbox";
  options?: SelectOption[];
  placeholder?: string;
};

export type PropertyGroup = {
  title?: string;
  collapsible?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  rows: PropertyRow[];
};

export type ParsedId =
  | { kind: "point" | "line" | "polygon"; id: number }
  | { kind: "case" | "combo"; name: string }
  | { kind: "entry"; field: string; index: number };

function templateName(id: string): string {
  return TEMPLATE_NAMES[id] || id;
}

export function humanize(v: unknown): string {
  const s = String(v);
  return /^[a-z]/.test(s) ? s.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()) : s;
}

function paramLabel(key: string): string {
  if (LABELS[key]) return LABELS[key];
  if (key.length <= 3) return key;
  const s = key.replace(/([A-Z])/g, " $1").toLowerCase().replace(/\?$/, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function entries<T>(ided: any): [number, T][] {
  if (!ided) return [];
  if (ided instanceof Map) return Array.from(ided.entries());
  const pairs =
    ided.length > 0 &&
    ided.every((e: any) => Array.isArray(e) && e.length === 2 && typeof e[0] === "number" && Array.isArray(e[1]));
  return pairs ? ided.slice() : ided.map((e: T, i: number) => [i + 1, e]);
}

function lookup<T>(ided: any, id: number): T | null {
  const found = entries<T>(ided).find((e) => String(e[0]) === String(id));
  return found ? found[1] : null;
}

const fixed = (n: number, d = 2) => Number(n).toFixed(d);

export function formatIds(ids: number[] | undefined): string {
  const s = (ids || [])
    .slice()
    .sort((a, b) => a - b)
    .filter((v, i, a) => i === 0 || a[i - 1] !== v);
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j - i >= 2 ? `${s[i]}–${s[j]}` : j > i ? `${s[i]}, ${s[j]}` : String(s[i]));
    i = j;
  }
  return out.join(", ");
}

export function buildTree(model: any = {}): TreeNode[] {
  const groups: TreeNode[] = [];
  const pts = entries(model.points);
  const lns = entries(model.lines);
  const pgs = entries(model.polygons);
  const geo: TreeNode[] = [];
  const sub = (id: string, label: string, list: [number, any][], kind: string) => {
    if (list.length) {
      geo.push({
        id,
        label,
        meta: list.length,
        children: list.map((e) => ({ id: `${kind}-${e[0]}`, label: `${humanize(kind)} ${e[0]}` })),
      });
    }
  };
  sub("points", "Points", pts, "point");
  sub("lines", "Lines", lns, "line");
  sub("polygons", "Polygons", pgs, "polygon");
  if (geo.length) groups.push({ id: "geometry", label: "Geometry", group: true, children: geo });

  const cases: string[] = model.loadCases || [];
  if (cases.length) {
    groups.push({
      id: "loadCases",
      label: "Load cases",
      group: true,
      children: cases.map((n) => ({ id: `case-${n}`, label: n })),
    });
  }
  const combos: any[] = model.loadCombinations || [];
  if (combos.length) {
    groups.push({
      id: "loadCombinations",
      label: "Load combinations",
      group: true,
      children: combos.map((c) => ({ id: `combo-${c.name}`, label: c.name })),
    });
  }

  for (const [field, label] of COMPONENT_FIELD_LABELS) {
    const list: any[] = model[field] || [];
    if (list.length) {
      groups.push({
        id: field,
        label,
        group: true,
        children: list.map((e, i) => ({
          id: `${field}-${i}`,
          label: e.name,
          meta: templateName(e.templateId),
        })),
      });
    }
  }
  return groups;
}

const ro = (label: string, value: string, unit?: string): PropertyRow => ({
  label,
  value,
  unit,
  numeric: unit != null,
});

function paramRow(entry: any, key: string, value: unknown): PropertyRow {
  const unit = UNITS[key];
  const enumKey = `${entry.templateId}.${key}`;
  if (typeof value === "boolean") return { label: paramLabel(key), value, control: "checkbox", key };
  if (ENUMS[enumKey]) {
    return {
      label: paramLabel(key),
      value: String(value),
      control: "select",
      key,
      options: ENUMS[enumKey].map((v) => ({ value: v, label: humanize(v) })),
    };
  }
  if (typeof value === "number") {
    return { label: paramLabel(key), value: String(value), unit, numeric: true, control: "input", key };
  }
  return { label: paramLabel(key), value: String(value), unit, control: "input", key };
}

function entryInspector(model: any, field: string, entry: any) {
  const groups: PropertyGroup[] = [];
  const assign: PropertyRow[] = [];
  const kind = GEOMETRY_KIND[entry.templateId];
  if (kind) {
    assign.push({
      label: kind,
      value: formatIds(entry.geometry),
      control: "input",
      key: "__geometry",
      placeholder: "None, e.g. 1, 3, 5-8",
    });
  } else if (entry.templateId === "self-weight") {
    assign.push(ro("Lines", "All lines"));
  }
  if (field === "loads") {
    assign.push({
      label: "Load case",
      value: entry.loadCase || (model.loadCases || [])[0] || "",
      control: "select",
      key: "loadCase",
      options: (model.loadCases || []).map((n: string) => ({ value: n, label: n })),
    });
  }
  if (assign.length) groups.push({ title: "Assignment", rows: assign });

  if (entry.templateId === "grid-system" && entry.params) {
    for (const axis of ["x", "y", "z"]) {
      const lines = entry.params[axis] || [];
      if (lines.length) {
        groups.push({
          title: axis.toUpperCase(),
          rows: lines.map((g: any) => ro(g.id, fixed(g.ordinate), "m")),
        });
      }
    }
  } else {
    const rows = Object.keys(entry.params || {}).map((k) => paramRow(entry, k, entry.params[k]));
    if (rows.length) groups.push({ title: "Parameters", rows });
  }
  return { title: entry.name as string, sub: templateName(entry.templateId), groups };
}

export function parseId(id: string | null | undefined): ParsedId | null {
  if (!id) return null;
  let m: RegExpExecArray | null;
  if ((m = /^(point|line|polygon)-(\d+)$/.exec(id))) return { kind: m[1] as "point" | "line" | "polygon", id: Number(m[2]) };
  if ((m = /^case-(.*)$/.exec(id))) return { kind: "case", name: m[1] };
  if ((m = /^combo-(.*)$/.exec(id))) return { kind: "combo", name: m[1] };
  if ((m = /^([A-Za-z]+)-(\d+)$/.exec(id))) return { kind: "entry", field: m[1], index: Number(m[2]) };
  return null;
}

export function inspector(model: any = {}, id: string | null) {
  const p = parseId(id);
  const empty = { title: "Nothing selected", sub: "Select an item in the model tree.", groups: [] as PropertyGroup[] };
  if (!p) return empty;
  const pos = (n: number) => lookup<number[]>(model.points, n);
  if (p.kind === "point") {
    const pt = pos(p.id);
    if (!pt) return empty;
    return {
      title: `Point ${p.id}`,
      sub: "Geometry point",
      groups: [{ title: "Geometry", rows: [ro("x", fixed(pt[0]), "m"), ro("y", fixed(pt[1]), "m"), ro("z", fixed(pt[2]), "m")] }],
    };
  }
  if (p.kind === "line") {
    const ln = lookup<number[]>(model.lines, p.id);
    if (!ln) return empty;
    const a = pos(ln[0]);
    const b = pos(ln[1]);
    const len = a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : null;
    const rows = [ro("Start point", String(ln[0])), ro("End point", String(ln[1]))];
    if (len != null) rows.push(ro("Length", fixed(len), "m"));
    return { title: `Line ${p.id}`, sub: "Geometry line", groups: [{ title: "Geometry", rows }] };
  }
  if (p.kind === "polygon") {
    const pg = lookup<number[]>(model.polygons, p.id);
    if (!pg) return empty;
    return {
      title: `Polygon ${p.id}`,
      sub: "Geometry polygon",
      groups: [{ title: "Geometry", rows: [ro("Points", pg.join(", "))] }],
    };
  }
  if (p.kind === "case") {
    const used = (model.loads || []).filter((e: any) => e.loadCase === p.name).length;
    return { title: p.name, sub: "Load case", groups: [{ title: "Usage", rows: [ro("Loads", String(used))] }] };
  }
  if (p.kind === "combo") {
    const combo = (model.loadCombinations || []).find((c: any) => c.name === p.name);
    if (!combo) return empty;
    const frows: PropertyRow[] = (model.loadCases || []).map((n: string) => ({
      label: n,
      value: fixed(combo.factors[n] || 0),
      numeric: true,
      control: "input",
      key: n,
    }));
    return { title: combo.name, sub: "Load combination", groups: [{ title: "Factors", rows: frows }] };
  }
  const list = model[p.field];
  if (!list || !list[p.index]) return empty;
  return entryInspector(model, p.field, list[p.index]);
}

export function loadSelectionOptions(model: any = {}): SelectOption[] {
  const out: SelectOption[] = [];
  if ((model.loadCases || []).length) out.push({ label: "Load cases", options: model.loadCases.slice() });
  if ((model.loadCombinations || []).length) {
    out.push({ label: "Load combinations", options: model.loadCombinations.map((c: any) => c.name) });
  }
  return out;
}
