// Reactive application state (vanjs-core) and actions shared by all UI modules.
import van, { type State } from "vanjs-core";
import { ComponentsType, templates } from "../components";
import type { AnalysisResult } from "../data-model";
import type { Solver } from "./solver/createSolver";
import { live } from "virtual:awatif-app-config";
import {
  COMPONENT_FIELDS,
  allNames,
  applyEdit,
  assignGeometry,
  assignLoad,
  assignToEntry,
  assignToField,
  duplicateEntry,
  normalize,
  parseIdList,
  removeLoads,
  renameLoadCase,
  summarize,
  unassignFromField,
  uniqueName,
} from "./model";
import { ENUMS, TEMPLATE_NAMES, humanize, parseId } from "./uiData";
import { parseModelSource } from "./loadModelFile";

export const FIELD_TYPE: Record<string, ComponentsType> = {
  gridLines: ComponentsType.GRID_LINES,
  loads: ComponentsType.LOADS,
  supports: ComponentsType.SUPPORTS,
  releases: ComponentsType.RELEASES,
  localAxes: ComponentsType.LOCAL_AXES,
  imperfections: ComponentsType.IMPERFECTIONS,
  mesh: ComponentsType.MESH,
  design: ComponentsType.DESIGN,
};

export const KIND_LABEL: Record<string, string> = { point: "Points", line: "Lines", polygon: "Polygons" };
export const KINDS = ["point", "line", "polygon"] as const;
export type GeoKind = (typeof KINDS)[number];
export type MultiSelection = { point: number[]; line: number[]; polygon: number[] };
export const EMPTY_SELECTION: MultiSelection = { point: [], line: [], polygon: [] };
export const PLANE_NORMAL: Record<"XY" | "XZ" | "YZ", "x" | "y" | "z"> = { XY: "z", XZ: "y", YZ: "x" };
export const AXIS: Record<"x" | "y" | "z", number> = { x: 0, y: 1, z: 2 };
export const POINT_LOAD_KEYS = ["Fx", "Fy", "Fz", "Mx", "My", "Mz"] as const;
export const SUPPORT_TYPES = ENUMS["point-support.type"];
export const RELEASE_TYPES = ENUMS["releases.type"];
export const UDL_DIRECTIONS = ENUMS["distributed-load.direction"];

export const LINE_RESULTS = [
  { value: "N", label: "Axial", unit: "kN", note: "Compression is positive" },
  { value: "Vy", label: "Shear Y", unit: "kN", note: "Signed with Bending Z" },
  { value: "Vz", label: "Shear Z", unit: "kN", note: "Signed with Bending Y" },
  { value: "Mx", label: "Torsion", unit: "kN·m" },
  { value: "My", label: "Bending Y", unit: "kN·m", note: "Sagging is negative; drawn on the tension side" },
  { value: "Mz", label: "Bending Z", unit: "kN·m", note: "Sagging is negative; drawn on the tension side" },
] as const;

export const num = (v: number | null | undefined, d = 2) =>
  v == null || Number.isNaN(v) ? "" : (Math.abs(v) < 1e-9 ? 0 : v).toFixed(d).replace("-", "−");

export const asNumber = (v: unknown): number | null =>
  typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))
    ? Number(v)
    : typeof v === "number"
      ? v
      : null;

export function nextGridId(id: string | undefined, taken: string[]): string {
  let next = String(id ?? "A");
  const step = (s: string) => {
    const m = /^(.*?)(\d+)$/.exec(s);
    if (m) return m[1] + (Number(m[2]) + 1);
    if (/^[A-Y]$/i.test(s)) return String.fromCharCode(s.charCodeAt(0) + 1);
    return s + "'";
  };
  do next = step(next);
  while (taken.includes(next));
  return next;
}

export function hoverText(id: string | null, summary: any): string | null {
  const p = summary && parseId(id);
  if (!p) return null;
  const rows = (pairs: [string, number, string][]) =>
    pairs.filter(([, v]) => Math.abs(v) >= 0.005).map(([k, v, unit]) => `${k}  ${num(v)} ${unit}`);
  if (p.kind === "line") {
    const r = summary.lines.find((x: any) => x.line === p.id);
    const out = r && rows(LINE_RESULTS.map((l) => [l.label, r[l.value], l.unit]));
    return out?.length ? [`Line ${p.id}`, ...out].join("\n") : null;
  }
  if (p.kind === "point") {
    const d = summary.displacements.find((x: any) => x.point === p.id);
    const r = summary.reactions.find((x: any) => x.point === p.id);
    const reaction = r
      ? rows(["Fx", "Fy", "Fz", "Mx", "My", "Mz"].map((k) => [k, r[k], k.startsWith("F") ? "kN" : "kN·m"]))
      : [];
    const out = [`Point ${p.id}`];
    if (d) out.push(...["ux", "uy", "uz"].map((k) => `${k}  ${num(d[k], 5)} m`));
    if (reaction.length) out.push("Reaction", ...reaction);
    return out.length > 1 ? out.join("\n") : null;
  }
  return null;
}

export type LayoutState = {
  collapsed: { left: boolean; right: boolean; bottom: boolean };
  sizes: { left?: number; right?: number; bottom?: number };
  panels: { view: boolean; display: boolean; assign: boolean; inspector: boolean };
  groups: Record<string, boolean>;
};

const LAYOUT_KEY = "awatif.layout";
const COMPACT_QUERY = "(max-width: 960px)";
const DEFAULT_LAYOUT: LayoutState = {
  collapsed: { left: false, right: false, bottom: false },
  sizes: {},
  panels: { view: true, display: true, assign: true, inspector: true },
  groups: {},
};

function loadLayout(): LayoutState {
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) || "{}");
    return {
      collapsed: { ...DEFAULT_LAYOUT.collapsed, ...saved.collapsed },
      sizes: { ...saved.sizes },
      panels: { ...DEFAULT_LAYOUT.panels, ...saved.panels },
      groups: { ...saved.groups },
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

export type ModeState = { mode: "view" | "edit" | "assign"; entry: string | null };
export type ViewPlane = { plane: "XY" | "XZ" | "YZ"; offset: number } | null;
export type DisplayState = {
  extrude: boolean;
  deformed: boolean;
  reactions: boolean;
  loads: boolean;
  loadLabels: boolean;
  scale: number;
  diagram: string;
  diagramScale: number;
  diagramLabels: boolean;
  utilization: boolean;
};

export type AppState = Awaited<ReturnType<typeof createAppState>>;

// Infer work plane from geometry: 3D models (varying Y) use XY, 2D frames use XZ.
const inferWorkPlane = (points: [number, number[]][]): "XY" | "XZ" =>
  points.some(([, p]) => Math.abs(p[1] ?? 0) > 1e-6) ? "XY" : "XZ";

// Analysis and design run in the solver's worker, so the app stays responsive while a model solves
export async function createAppState(config: any, initialModelName: string, solver: Solver, initialModelSource = "") {
  const initialModel = normalize(config);
  let workPlane: "XY" | "XZ" | "YZ" = inferWorkPlane(initialModel.points);
  let workPlaneOffset = 0;
  let autosave = live;

  const templatesOf = (field: string) => templates.get(FIELD_TYPE[field]) ?? new Map();
  const templateById = new Map<string, any>();
  COMPONENT_FIELDS.forEach((f) => templatesOf(f).forEach((t: any, id: string) => templateById.set(id, t)));
  const templateLabel = (id: string) => TEMPLATE_NAMES[id] ?? templateById.get(id)?.name ?? id;

  // Grid systems and whole-model loads (self-weight) have no geometry to assign
  function kindOf(entry: { templateId: string }): GeoKind | null {
    if (entry.templateId === "grid-system") return null;
    const kind = templateById.get(entry.templateId)?.geometryKind ?? "line";
    return kind === "model" ? null : (kind as GeoKind);
  }

  function primitiveDefaults(templateId: string): Record<string, any> {
    const out: Record<string, any> = {};
    Object.entries(templateById.get(templateId)?.defaultParams ?? {}).forEach(([k, v]) => {
      if (["number", "string", "boolean"].includes(typeof v)) out[k] = v;
    });
    return out;
  }

  const paramsOf = (e: any) => ({ ...primitiveDefaults(e.templateId), ...e.params });

  function withDefaults(m: any) {
    const out = { ...m };
    COMPONENT_FIELDS.forEach((f) => {
      out[f] = m[f].map((e: any) => (e.templateId === "grid-system" ? e : { ...e, params: paramsOf(e) }));
    });
    return out;
  }

  // Open on the first combination, which is what members are checked against
  const initialLoad = initialModel.loadCombinations[0]?.name;
  const initialResults = (await solver.solve(initialModel, initialLoad))!;
  // With code checks, open on utilization colours with the loads hidden
  const hasChecks = [...(initialResults.designs?.values() ?? [])].some((d: any) => typeof d?.utilization === "number");

  // Reactive states
  const modelName: State<string> = van.state(initialModelName);
  const modelSource: State<string> = van.state(initialModelSource);
  const model: State<any> = van.state(initialModel);
  const results: State<AnalysisResult> = van.state(initialResults);
  const engineError: State<string | null> = van.state(null);
  const loadError: State<string | null> = van.state(null);
  const codeError: State<string | null> = van.state(null);
  const codeDiverged: State<boolean> = van.state(false);
  const analyzing: State<boolean> = van.state(false);
  const selId: State<string | null> = van.state(null);
  const selection: State<MultiSelection> = van.state(EMPTY_SELECTION);
  const filter: State<Record<GeoKind, boolean>> = van.state({ point: true, line: true, polygon: true });
  const hoverId: State<string | null> = van.state(null);
  const mode: State<ModeState> = van.state({ mode: "view", entry: null });
  const activeLoad: State<string | null> = van.state(initialResults.activeLoad);
  const tab: State<string> = van.state(initialResults.designs?.size ? "design" : "reactions");
  const display: State<DisplayState> = van.state({
    extrude: true,
    deformed: false,
    utilization: hasChecks,
    reactions: true,
    loads: !hasChecks,
    loadLabels: true,
    scale: 1,
    diagram: "",
    diagramScale: 1,
    diagramLabels: true,
  });
  const view: State<ViewPlane> = van.state(null);
  const diagram: State<{ key: string; min: number; max: number; scale?: number } | null> = van.state(null);
  const layout: State<LayoutState> = van.state(loadLayout());
  const compactMedia = typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(COMPACT_QUERY) : null;
  const compact: State<boolean> = van.state(compactMedia ? compactMedia.matches : false);
  const compactPanel: State<"left" | "right" | "bottom" | null> = van.state(null);
  const onCompactChange = (e: MediaQueryListEvent) => {
    compact.val = e.matches;
    if (e.matches) compactPanel.val = null;
  };
  compactMedia?.addEventListener("change", onCompactChange);
  const version: State<number> = van.state(0);
  const inspectorRev: State<number> = van.state(0);
  const historyLen: State<number> = van.state(0);

  // The load form of the multi-selection
  const loadForm: State<Record<string, string>> = van.state({
    type: "point-load",
    loadCase: "",
    Fx: "0",
    Fy: "0",
    Fz: "-10",
    Mx: "0",
    My: "0",
    Mz: "0",
    w: "-10",
    direction: "global-z",
  });

  const summary = van.derive(() => summarize(results.val, model.val));

  // History & undo coalescing
  const history: any[] = [];
  let coalesce: { key: string; t: number } | null = null;
  let viewerRef: any = null;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  // Autosave to model.live.json through serve.ts; disabled in standalone pages or after opening another file
  function save(m: any) {
    if (!autosave) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      fetch("/__awatif/live", { method: "POST", body: JSON.stringify(m) }).catch(() => {});
    }, 500);
  }

  function setViewer(v: any) {
    viewerRef = v;
  }

  function getViewerInstance() {
    return viewerRef;
  }

  function commit(next: any, key?: string) {
    const now = Date.now();
    const merge = !!(key && coalesce && coalesce.key === key && now - coalesce.t < 1500);
    if (!merge) history.push(model.val);
    if (history.length > 200) history.shift();
    historyLen.val = history.length;
    coalesce = key ? { key, t: now } : null;
    codeDiverged.val = true;
    model.val = next;
    if (!key) version.val++;
  }

  function undo() {
    const prev = history.pop();
    if (!prev) return;
    historyLen.val = history.length;
    coalesce = null;
    codeDiverged.val = true;
    model.val = prev;
    version.val++;
  }

  function select(id: string | null, opts?: { renaming?: boolean }) {
    const changed = id !== selId.val;
    selId.val = id;
    if (changed && !opts?.renaming) inspectorRev.val++;
    const p = id ? parseId(id) : null;
    if (!opts?.renaming) {
      selection.val =
        p && (KINDS as readonly string[]).includes(p.kind)
          ? { ...EMPTY_SELECTION, [p.kind]: [(p as any).id] }
          : EMPTY_SELECTION;
    }
    if (mode.val.mode === "assign" && id !== mode.val.entry) mode.val = { mode: "view", entry: null };
  }

  function changeSelection(next: Partial<MultiSelection>) {
    const sel: MultiSelection = { ...EMPTY_SELECTION, ...next };
    selection.val = sel;
    const all = KINDS.flatMap((k) => sel[k].map((id) => `${k}-${id}`));
    const nextSelId = all.length === 1 ? all[0] : null;
    if (nextSelId !== selId.val) {
      selId.val = nextSelId;
      inspectorRev.val++;
    }
  }

  // Persist layout to localStorage
  van.derive(() => {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout.val));
    } catch {}
  });

  // Solve in the worker. The last results stay on screen until the newest request's results
  // arrive; results of requests replaced in the meantime are dropped.
  let latestRun = 0;
  let runningTimer: ReturnType<typeof setTimeout> | undefined;
  const emptyResults = (load: string | null): AnalysisResult => ({
    status: { success: false },
    analysis: "linear",
    activeLoad: load,
    nodes: [],
    elements: [],
    geometryMapping: { pointToNodes: new Map(), lineToElements: new Map() },
    displacements: [],
    reactions: [],
    internalForces: new Map(),
    designs: new Map(),
  });
  async function runAnalysis(m: any, load: string | null | undefined, clearOnError = false): Promise<AnalysisResult | null> {
    const run = ++latestRun;
    // Show "Running" only for solves that take a while, so it does not flash on every edit
    clearTimeout(runningTimer);
    runningTimer = setTimeout(() => (analyzing.val = true), 150);
    try {
      const res = await solver.solve(m, load);
      if (run !== latestRun || !res) return null;
      results.val = res;
      engineError.val = null;
      return res;
    } catch (e) {
      if (run === latestRun) {
        engineError.val = e instanceof Error ? e.message : String(e);
        if (clearOnError) results.val = emptyResults(load ?? null);
      }
      return null;
    } finally {
      if (run === latestRun) {
        clearTimeout(runningTimer);
        analyzing.val = false;
      }
    }
  }

  // Replace the running model in place (from Open, drag-and-drop, or live code edits)
  async function loadModel(
    nextConfig: any,
    name: string,
    opts: { source?: string; fit?: boolean; keepDisplay?: boolean } = {},
  ) {
    const { source, fit = true, keepDisplay = false } = opts;
    const nextModel = normalize(nextConfig);
    const prevLoad = activeLoad.rawVal;
    const prevLoadValid =
      keepDisplay &&
      prevLoad !== null &&
      (nextModel.loadCases.includes(prevLoad) || nextModel.loadCombinations.some((c: any) => c.name === prevLoad));
    const nextLoad = prevLoadValid ? prevLoad : nextModel.loadCombinations[0]?.name;

    autosave = false;
    clearTimeout(saveTimer);
    history.length = 0;
    historyLen.val = 0;
    coalesce = null;
    loadError.val = null;
    codeError.val = null;
    codeDiverged.val = false;
    engineError.val = null;
    if (source !== undefined) modelSource.val = source;

    if (!keepDisplay) {
      selId.val = null;
      selection.val = EMPTY_SELECTION;
      hoverId.val = null;
      mode.val = { mode: "view", entry: null };
      view.val = null;
    }

    workPlane = inferWorkPlane(nextModel.points);
    workPlaneOffset = 0;
    viewerRef?.setWorkPlane(workPlane, workPlaneOffset);

    modelName.val = name;
    activeLoad.val = nextLoad ?? null;
    skipSolveFor = nextModel;
    model.val = nextModel;
    version.val++;
    inspectorRev.val++;

    viewerRef?.setModel(nextModel);
    if (fit) viewerRef?.fit();

    const res = await runAnalysis(nextModel, nextLoad, true);
    if (!res) return;
    activeLoad.val = res.activeLoad;
    if (!keepDisplay) {
      const checks = [...(res.designs?.values() ?? [])].some((d: any) => typeof d?.utilization === "number");
      tab.val = res.designs?.size ? "design" : "reactions";
      display.val = {
        ...display.val,
        extrude: true,
        deformed: false,
        utilization: checks,
        loads: !checks,
        diagram: "",
      };
    }
  }

  let codeRun = 0;
  async function applyCode(source: string) {
    const run = ++codeRun;
    modelSource.val = source;
    try {
      const { config: nextConfig, name } = await parseModelSource(source, `${modelName.rawVal || "model"}.ts`);
      if (run !== codeRun) return;
      codeError.val = null;
      await loadModel(nextConfig, name, { source, fit: false, keepDisplay: true });
    } catch (e) {
      if (run === codeRun) codeError.val = e instanceof Error ? e.message : String(e);
    }
  }

  // Sync model edits -> engine + autosave + prune stale selection ids.
  // Selection and load are read with rawVal: changing them alone must not re-solve.
  let skipSolveFor: any = initialModel;
  van.derive(() => {
    const m = model.val;
    viewerRef?.setModel(m);
    save(m);

    // Drop selected ids that no longer exist
    const exists = {
      point: new Set(m.points.map(([id]: [number, any]) => id)),
      line: new Set(m.lines.map(([id]: [number, any]) => id)),
      polygon: new Set(m.polygons.map(([id]: [number, any]) => id)),
    };
    const curSel = selection.rawVal;
    if (KINDS.some((k) => curSel[k].some((id) => !exists[k].has(id)))) {
      selection.val = {
        point: curSel.point.filter((id) => exists.point.has(id)),
        line: curSel.line.filter((id) => exists.line.has(id)),
        polygon: curSel.polygon.filter((id) => exists.polygon.has(id)),
      };
    }

    if (m === skipSolveFor) {
      skipSolveFor = null;
      return;
    }

    let want = activeLoad.rawVal;
    if (want && !m.loadCases.includes(want) && !m.loadCombinations.some((c: any) => c.name === want)) {
      want = null;
      activeLoad.val = null;
    }
    runAnalysis(m, want);
  });

  // Layout helpers
  const setCollapsed = (region: "left" | "right" | "bottom", value: boolean) => {
    if (compact.val) {
      if (value) {
        if (compactPanel.val === region) compactPanel.val = null;
      } else {
        compactPanel.val = region;
      }
      return;
    }
    layout.val = { ...layout.val, collapsed: { ...layout.val.collapsed, [region]: value } };
  };
  const toggleCompactPanel = (region: "left" | "right" | "bottom") => {
    compactPanel.val = compactPanel.val === region ? null : region;
  };
  const setSize = (region: "left" | "right" | "bottom", px: number) => {
    layout.val = { ...layout.val, sizes: { ...layout.val.sizes, [region]: px } };
  };
  const setPanel = (name: "view" | "display" | "assign" | "inspector", value: boolean) => {
    layout.val = { ...layout.val, panels: { ...layout.val.panels, [name]: value } };
  };
  const setGroup = (name: string, value: boolean) => {
    layout.val = { ...layout.val, groups: { ...layout.val.groups, [name]: value } };
  };
  const groupOpen = (name: string, fallback = true) => layout.val.groups[name] ?? fallback;
  const isMaximised = () => {
    if (compact.val) return compactPanel.val === null;
    const c = layout.val.collapsed;
    return c.left && c.right && c.bottom;
  };
  const toggleMaximise = () => {
    if (compact.val) {
      compactPanel.val = null;
      return;
    }
    const v = !isMaximised();
    layout.val = { ...layout.val, collapsed: { left: v, right: v, bottom: v } };
  };

  function chooseLoad(value: string) {
    const name = value || null;
    activeLoad.val = name;
    runAnalysis(model.val, name);
  }

  // Plane views
  function planeLocations(plane: "XY" | "XZ" | "YZ") {
    const axis = PLANE_NORMAL[plane];
    const out = new Map<number, string | null>();
    model.val.gridLines.forEach((e: any) =>
      (e.params?.[axis] || []).forEach(
        (g: any) => typeof g.ordinate === "number" && !out.has(g.ordinate) && out.set(g.ordinate, g.id),
      ),
    );
    model.val.points.forEach(([, p]: [number, number[]]) => {
      const v = Math.round((p[AXIS[axis]] ?? 0) * 1e6) / 1e6;
      if (!out.has(v)) out.set(v, null);
    });
    return [...out.entries()].sort((a, b) => a[0] - b[0]).map(([value, id]) => ({ value, id }));
  }

  function choosePlane(plane: "XY" | "XZ" | "YZ" | null) {
    if (!plane) {
      view.val = null;
      return;
    }
    if (view.val?.plane === plane) return;
    const axis = AXIS[PLANE_NORMAL[plane]];
    const pts = new Map<number, number[]>(model.val.points);
    const locs = planeLocations(plane);
    let best = plane === workPlane ? workPlaneOffset : locs[0]?.value ?? 0;
    let bestCount = -1;
    locs.forEach(({ value }) => {
      const count = model.val.lines.filter(([, [a, b]]: [number, [number, number]]) =>
        [a, b].every((id) => Math.abs((pts.get(id)?.[axis] ?? NaN) - value) < 1e-6),
      ).length;
      if (count > bestCount) [best, bestCount] = [value, count];
    });
    view.val = { plane, offset: best };
  }

  function stepPlane(dir: number) {
    const v = view.val;
    if (!v) return;
    const locs = planeLocations(v.plane).map((l) => l.value);
    const next =
      dir > 0 ? locs.find((x) => x > v.offset + 1e-9) : [...locs].reverse().find((x) => x < v.offset - 1e-9);
    if (next !== undefined) view.val = { ...v, offset: next };
  }

  // Create & delete
  function addItem(value: string) {
    if (!value) return;
    const m = model.val;
    if (value === "case") {
      const name = uniqueName(allNames(m), "Case");
      commit({ ...m, loadCases: [...m.loadCases, name] });
      select("case-" + name);
      return;
    }
    if (value === "combo") {
      const name = uniqueName(allNames(m), "Combination");
      const factors = Object.fromEntries(m.loadCases.map((n: string) => [n, 1]));
      commit({ ...m, loadCombinations: [...m.loadCombinations, { name, factors }] });
      select("combo-" + name);
      return;
    }
    const [field, templateId] = value.split("|");
    const entry: any = {
      name: uniqueName(allNames(m), templateLabel(templateId)),
      templateId,
      geometry: [],
      params: templateId === "grid-system" ? { x: [], y: [], z: [] } : primitiveDefaults(templateId),
    };
    if (field === "loads") {
      const lc = m.loadCases.includes(activeLoad.val) ? activeLoad.val : m.loadCases[0];
      if (lc) entry.loadCase = lc;
    }
    const kind = kindOf(entry);
    if (kind && selection.val[kind].length) entry.geometry = [...selection.val[kind]];
    const next = { ...m, [field]: [...m[field], entry] };
    commit(next);
    const id = `${field}-${next[field].length - 1}`;
    select(id);
    if (kind && !entry.geometry.length) mode.val = { mode: "assign", entry: id };
  }

  function deleteSelected() {
    const p = parseId(selId.val);
    if (!p) return;
    const m = model.val;
    if (p.kind === "entry") commit({ ...m, [p.field]: m[p.field].filter((_: any, i: number) => i !== p.index) });
    else if (p.kind === "combo")
      commit({ ...m, loadCombinations: m.loadCombinations.filter((c: any) => c.name !== p.name) });
    else if (p.kind === "case")
      commit({
        ...m,
        loadCases: m.loadCases.filter((n: string) => n !== p.name),
        loadCombinations: m.loadCombinations.map((c: any) => {
          const factors = { ...c.factors };
          delete factors[p.name];
          return { ...c, factors };
        }),
      });
    else if (p.kind === "point") commit(applyEdit(m, { type: "delete-point", id: p.id }, kindOf).model);
    else if (p.kind === "line") commit(applyEdit(m, { type: "delete-line", id: p.id }, kindOf).model);
    else if (p.kind === "polygon") commit({ ...m, polygons: m.polygons.filter(([id]: [number, any]) => id !== p.id) });
    select(null);
    mode.val = { mode: "view", entry: null };
  }

  function deleteSelection() {
    let next = model.val;
    selection.val.polygon.forEach((id) => (next = { ...next, polygons: next.polygons.filter(([g]: [number, any]) => g !== id) }));
    selection.val.line.forEach((id) => (next = applyEdit(next, { type: "delete-line", id }, kindOf).model));
    selection.val.point.forEach((id) => (next = applyEdit(next, { type: "delete-point", id }, kindOf).model));
    commit(next);
    select(null);
  }

  function applyTypedTo(field: string, templateId: string, kind: GeoKind, ids: number[], type: string) {
    if (!type) return commit(unassignFromField(model.val, field, ids, kind, kindOf, (e: any) => e.templateId === templateId));
    const name = humanize(type) + (field === "supports" ? " support" : " release");
    commit(assignToField(model.val, field, { templateId, params: { type }, ids, kind, exclusive: true, name, paramsOf }, kindOf).model);
  }

  function applyTyped(field: string, templateId: string, kind: GeoKind, type: string) {
    if (selection.val[kind].length) applyTypedTo(field, templateId, kind, selection.val[kind], type);
  }

  // Inspector edits
  function onInspectorChange(key: string, value: any) {
    const id = selId.val;
    const p = parseId(id);
    if (!p) return;
    const m = model.val;
    const coalesceKey = `${id}|${key}`;

    if (key.startsWith("__load:")) {
      const [, i, param] = key.split(":");
      const v = asNumber(value);
      if (v === null) return;
      commit(
        { ...m, loads: m.loads.map((e: any, j: number) => (j === Number(i) ? { ...e, params: { ...e.params, [param]: v } } : e)) },
        coalesceKey,
      );
      return;
    }

    if (p.kind === "point") {
      if (key === "__support") return applyTypedTo("supports", "point-support", "point", [p.id], value);
      const axis = ({ __x: 0, __y: 1, __z: 2 } as Record<string, number>)[key];
      const v = asNumber(value);
      if (axis === undefined || v === null) return;
      commit(
        { ...m, points: m.points.map(([pid, pt]: [number, number[]]) => [pid, pid === p.id ? pt.map((c, i) => (i === axis ? v : c)) : pt]) },
        coalesceKey,
      );
      return;
    }

    if (p.kind === "line") {
      if (key === "__start" || key === "__end") {
        const pid = Number(value);
        const line = m.lines.find(([lid]: [number, number[]]) => lid === p.id)?.[1];
        if (!line) return;
        const next = key === "__start" ? [pid, line[1]] : [line[0], pid];
        if (next[0] === next[1]) return;
        commit({ ...m, lines: m.lines.map(([lid, l]: [number, number[]]) => [lid, lid === p.id ? next : l]) });
      } else if (key === "__design") {
        if (value === "") return commit(unassignFromField(m, "design", [p.id], "line", kindOf));
        commit(assignToEntry(m, "design", Number(value), [p.id], "line", kindOf, true).model);
      } else if (key === "__release") {
        applyTypedTo("releases", "releases", "line", [p.id], value);
      } else if (key === "__mesh") {
        const n = asNumber(value);
        if (n === null || n < 1) return;
        commit(
          assignToField(m, "mesh", { templateId: "line-mesh", params: { divisions: Math.round(n) }, ids: [p.id], kind: "line", exclusive: true, name: "Line mesh", paramsOf }, kindOf).model,
          coalesceKey,
        );
      }
      return;
    }

    if (p.kind === "polygon") {
      if (key === "__polygon") {
        const valid = new Set(m.points.map(([pid]: [number, any]) => pid));
        const ring = String(value).split(/[\s,;]+/).filter(Boolean).map(Number);
        if (ring.length < 3 || ring.some((pid) => !valid.has(pid)) || new Set(ring).size !== ring.length) return;
        commit({ ...m, polygons: m.polygons.map(([pid, r]: [number, number[]]) => [pid, pid === p.id ? ring : r]) }, coalesceKey);
      } else if (key === "__design") {
        if (value === "") return commit(unassignFromField(m, "design", [p.id], "polygon", kindOf));
        commit(assignToEntry(m, "design", Number(value), [p.id], "polygon", kindOf, true).model);
      }
      return;
    }

    if (key === "__name") {
      const name = String(value).trim();
      if (!name) return;
      if (p.kind === "case") {
        if (allNames(m).includes(name)) return;
        commit(renameLoadCase(m, p.name, name), coalesceKey + name);
        if (activeLoad.val === p.name) activeLoad.val = name;
        select("case-" + name, { renaming: true });
      } else if (p.kind === "combo") {
        if (allNames(m).includes(name)) return;
        commit(
          { ...m, loadCombinations: m.loadCombinations.map((c: any) => (c.name === p.name ? { ...c, name } : c)) },
          coalesceKey + name,
        );
        if (activeLoad.val === p.name) activeLoad.val = name;
        select("combo-" + name, { renaming: true });
      } else if (p.kind === "entry") {
        commit({ ...m, [p.field]: m[p.field].map((e: any, i: number) => (i === p.index ? { ...e, name } : e)) }, coalesceKey);
      }
      return;
    }

    if (p.kind === "combo") {
      const v = asNumber(value);
      if (v === null) return;
      commit(
        {
          ...m,
          loadCombinations: m.loadCombinations.map((c: any) =>
            c.name === p.name ? { ...c, factors: { ...c.factors, [key]: v } } : c,
          ),
        },
        coalesceKey,
      );
      return;
    }

    if (p.kind !== "entry") return;
    const entry = m[p.field][p.index];
    if (!entry) return;
    let next: any;
    if (key === "loadCase") next = { ...entry, loadCase: value };
    else if (key === "__geometry") {
      const kind = kindOf(entry)!;
      const valid = m[kind + "s"].map(([gid]: [number, any]) => gid);
      next = { ...entry, geometry: parseIdList(value, valid).ids };
    } else if (key === "__template") {
      if (value === entry.templateId) return;
      const sameKind = kindOf({ templateId: value }) === kindOf(entry);
      commit({
        ...m,
        [p.field]: m[p.field].map((e: any, i: number) =>
          i === p.index ? { ...e, templateId: value, params: primitiveDefaults(value), geometry: sameKind ? e.geometry : [] } : e,
        ),
      });
      return;
    } else {
      const current = { ...primitiveDefaults(entry.templateId), ...entry.params }[key];
      let v = value;
      if (typeof current === "number") {
        v = asNumber(value);
        if (v === null) return;
      }
      next = { ...entry, params: { ...entry.params, [key]: v } };
    }
    commit({ ...m, [p.field]: m[p.field].map((e: any, i: number) => (i === p.index ? next : e)) }, coalesceKey);
  }

  return {
    modelName,
    workPlane,
    workPlaneOffset,
    templatesOf,
    templateById,
    templateLabel,
    kindOf,
    primitiveDefaults,
    paramsOf,
    withDefaults,
    // states
    modelSource,
    model,
    results,
    summary,
    engineError,
    loadError,
    codeError,
    codeDiverged,
    analyzing,
    selId,
    selection,
    filter,
    hoverId,
    mode,
    activeLoad,
    tab,
    display,
    view,
    diagram,
    layout,
    compact,
    compactPanel,
    version,
    inspectorRev,
    historyLen,
    loadForm,
    // viewer hook
    setViewer,
    getViewerInstance,
    // actions
    loadModel,
    applyCode,
    commit,
    undo,
    select,
    changeSelection,
    setCollapsed,
    toggleCompactPanel,
    setSize,
    setPanel,
    setGroup,
    groupOpen,
    isMaximised,
    toggleMaximise,
    chooseLoad,
    planeLocations,
    choosePlane,
    stepPlane,
    addItem,
    deleteSelected,
    deleteSelection,
    applyTypedTo,
    applyTyped,
    onInspectorChange,
    duplicateSelectedEntry: (field: string, index: number) => {
      const r = duplicateEntry(model.val, field, index);
      commit(r.model);
      select(`${field}-${r.index}`);
    },
    assignGeometryToEntry: (field: string, index: number, ids: number[], add: boolean) => {
      commit(assignGeometry(model.val, field, index, ids, add));
    },
    applyViewerEdit: (op: any) => {
      const { model: next, created } = applyEdit(model.val, op, kindOf);
      commit(next);
      if (created) select(created);
      else if (op.type === "move-point") select(`point-${op.id}`);
    },
    assignLoadToSelection: (how: "add" | "replace" | "remove", loadType: string, loadKind: GeoKind, lc: string, params: any) => {
      const ids = selection.val[loadKind];
      if (!ids.length) return;
      let next = model.val;
      let caseName = lc;
      if (!caseName) {
        caseName = uniqueName(allNames(next), "Case");
        next = { ...next, loadCases: [...next.loadCases, caseName] };
      }
      if (how === "remove") {
        commit(removeLoads(next, { templateId: loadType, loadCase: caseName, ids }, kindOf));
        return;
      }
      if (!params) return;
      const r = assignLoad(
        next,
        {
          templateId: loadType,
          loadCase: caseName,
          params,
          ids,
          replace: how === "replace",
          name: `${loadType === "point-load" ? "Point load" : "Distributed load"} ${caseName}`,
          paramsOf,
        },
        kindOf,
      );
      commit(r.model);
    },
    assignSectionToSelection: (sectionKind: GeoKind, sectionValue: string) => {
      const ids = selection.val[sectionKind];
      if (!ids.length || !sectionValue) return;
      let next = model.val;
      let index: number;
      if (sectionValue.startsWith("new|")) {
        const templateId = sectionValue.slice(4);
        next = {
          ...next,
          design: [
            ...next.design,
            {
              name: uniqueName(allNames(next), templateLabel(templateId)),
              templateId,
              geometry: [],
              params: primitiveDefaults(templateId),
            },
          ],
        };
        index = next.design.length - 1;
      } else {
        index = Number(sectionValue);
      }
      commit(assignToEntry(next, "design", index, ids, sectionKind, kindOf, true).model);
    },
    assignOtherToSelection: (field: string, templateId: string, kind: GeoKind, params: Record<string, any>, remove: boolean) => {
      const ids = selection.val[kind];
      if (!ids.length) return;
      if (remove) {
        commit(unassignFromField(model.val, field, ids, kind, kindOf, (e: any) => e.templateId === templateId));
        return;
      }
      commit(
        assignToField(
          model.val,
          field,
          { templateId, params, ids, kind, exclusive: true, name: templateLabel(templateId), paramsOf },
          kindOf,
        ).model,
      );
    },
    dispose: () => {
      clearTimeout(saveTimer);
      compactMedia?.removeEventListener("change", onCompactChange);
    },
  };
}
