// Screen-space picking, box selection, work-plane raycasting/snapping, hover tooltips, and pointer/key handlers.
import * as THREE from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import type { LineMaterial } from "three/addons/lines/LineMaterial.js";
import {
  DRAG_PX,
  KINDS,
  PICK_PX,
  clean,
  clearGroup,
  emptySel,
  entries,
  inRect,
  pointInPolygon,
  segDistance,
  segTouchesRect,
  token,
  type DrawSnapshot,
  type Rect2,
  type SelectionSets,
  type ViewerKind,
  type ViewerState,
} from "../common";

export function setupInteraction({
  element,
  renderer,
  controls,
  previewGroup,
  lineMaterials,
  state,
  getCamera,
  getDraw,
  selectedGeometry,
  lineMat,
  rebuild,
  restyle,
  render,
  fit,
  callbacks,
}: {
  element: HTMLElement;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  previewGroup: THREE.Group;
  lineMaterials: Set<LineMaterial>;
  state: ViewerState;
  getCamera: () => THREE.Camera;
  getDraw: () => DrawSnapshot | null;
  selectedGeometry: () => SelectionSets;
  lineMat: (c: THREE.Color, w: number, dashed?: boolean) => LineMaterial;
  // Rebuild every layer: for a point being dragged
  rebuild: () => void;
  // Recolour what the selection, hover or line start changed
  restyle: () => void;
  render: () => void;
  fit: () => void;
  callbacks: {
    onSelect: (id: string | null) => void;
    onHover: (id: string | null) => void;
    onSelectionChange: (sel: Record<ViewerKind, number[]>) => void;
    onAssign: (ids: number[], add: boolean) => void;
    onEdit: (op: any) => void;
    onModeExit: () => void;
    hoverInfo: (id: string | null) => string | null;
  };
}) {
  // Selection box (assign mode, Shift+drag in view mode)
  const box = document.createElement("div");
  Object.assign(box.style, {
    position: "absolute",
    display: "none",
    pointerEvents: "none",
    borderWidth: "1px",
    borderColor: "var(--elem-selected)",
  });
  element.appendChild(box);

  // Hover tooltip
  const tip = document.createElement("div");
  tip.className = "caption data";
  Object.assign(tip.style, {
    position: "absolute",
    display: "none",
    pointerEvents: "none",
    zIndex: "0",
    whiteSpace: "pre",
    color: "var(--ink)",
    background: "var(--surface-raised)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-md)",
    boxShadow: "var(--shadow-float)",
    padding: "var(--space-1) var(--space-2)",
  });
  element.appendChild(tip);

  function showTip(id: string | null, ev: PointerEvent) {
    const text = id && state.mode === "view" ? callbacks.hoverInfo(id) : null;
    if (!text) {
      tip.style.display = "none";
      return;
    }
    if (tip.textContent !== text) tip.textContent = text;
    tip.style.display = "block";
    const rect = element.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    const left = x + 14 + tip.offsetWidth > rect.width ? x - 10 - tip.offsetWidth : x + 14;
    const top = y + 18 + tip.offsetHeight > rect.height ? y - 8 - tip.offsetHeight : y + 18;
    tip.style.left = `${Math.max(0, left)}px`;
    tip.style.top = `${Math.max(0, top)}px`;
  }

  function screenOf(v: THREE.Vector3, rect: DOMRect) {
    const p = v.clone().project(getCamera());
    return { x: ((p.x + 1) / 2) * rect.width, y: ((1 - p.y) / 2) * rect.height, behind: p.z > 1 || p.z < -1 };
  }

  function mouseOf(ev: PointerEvent) {
    const rect = renderer.domElement.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top, rect };
  }

  function pickPoint(ev: PointerEvent): number | null {
    const draw = getDraw();
    if (!draw) return null;
    const m = mouseOf(ev);
    let best: number | null = null;
    let bestD = PICK_PX;
    draw.points.forEach((v, id) => {
      if (draw.ghost.point.has(id)) return;
      const p = screenOf(v, m.rect);
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      if (!p.behind && d < bestD) {
        bestD = d;
        best = id;
      }
    });
    return best;
  }

  function pickLine(ev: PointerEvent): number | null {
    const draw = getDraw();
    if (!draw) return null;
    const m = mouseOf(ev);
    let best: number | null = null;
    let bestD = PICK_PX;
    draw.lines.forEach(([a, b], id) => {
      if (draw.ghost.line.has(id)) return;
      const p = screenOf(a, m.rect);
      const q = screenOf(b, m.rect);
      if (p.behind || q.behind) return;
      const { d } = segDistance(m, p, q);
      if (d < bestD) {
        bestD = d;
        best = id;
      }
    });
    return best;
  }

  function pickPolygon(ev: PointerEvent): number | null {
    const draw = getDraw();
    if (!draw) return null;
    const m = mouseOf(ev);
    let best: number | null = null;
    draw.polygons.forEach((ring, id) => {
      if (draw.ghost.polygon.has(id)) return;
      const scr = ring.map((v) => screenOf(v, m.rect));
      if (scr.some((p) => p.behind)) return;
      if (pointInPolygon(m, scr)) best = id;
    });
    return best;
  }

  function pickLoad(ev: PointerEvent): string | null {
    const draw = getDraw();
    if (!draw || !state.display.loads) return null;
    const m = mouseOf(ev);
    let best: string | null = null;
    let bestD = PICK_PX;
    draw.loadArrows.forEach((a) => {
      const p = screenOf(a.tail, m.rect);
      const q = screenOf(a.tip, m.rect);
      if (p.behind || q.behind) return;
      const { d, t } = segDistance(m, p, q);
      if (t < 0.8 && d < bestD) {
        bestD = d;
        best = a.id;
      }
    });
    return best;
  }

  function pick(ev: PointerEvent, filter?: { point?: boolean; line?: boolean; polygon?: boolean; load?: boolean }): string | null {
    const f = filter || { point: true, line: true, polygon: true, load: true };
    const p = f.point ? pickPoint(ev) : null;
    if (p !== null) return `point-${p}`;
    const ld = f.load ? pickLoad(ev) : null;
    if (ld !== null) return ld;
    const l = f.line ? pickLine(ev) : null;
    if (l !== null) return `line-${l}`;
    const g = f.polygon ? pickPolygon(ev) : null;
    return g !== null ? `polygon-${g}` : null;
  }

  function pickOfKind(ev: PointerEvent, kind: ViewerKind): number | null {
    if (kind === "point") return pickPoint(ev);
    if (kind === "polygon") return pickPolygon(ev);
    return pickLine(ev);
  }

  function boxSelect(r: Rect2, kind: ViewerKind, rect: DOMRect): number[] {
    const draw = getDraw();
    if (!draw) return [];
    const out: number[] = [];
    const g = draw.ghost[kind];
    if (kind === "point") {
      draw.points.forEach((v, id) => {
        if (g.has(id)) return;
        const p = screenOf(v, rect);
        if (!p.behind && inRect(p, r)) out.push(id);
      });
    } else if (kind === "line") {
      draw.lines.forEach(([a, b], id) => {
        if (g.has(id)) return;
        const p = screenOf(a, rect);
        const q = screenOf(b, rect);
        if (!p.behind && !q.behind && segTouchesRect(p, q, r)) out.push(id);
      });
    } else {
      draw.polygons.forEach((ring, id) => {
        if (g.has(id)) return;
        const scr = ring.map((v) => screenOf(v, rect));
        if (scr.some((p) => p.behind)) return;
        const touches =
          scr.some((p) => inRect(p, r)) ||
          scr.some((p, i) => segTouchesRect(p, scr[(i + 1) % scr.length], r)) ||
          pointInPolygon({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 }, scr);
        if (touches) out.push(id);
      });
    }
    return out;
  }

  function multiOut(): Record<ViewerKind, number[]> {
    return {
      point: [...state.multi.point].sort((a, b) => a - b),
      line: [...state.multi.line].sort((a, b) => a - b),
      polygon: [...state.multi.polygon].sort((a, b) => a - b),
    };
  }

  // Work plane raycasting & grid snapping
  const raycaster = new THREE.Raycaster();
  function planeNormal(): THREE.Vector3 {
    return state.workPlane === "XY"
      ? new THREE.Vector3(0, 0, 1)
      : state.workPlane === "YZ"
        ? new THREE.Vector3(1, 0, 0)
        : new THREE.Vector3(0, 1, 0);
  }

  function planeHit(ev: PointerEvent, through?: THREE.Vector3): THREE.Vector3 | null {
    const m = mouseOf(ev);
    const ndc = new THREE.Vector2((m.x / m.rect.width) * 2 - 1, -(m.y / m.rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, getCamera());
    const normal = planeNormal();
    const plane = new THREE.Plane(normal, through ? -normal.dot(through) : -state.workPlaneOffset);
    const hit = new THREE.Vector3();
    return raycaster.ray.intersectPlane(plane, hit) ? hit : null;
  }

  function gridOrdinates(): Record<"x" | "y" | "z", number[]> {
    const out: Record<"x" | "y" | "z", number[]> = { x: [], y: [], z: [] };
    (state.model.gridLines || []).forEach((e: any) =>
      (["x", "y", "z"] as const).forEach((a) =>
        ((e.params || {})[a] || []).forEach((g: any) => {
          if (typeof g.ordinate === "number") out[a].push(g.ordinate);
        }),
      ),
    );
    return out;
  }

  function snap(v: THREE.Vector3): [number, number, number] {
    const draw = getDraw();
    const fixed = state.workPlane === "XY" ? "z" : state.workPlane === "YZ" ? "x" : "y";
    const ords = gridOrdinates();
    const tol = (draw ? draw.extent : 10) * 0.02;
    (["x", "y", "z"] as const).forEach((a) => {
      if (a === fixed) return;
      let near: number | null = null;
      ords[a].forEach((o) => {
        if (Math.abs(o - v[a]) <= tol && (near === null || Math.abs(o - v[a]) < Math.abs(near - v[a]))) near = o;
      });
      if (near !== null) v[a] = near;
      else if (state.snap > 0) v[a] = Math.round(v[a] / state.snap) * state.snap;
    });
    return [clean(v.x), clean(v.y), clean(v.z)];
  }

  function drawPreview(to: THREE.Vector3 | null) {
    const draw = getDraw();
    clearGroup(previewGroup, lineMaterials);
    if (state.lineStart !== null && to && draw && draw.points.has(state.lineStart)) {
      const a = draw.points.get(state.lineStart)!;
      const seg = new LineSegments2(
        new LineSegmentsGeometry().setPositions([...a.toArray(), ...to.toArray()]),
        lineMat(new THREE.Color(token("elem-selected")), 2, true),
      );
      seg.computeLineDistances();
      previewGroup.add(seg);
    }
    render();
  }

  let down: { x: number; y: number; button: number; boxing: boolean; dragId: number | null; shift: boolean } | null = null;

  const onDownCapture = (ev: PointerEvent) => {
    down = {
      x: ev.clientX,
      y: ev.clientY,
      button: ev.button,
      boxing: false,
      dragId: null,
      shift: ev.shiftKey || ev.ctrlKey || ev.metaKey,
    };
    if (ev.button !== 0) return;
    if (state.mode === "assign" || (state.mode === "view" && ev.shiftKey)) {
      down.boxing = true;
      controls.enabled = false;
    } else if (state.mode === "edit") {
      const id = pickPoint(ev);
      if (id !== null) {
        down.dragId = id;
        controls.enabled = false;
      }
    }
  };

  const onMove = (ev: PointerEvent) => {
    if (down && down.boxing) {
      const m = mouseOf(ev);
      const x0 = down.x - m.rect.left;
      const y0 = down.y - m.rect.top;
      if (Math.hypot(m.x - x0, m.y - y0) > DRAG_PX) {
        const removing = m.x < x0;
        Object.assign(box.style, {
          display: "block",
          left: `${Math.min(x0, m.x)}px`,
          top: `${Math.min(y0, m.y)}px`,
          width: `${Math.abs(m.x - x0)}px`,
          height: `${Math.abs(m.y - y0)}px`,
          borderStyle: removing ? "dashed" : "solid",
        });
      }
      return;
    }
    if (down && down.dragId !== null) {
      if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) <= DRAG_PX && !state.dragPoint) return;
      const origin = entries<number[]>(state.model.points).find(([id]) => id === down!.dragId);
      if (!origin) return;
      const hit = planeHit(ev, new THREE.Vector3(origin[1][0], origin[1][1], origin[1][2] || 0));
      if (!hit) return;
      const p = snap(hit);
      state.dragPoint = { id: down.dragId, pos: new THREE.Vector3(p[0], p[1], p[2]) };
      rebuild();
      return;
    }
    if (ev.buttons) {
      tip.style.display = "none";
      return;
    }
    const id =
      state.mode === "assign"
        ? (() => {
            const k = pickOfKind(ev, state.assignKind);
            return k === null ? null : `${state.assignKind}-${k}`;
          })()
        : state.mode === "edit"
          ? pick(ev, { point: true, line: true, polygon: true, load: false })
          : pick(ev);
    renderer.domElement.style.cursor =
      state.mode === "edit" ? (id && id.startsWith("point-") ? "move" : "crosshair") : id ? "pointer" : "default";
    if (id !== state.hovered) {
      state.hovered = id;
      restyle();
      callbacks.onHover(id);
    }
    showTip(id, ev);
    if (state.mode === "edit" && state.lineStart !== null) {
      const draw = getDraw();
      const pid = pickPoint(ev);
      const hit = pid !== null ? draw?.points.get(pid) ?? null : planeHit(ev);
      drawPreview(hit && (pid !== null ? hit : new THREE.Vector3(...snap(hit))));
    }
  };

  const onUp = (ev: PointerEvent) => {
    if (!down) return;
    const d = down;
    down = null;
    controls.enabled = true;
    const moved = Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > DRAG_PX;

    if (d.button === 2) {
      if (moved) return;
      if (state.mode === "assign") {
        callbacks.onModeExit();
        return;
      }
      if (state.mode === "edit") {
        if (state.lineStart !== null) {
          state.lineStart = null;
          drawPreview(null);
          restyle();
          return;
        }
        const pid = pickPoint(ev);
        if (pid !== null) {
          callbacks.onEdit({ type: "delete-point", id: pid });
          return;
        }
        const lid = pickLine(ev);
        if (lid !== null) callbacks.onEdit({ type: "delete-line", id: lid });
      }
      return;
    }
    if (d.button !== 0) return;

    if (state.mode === "assign") {
      box.style.display = "none";
      if (moved) {
        const m = mouseOf(ev);
        const x0 = d.x - m.rect.left;
        const y0 = d.y - m.rect.top;
        const r = { x0: Math.min(x0, m.x), y0: Math.min(y0, m.y), x1: Math.max(x0, m.x), y1: Math.max(y0, m.y) };
        const ids = boxSelect(r, state.assignKind, m.rect);
        if (ids.length) callbacks.onAssign(ids, m.x >= x0);
      } else {
        const id = pickOfKind(ev, state.assignKind);
        if (id !== null) callbacks.onAssign([id], !selectedGeometry()[state.assignKind].has(id));
      }
      return;
    }

    if (state.mode === "edit") {
      if (d.dragId !== null && state.dragPoint) {
        const { id, pos } = state.dragPoint;
        state.dragPoint = null;
        callbacks.onEdit({ type: "move-point", id, xyz: [clean(pos.x), clean(pos.y), clean(pos.z)] });
        return;
      }
      if (moved) return;
      const pid = pickPoint(ev);
      if (state.lineStart !== null) {
        const from = state.lineStart;
        state.lineStart = null;
        drawPreview(null);
        if (pid === from) {
          restyle();
          return;
        }
        if (pid !== null) {
          callbacks.onEdit({ type: "add-line", from, to: pid });
          return;
        }
        const hit = planeHit(ev);
        if (hit) callbacks.onEdit({ type: "add-line", from, xyz: snap(hit) });
        else restyle();
        return;
      }
      if (pid !== null) {
        state.lineStart = pid;
        restyle();
        callbacks.onSelect(`point-${pid}`);
        return;
      }
      const hit = planeHit(ev);
      if (hit) callbacks.onEdit({ type: "add-point", xyz: snap(hit) });
      return;
    }

    if (d.boxing) {
      box.style.display = "none";
      if (moved) {
        const m = mouseOf(ev);
        const x0 = d.x - m.rect.left;
        const y0 = d.y - m.rect.top;
        const r = { x0: Math.min(x0, m.x), y0: Math.min(y0, m.y), x1: Math.max(x0, m.x), y1: Math.max(y0, m.y) };
        const add = m.x >= x0;
        KINDS.forEach((k) => {
          if (state.filter[k]) {
            boxSelect(r, k, m.rect).forEach((id) => (add ? state.multi[k].add(id) : state.multi[k].delete(id)));
          }
        });
        restyle();
        callbacks.onSelectionChange(multiOut());
        return;
      }
    }
    if (moved) return;
    if (d.shift) {
      const id = pick(ev, { ...state.filter, load: false });
      const m = id && /^(point|line|polygon)-(\d+)$/.exec(id);
      if (!m) return;
      if (!KINDS.some((k) => state.multi[k].size)) {
        const cur = state.selected && /^(point|line|polygon)-(\d+)$/.exec(state.selected);
        if (cur) state.multi[cur[1] as ViewerKind].add(Number(cur[2]));
      }
      const set = state.multi[m[1] as ViewerKind];
      const gid = Number(m[2]);
      if (set.has(gid)) set.delete(gid);
      else set.add(gid);
      state.selected = null;
      restyle();
      callbacks.onSelectionChange(multiOut());
      return;
    }
    const id = pick(ev);
    state.selected = id;
    state.multi = emptySel();
    restyle();
    callbacks.onSelect(id);
  };

  const onLeave = () => {
    tip.style.display = "none";
    if (state.hovered) {
      state.hovered = null;
      restyle();
      callbacks.onHover(null);
    }
  };
  const onDbl = () => {
    if (state.mode === "view") fit();
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape") return;
    const tag = (ev.target as HTMLElement | null)?.tagName || "";
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag)) return;
    if (state.mode === "edit" && state.lineStart !== null) {
      state.lineStart = null;
      drawPreview(null);
      restyle();
    } else if (state.mode === "assign") {
      callbacks.onModeExit();
    } else if (state.mode === "view" && (state.selected || KINDS.some((k) => state.multi[k].size))) {
      state.selected = null;
      state.multi = emptySel();
      restyle();
      callbacks.onSelectionChange(multiOut());
      callbacks.onSelect(null);
    }
  };

  renderer.domElement.addEventListener("pointerdown", onDownCapture, true);
  renderer.domElement.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  renderer.domElement.addEventListener("pointerleave", onLeave);
  renderer.domElement.addEventListener("dblclick", onDbl);
  window.addEventListener("keydown", onKey);

  return {
    hideBox: () => {
      box.style.display = "none";
    },
    dispose: () => {
      renderer.domElement.removeEventListener("pointerdown", onDownCapture, true);
      renderer.domElement.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("pointerleave", onLeave);
      renderer.domElement.removeEventListener("dblclick", onDbl);
      window.removeEventListener("keydown", onKey);
    },
  };
}
