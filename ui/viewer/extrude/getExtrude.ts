// 3D extruded cross-sections for design templates that define `getSection` (e.g. steel-member I/H profiles).
import * as THREE from "three";
import { ComponentsType, templates } from "../../../components";
import { GHOST, STATUS_TOKEN, eachChanged, maybeFade, solverAxes, type LayerContext, type Restyle } from "../common";

const STEEL_FILL = 0x7e9bb0;
const STEEL_EDGE = 0x3f5363;

export function addExtrude(ctx: LayerContext): Restyle | void {
  if (!ctx.state.display.extrude) return;

  const { root, state, draw, sel, deformedShown, color } = ctx;
  const designTemplates = templates.get(ComponentsType.DESIGN);
  const designEntries: any[] = state.model.design || [];
  if (!designEntries.length || !designTemplates) return;

  // Map line id -> local-axes rotation angle (0 or 90)
  const rotatedLines = new Set<number>();
  for (const entry of state.model.localAxes || []) {
    if (entry.params?.angle === 90) {
      for (const id of entry.geometry || []) rotatedLines.add(id);
    }
  }

  const group = new THREE.Group();
  // Each line's section materials, recoloured by restyle
  const sections = new Map<number, { fill: THREE.MeshStandardMaterial; edge: THREE.LineBasicMaterial; faded: boolean }[]>();

  for (const entry of designEntries) {
    const template = designTemplates.get(entry.templateId);
    if (!template?.getSection) continue;

    const params = { ...template.defaultParams, ...entry.params };
    const sectionPts: [number, number][] = template.getSection(params);
    if (sectionPts.length < 3) continue;

    const shape = new THREE.Shape(sectionPts.map(([y, z]) => new THREE.Vector2(y, z)));

    for (const lineId of entry.geometry || []) {
      const seg = draw.lines.get(lineId);
      if (!seg) continue;

      const [a, b] = seg;
      const axes = solverAxes(a, b);
      if (!axes) continue;
      const length = a.distanceTo(b);
      if (length < 1e-9) continue;

      const geo = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
      const fillMat = new THREE.MeshStandardMaterial({
        roughness: 0.55,
        metalness: 0.25,
        transparent: true,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
      const mesh = new THREE.Mesh(geo, fillMat);

      const edges = new THREE.EdgesGeometry(geo, 15);
      const edgeMat = new THREE.LineBasicMaterial();
      const edgeLines = new THREE.LineSegments(edges, edgeMat);

      const sectionGroup = new THREE.Group();
      sectionGroup.add(mesh, edgeLines);
      sectionGroup.position.copy(a);

      // Shape X (flange y) -> localY, shape Y (web z) -> localZ, extrusion Z -> localX.
      // A 90° local-axes roll maps (localY, localZ) -> (localZ, -localY).
      const rolled = rotatedLines.has(lineId);
      const basis = new THREE.Matrix4().makeBasis(
        rolled ? axes.z : axes.y,
        rolled ? axes.y.clone().negate() : axes.z,
        axes.x,
      );
      sectionGroup.setRotationFromMatrix(basis);

      const faded = draw.ghost.line.has(lineId);
      group.add(maybeFade(sectionGroup, faded));
      sections.set(lineId, [...(sections.get(lineId) ?? []), { fill: fillMat, edge: edgeMat, faded }]);
    }
  }

  if (!group.children.length) return;
  root.add(group);

  const restyle: Restyle = (ids, look) =>
    eachChanged(ids, "line", sections, (list, lineId) => {
      const isSelected = look.sel.line.has(lineId);
      const status = state.lineStatus?.get(lineId);
      const fill = isSelected ? color("elem-selected") : status ? color(STATUS_TOKEN[status]) : new THREE.Color(STEEL_FILL);
      list.forEach(({ fill: fillMat, edge, faded }) => {
        fillMat.color.copy(fill);
        fillMat.opacity = (isSelected ? 0.9 : 0.82) * (faded ? GHOST : 1);
        edge.color.copy(isSelected || status ? fill : new THREE.Color(STEEL_EDGE));
      });
    });

  restyle(null, { sel, deformedShown });
  return restyle;
}
