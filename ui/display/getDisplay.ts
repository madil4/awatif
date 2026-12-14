// Controls floating on the 3D view: the view (top left), the result and what to show (top right),
// the legend (bottom left), Select | Draw and Fit (bottom right), and the hint while drawing (bottom centre).
import van from "vanjs-core";
import { html, nothing, render } from "lit-html";
import { button, checkbox, chevron, contourLegend, cx, select } from "../controls";
import { LINE_RESULTS, PLANE_NORMAL, num, type AppState } from "../state";
import { lineStatuses } from "../checks";

const seg = (on: boolean, content: unknown, onClick: () => void, title?: string) =>
  html`<button type="button" class=${cx("ui sv-seg__btn", on && "is-on")} aria-pressed=${String(on)} title=${title ?? nothing} @click=${onClick}>
    ${content}
  </button>`;

export function getViewControls(state: AppState): HTMLElement {
  const el = document.createElement("div");
  el.style.cssText = "display:flex;align-items:center;gap:var(--space-2)";

  van.derive(() => {
    void state.model.val;
    const view = state.view.val;
    const locs = view ? state.planeLocations(view.plane) : [];
    const axisName = view ? PLANE_NORMAL[view.plane].toUpperCase() : "";
    const at = locs.find((l) => Math.abs(l.value - (view?.offset ?? 0)) < 1e-9);

    render(
      html`<div class="sv-seg" role="group" aria-label="View">
          ${seg(!view, "3D", () => state.choosePlane(null))}
          ${(["XY", "XZ", "YZ"] as const).map((pl) => seg(view?.plane === pl, pl, () => state.choosePlane(pl), `${pl} plane`))}
        </div>
        ${view
          ? html`<div class="sv-seg" role="group" aria-label="${axisName} location">
              ${seg(false, chevron("left"), () => state.stepPlane(-1), "Previous location")}
              ${select({
                ariaLabel: `${axisName} location`,
                className: "sv-select--bare",
                options: [
                  ...(at ? [] : [{ value: String(view.offset), label: `${axisName} = ${num(view.offset)} m` }]),
                  ...locs.map((l) => ({ value: String(l.value), label: `${axisName} = ${num(l.value)} m${l.id ? ` (${l.id})` : ""}` })),
                ],
                value: String(at?.value ?? view.offset),
                onChange: (v) => (state.view.val = { ...view, offset: Number(v) }),
              })}
              ${seg(false, chevron("right"), () => state.stepPlane(1), "Next location")}
            </div>`
          : nothing}`,
      el,
    );
  });

  return el;
}

export function getResultControls(state: AppState): HTMLElement {
  const el = document.createElement("div");
  el.style.cssText = "display:flex;align-items:flex-start;gap:var(--space-2)";
  const showOpen = van.state(false);

  // Close the Show menu on a click elsewhere
  document.addEventListener("pointerdown", (e) => {
    if (showOpen.val && !el.contains(e.target as Node)) showOpen.val = false;
  });

  van.derive(() => {
    const d = state.display.val;
    const open = showOpen.val;
    const hasChecks = lineStatuses(state.summary.val).size > 0;
    const result = d.deformed ? "deformed" : d.diagram ? d.diagram : d.utilization && hasChecks ? "utilization" : "";
    const set = (patch: Partial<typeof d>) => (state.display.val = { ...d, ...patch });
    const toggle = (label: string, checked: boolean, patch: (v: boolean) => Partial<typeof d>) =>
      checkbox({ label, checked, onChange: (v) => set(patch(v)) });

    render(
      html`${select({
          ariaLabel: "Result",
          className: "sv-select--float",
          options: [
            { value: "", label: "No result" },
            ...(hasChecks ? [{ value: "utilization", label: "Utilization" }] : []),
            { value: "deformed", label: "Deformed shape" },
            { label: "Internal forces", options: LINE_RESULTS.map((r) => ({ value: r.value, label: `${r.label} (${r.value})` })) },
          ],
          value: result,
          onChange: (v) =>
            set({ utilization: v === "utilization", deformed: v === "deformed", diagram: v === "deformed" || v === "utilization" ? "" : v }),
        })}
        <div class="sv-menu">
          <button type="button" class="ui sv-float-btn" aria-expanded=${String(open)} @click=${() => (showOpen.val = !open)}>
            Show ${chevron("down")}
          </button>
          ${open
            ? html`<div class="sv-menu__list" role="group" aria-label="Show">
                ${toggle("Loads", d.loads, (v) => ({ loads: v }))}
                ${toggle("Reactions", d.reactions, (v) => ({ reactions: v }))}
                ${toggle("Values", d.loadLabels || d.diagramLabels, (v) => ({ loadLabels: v, diagramLabels: v }))}
                ${toggle("Sections", d.extrude, (v) => ({ extrude: v }))}
              </div>`
            : nothing}
        </div>`,
      el,
    );
  });

  return el;
}

export function getModeControls(state: AppState): HTMLElement {
  const el = document.createElement("div");
  el.style.cssText = "display:flex;align-items:center;gap:var(--space-2)";

  van.derive(() => {
    const mode = state.mode.val.mode;
    render(
      html`${button({
          size: "sm",
          variant: "ghost",
          className: "sv-float-btn",
          title: "Fit the model in view (double-click)",
          onClick: () => state.getViewerInstance()?.fit(),
          content: "Fit",
        })}
        <div class="sv-seg" role="group" aria-label="Tool">
          ${seg(mode !== "edit", "Select", () => (state.mode.val = { mode: "view", entry: null }))}
          ${seg(mode === "edit", "Draw", () => (state.mode.val = { mode: mode === "edit" ? "view" : "edit", entry: null }), "Add and move points and lines")}
        </div>`,
      el,
    );
  });

  return el;
}

export function getHint(state: AppState): HTMLElement {
  const el = document.createElement("div");
  van.derive(() => {
    const mode = state.mode.val.mode;
    const text =
      mode === "edit"
        ? "Click to add a point · drag a point to move it · click a point then another to draw a line · right-click deletes"
        : mode === "assign"
          ? "Drag left to right to add, right to left to remove · click toggles one · Esc to finish"
          : "";
    el.style.display = text ? "" : "none";
    render(text ? html`<p class="caption sv-float-hint">${text}</p>` : nothing, el);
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
    const statuses = lineStatuses(summary);

    if (d.utilization && !d.deformed && !d.diagram && statuses.size) {
      const count = (st: string) => [...statuses.values()].filter((v) => v === st).length;
      el.style.display = "";
      render(
        html`<figure class="sv-legend">
          <figcaption class="sv-legend__head"><span class="ui-strong">Utilization</span></figcaption>
          ${[
            ["pass", "Pass", "up to 0.90", count("ok")],
            ["near", "Near limit", "0.90 to 1.00", count("warn")],
            ["fail", "Fail", "over 1.00", count("fail")],
          ].map(
            ([tok, word, range, n]) => html`<div class="sv-legend__row caption">
              <i style="background:var(--elem-${tok})"></i><span class="ui">${word}</span>
              <span class="sv-legend__unit">${range}</span><b>${n}</b>
            </div>`,
          )}
        </figure>`,
        el,
      );
    } else if (lineResult && summary && diagram?.key === lineResult.value && (diagram.min || diagram.max)) {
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
