// Loads layer: point load, distributed load & self-weight arrows, value labels, and hit-test segments.
// Built once per change to the loads, the load shown or the display; selecting or hovering a load
// recolours its arrows, and a self-weight label follows the hovered or selected line (see Restyle).
import * as THREE from "three";
import type { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { getLineWeights, templates } from "../../../components";
import { eachChanged, fmt, label, localAxes, maybeFade, type LayerContext, type Restyle } from "../common";

export function addLoads({ root, state, draw, s, sel, deformedShown, color, loadVisible }: LayerContext): Restyle | void {
  if (!state.display.loads) return;
  const { points: pts, lines, ghost } = draw;

  const arrows = new Map<number, THREE.ArrowHelper[]>();
  const arrow = (index: number, tip: THREE.Vector3, dir: THREE.Vector3, len: number, faded: boolean) => {
    const d = dir.clone().normalize();
    const tail = tip.clone().sub(d.clone().multiplyScalar(len));
    const a = new THREE.ArrowHelper(d, tail, len, color("elem-load"), len * 0.3, len * 0.18);
    root.add(maybeFade(a, faded));
    arrows.set(index, [...(arrows.get(index) ?? []), a]);
    if (!faded) draw.loadArrows.push({ id: `loads-${index}`, tail, tip: tip.clone() });
    return tail;
  };

  // Self-weight arrows per line, labelled only while the line is hovered or selected
  const weightTips = new Map<number, { text: string; at: THREE.Vector3; faded: boolean }[]>();
  const weightLabels = new Map<number, CSS2DObject[]>();

  (state.model.loads || []).forEach((entry: any, index: number) => {
    if (!loadVisible(entry)) return;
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
        const tail = f.lengthSq() > 0 ? arrow(index, at, f, s * 2.5, faded) : at;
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
          const tail = arrow(index, new THREE.Vector3().lerpVectors(l[0], l[1], i / n), f, s * 1.5, faded);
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
        const tail = arrow(index, new THREE.Vector3().lerpVectors(l[0], l[1], 0.5), down, s * 1.2, faded);
        if (state.display.loadLabels) {
          weightTips.set(lid, [...(weightTips.get(lid) ?? []), { text: `SW ${fmt(-w, 2)} kN/m`, at: tail, faded }]);
        }
      });
    }
  });

  const restyle: Restyle = (ids, look) => {
    eachChanged(ids, "loads", arrows, (list, index) => {
      const id = `loads-${index}`;
      const c = color(state.selected === id ? "elem-selected" : state.hovered === id ? "elem-hover" : "elem-load");
      list.forEach((a) => a.setColor(c));
    });
    eachChanged(ids, "line", weightTips, (tips, lid) => {
      weightLabels.get(lid)?.forEach((o) => {
        o.element.remove();
        root.remove(o);
      });
      weightLabels.delete(lid);
      if (state.hovered !== `line-${lid}` && !look.sel.line.has(lid)) return;
      const shown = tips.map(({ text, at, faded }) => maybeFade(label(text, at, "var(--elem-load)"), faded));
      root.add(...shown);
      weightLabels.set(lid, shown);
    });
  };

  restyle(null, { sel, deformedShown });
  return restyle;
}
