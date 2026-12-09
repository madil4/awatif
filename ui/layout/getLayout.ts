// 6-region resizable, collapsible layout shell (AppShell).
// Mounts each region's HTMLElement once so the WebGL viewport never remounts.
import van from "vanjs-core";
import { html, render } from "lit-html";
import { chevronOpen } from "../controls";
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
  statusbar,
  viewport,
  topLeft,
  topRight,
  bottomLeft,
}: {
  state: AppState;
  toolbar: HTMLElement;
  left: HTMLElement | HTMLElement[];
  right: HTMLElement | HTMLElement[];
  bottom: HTMLElement;
  statusbar: HTMLElement;
  viewport: HTMLElement;
  topLeft?: HTMLElement;
  topRight?: HTMLElement;
  bottomLeft?: HTMLElement;
}): HTMLElement {
  const append = (parent: HTMLElement, child: HTMLElement | HTMLElement[]) => {
    if (Array.isArray(child)) child.forEach((c) => parent.appendChild(c));
    else parent.appendChild(child);
  };
  const shell = document.createElement("div");
  shell.className = "sv-shell";

  const header = document.createElement("header");
  header.className = "sv-shell__toolbar";
  header.appendChild(toolbar);

  const main = document.createElement("div");
  main.className = "sv-shell__main";

  // Left sidebar
  const leftAside = document.createElement("aside");
  leftAside.className = "sv-shell__side sv-shell__side--left";
  leftAside.setAttribute("aria-label", "Model tree");
  const leftBody = document.createElement("div");
  leftBody.className = "sv-shell__sidebody";
  append(leftBody, left);
  const leftRail = makeRail("left", "Model tree", () => state.setCollapsed("left", false));
  const leftResizer = makeResizer("right", "x", 1, 200, (px) => state.setSize("left", px));
  leftAside.append(leftRail, leftBody, leftResizer);

  // Center: viewport + bottom drawer
  const center = document.createElement("div");
  center.className = "sv-shell__center";

  const vp = document.createElement("main");
  vp.className = "sv-viewport";
  vp.setAttribute("aria-label", "Model view");
  const vpContent = document.createElement("div");
  vpContent.className = "sv-viewport__content";
  vpContent.appendChild(viewport);
  vp.appendChild(vpContent);

  const addSlot = (pos: "tl" | "tr" | "bl", el?: HTMLElement) => {
    if (!el) return;
    const slot = document.createElement("div");
    slot.className = `sv-viewport__slot sv-viewport__slot--${pos}`;
    slot.appendChild(el);
    vp.appendChild(slot);
  };
  addSlot("tl", topLeft);
  addSlot("tr", topRight);
  addSlot("bl", bottomLeft);

  const bottomSec = document.createElement("section");
  bottomSec.className = "sv-shell__bottom";
  bottomSec.setAttribute("aria-label", "Results");
  const bottomRail = makeRail("bottom", "Results", () => state.setCollapsed("bottom", false));
  const bottomResizer = makeResizer("top", "y", -1, 80, (px) => state.setSize("bottom", px));
  const bottomWrap = document.createElement("div");
  bottomWrap.style.cssText = "display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden";
  bottomWrap.appendChild(bottom);
  bottomSec.append(bottomRail, bottomResizer, bottomWrap);

  center.append(vp, bottomSec);

  // Right sidebar
  const rightAside = document.createElement("aside");
  rightAside.className = "sv-shell__side sv-shell__side--right";
  rightAside.setAttribute("aria-label", "Inspector");
  const rightBody = document.createElement("div");
  rightBody.className = "sv-shell__sidebody";
  append(rightBody, right);
  const rightRail = makeRail("right", "Inspector", () => state.setCollapsed("right", false));
  const rightResizer = makeResizer("left", "x", -1, 200, (px) => state.setSize("right", px));
  rightAside.append(rightRail, rightBody, rightResizer);

  main.append(leftAside, center, rightAside);

  const footer = document.createElement("footer");
  footer.className = "sv-shell__status caption";
  footer.appendChild(statusbar);

  shell.append(header, main, footer);

  // Reactively sync collapse states and custom dimensions
  van.derive(() => {
    const { collapsed, sizes } = state.layout.val;

    leftAside.classList.toggle("is-collapsed", collapsed.left);
    leftAside.style.width = collapsed.left ? "" : sizes.left ? `${sizes.left}px` : "var(--layout-left)";
    leftRail.style.display = collapsed.left ? "" : "none";
    leftBody.style.display = collapsed.left ? "none" : "";
    leftResizer.style.display = collapsed.left ? "none" : "";

    rightAside.classList.toggle("is-collapsed", collapsed.right);
    rightAside.style.width = collapsed.right ? "" : sizes.right ? `${sizes.right}px` : "var(--layout-right)";
    rightRail.style.display = collapsed.right ? "" : "none";
    rightBody.style.display = collapsed.right ? "none" : "";
    rightResizer.style.display = collapsed.right ? "none" : "";

    bottomSec.classList.toggle("is-collapsed", collapsed.bottom);
    bottomSec.style.height = collapsed.bottom ? "" : sizes.bottom ? `${sizes.bottom}px` : "var(--layout-bottom)";
    bottomRail.style.display = collapsed.bottom ? "" : "none";
    bottomWrap.style.display = collapsed.bottom ? "none" : "flex";
    bottomResizer.style.display = collapsed.bottom ? "none" : "";
  });

  return shell;
}
