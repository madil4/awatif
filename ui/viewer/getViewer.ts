// Three.js structural viewport orchestrator: composes modular viewer layers, cameras, fit/plane views, and interaction.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import {
  COMPONENT_FIELDS,
  KINDS,
  PLANE_AXES,
  PLANE_NORMAL_AXIS,
  clearGroup,
  defaultGeometryKind,
  emptySel,
  entries,
  isOnPlane,
  token,
  type DiagramRange,
  type DrawSnapshot,
  type LayerContext,
  type PlaneName,
  type ResultOptions,
  type SelectionSets,
  type ViewerKind,
  type ViewerState,
} from "./common";
import { addGrid } from "./grid/getGrid";
import { addGeometry } from "./geometry/getGeometry";
import { addExtrude } from "./extrude/getExtrude";
import { addMesh } from "./mesh/getMesh";
import { addSupports } from "./supports/getSupports";
import { addReleases } from "./releases/getReleases";
import { addLoads } from "./loads/getLoads";
import { addPointResults } from "./pointResult/getPointResults";
import { addLineResults } from "./lineResult/getLineResults";
import { setupInteraction } from "./interaction/setupInteraction";

export type ViewerOptions = {
  onSelect?: (id: string | null) => void;
  onHover?: (id: string | null) => void;
  onSelectionChange?: (sel: Record<ViewerKind, number[]>) => void;
  onAssign?: (ids: number[], add: boolean) => void;
  onEdit?: (op: any) => void;
  onModeExit?: () => void;
  hoverInfo?: (id: string | null) => string | null;
  geometryKind?: (entry: any) => ViewerKind | null | undefined;
  workPlane?: PlaneName;
  workPlaneOffset?: number;
  snap?: number;
};

export function getViewer(element: HTMLElement, model: any, options: ViewerOptions = {}) {
  const kindOf = (entry: any): ViewerKind | null => {
    const k = options.geometryKind ? options.geometryKind(entry) : undefined;
    return k === undefined ? defaultGeometryKind(entry) : k;
  };

  element.textContent = "";
  if (getComputedStyle(element).position === "static") element.style.position = "relative";

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.touchAction = "none";
  element.appendChild(renderer.domElement);

  const labels = new CSS2DRenderer();
  Object.assign(labels.domElement.style, { position: "absolute", inset: "0", pointerEvents: "none", zIndex: "0" });
  element.appendChild(labels.domElement);

  const scene = new THREE.Scene();
  const perspective = new THREE.PerspectiveCamera(45, 1, 0.01, 10000);
  perspective.up.set(0, 0, 1);
  perspective.position.set(10, -15, 10);

  const ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.01, 10000);
  ortho.up.set(0, 0, 1);

  let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = perspective;
  let orthoHalfHeight = 10;
  let savedPerspective: { position: THREE.Vector3; target: THREE.Vector3 } | null = null;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;
  controls.addEventListener("change", render);

  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(1, -2, 3);
  scene.add(sun);

  const root = new THREE.Group();
  scene.add(root);
  const resultsGroup = new THREE.Group();
  scene.add(resultsGroup);
  const previewGroup = new THREE.Group();
  scene.add(previewGroup);

  const state: ViewerState = {
    model,
    loadSelection: null,
    selected: null,
    hovered: null,
    multi: emptySel(),
    filter: { point: true, line: true, polygon: true },
    mode: "view",
    assignKind: "line",
    view: null,
    lineStart: null,
    dragPoint: null,
    display: { loads: true, loadLabels: true, supports: true, gridLines: true, mesh: true, extrude: true },
    workPlane: options.workPlane || "XZ",
    workPlaneOffset: options.workPlaneOffset || 0,
    snap: options.snap === undefined ? 0.1 : options.snap,
    lineStatus: null,
  };

  let results: any = null;
  let resultOptions: ResultOptions = {
    deformed: true,
    reactions: true,
    scale: 1,
    diagram: null,
    diagramScale: 1,
    diagramLabels: true,
  };
  let draw: DrawSnapshot | null = null;
  let lastDeformationScale = 0;
  let lastDiagram: DiagramRange | null = null;
  const lineMaterials = new Set<LineMaterial>();

  function lineMat(c: THREE.Color, width: number, dashed?: boolean): LineMaterial {
    const m = new LineMaterial({ color: c, linewidth: width, dashed: !!dashed, dashSize: 0.4, gapSize: 0.2 });
    m.resolution.set(element.clientWidth || 1, element.clientHeight || 1);
    lineMaterials.add(m);
    return m;
  }

  function selectedGeometry(): SelectionSets {
    const ids = emptySel();
    KINDS.forEach((k) => state.multi[k].forEach((g) => ids[k].add(g)));
    const id = state.selected;
    if (!id) return ids;
    let m: RegExpExecArray | null;
    if ((m = /^(point|line|polygon)-(\d+)$/.exec(id))) {
      ids[m[1] as ViewerKind].add(Number(m[2]));
    } else if ((m = /^([A-Za-z]+)-(\d+)$/.exec(id)) && COMPONENT_FIELDS.includes(m[1])) {
      const entry = (state.model[m[1]] || [])[Number(m[2])];
      const kind = entry && kindOf(entry);
      if (kind) (entry.geometry || []).forEach((g: number) => ids[kind].add(g));
    }
    return ids;
  }

  function loadVisible(entry: any): boolean {
    const sel = state.loadSelection;
    if (!sel) return true;
    const combo = (state.model.loadCombinations || []).find((c: any) => c.name === sel);
    if (combo) return !!(combo.factors && combo.factors[entry.loadCase]);
    return (entry.loadCase || (state.model.loadCases || [])[0]) === sel;
  }

  function rebuild(): void {
    clearGroup(root, lineMaterials);
    const mdl = state.model;
    const pts = new Map<number, THREE.Vector3>(
      entries<number[]>(mdl.points).map(([id, p]) => [id, new THREE.Vector3(p[0], p[1], p[2] || 0)]),
    );
    if (state.dragPoint && pts.has(state.dragPoint.id)) pts.set(state.dragPoint.id, state.dragPoint.pos.clone());

    const lines = new Map<number, [THREE.Vector3, THREE.Vector3]>();
    entries<number[]>(mdl.lines).forEach(([id, l]) => {
      if (pts.has(l[0]) && pts.has(l[1])) lines.set(id, [pts.get(l[0])!, pts.get(l[1])!]);
    });

    const polygons = new Map<number, THREE.Vector3[]>();
    entries<number[]>(mdl.polygons).forEach(([id, ids]) => {
      const ring = ids.map((n) => pts.get(n)).filter(Boolean) as THREE.Vector3[];
      if (ring.length >= 3) polygons.set(id, ring);
    });

    const bbox = new THREE.Box3();
    pts.forEach((p) => bbox.expandByPoint(p));
    if (bbox.isEmpty()) bbox.set(new THREE.Vector3(-1, -1, 0), new THREE.Vector3(1, 1, 1));
    const extent = Math.max(bbox.getSize(new THREE.Vector3()).length(), 1);
    // Symbols scale with a typical (median) member, not the whole model, so a large building
    // does not get oversized supports and arrows; never larger than 3% of the model's diagonal
    const lengths = [...lines.values()].map(([a, b]) => a.distanceTo(b)).filter((l) => l > 0).sort((a, b) => a - b);
    const typical = lengths.length ? lengths[Math.floor(lengths.length / 2)] : extent;
    const s = Math.min(extent * 0.03, typical * 0.1);

    const ghost = emptySel();
    if (state.view) {
      pts.forEach((p, id) => {
        if (!isOnPlane(p, state.view, extent)) ghost.point.add(id);
      });
      lines.forEach(([a, b], id) => {
        if (!isOnPlane(a, state.view, extent) || !isOnPlane(b, state.view, extent)) ghost.line.add(id);
      });
      polygons.forEach((ring, id) => {
        if (ring.some((p) => !isOnPlane(p, state.view, extent))) ghost.polygon.add(id);
      });
    }

    draw = { points: pts, lines, polygons, box: bbox, extent, s, ghost, loadArrows: [] };
    const color = (n: string) => new THREE.Color(token(n));
    renderer.setClearColor(color("viewport"));
    const deformedShown = !!(results && resultOptions.deformed && results.displacements && results.displacements.length);

    const ctx: LayerContext = {
      root,
      state,
      draw,
      s,
      sel: selectedGeometry(),
      deformedShown,
      color,
      lineMat,
      kindOf,
      loadVisible,
    };

    addGrid(ctx);
    addGeometry(ctx);
    addExtrude(ctx);
    addMesh(ctx);
    addSupports(ctx);
    addReleases(ctx);
    addLoads(ctx);
    render();
  }

  function drawResults(): void {
    clearGroup(resultsGroup, lineMaterials);
    lastDeformationScale = 0;
    lastDiagram = null;
    if (!results || !draw) {
      render();
      return;
    }
    const color = (n: string) => new THREE.Color(token(n));
    lastDeformationScale = addPointResults({
      group: resultsGroup,
      results,
      options: resultOptions,
      draw,
      state,
      color,
      lineMat,
    });
    if (resultOptions.diagram && results.internalForces) {
      lastDiagram = addLineResults({
        group: resultsGroup,
        key: resultOptions.diagram,
        results,
        options: resultOptions,
        draw,
        state,
        color,
        lineMat,
      });
    }
    render();
  }

  function refresh(): void {
    rebuild();
    drawResults();
  }

  function useCamera(next: THREE.PerspectiveCamera | THREE.OrthographicCamera): void {
    if (camera === next) return;
    camera = next;
    controls.object = next;
  }

  function updateOrtho(): void {
    const aspect = (element.clientWidth || 1) / (element.clientHeight || 1);
    ortho.left = -orthoHalfHeight * aspect;
    ortho.right = orthoHalfHeight * aspect;
    ortho.top = orthoHalfHeight;
    ortho.bottom = -orthoHalfHeight;
    ortho.updateProjectionMatrix();
  }

  function fit(): void {
    if (!draw) return;
    if (state.view) {
      fitPlane();
      return;
    }
    const c = draw.box.getCenter(new THREE.Vector3());
    const r = draw.extent * 0.5;
    const dist = (r / Math.sin((perspective.fov * Math.PI) / 360)) * 1.1;
    const dir = new THREE.Vector3(0.6, -1, 0.55).normalize();
    perspective.near = dist / 1000;
    perspective.far = dist * 100;
    perspective.position.copy(c).add(dir.multiplyScalar(dist));
    perspective.updateProjectionMatrix();
    controls.target.copy(c);
    controls.update();
    render();
  }

  function fitPlane(): void {
    if (!draw || !state.view) return;
    const { plane, offset } = state.view;
    const n = PLANE_NORMAL_AXIS[plane];
    const [u, v] = PLANE_AXES[plane];
    const onIt = new THREE.Box3();
    draw.points.forEach((p, id) => {
      if (!draw!.ghost.point.has(id)) onIt.expandByPoint(p);
    });
    const b = onIt.isEmpty() ? draw.box : onIt;
    const c = b.getCenter(new THREE.Vector3());
    c[n] = offset;
    const size = b.getSize(new THREE.Vector3());
    const aspect = (element.clientWidth || 1) / (element.clientHeight || 1);
    orthoHalfHeight = Math.max(1, (Math.max(size[v], size[u] / aspect) / 2) * 1.2 + draw.extent * 0.05);
    const dist = draw.extent * 2 + 10;
    const dir =
      plane === "XY" ? new THREE.Vector3(0, 0, 1) : plane === "XZ" ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(1, 0, 0);
    ortho.up.set(0, plane === "XY" ? 1 : 0, plane === "XY" ? 0 : 1);
    ortho.position.copy(c).add(dir.multiplyScalar(dist));
    ortho.near = 0.01;
    ortho.far = dist + draw.extent * 4;
    ortho.zoom = 1;
    ortho.lookAt(c);
    updateOrtho();
    controls.target.copy(c);
    controls.update();
    ortho.lookAt(c);
    render();
  }

  function setView(view: { plane: PlaneName; offset?: number } | null): void {
    const next = view && PLANE_AXES[view.plane] ? { plane: view.plane, offset: Number(view.offset) || 0 } : null;
    if (next) {
      if (!state.view) savedPerspective = { position: perspective.position.clone(), target: controls.target.clone() };
      state.view = next;
      state.workPlane = next.plane;
      state.workPlaneOffset = next.offset;
      useCamera(ortho);
      controls.enableRotate = false;
      controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
      rebuild();
      drawResults();
      fitPlane();
    } else {
      const was = state.view;
      state.view = null;
      useCamera(perspective);
      controls.enableRotate = true;
      controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
      rebuild();
      drawResults();
      if (was && savedPerspective) {
        perspective.position.copy(savedPerspective.position);
        controls.target.copy(savedPerspective.target);
        controls.update();
        render();
      } else {
        fit();
      }
    }
  }

  function render(): void {
    renderer.render(scene, camera);
    labels.render(scene, camera);
  }

  function resize(): void {
    const w = element.clientWidth || 1;
    const h = element.clientHeight || 1;
    renderer.setSize(w, h);
    labels.setSize(w, h);
    perspective.aspect = w / h;
    perspective.updateProjectionMatrix();
    updateOrtho();
    lineMaterials.forEach((m) => m.resolution.set(w, h));
    render();
  }

  const interaction = setupInteraction({
    element,
    renderer,
    controls,
    previewGroup,
    lineMaterials,
    state,
    getCamera: () => camera,
    getDraw: () => draw,
    selectedGeometry,
    lineMat,
    rebuild,
    render,
    fit,
    callbacks: {
      onSelect: options.onSelect || (() => {}),
      onHover: options.onHover || (() => {}),
      onSelectionChange: options.onSelectionChange || (() => {}),
      onAssign: options.onAssign || (() => {}),
      onEdit: options.onEdit || (() => {}),
      onModeExit: options.onModeExit || (() => {}),
      hoverInfo: options.hoverInfo || (() => null),
    },
  });

  const ro = new ResizeObserver(resize);
  ro.observe(element);
  const themeWatch = new MutationObserver(refresh);
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", refresh);

  resize();
  rebuild();
  fit();

  return {
    three: {
      THREE,
      scene,
      get camera() {
        return camera;
      },
      renderer,
      controls,
      root,
    },
    select(id: string | null) {
      if (id !== state.selected) {
        state.selected = id || null;
        rebuild();
      }
    },
    setSelection(sel: Partial<Record<ViewerKind, number[]>> | null) {
      const next = emptySel();
      KINDS.forEach((k) => ((sel && sel[k]) || []).forEach((g) => next[k].add(g)));
      const same = KINDS.every(
        (k) => next[k].size === state.multi[k].size && [...next[k]].every((g) => state.multi[k].has(g)),
      );
      if (same) return;
      state.multi = next;
      rebuild();
    },
    setSelectionFilter(f: Partial<Record<ViewerKind, boolean>>) {
      state.filter = { ...state.filter, ...f };
    },
    setLoadSelection(name: string | null) {
      state.loadSelection = name || null;
      rebuild();
    },
    setModel(next: any) {
      state.model = next;
      state.dragPoint = null;
      refresh();
    },
    setMode(mode: "view" | "assign" | "edit", opts: { kind?: ViewerKind } = {}) {
      state.mode = mode || "view";
      if (opts.kind) state.assignKind = opts.kind;
      state.lineStart = null;
      state.dragPoint = null;
      interaction.hideBox();
      clearGroup(previewGroup, lineMaterials);
      renderer.domElement.style.cursor = state.mode === "edit" ? "crosshair" : "default";
      rebuild();
    },
    setView,
    getView() {
      return state.view ? { ...state.view } : null;
    },
    setResults(next: any, opts?: Partial<ResultOptions>) {
      results = next || null;
      if (opts) resultOptions = { ...resultOptions, ...opts };
      refresh();
    },
    setLineStatus(status: Map<number, string> | null) {
      state.lineStatus = status && status.size ? status : null;
      rebuild();
    },
    setDisplay(opts: Partial<ViewerState["display"]>) {
      state.display = { ...state.display, ...opts };
      rebuild();
    },
    setWorkPlane(plane: PlaneName, offset = 0) {
      state.workPlane = plane || "XZ";
      state.workPlaneOffset = offset || 0;
    },
    deformationScale() {
      return lastDeformationScale;
    },
    diagramRange() {
      return lastDiagram ? { ...lastDiagram } : null;
    },
    fit,
    render,
    dispose() {
      ro.disconnect();
      themeWatch.disconnect();
      media.removeEventListener("change", refresh);
      interaction.dispose();
      controls.dispose();
      clearGroup(root, lineMaterials);
      clearGroup(resultsGroup, lineMaterials);
      clearGroup(previewGroup, lineMaterials);
      renderer.dispose();
      element.textContent = "";
    },
  };
}

export { getViewer as createViewer };
