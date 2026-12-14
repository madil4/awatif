// Shared viewer utilities, constants, coordinate transforms, and drawing context types.
import * as THREE from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";

export const POINT_TEMPLATES = new Set(["point-load", "point-support"]);
export const POLYGON_TEMPLATES = new Set(["triangle-mesh", "generic-shell"]);
export const COMPONENT_FIELDS = [
  "gridLines",
  "loads",
  "supports",
  "releases",
  "localAxes",
  "imperfections",
  "mesh",
  "design",
];
export const KINDS = ["point", "line", "polygon"] as const;
export type ViewerKind = (typeof KINDS)[number];
export type PlaneName = "XY" | "XZ" | "YZ";
export const PICK_PX = 8;
export const DRAG_PX = 4;
export const GHOST = 0.15;
export const PLANE_NORMAL_AXIS: Record<PlaneName, "x" | "y" | "z"> = { XY: "z", XZ: "y", YZ: "x" };
export const PLANE_AXES: Record<PlaneName, ["x" | "y" | "z", "x" | "y" | "z"]> = {
  XY: ["x", "y"],
  XZ: ["x", "z"],
  YZ: ["y", "z"],
};

export type SelectionSets = { point: Set<number>; line: Set<number>; polygon: Set<number> };
export type LoadArrowHit = { id: string; tail: THREE.Vector3; tip: THREE.Vector3 };
export type DrawSnapshot = {
  points: Map<number, THREE.Vector3>;
  lines: Map<number, [THREE.Vector3, THREE.Vector3]>;
  polygons: Map<number, THREE.Vector3[]>;
  box: THREE.Box3;
  extent: number;
  // Size of supports, point dots and arrows (m)
  s: number;
  ghost: SelectionSets;
  loadArrows: LoadArrowHit[];
};

export type ViewerState = {
  model: any;
  loadSelection: string | null;
  selected: string | null;
  hovered: string | null;
  multi: SelectionSets;
  filter: Record<ViewerKind, boolean>;
  mode: "view" | "assign" | "edit";
  assignKind: ViewerKind;
  view: { plane: PlaneName; offset: number } | null;
  lineStart: number | null;
  dragPoint: { id: number; pos: THREE.Vector3 } | null;
  display: { loads: boolean; loadLabels: boolean; supports: boolean; gridLines: boolean; mesh: boolean; extrude: boolean };
  workPlane: PlaneName;
  workPlaneOffset: number;
  snap: number;
  // Utilization status per line ("ok" | "warn" | "fail"); lines are coloured by it when set
  lineStatus: Map<number, string> | null;
};

// Token for a line coloured by its utilization status
export const STATUS_TOKEN: Record<string, string> = { ok: "elem-pass", warn: "elem-near", fail: "elem-fail" };

export type ResultOptions = {
  deformed: boolean;
  reactions: boolean;
  scale: number;
  diagram: string | null;
  diagramScale: number;
  diagramLabels: boolean;
};

export type DiagramRange = { key: string; min: number; max: number; scale: number };

export type LayerContext = {
  root: THREE.Group;
  state: ViewerState;
  draw: DrawSnapshot;
  s: number;
  sel: SelectionSets;
  deformedShown: boolean;
  color: (name: string) => THREE.Color;
  lineMat: (color: THREE.Color, width: number, dashed?: boolean) => LineMaterial;
  kindOf: (entry: any) => ViewerKind | null;
  loadVisible: (entry: any) => boolean;
};

// How highlights are drawn: the highlighted geometry and whether the deformed shape is on
export type Look = { sel: SelectionSets; deformedShown: boolean };

// A layer's restyle: recolour its objects after a highlight (selection, hover, line start) or a
// line status changed, without rebuilding them. `ids` names what changed ("line-3", "point-7",
// "loads-0"); null restyles every object. Hover and line start are read from the viewer state.
export type Restyle = (ids: Set<string> | null, look: Look) => void;

// Run `fn` on the objects of one kind whose id is in `ids`, or on all of them when `ids` is null
export function eachChanged<T>(
  ids: Set<string> | null,
  kind: string,
  objects: Map<number, T>,
  fn: (object: T, id: number) => void,
): void {
  if (!ids) return objects.forEach(fn);
  const prefix = kind + "-";
  ids.forEach((key) => {
    if (!key.startsWith(prefix)) return;
    const id = Number(key.slice(prefix.length));
    const object = objects.get(id);
    if (object !== undefined) fn(object, id);
  });
}

export function shallowEqual(a: Record<string, any> | null, b: Record<string, any> | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
}

export function entries<T = any>(ided: any): [number, T][] {
  if (!ided) return [];
  if (ided instanceof Map) return [...ided.entries()];
  const pairs =
    ided.length > 0 &&
    ided.every((e: any) => Array.isArray(e) && e.length === 2 && typeof e[0] === "number" && Array.isArray(e[1]));
  return pairs ? ided.slice() : ided.map((e: T, i: number) => [i + 1, e]);
}

export function defaultGeometryKind(entry: { templateId?: string }): ViewerKind | null {
  if (entry.templateId === "grid-system") return null;
  if (entry.templateId && POINT_TEMPLATES.has(entry.templateId)) return "point";
  if (entry.templateId && POLYGON_TEMPLATES.has(entry.templateId)) return "polygon";
  return "line";
}

export function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue("--" + name).trim() || "#808080";
}

export function localAxes(a: THREE.Vector3, b: THREE.Vector3) {
  const x = new THREE.Vector3().subVectors(b, a).normalize();
  const ref = Math.abs(x.z) > 0.999 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  const z = ref.clone().sub(x.clone().multiplyScalar(ref.dot(x))).normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  return { x, y, z };
}

export function solverAxes(a: THREE.Vector3, b: THREE.Vector3) {
  const x = new THREE.Vector3().subVectors(b, a);
  if (x.length() < 1e-9) return null;
  x.normalize();
  const D = Math.hypot(x.x, x.y);
  if (D < 1e-9) {
    return { x, y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(-Math.sign(x.z), 0, 0) };
  }
  return {
    x,
    y: new THREE.Vector3(-x.y / D, x.x / D, 0),
    z: new THREE.Vector3((-x.x * x.z) / D, (-x.y * x.z) / D, D),
  };
}

export const clean = (n: number) => (Math.abs(n) < 1e-9 ? 0 : Math.round(n * 1e6) / 1e6);
export const fmt = (v: number, d = 1) => (Math.abs(v) < 1e-9 ? 0 : v).toFixed(d).replace("-", "−");
export const emptySel = (): SelectionSets => ({ point: new Set(), line: new Set(), polygon: new Set() });

export function planeTol(extent: number): number {
  return 1e-3 * Math.max(1, extent || 1);
}

export function isOnPlane(
  v: { x: number; y: number; z: number },
  view: { plane: PlaneName; offset: number } | null,
  extent: number,
): boolean {
  if (!view) return true;
  const a = PLANE_NORMAL_AXIS[view.plane];
  return Math.abs(v[a] - view.offset) <= planeTol(extent);
}

export function fadeMaterial<M extends THREE.Material>(m: M): M {
  m.transparent = true;
  m.opacity = (m.opacity ?? 1) * GHOST;
  m.depthWrite = false;
  return m;
}

export function fade<T extends THREE.Object3D>(obj: T): T {
  obj.traverse((o: any) => {
    if (!o.material) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(fadeMaterial);
  });
  if ((obj as any).isCSS2DObject) (obj as unknown as CSS2DObject).element.style.opacity = String(GHOST);
  return obj;
}

export function maybeFade<T extends THREE.Object3D>(obj: T, faded: boolean): T {
  return faded ? fade(obj) : obj;
}

export function label(text: string, at: THREE.Vector3, border: string): CSS2DObject {
  const div = document.createElement("div");
  div.className = "data";
  div.textContent = text;
  Object.assign(div.style, {
    color: "var(--ink)",
    background: "var(--surface-raised)",
    border: "1px solid " + border,
    borderRadius: "var(--radius-pill)",
    padding: "0 var(--space-2)",
    whiteSpace: "nowrap",
  });
  const o = new CSS2DObject(div);
  o.position.copy(at);
  return o;
}

export function clearGroup(g: THREE.Group, lineMaterials: Set<LineMaterial>): void {
  const seen = new Set<any>();
  g.traverse((o: any) => {
    if (o.geometry && !seen.has(o.geometry)) {
      seen.add(o.geometry);
      o.geometry.dispose();
    }
    if (o.material) {
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => {
        if (seen.has(m)) return;
        seen.add(m);
        lineMaterials.delete(m);
        m.dispose();
      });
    }
    if (o.isCSS2DObject) o.element.remove();
  });
  g.clear();
}

// 2D screen-space math for picking and box selection
export type Pt2 = { x: number; y: number };
export type Rect2 = { x0: number; y0: number; x1: number; y1: number };

export function inRect(p: Pt2, r: Rect2): boolean {
  return p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;
}
function cross2(a: Pt2, b: Pt2, c: Pt2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
function segsCross(a: Pt2, b: Pt2, c: Pt2, d: Pt2): boolean {
  const d1 = cross2(c, d, a), d2 = cross2(c, d, b), d3 = cross2(a, b, c), d4 = cross2(a, b, d);
  return (d1 > 0) !== (d2 > 0) && (d3 > 0) !== (d4 > 0);
}
export function segTouchesRect(a: Pt2, b: Pt2, r: Rect2): boolean {
  if (inRect(a, r) || inRect(b, r)) return true;
  const c: Pt2[] = [
    { x: r.x0, y: r.y0 },
    { x: r.x1, y: r.y0 },
    { x: r.x1, y: r.y1 },
    { x: r.x0, y: r.y1 },
  ];
  for (let i = 0; i < 4; i++) if (segsCross(a, b, c[i], c[(i + 1) % 4])) return true;
  return false;
}
export function pointInPolygon(p: Pt2, ring: Pt2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
export function segDistance(m: Pt2, p: Pt2, q: Pt2): { d: number; t: number } {
  const dx = q.x - p.x, dy = q.y - p.y, len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((m.x - p.x) * dx + (m.y - p.y) * dy) / len2));
  return { d: Math.hypot(p.x + t * dx - m.x, p.y + t * dy - m.y), t };
}
