// Point/node results layer: deformed shape and support reaction arrows + labels.
import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import type { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { fade, isOnPlane, label, type DrawSnapshot, type ResultOptions, type ViewerState } from "../common";

export function addPointResults({
  group,
  results,
  options,
  draw,
  state,
  color,
  lineMat,
}: {
  group: THREE.Group;
  results: any;
  options: ResultOptions;
  draw: DrawSnapshot;
  state: ViewerState;
  color: (name: string) => THREE.Color;
  lineMat: (c: THREE.Color, w: number, dashed?: boolean) => LineMaterial;
}): number {
  const nodes: number[][] = results.nodes || [];
  const disp: number[] = results.displacements || [];
  const s = draw.extent * 0.03;
  const nodeOnPlane = (n: number) =>
    !!nodes[n] && isOnPlane({ x: nodes[n][0], y: nodes[n][1], z: nodes[n][2] }, state.view, draw.extent);

  let deformationScale = 0;

  if (options.deformed && disp.length) {
    let max = 0;
    for (let i = 0; i < nodes.length; i++) {
      max = Math.max(max, Math.hypot(disp[i * 3] || 0, disp[i * 3 + 1] || 0, disp[i * 3 + 2] || 0));
    }
    const k = max > 0 ? ((draw.extent * 0.05) / max) * (options.scale || 1) : 0;
    deformationScale = k;
    const at = (n: number) =>
      new THREE.Vector3(
        nodes[n][0] + k * (disp[n * 3] || 0),
        nodes[n][1] + k * (disp[n * 3 + 1] || 0),
        nodes[n][2] + k * (disp[n * 3 + 2] || 0),
      );
    const pos: number[] = [];
    const faint: number[] = [];
    (results.elements || []).forEach((el: number[]) => {
      const edges = el.length === 2 ? [[el[0], el[1]]] : el.map((n, i) => [n, el[(i + 1) % el.length]]);
      edges.forEach(([a, b]) => {
        if (!nodes[a] || !nodes[b]) return;
        (nodeOnPlane(a) && nodeOnPlane(b) ? pos : faint).push(...at(a).toArray(), ...at(b).toArray());
      });
    });
    if (pos.length) {
      group.add(new LineSegments2(new LineSegmentsGeometry().setPositions(pos), lineMat(color("elem-deformed"), 2.5)));
    }
    if (faint.length) {
      group.add(fade(new LineSegments2(new LineSegmentsGeometry().setPositions(faint), lineMat(color("elem-deformed"), 2.5))));
    }
  }

  if (options.reactions && results.reactions && results.reactions.length) {
    const c = color("elem-reaction");
    const forces: [number, THREE.Vector3][] = [];
    results.reactions.forEach((r: number[] | null, n: number) => {
      if (!r || !nodes[n] || !nodeOnPlane(n)) return;
      const f = new THREE.Vector3(r[0] || 0, r[1] || 0, r[2] || 0);
      if (f.length() > 1e-6) forces.push([n, f]);
    });
    const maxF = forces.reduce((m, [, f]) => Math.max(m, f.length()), 0);
    forces.forEach(([n, f]) => {
      const tip = new THREE.Vector3(nodes[n][0], nodes[n][1], nodes[n][2]);
      const len = s * (1.5 + 2.5 * (f.length() / maxF));
      const d = f.clone().normalize();
      const tail = tip.clone().sub(d.clone().multiplyScalar(len + s * 0.6));
      group.add(new THREE.ArrowHelper(d, tail, len, c, len * 0.3, len * 0.18));
      group.add(label(`${f.length().toFixed(2)} kN`, tail, "var(--elem-reaction)"));
    });
  }

  return deformationScale;
}
