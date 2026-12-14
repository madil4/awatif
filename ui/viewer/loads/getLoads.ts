// Loads layer: point load, distributed load & self-weight arrows, value labels, and hit-test segments.
import * as THREE from "three";
import { getLineWeights, templates } from "../../../components";
import { fmt, label, localAxes, maybeFade, type LayerContext } from "../common";

export function addLoads({ root, state, draw, s, sel, color, loadVisible }: LayerContext): void {
  if (!state.display.loads) return;
  const { points: pts, lines, ghost } = draw;

  const arrow = (entryId: string, tip: THREE.Vector3, dir: THREE.Vector3, len: number, c: THREE.Color, faded: boolean) => {
    const d = dir.clone().normalize();
    const tail = tip.clone().sub(d.clone().multiplyScalar(len));
    root.add(maybeFade(new THREE.ArrowHelper(d, tail, len, c, len * 0.3, len * 0.18), faded));
    if (!faded) draw.loadArrows.push({ id: entryId, tail, tip: tip.clone() });
    return tail;
  };

  (state.model.loads || []).forEach((entry: any, index: number) => {
    if (!loadVisible(entry)) return;
    const entryId = `loads-${index}`;
    const c = color(state.selected === entryId ? "elem-selected" : state.hovered === entryId ? "elem-hover" : "elem-load");
    const p = entry.params || {};

    if (entry.templateId === "point-load") {
      const f = new THREE.Vector3(p.Fx || 0, p.Fy || 0, p.Fz || 0);
      const parts: string[] = [];
      ["Fx", "Fy", "Fz"].forEach((k) => {
        if (p[k]) parts.push(`${k} ${fmt(p[k])} kN`);
      });
      ["Mx", "My", "Mz"].forEach((k) => {
        if (p[k]) parts.push(`${k} ${fmt(p[k])} kN·m`);
      });
      if (!parts.length) return;
      (entry.geometry || []).forEach((pid: number) => {
        const at = pts.get(pid);
        if (!at) return;
        const faded = ghost.point.has(pid);
        const tail = f.lengthSq() > 0 ? arrow(entryId, at, f, s * 2.5, c, faded) : at;
        if (state.display.loadLabels) root.add(maybeFade(label(parts.join(", "), tail, "var(--elem-load)"), faded));
      });
    } else if (entry.templateId === "distributed-load") {
      if (!p.w) return;
      const dir: string = p.direction || "local-z";
      (entry.geometry || []).forEach((lid: number) => {
        const l = lines.get(lid);
        if (!l) return;
        const faded = ghost.line.has(lid);
        let axis: THREE.Vector3;
        if (dir.startsWith("global-")) {
          axis = new THREE.Vector3(dir === "global-x" ? 1 : 0, dir === "global-y" ? 1 : 0, dir === "global-z" ? 1 : 0);
        } else {
          axis = localAxes(l[0], l[1])[dir === "local-y" ? "y" : "z"];
        }
        const f = axis.multiplyScalar(Math.sign(p.w));
        const n = Math.max(3, Math.round(l[0].distanceTo(l[1]) / (s * 2)));
        let mid: THREE.Vector3 | null = null;
        for (let i = 0; i <= n; i++) {
          const tail = arrow(entryId, new THREE.Vector3().lerpVectors(l[0], l[1], i / n), f, s * 1.5, c, faded);
          if (i === Math.round(n / 2)) mid = tail;
        }
        if (state.display.loadLabels && mid) {
          root.add(maybeFade(label(`w ${fmt(p.w)} kN/m`, mid, "var(--elem-load)"), faded));
        }
      });
    } else if (entry.templateId === "self-weight") {
      // One short arrow down at each line's middle; its kN/m only on a hovered or selected line
      const weights = getLineWeights({ design: state.model.design || [], lineIds: lines.keys(), templates });
      const down = new THREE.Vector3(0, 0, -1);
      lines.forEach((l, lid) => {
        const w = (weights.get(lid) ?? 0) * (p.factor ?? 1);
        if (!w) return;
        const faded = ghost.line.has(lid);
        const tail = arrow(entryId, new THREE.Vector3().lerpVectors(l[0], l[1], 0.5), down, s * 1.2, c, faded);
        const shown = state.hovered === `line-${lid}` || sel.line.has(lid);
        if (state.display.loadLabels && shown) {
          root.add(maybeFade(label(`SW ${fmt(-w, 2)} kN/m`, tail, "var(--elem-load)"), faded));
        }
      });
    }
  });
}
