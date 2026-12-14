// Live Awatif app entry point: starts the solver worker, wires reactive state, three.js viewer, and lit-html UI.
import van from "vanjs-core";
import "./styles/tokens.css";
import "./styles/controls.css";
import { modelModule, exportName, modelName } from "virtual:awatif-app-config";
import { normalize, pickConfig } from "./model";
import { parseId } from "./uiData";
import { EMPTY_SELECTION, createAppState, hoverText } from "./state";
import { createSolver } from "./solver/createSolver";
import { getLayout } from "./layout/getLayout";
import { getToolbar } from "./toolbar/getToolbar";
import { getModelPanel } from "./modelPanel/getModelPanel";
import { getResultsPanel } from "./resultsPanel/getResultsPanel";
import { getTables } from "./resultsPanel/getTables";
import { getHint, getLegendOverlay, getModeControls, getResultControls, getViewControls } from "./display/getDisplay";
import { setupUndo } from "./undo/setupUndo";
import { lineStatuses } from "./checks";
import { getViewer } from "./viewer/getViewer";

// The theme follows the system, as in Awatif's other tools; the viewer watches data-theme
const darkScheme = matchMedia("(prefers-color-scheme: dark)");
const applyTheme = () => (document.documentElement.dataset.theme = darkScheme.matches ? "dark" : "light");
applyTheme();
darkScheme.addEventListener("change", applyTheme);

const config = pickConfig(modelModule, exportName);
const initialModel = normalize(config);
const root = document.getElementById("root")!;

// The first solve runs before the app opens: say so instead of showing a blank page
const opening = document.createElement("p");
opening.className = "ui";
opening.style.cssText = "margin:0;padding:var(--space-4)";
opening.textContent = "Running the analysis…";
root.replaceChildren(opening);
const state = await createAppState(config, modelName, createSolver());

document.title = `${modelName} · Awatif`;

const viewportEl = document.createElement("div");
viewportEl.id = "viewport";
viewportEl.style.cssText = "position:absolute;inset:0;background:var(--viewport)";

const shell = getLayout({
  state,
  toolbar: getToolbar(state),
  left: getModelPanel(state),
  right: getResultsPanel(state),
  bottom: getTables(state),
  viewport: viewportEl,
  overlays: {
    tl: getViewControls(state),
    tr: getResultControls(state),
    bl: getLegendOverlay(state),
    br: getModeControls(state),
    bc: getHint(state),
  },
});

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

// Members coloured by utilization when that is the result shown
van.derive(() => {
  const d = state.display.val;
  const summary = state.summary.val;
  viewer.setLineStatus(d.utilization && !d.deformed && !d.diagram ? lineStatuses(summary) : null);
});

setupUndo(state);
