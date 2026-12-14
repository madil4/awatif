// Ground grid helper + structural grid lines & level bubbles.
import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { PLANE_AXES, PLANE_NORMAL_AXIS, fade, fmt, label, type LayerContext } from "../common";

export function addGrid({ root, state, draw, color, lineMat }: LayerContext): void {
  const { box: bbox, extent } = draw;

  // Ground grid: on XY plane under the model in 3D, or on the viewed plane in plane view
  const gridSpan = Math.ceil(extent * 1.5);
  const grid = new THREE.GridHelper(gridSpan * 2, gridSpan * 2, color("viewport-grid"), color("viewport-grid"));
  const center = bbox.getCenter(new THREE.Vector3());
  const plane = state.view ? state.view.plane : "XY";
  if (plane === "XY") grid.rotation.x = Math.PI / 2;
  else if (plane === "YZ") grid.rotation.z = Math.PI / 2;
  grid.position.set(Math.round(center.x), Math.round(center.y), state.view ? Math.round(center.z) : bbox.min.z);
  if (state.view) grid.position[PLANE_NORMAL_AXIS[plane]] = state.view.offset;
  root.add(grid);

  if (!state.display.gridLines) return;

  const ords: Record<"x" | "y" | "z", any[]> = { x: [], y: [], z: [] };
  (state.model.gridLines || []).forEach((entry: any) => {
    const p = entry.params || {};
    (["x", "y", "z"] as const).forEach((a) =>
      (p[a] || []).forEach((g: any) => {
        if (g.visible !== false && typeof g.ordinate === "number") ords[a].push(g);
      }),
    );
  });
  if (!ords.x.length && !ords.y.length && !ords.z.length) return;

  // Bubbles sit outside the model by a share of its size, so their labels clear it at any scale
  const pad = extent * 0.09;
  const span = {} as Record<"x" | "y" | "z", [number, number]>;
  (["x", "y", "z"] as const).forEach((a) => {
    const vals = ords[a].map((g) => g.ordinate).concat([bbox.min[a], bbox.max[a]]);
    span[a] = [Math.min(...vals) - pad, Math.max(...vals) + pad];
  });

  const gridColor = color("elem-gridline");
  const segs: { from: THREE.Vector3; to: THREE.Vector3; faded?: boolean }[] = [];
  const add = (from: THREE.Vector3, to: THREE.Vector3, text?: string | null, bubble?: string | null, faded?: boolean) => {
    segs.push({ from, to, faded });
    if (text != null) {
      const at = bubble === "start" ? from : to;
      const l = label(text, at, "var(--elem-gridline)");
      root.add(faded ? fade(l) : l);
    }
  };
  const vec = (o: Record<string, number>) => new THREE.Vector3(o.x, o.y, o.z);

  if (state.view) {
    const n = PLANE_NORMAL_AXIS[state.view.plane];
    const [u, v] = PLANE_AXES[state.view.plane];
    (
      [
        [u, v],
        [v, u],
      ] as const
    ).forEach(([a, along]) =>
      ords[a].forEach((g) => {
        const from = { [n]: state.view!.offset, [a]: g.ordinate, [along]: span[along][0] };
        const to = { [n]: state.view!.offset, [a]: g.ordinate, [along]: span[along][1] };
        add(vec(from), vec(to), g.id, g.bubble);
      }),
    );
  } else {
    const levels = ords.z.length
      ? ords.z.slice().sort((a, b) => a.ordinate - b.ordinate)
      : [{ id: null, ordinate: bbox.min.z }];
    levels.forEach((lvl, li) => {
      const z = lvl.ordinate;
      const bubbles = li === 0;
      ords.x.forEach((g) =>
        add(
          new THREE.Vector3(g.ordinate, span.y[0], z),
          new THREE.Vector3(g.ordinate, span.y[1], z),
          bubbles ? g.id : null,
          g.bubble,
          !bubbles,
        ),
      );
      ords.y.forEach((g) =>
        add(
          new THREE.Vector3(span.x[0], g.ordinate, z),
          new THREE.Vector3(span.x[1], g.ordinate, z),
          bubbles ? g.id : null,
          g.bubble,
          !bubbles,
        ),
      );
      if (lvl.id != null) {
        root.add(
          label(
            `${lvl.id} ${z >= 0 ? "+" : ""}${fmt(z, 2)}`,
            new THREE.Vector3(span.x[0], span.y[0], z),
            "var(--elem-gridline)",
          ),
        );
      }
    });
    if (levels.length > 1) {
      const z0 = levels[0].ordinate;
      const z1 = levels[levels.length - 1].ordinate;
      const xs = ords.x.length ? ords.x.map((g) => g.ordinate) : [span.x[0]];
      const ys = ords.y.length ? ords.y.map((g) => g.ordinate) : [span.y[0]];
      xs.forEach((x) =>
        ys.forEach((y) => add(new THREE.Vector3(x, y, z0), new THREE.Vector3(x, y, z1), null, null, true)),
      );
    }
  }

  const strong = segs.filter((g) => !g.faded);
  const weak = segs.filter((g) => g.faded);
  (
    [
      [strong, false],
      [weak, true],
    ] as const
  ).forEach(([list, faded]) => {
    if (!list.length) return;
    const seg = new LineSegments2(
      new LineSegmentsGeometry().setPositions(list.flatMap((g) => [...g.from.toArray(), ...g.to.toArray()])),
      lineMat(gridColor, 1, true),
    );
    seg.computeLineDistances();
    if (faded) {
      seg.material.transparent = true;
      seg.material.opacity = 0.45;
    }
    root.add(seg);
  });
}
