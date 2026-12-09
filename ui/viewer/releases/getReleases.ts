// End-release hinge rings layer.
import * as THREE from "three";
import { localAxes, maybeFade, type LayerContext } from "../common";

export function addReleases({ root, state, draw, s, color }: LayerContext): void {
  const { lines, ghost } = draw;
  (state.model.releases || []).forEach((entry: any) => {
    const type = (entry.params || {}).type || "both-ends";
    (entry.geometry || []).forEach((lid: number) => {
      const l = lines.get(lid);
      if (!l) return;
      const ends = type === "start" ? [0.08] : type === "end" ? [0.92] : [0.08, 0.92];
      ends.forEach((t) => {
        const m = new THREE.Mesh(
          new THREE.TorusGeometry(s * 0.3, s * 0.08, 8, 24),
          new THREE.MeshBasicMaterial({ color: color("elem-release") }),
        );
        m.position.lerpVectors(l[0], l[1], t);
        m.lookAt(m.position.clone().add(localAxes(l[0], l[1]).y));
        root.add(maybeFade(m, ghost.line.has(lid)));
      });
    });
  });
}
