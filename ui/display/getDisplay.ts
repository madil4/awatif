// Viewport floating overlays: View plane selector (top-left), Display options (top-right), Contour legend (bottom-left).
import van from "vanjs-core";
import { html, nothing, render } from "lit-html";
import { keyed } from "lit-html/directives/keyed.js";
import { button, checkbox, chevron, contourLegend, panel, select } from "../controls";
import { LINE_RESULTS, PLANE_NORMAL, asNumber, num, type AppState } from "../state";

const FLOATING_STYLE = "box-shadow:var(--shadow-float);border-radius:var(--radius-md);min-width:200px;max-width:280px";

export function getViewPanel(state: AppState): HTMLElement {
  const el = document.createElement("div");
  el.className = "ui";
  el.style.cssText = FLOATING_STYLE;

  van.derive(() => {
    void state.model.val;
    const view = state.view.val;
    const open = state.layout.val.panels.view !== false;
    const locs = view ? state.planeLocations(view.plane) : [];
    const axisName = view ? PLANE_NORMAL[view.plane].toUpperCase() : "";

    render(
      panel({
        title: "View",
        collapsible: true,
        open,
        onToggle: (v) => state.setPanel("view", v),
        body: html`<div style="display:flex;flex-direction:column;gap:var(--space-2)">
          <div style="display:flex;gap:var(--space-1)">
            ${button({
              size: "sm",
              variant: "ghost",
              pressed: !view,
              onClick: () => state.choosePlane(null),
              content: "3D",
            })}
            ${(["XY", "XZ", "YZ"] as const).map((pl) =>
              button({
                size: "sm",
                variant: "ghost",
                pressed: view?.plane === pl,
                title: `${pl} plane`,
                onClick: () => state.choosePlane(pl),
                content: pl,
              }),
            )}
          </div>
          ${view
            ? html`
                <div style="display:flex;align-items:center;gap:var(--space-1)">
                  <span class="ui" style="color:var(--ink-muted)">${axisName} =</span>
                  ${select({
                    ariaLabel: `${axisName} location`,
                    options: [
                      ...(locs.some((l) => Math.abs(l.value - view.offset) < 1e-9)
                        ? []
                        : [{ value: String(view.offset), label: `${num(view.offset)} m` }]),
                      ...locs.map((l) => ({
                        value: String(l.value),
                        label: `${num(l.value)} m${l.id ? ` (${l.id})` : ""}`,
                      })),
                    ],
                    value: String(locs.find((l) => Math.abs(l.value - view.offset) < 1e-9)?.value ?? view.offset),
                    onChange: (v) => (state.view.val = { ...view, offset: Number(v) }),
                  })}
                  ${button({
                    size: "sm",
                    variant: "ghost",
                    title: "Previous location",
                    ariaLabel: "Previous location",
                    onClick: () => state.stepPlane(-1),
                    content: chevron("down"),
                  })}
                  ${button({
                    size: "sm",
                    variant: "ghost",
                    title: "Next location",
                    ariaLabel: "Next location",
                    onClick: () => state.stepPlane(1),
                    content: chevron("up"),
                  })}
                </div>
                <div style="display:flex;align-items:center;gap:var(--space-1)">
                  <span class="caption" style="color:var(--ink-muted)">At</span>
                  ${keyed(
                    String(view.offset),
                    html`<input
                      class="sv-input data is-num"
                      .value=${String(view.offset)}
                      aria-label="${axisName} location in m"
                      @keydown=${(e: KeyboardEvent) => {
                        if (e.key !== "Enter") return;
                        const v = asNumber((e.target as HTMLInputElement).value);
                        if (v !== null) state.view.val = { ...view, offset: v };
                      }}
                      @blur=${(e: FocusEvent) => {
                        const v = asNumber((e.target as HTMLInputElement).value);
                        if (v !== null && v !== view.offset) state.view.val = { ...view, offset: v };
                      }}
                    />`,
                  )}
                  <span class="caption" style="color:var(--ink-muted)">m</span>
                </div>
                <span class="caption" style="color:var(--ink-muted)">
                  Off-plane items are faint and not picked. Edit geometry draws on this plane.
                </span>
              `
            : nothing}
        </div>`,
      }),
      el,
    );
  });

  return el;
}

export function getDisplay(state: AppState): HTMLElement {
  const el = document.createElement("div");
  el.className = "ui";
  el.style.cssText = FLOATING_STYLE;

  van.derive(() => {
    void state.results.val;
    void state.diagram.val;
    const d = state.display.val;
    const open = state.layout.val.panels.display !== false;
    const scale = state.getViewerInstance()?.deformationScale() ?? 0;

    const toggle = (key: "extrude" | "deformed" | "reactions" | "loads" | "loadLabels" | "diagramLabels", label: string) =>
      checkbox({
        checked: d[key],
        label,
        onChange: (v) => (state.display.val = { ...d, [key]: v }),
      });

    render(
      panel({
        title: "Display",
        collapsible: true,
        open,
        onToggle: (v) => state.setPanel("display", v),
        body: html`<div style="display:flex;flex-direction:column;gap:var(--space-2)">
          ${toggle("extrude", "Extrude sections")}
          ${toggle("deformed", "Deformed shape")}
          ${toggle("reactions", "Reactions")}
          ${toggle("loads", "Loads")}
          ${d.loads ? toggle("loadLabels", "Load values") : nothing}
          ${d.deformed
            ? select({
                ariaLabel: "Deformation scale",
                options: [0.5, 1, 2, 5, 10].map((v) => ({ value: String(v), label: `Scale ×${v}` })),
                value: String(d.scale),
                onChange: (v) => (state.display.val = { ...d, scale: Number(v) }),
              })
            : nothing}
          ${d.deformed && scale
            ? html`<span class="caption" style="color:var(--ink-muted)">Displacements drawn ×${num(scale, 0)}</span>`
            : nothing}
          <div style="display:flex;flex-direction:column;gap:var(--space-1)">
            <span class="caption" style="color:var(--ink-muted)">Line results</span>
            ${select({
              ariaLabel: "Line results",
              options: [{ value: "", label: "None" }, ...LINE_RESULTS.map((r) => ({ value: r.value, label: `${r.label} (${r.value})` }))],
              value: d.diagram,
              onChange: (v) => (state.display.val = { ...d, diagram: v }),
            })}
          </div>
          ${d.diagram
            ? html`
                ${select({
                  ariaLabel: "Diagram scale",
                  options: [0.25, 0.5, 1, 2, 4].map((v) => ({ value: String(v), label: `Diagram ×${v}` })),
                  value: String(d.diagramScale),
                  onChange: (v) => (state.display.val = { ...d, diagramScale: Number(v) }),
                })}
                ${toggle("diagramLabels", "Diagram values")}
              `
            : nothing}
        </div>`,
      }),
      el,
    );
  });

  return el;
}

export function getLegendOverlay(state: AppState): HTMLElement {
  const el = document.createElement("div");

  van.derive(() => {
    const d = state.display.val;
    const summary = state.summary.val;
    const diagram = state.diagram.val;
    const lineResult = LINE_RESULTS.find((r) => r.value === d.diagram);

    if (lineResult && summary && diagram?.key === lineResult.value && (diagram.min || diagram.max)) {
      const span = Math.max(Math.abs(diagram.min), Math.abs(diagram.max));
      el.style.display = "";
      render(
        contourLegend({
          title: lineResult.label,
          unit: lineResult.unit,
          scale: "diverging",
          min: -span,
          max: span,
          decimals: 2,
          height: 112,
          note: ["note" in lineResult ? lineResult.note : undefined, `Min ${num(diagram.min)}, max ${num(diagram.max)}`]
            .filter(Boolean)
            .join("\n"),
        }),
        el,
      );
    } else {
      el.style.display = "none";
      render(nothing, el);
    }
  });

  return el;
}
