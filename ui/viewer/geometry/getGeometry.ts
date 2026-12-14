// Structural geometry layer: polygons, lines (solid or dashed undeformed), and points.
import * as THREE from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { STATUS_TOKEN, maybeFade, type LayerContext } from "../common";

export function addGeometry({ root, state, draw, s, sel, deformedShown, color, lineMat }: LayerContext): void {
  const { points: pts, lines, polygons, ghost } = draw;

  // Polygons: outline + 20% face
  polygons.forEach((ring, id) => {
    const on = sel.polygon.has(id);
    const hov = state.hovered === `polygon-${id}`;
    const faded = ghost.polygon.has(id);
    const c = color(on ? "elem-selected" : hov ? "elem-hover" : "elem-polygon");
    const shapeGeom = new THREE.BufferGeometry().setFromPoints(ring);
    const idx: number[] = [];
    for (let i = 1; i < ring.length - 1; i++) idx.push(0, i, i + 1);
    shapeGeom.setIndex(idx);
    root.add(
      maybeFade(
        new THREE.Mesh(
          shapeGeom,
          new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }),
        ),
        faded,
      ),
    );
    const lg = new LineGeometry().setPositions([...ring, ring[0]].flatMap((v) => v.toArray()));
    root.add(maybeFade(new Line2(lg, lineMat(c, on ? 3 : 1.5)), faded));
  });

  // Lines: solid, heaviest; dashed in elem-undeformed under a deformed shape; coloured by utilization when set
  lines.forEach(([a, b], id) => {
    const on = sel.line.has(id);
    const hov = state.hovered === `line-${id}`;
    const g = new LineGeometry().setPositions([...a.toArray(), ...b.toArray()]);
    const status = state.lineStatus?.get(id);
    const base = deformedShown ? "elem-undeformed" : status ? STATUS_TOKEN[status] : "elem-line";
    const width = on ? 5 : deformedShown ? 1.5 : status ? 5 : 3;
    const line = new Line2(g, lineMat(color(on ? "elem-selected" : hov ? "elem-hover" : base), width, deformedShown && !on && !hov));
    if (deformedShown) line.computeLineDistances();
    root.add(maybeFade(line, ghost.line.has(id)));
  });

  // Points: filled dots
  const dot = new THREE.SphereGeometry(s * 0.25, 16, 12);
  pts.forEach((p, id) => {
    const start = state.lineStart === id;
    const on = sel.point.has(id) || start;
    const hov = state.hovered === `point-${id}`;
    const m = new THREE.Mesh(
      dot,
      new THREE.MeshBasicMaterial({ color: color(on ? "elem-selected" : hov ? "elem-hover" : "elem-point") }),
    );
    m.scale.setScalar(on || hov ? 1.5 : 1);
    m.position.copy(p);
    root.add(maybeFade(m, ghost.point.has(id)));
  });
}
