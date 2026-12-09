// Bottom status bar: analysis status badge, warnings, max displacement, view, selection, hover, hint, units.
import van from "vanjs-core";
import { html, nothing, render } from "lit-html";
import { statusBadge } from "../controls";
import { KINDS, PLANE_NORMAL, num, type AppState } from "../state";

export function getAnalysisStatus(state: AppState): HTMLElement {
  const el = document.createElement("div");
  el.style.cssText = "display:flex;align-items:center;gap:var(--space-4);flex:1;min-width:0";

  van.derive(() => {
    const results = state.results.val;
    const summary = state.summary.val;
    const engineError = state.engineError.val;
    const mode = state.mode.val;
    const view = state.view.val;
    const selId = state.selId.val;
    const selection = state.selection.val;
    const hoverId = state.hoverId.val;
    const selCount = KINDS.reduce((n, k) => n + selection[k].length, 0);
    const editing = mode.mode === "edit";

    const status = results.status ?? ({} as any);
    let badge;
    if (engineError) badge = statusBadge("fail", `Failed: ${engineError}`);
    else if (status.loading) badge = statusBadge("info", "Running");
    else if (!status.success) badge = statusBadge("fail", `Failed: ${status.error ?? "analysis error"}`);
    else badge = statusBadge("ok", `Analysed${status.iterations ? ` (${status.iterations} iterations)` : ""}`);

    const hintText =
      mode.mode === "assign"
        ? "Box left to right adds, right to left removes; right-click or Esc to finish"
        : editing
          ? "Drag a point to move it, click to add a point, click a point then a target to draw a line, right-click to delete"
          : view
            ? "Drag or right-drag to pan, scroll to zoom, Shift+drag to box-select, double-click to fit"
            : "Drag to orbit, right-drag to pan, scroll to zoom, Shift+drag to box-select, double-click to fit";

    const maxU = summary?.maxDisplacement;

    render(
      html`
        ${badge}
        ${status.unassignedLines?.length && !engineError
          ? statusBadge("warn", `No design entry: lines ${status.unassignedLines.join(", ")}`)
          : nothing}
        ${maxU && maxU.u > 0 ? html`<span class="data">Max displacement ${num(maxU.u, 5)} m</span>` : nothing}
        <span>${view ? `View: ${view.plane} @ ${PLANE_NORMAL[view.plane].toUpperCase()} = ${num(view.offset)} m` : "View: 3D"}</span>
        <span>${selId ? `Selected: ${selId}` : selCount ? `Selected: ${selCount} items` : "Nothing selected"}</span>
        ${hoverId ? html`<span style="color:var(--ink-muted)">Hover: ${hoverId}</span>` : nothing}
        <span style="flex:1"></span>
        <span style="color:var(--ink-muted)">${hintText}</span>
        <span>Units: m, kN</span>
      `,
      el,
    );
  });

  return el;
}
