// End-release hinge rings layer.
import * as THREE from "three";
import { fadeMaterial, localAxes, type LayerContext } from "../common";

export function addReleases({ root, state, draw, s, color }: LayerContext): void {
  const { lines, ghost } = draw;
  // Every ring is the same size: share one geometry and one material per look
  const ring = new THREE.TorusGeometry(s * 0.3, s * 0.08, 8, 24);
  const mat = new THREE.MeshBasicMaterial({ color: color("elem-release") });
  const fadedMat = fadeMaterial(mat.clone());
  (state.model.releases || []).forEach((entry: any) => {
    const type = (entry.params || {}).type || "both-ends";
    (entry.geometry || []).forEach((lid: number) => {
      const l = lines.get(lid);
      if (!l) return;
      const ends = type === "start" ? [0.08] : type === "end" ? [0.92] : [0.08, 0.92];
      const axis = localAxes(l[0], l[1]).y;
      ends.forEach((t) => {
        const m = new THREE.Mesh(ring, ghost.line.has(lid) ? fadedMat : mat);
        m.position.lerpVectors(l[0], l[1], t);
        m.lookAt(m.position.clone().add(axis));
        root.add(m);
      });
    });
  });
}
