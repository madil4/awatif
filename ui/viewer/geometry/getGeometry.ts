// Structural geometry layer: polygons, lines (solid or dashed undeformed), and points.
// Built once per model change; highlights and line status only recolour objects (see Restyle).
import * as THREE from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { STATUS_TOKEN, eachChanged, maybeFade, type LayerContext, type Restyle } from "../common";

export function addGeometry({ root, state, draw, s, sel, deformedShown, color, lineMat }: LayerContext): Restyle {
  const { points: pts, lines, polygons, ghost } = draw;

  // Polygons: outline + 20% face
  const polygonObjects = new Map<number, { face: THREE.Mesh<any, THREE.MeshBasicMaterial>; outline: Line2 }>();
  polygons.forEach((ring, id) => {
    const faded = ghost.polygon.has(id);
    const shapeGeom = new THREE.BufferGeometry().setFromPoints(ring);
    const idx: number[] = [];
    for (let i = 1; i < ring.length - 1; i++) idx.push(0, i, i + 1);
    shapeGeom.setIndex(idx);
    const face = new THREE.Mesh(
      shapeGeom,
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }),
    );
    const lg = new LineGeometry().setPositions([...ring, ring[0]].flatMap((v) => v.toArray()));
    const outline = new Line2(lg, lineMat(color("elem-polygon"), 1.5));
    root.add(maybeFade(face, faded), maybeFade(outline, faded));
    polygonObjects.set(id, { face, outline });
  });

  // Lines: solid, heaviest; dashed in elem-undeformed under a deformed shape; coloured by utilization when set
  const lineObjects = new Map<number, Line2>();
  lines.forEach(([a, b], id) => {
    const line = new Line2(new LineGeometry().setPositions([...a.toArray(), ...b.toArray()]), lineMat(color("elem-line"), 3));
    // Distances are always there, so a restyle can dash the line without rebuilding it
    line.computeLineDistances();
    root.add(maybeFade(line, ghost.line.has(id)));
    lineObjects.set(id, line);
  });

  // Points: filled dots
  const dot = new THREE.SphereGeometry(s * 0.25, 16, 12);
  const pointObjects = new Map<number, THREE.Mesh<any, THREE.MeshBasicMaterial>>();
  pts.forEach((p, id) => {
    const m = new THREE.Mesh(dot, new THREE.MeshBasicMaterial());
    m.position.copy(p);
    root.add(maybeFade(m, ghost.point.has(id)));
    pointObjects.set(id, m);
  });

  const restyle: Restyle = (ids, look) => {
    eachChanged(ids, "polygon", polygonObjects, ({ face, outline }, id) => {
      const on = look.sel.polygon.has(id);
      const c = color(on ? "elem-selected" : state.hovered === `polygon-${id}` ? "elem-hover" : "elem-polygon");
      face.material.color.copy(c);
      outline.material.color.copy(c);
      outline.material.linewidth = on ? 3 : 1.5;
    });
    eachChanged(ids, "line", lineObjects, (line, id) => {
      const on = look.sel.line.has(id);
      const hov = state.hovered === `line-${id}`;
      const status = state.lineStatus?.get(id);
      const base = look.deformedShown ? "elem-undeformed" : status ? STATUS_TOKEN[status] : "elem-line";
      line.material.color.copy(color(on ? "elem-selected" : hov ? "elem-hover" : base));
      line.material.linewidth = on ? 5 : look.deformedShown ? 1.5 : status ? 5 : 3;
      line.material.dashed = look.deformedShown && !on && !hov;
    });
    eachChanged(ids, "point", pointObjects, (m, id) => {
      const on = look.sel.point.has(id) || state.lineStart === id;
      const hov = state.hovered === `point-${id}`;
      m.material.color.copy(color(on ? "elem-selected" : hov ? "elem-hover" : "elem-point"));
      m.scale.setScalar(on || hov ? 1.5 : 1);
    });
  };

  restyle(null, { sel, deformedShown });
  return restyle;
}
