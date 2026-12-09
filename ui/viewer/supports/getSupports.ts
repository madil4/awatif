// Supports layer: fixed blocks, pinned pyramids, and x/y/z rollers.
import * as THREE from "three";
import { maybeFade, type LayerContext } from "../common";

const ROLLER_FRAME: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  "x-roller": [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)],
  "y-roller": [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)],
  "z-roller": [new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)],
};

export function addSupports({ root, state, draw, s, color }: LayerContext): void {
  if (!state.display.supports) return;
  const { points: pts, ghost } = draw;

  (state.model.supports || []).forEach((entry: any) => {
    const type: string = (entry.params || {}).type || "pinned";
    (entry.geometry || []).forEach((pid: number) => {
      const p = pts.get(pid);
      if (!p) return;
      const mat = new THREE.MeshStandardMaterial({ color: color("elem-support") });
      const g = new THREE.Group();
      if (type === "fixed") {
        const b = new THREE.Mesh(new THREE.BoxGeometry(s * 1.4, s * 1.4, s * 0.5), mat);
        b.position.z = -s * 0.25;
        g.add(b);
      } else {
        const h = type === "pinned" ? s : s * 0.8;
        const c = new THREE.Mesh(new THREE.ConeGeometry(s * 0.6, h, 4), mat);
        c.rotation.x = Math.PI / 2;
        c.position.z = -h / 2;
        g.add(c);
        const frame = ROLLER_FRAME[type];
        if (frame) {
          const r = s * 0.15;
          [-0.3, 0.3].forEach((x) => {
            const roller = new THREE.Mesh(new THREE.CylinderGeometry(r, r, s * 0.9, 16), mat);
            roller.position.set(x * s, 0, -h - r);
            g.add(roller);
          });
          const plate = new THREE.Mesh(new THREE.BoxGeometry(s * 1.6, s * 1.0, s * 0.08), mat);
          plate.position.z = -h - 2 * r - s * 0.04;
          g.add(plate);
          const [free, up] = frame;
          g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(free, up.clone().cross(free), up));
        }
      }
      g.position.copy(p);
      root.add(maybeFade(g, ghost.point.has(pid)));
    });
  });
}
