// Live Awatif app entry point: starts the solver worker, wires reactive state, three.js viewer, and lit-html UI.
import van from "vanjs-core";
import "./styles/tokens.css";
import "./styles/controls.css";
import { modelModule, modelSource, exportName, modelName } from "virtual:awatif-app-config";
import { normalize, pickConfig } from "./model";
import { loadModelFile } from "./loadModelFile";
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
const state = await createAppState(config, modelName, createSolver(), modelSource);

van.derive(() => {
  document.title = `${state.modelName.val} · Awatif`;
});

async function openFile(file: File) {
  try {
    const { config: nextConfig, name, source } = await loadModelFile(file);
    await state.loadModel(nextConfig, name, { source, fit: true });
  } catch (e) {
    state.loadError.val = e instanceof Error ? e.message : String(e);
  }
}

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

// Full-window drop overlay for model.ts / .json files
const dropzone = document.createElement("div");
dropzone.className = "sv-dropzone";
const dropCard = document.createElement("div");
dropCard.className = "sv-dropzone__card h3";
dropCard.textContent = "Drop model.ts to run";
dropzone.appendChild(dropCard);
root.appendChild(dropzone);

let dragDepth = 0;
const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes("Files");
window.addEventListener("dragenter", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  if (++dragDepth === 1) dropzone.classList.add("is-active");
});
window.addEventListener("dragover", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
});
window.addEventListener("dragleave", () => {
  if (dragDepth > 0 && --dragDepth === 0) dropzone.classList.remove("is-active");
});
window.addEventListener("drop", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  dropzone.classList.remove("is-active");
  const file = e.dataTransfer?.files?.[0];
  if (file) openFile(file);
});

// Dismissible banner when a dropped/opened file fails to load
const errorBanner = document.createElement("div");
errorBanner.className = "sv-toast";
errorBanner.setAttribute("role", "alert");
const errorText = document.createElement("span");
errorText.className = "ui sv-toast__text";
const errorClose = document.createElement("button");
errorClose.type = "button";
errorClose.className = "sv-btn sv-btn--ghost sv-btn--sm";
errorClose.setAttribute("aria-label", "Dismiss error");
errorClose.textContent = "Dismiss";
errorClose.addEventListener("click", () => (state.loadError.val = null));
errorBanner.append(errorText, errorClose);
root.appendChild(errorBanner);
van.derive(() => {
  const err = state.loadError.val;
  errorText.textContent = err ?? "";
  errorBanner.classList.toggle("is-visible", !!err);
});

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
  const ok = results.status?.success && !state.engineError.val;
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
