// Line results layer: diverging filled force diagrams (N, Vy, Vz, Mx, My, Mz) and value labels.
import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import type { LineMaterial } from "three/addons/lines/LineMaterial.js";
import {
  fade,
  isOnPlane,
  label,
  solverAxes,
  type DiagramRange,
  type DrawSnapshot,
  type ResultOptions,
  type ViewerState,
} from "../common";

const DIAGRAM_AXIS: Record<string, ["y" | "z", 1 | -1]> = {
  N: ["z", 1],
  Vy: ["y", 1],
  Vz: ["z", 1],
  Mx: ["z", 1],
  My: ["z", 1],
  Mz: ["y", -1],
};
const DIV_STOPS = ["div-neg-2", "div-neg-1", "div-mid", "div-pos-1", "div-pos-2"];

export function addLineResults({
  group,
  key,
  results,
  options,
  draw,
  state,
  color,
  lineMat,
}: {
  group: THREE.Group;
  key: string;
  results: any;
  options: ResultOptions;
  draw: DrawSnapshot;
  state: ViewerState;
  color: (name: string) => THREE.Color;
  lineMat: (c: THREE.Color, w: number, dashed?: boolean) => LineMaterial;
}): DiagramRange | null {
  const nodes: number[][] = results.nodes || [];
  const forces: Map<number, any> = results.internalForces;
  const lineToElements: Map<number, number[]> = results.lineToElements || new Map();
  let maxAbs = 0, min = 0, max = 0;
  forces.forEach((f) =>
    (f[key] || []).forEach((v: number) => {
      maxAbs = Math.max(maxAbs, Math.abs(v));
      min = Math.min(min, v);
      max = Math.max(max, v);
    }),
  );
  const range: DiagramRange = { key, min, max, scale: 0 };
  if (maxAbs < 1e-9 || !DIAGRAM_AXIS[key]) return range;

  const k = ((draw.extent * 0.08) / maxAbs) * (options.diagramScale || 1);
  range.scale = k;
  const [axisName, sign] = DIAGRAM_AXIS[key];
  const stops = DIV_STOPS.map((n) => color(n));
  const colorOf = (v: number) => {
    const t = Math.max(0, Math.min(1, (v / maxAbs + 1) / 2)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(t));
    return stops[i].clone().lerp(stops[i + 1], t - i);
  };
  const nodeOnPlane = (n: number) =>
    !!nodes[n] && isOnPlane({ x: nodes[n][0], y: nodes[n][1], z: nodes[n][2] }, state.view, draw.extent);

  type MeshSet = { fill: number[]; fillColor: number[]; edge: number[] };
  const sets: Record<"on" | "off", MeshSet> = {
    on: { fill: [], fillColor: [], edge: [] },
    off: { fill: [], fillColor: [], edge: [] },
  };
  const tri = (set: MeshSet, ...pv: [THREE.Vector3, number][]) =>
    pv.forEach(([p, v]) => {
      set.fill.push(p.x, p.y, p.z);
      const c = colorOf(v);
      set.fillColor.push(c.r, c.g, c.b);
    });
  const edge = (set: MeshSet, a: THREE.Vector3, b: THREE.Vector3) => set.edge.push(a.x, a.y, a.z, b.x, b.y, b.z);
  const labelled: { p: THREE.Vector3; v: number }[] = [];

  const groups: { line: number | null; els: number[] }[] = [...lineToElements.entries()].map(([line, els]) => ({ line, els }));
  const inLine = new Set(groups.flatMap((g) => g.els));
  forces.forEach((_, e) => {
    if (!inLine.has(e)) groups.push({ line: null, els: [e] });
  });

  groups.forEach(({ line, els }) => {
    let hi: { p: THREE.Vector3; v: number } | null = null;
    let lo: { p: THREE.Vector3; v: number } | null = null;
    let gov: { p: THREE.Vector3; v: number } | null = null;
    let on = true;
    let first: { p: THREE.Vector3; d: THREE.Vector3; set: MeshSet } | null = null;
    let last: { p: THREE.Vector3; d: THREE.Vector3; set: MeshSet } | null = null;

    els.forEach((e) => {
      const f = forces.get(e);
      const el = (results.elements || [])[e];
      if (!f || !f[key] || !el || el.length !== 2 || !nodes[el[0]] || !nodes[el[1]]) return;
      const a = new THREE.Vector3(nodes[el[0]][0], nodes[el[0]][1], nodes[el[0]][2]);
      const b = new THREE.Vector3(nodes[el[1]][0], nodes[el[1]][1], nodes[el[1]][2]);
      const ax = solverAxes(a, b);
      if (!ax) return;
      const dir = ax[axisName].multiplyScalar(sign * k);
      const [va, vb]: [number, number] = f[key];
      const da = a.clone().addScaledVector(dir, va);
      const db = b.clone().addScaledVector(dir, vb);
      const elOn = nodeOnPlane(el[0]) && nodeOnPlane(el[1]);
      on = on && elOn;
      const set = sets[elOn ? "on" : "off"];
      if (va * vb < 0) {
        const t = va / (va - vb);
        const z = a.clone().lerp(b, t);
        tri(set, [a, va], [da, va], [z, 0]);
        tri(set, [z, 0], [db, vb], [b, vb]);
      } else {
        tri(set, [a, va], [da, va], [db, vb]);
        tri(set, [a, va], [db, vb], [b, vb]);
      }
      edge(set, da, db);
      if (!first) first = { p: a, d: da, set };
      last = { p: b, d: db, set };
      (
        [
          [da, va],
          [db, vb],
        ] as [THREE.Vector3, number][]
      ).forEach(([p, v]) => {
        if (!hi || v > hi.v) hi = { p, v };
        if (!lo || v < lo.v) lo = { p, v };
        if (!gov || Math.abs(v) > Math.abs(gov.v)) gov = { p, v };
      });
    });

    if (first) edge((first as any).set, (first as any).p, (first as any).d);
    if (last) edge((last as any).set, (last as any).p, (last as any).d);
    if (line !== null && on && hi && lo && gov && first && last && options.diagramLabels !== false) {
      const shown = (v: number) => v.toFixed(2);
      if (Math.abs((gov as any).v) > maxAbs * 1e-3) {
        const uniform = shown((hi as any).v) === shown((lo as any).v);
        labelled.push(uniform ? { p: (first as any).d.clone().lerp((last as any).d, 0.5), v: (gov as any).v } : gov);
      }
    }
  });

  const ink = color("ink-muted");
  (["on", "off"] as const).forEach((which) => {
    const s = sets[which];
    const objs: THREE.Object3D[] = [];
    if (s.fill.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(s.fill, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(s.fillColor, 3));
      const mesh = new THREE.Mesh(
        g,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.75,
          depthWrite: false,
        }),
      );
      mesh.renderOrder = 1;
      objs.push(mesh);
    }
    if (s.edge.length) {
      objs.push(new LineSegments2(new LineSegmentsGeometry().setPositions(s.edge), lineMat(ink, 1.25)));
    }
    objs.forEach((o) => group.add(which === "on" ? o : fade(o)));
  });

  labelled.forEach(({ p, v }) =>
    group.add(label(v.toFixed(2).replace("-", "−"), p, `var(--${v < 0 ? "div-neg-2" : "div-pos-2"})`)),
  );

  return range;
}
