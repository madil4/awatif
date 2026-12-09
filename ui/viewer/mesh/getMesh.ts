// Line mesh division dots layer.
import * as THREE from "three";
import type { LayerContext } from "../common";

export function addMesh({ root, state, draw, color, kindOf }: LayerContext): void {
  if (!state.display.mesh) return;
  const { lines, ghost } = draw;
  (state.model.mesh || []).forEach((entry: any) => {
    if (kindOf(entry) !== "line") return;
    const n = Math.max(1, Math.round((entry.params || {}).divisions || 1));
    const pos: number[] = [];
    (entry.geometry || []).forEach((lid: number) => {
      const l = lines.get(lid);
      if (l && !ghost.line.has(lid)) {
        for (let i = 1; i < n; i++) pos.push(...new THREE.Vector3().lerpVectors(l[0], l[1], i / n).toArray());
      }
    });
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    root.add(new THREE.Points(g, new THREE.PointsMaterial({ color: color("elem-mesh"), size: 4, sizeAttenuation: false })));
  });
}
