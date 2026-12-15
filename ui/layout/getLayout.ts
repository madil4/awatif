// Layout shell: a slim header, then the Model card (inputs), the 3D view with the tables under it,
// and the Results card (outputs).
// The side cards and the tables can be resized and folded.
// Mounts each region's HTMLElement once so the WebGL viewport never remounts.
import van from "vanjs-core";
import { html, render } from "lit-html";
import { chevron, chevronOpen, cx } from "../controls";
import type { AppState } from "../state";

function makeResizer(
  edge: "left" | "right" | "top",
  axis: "x" | "y",
  sign: 1 | -1,
  min: number,
  onResize: (px: number) => void,
): HTMLElement {
  const el = document.createElement("div");
  el.className = `sv-resizer sv-resizer--${edge}`;
  el.setAttribute("role", "separator");
  el.setAttribute("aria-orientation", axis === "y" ? "horizontal" : "vertical");
  el.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    const parent = el.parentElement;
    if (!parent) return;
    const start = axis === "y" ? ev.clientY : ev.clientX;
    const size = axis === "y" ? parent.offsetHeight : parent.offsetWidth;
    const move = (e: PointerEvent) => {
      const d = (axis === "y" ? e.clientY : e.clientX) - start;
      onResize(Math.max(min, Math.round(size + d * sign)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
    };
    document.body.style.cursor = axis === "y" ? "row-resize" : "col-resize";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  });
  return el;
}

function makeRail(region: "left" | "right" | "bottom", label: string, onOpen: () => void): HTMLElement {
  const wrap = document.createElement("div");
  render(
    html`<button
      type="button"
      class="sv-rail sv-rail--${region}"
      title="Show ${label.toLowerCase()}"
      aria-label="Show ${label.toLowerCase()}"
      aria-expanded="false"
      @click=${onOpen}
    >
      ${chevronOpen(false)}
      <span class="overline sv-caps sv-rail__label">${label}</span>
    </button>`,
    wrap,
  );
  return wrap.firstElementChild as HTMLElement;
}

export function getLayout({
  state,
  toolbar,
  left,
  right,
  bottom,
  viewport,
  overlays,
}: {
  state: AppState;
  toolbar: HTMLElement;
  left: HTMLElement;
  right: HTMLElement;
  bottom: HTMLElement;
  viewport: HTMLElement;
  overlays: Partial<Record<"tl" | "tr" | "bl" | "br" | "bc", HTMLElement>>;
}): HTMLElement {
  const shell = document.createElement("div");
  shell.className = "sv-shell";

  const header = document.createElement("header");
  header.className = "sv-shell__toolbar";
  header.appendChild(toolbar);

  const main = document.createElement("div");
  main.className = "sv-shell__main";

  // A side card: its body, the rail shown when folded, and the drag handle on its inner edge
  const side = (region: "left" | "right", label: string, body: HTMLElement) => {
    const aside = document.createElement("aside");
    aside.className = `sv-shell__side sv-shell__side--${region}`;
    aside.setAttribute("aria-label", label);
    const inner = document.createElement("div");
    inner.className = "sv-shell__sidebody";
    inner.appendChild(body);
    const rail = makeRail(region, label, () => state.setCollapsed(region, false));
    const resizer =
      region === "left"
        ? makeResizer("right", "x", 1, 220, (px) => state.setSize("left", px))
        : makeResizer("left", "x", -1, 260, (px) => state.setSize("right", px));
    aside.append(rail, inner, resizer);
    return { aside, inner, rail, resizer };
  };
  const L = side("left", "Model", left);
  const R = side("right", "Results", right);

  // Centre: the 3D view only, with its floating controls
  const vp = document.createElement("main");
  vp.className = "sv-viewport";
  vp.setAttribute("aria-label", "Model view");
  const vpContent = document.createElement("div");
  vpContent.className = "sv-viewport__content";
  vpContent.appendChild(viewport);
  vp.appendChild(vpContent);

  const makeSlot = (pos: "tl" | "tr" | "bl" | "br" | "bc") => {
    const el = overlays[pos];
    if (!el) return null;
    // Legend (bl) and hint (bc) toggle display:none on their root element, so attach the slot class directly
    if (pos === "bl" || pos === "bc") {
      el.classList.add("sv-viewport__slot", `sv-viewport__slot--${pos}`);
      return el;
    }
    const slot = document.createElement("div");
    slot.className = `sv-viewport__slot sv-viewport__slot--${pos}`;
    slot.appendChild(el);
    return slot;
  };
  const topSlots = [makeSlot("tl"), makeSlot("tr")].filter(Boolean) as HTMLElement[];
  if (topSlots.length) {
    const topBar = document.createElement("div");
    topBar.className = "sv-viewport__top";
    topBar.append(...topSlots);
    vp.appendChild(topBar);
  }
  const bottomSlots = [makeSlot("bc"), makeSlot("bl"), makeSlot("br")].filter(Boolean) as HTMLElement[];
  if (bottomSlots.length) {
    const bottomBar = document.createElement("div");
    bottomBar.className = "sv-viewport__bottom";
    bottomBar.append(...bottomSlots);
    vp.appendChild(bottomBar);
  }

  // Under the 3D view: the result tables, resizable and foldable
  const bottomSec = document.createElement("section");
  bottomSec.className = "sv-shell__bottom";
  bottomSec.setAttribute("aria-label", "Tables");
  const bottomRail = makeRail("bottom", "Tables", () => state.setCollapsed("bottom", false));
  const bottomResizer = makeResizer("top", "y", -1, 80, (px) => state.setSize("bottom", px));
  const bottomWrap = document.createElement("div");
  bottomWrap.style.cssText = "display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden";
  bottomWrap.appendChild(bottom);
  bottomSec.append(bottomRail, bottomResizer, bottomWrap);
  const center = document.createElement("div");
  center.className = "sv-shell__center";
  center.append(vp, bottomSec);

  // Compact-screen backdrop and bottom dock bar (all panels collapsed by default on small screens)
  const backdrop = document.createElement("div");
  backdrop.className = "sv-shell__backdrop";
  backdrop.setAttribute("aria-hidden", "true");
  backdrop.addEventListener("click", () => {
    const open = state.compactPanel.val;
    if (open) state.setCollapsed(open, true);
  });

  const dock = document.createElement("nav");
  dock.className = "sv-dock";
  dock.setAttribute("aria-label", "Panels");
  const dockItems = [
    { region: "left", label: "Model" },
    { region: "right", label: "Results" },
    { region: "bottom", label: "Tables" },
  ] as const;

  window.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || !state.compact.val || !state.compactPanel.val) return;
    const target = ev.target as HTMLElement | null;
    if (target && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return;
    state.setCollapsed(state.compactPanel.val, true);
  });

  main.append(L.aside, center, R.aside, backdrop, dock);
  shell.append(header, main);

  // Reactively sync collapse states, compact overlays, and custom desktop widths
  van.derive(() => {
    const isCompact = state.compact.val;
    const openPanel = state.compactPanel.val;
    const { collapsed, sizes } = state.layout.val;

    shell.classList.toggle("is-compact", isCompact);
    backdrop.classList.toggle("is-visible", isCompact && openPanel !== null);

    for (const [region, s] of [["left", L], ["right", R]] as const) {
      const folded = isCompact ? openPanel !== region : collapsed[region];
      s.aside.classList.toggle("is-collapsed", folded);
      s.aside.style.width = isCompact || folded ? "" : sizes[region] ? `${sizes[region]}px` : `var(--layout-${region})`;
      s.rail.style.display = isCompact || !folded ? "none" : "";
      s.inner.style.display = folded ? "none" : "";
      s.resizer.style.display = isCompact || folded ? "none" : "";
    }
    const bottomFolded = isCompact ? openPanel !== "bottom" : collapsed.bottom;
    bottomSec.classList.toggle("is-collapsed", bottomFolded);
    bottomSec.style.height = isCompact || bottomFolded ? "" : sizes.bottom ? `${sizes.bottom}px` : "var(--layout-bottom)";
    bottomRail.style.display = isCompact || !bottomFolded ? "none" : "";
    bottomWrap.style.display = bottomFolded ? "none" : "flex";
    bottomResizer.style.display = isCompact || bottomFolded ? "none" : "";

    if (isCompact) {
      render(
        html`${dockItems.map(({ region, label }) => {
          const active = openPanel === region;
          return html`<button
            type="button"
            class=${cx("sv-dock__btn overline", active && "is-active")}
            aria-expanded=${String(active)}
            @click=${() => state.toggleCompactPanel(region)}
          >
            <span>${label}</span>
            ${chevron(active ? "down" : "up")}
          </button>`;
        })}`,
        dock,
      );
    }
  });

  return shell;
}
