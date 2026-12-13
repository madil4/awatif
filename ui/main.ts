// Live Awatif app entry point: initializes WASM solver, wires reactive state, three.js viewer, and lit-html UI.
import van from "vanjs-core";
import "./styles/tokens.css";
import "./styles/controls.css";
import { initSolver } from "../analyze";
import { modelModule, exportName, modelName } from "virtual:awatif-app-config";
import { normalize, pickConfig } from "./model";
import { parseId } from "./uiData";
import { EMPTY_SELECTION, createAppState, hoverText } from "./state";
import { getLayout } from "./layout/getLayout";
import { getToolbar } from "./toolbar/getToolbar";
import { getTree } from "./tree/getTree";
import { getTools } from "./tools/getTools";
import { getAssign } from "./assign/getAssign";
import { getInspector } from "./inspector/getInspector";
import { getResults } from "./results/getResults";
import { getDisplay, getLegendOverlay, getViewPanel } from "./display/getDisplay";
import { getAnalysisStatus } from "./analysisStatus/getAnalysisStatus";
import { setupUndo } from "./undo/setupUndo";
import { getViewer } from "./viewer/getViewer";

const config = pickConfig(modelModule, exportName);
const initialModel = normalize(config);
await initSolver();
const state = createAppState(config, modelName);

document.title = `${modelName} · Awatif`;

const viewportEl = document.createElement("div");
viewportEl.id = "viewport";
viewportEl.style.cssText = "position:absolute;inset:0;background:var(--viewport)";

const shell = getLayout({
  state,
  toolbar: getToolbar(state),
  left: [getTree(state), getTools(state)],
  right: [getAssign(state), getInspector(state)],
  bottom: getResults(state),
  statusbar: getAnalysisStatus(state),
  viewport: viewportEl,
  topLeft: getViewPanel(state),
  topRight: getDisplay(state),
  bottomLeft: getLegendOverlay(state),
});

const root = document.getElementById("root")!;
root.replaceChildren(shell);

// Mount three.js viewer after the layout shell is in the DOM so dimensions are valid
const viewer = getViewer(viewportEl, initialModel, {
  geometryKind: state.kindOf,
  workPlane: state.workPlane,
  workPlaneOffset: state.workPlaneOffset,
  onSelect: (id: string | null) => state.select(id),
  onSelectionChange: (sel: any) => state.changeSelection(sel),
  onHover: (id: string | null) => (state.hoverId.val = id),
  hoverInfo: (id: string | null) => hoverText(id, state.summary.val),
  onModeExit: () => (state.mode.val = { mode: "view", entry: null }),
  onAssign: (ids: number[], add: boolean) => {
    const p = parseId(state.mode.val.entry);
    if (!p || p.kind !== "entry") return;
    state.assignGeometryToEntry(p.field, p.index, ids, add);
  },
  onEdit: (op: any) => state.applyViewerEdit(op),
});

state.setViewer(viewer);
viewer.setLoadSelection(state.activeLoad.val);
if ((window as any).onViewerReady) (window as any).onViewerReady(viewportEl, viewer);

// Sync reactive state -> three.js viewer
van.derive(() => {
  const mode = state.mode.val;
  const selId = state.selId.val;
  viewer.select(mode.mode === "assign" ? mode.entry : selId);
});

van.derive(() => {
  const mode = state.mode.val;
  const sel = state.selection.val;
  viewer.setSelection(mode.mode === "assign" ? EMPTY_SELECTION : sel);
});

van.derive(() => {
  viewer.setSelectionFilter(state.filter.val);
});

van.derive(() => {
  const mode = state.mode.val;
  const p = parseId(mode.entry);
  const entry = p && p.kind === "entry" ? state.model.val[p.field]?.[p.index] : null;
  viewer.setMode(mode.mode, { kind: entry ? state.kindOf(entry) : undefined });
});

van.derive(() => {
  viewer.setLoadSelection(state.activeLoad.val);
});

van.derive(() => {
  const d = state.display.val;
  viewer.setDisplay({ extrude: d.extrude, loads: d.loads, loadLabels: d.loadLabels });
});

van.derive(() => {
  const v = state.view.val;
  viewer.setView(v);
});

van.derive(() => {
  const results = state.results.val;
  const d = state.display.val;
  const ok = results.status?.success;
  viewer.setResults(
    ok
      ? {
          nodes: results.nodes,
          elements: results.elements,
          displacements: results.displacements,
          reactions: results.reactions,
          internalForces: results.internalForces,
          lineToElements: results.geometryMapping?.lineToElements,
        }
      : null,
    {
      deformed: d.deformed,
      reactions: d.reactions,
      scale: d.scale,
      diagram: d.diagram || null,
      diagramScale: d.diagramScale,
      diagramLabels: d.diagramLabels,
    },
  );
  state.diagram.val = viewer.diagramRange() ?? null;
});

setupUndo(state);
