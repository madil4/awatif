// Top toolbar: logo, model title, load selector, view/edit modes, undo, fit, region toggles, theme.
import van from "vanjs-core";
import { html, render } from "lit-html";
import logoUrl from "../styles/logo.svg?url";
import { button, select } from "../controls";
import { loadSelectionOptions } from "../uiData";
import type { AppState } from "../state";

export function getToolbar(state: AppState): HTMLElement {
  const el = document.createElement("div");
  el.style.cssText = "display:flex;align-items:center;gap:var(--space-2);flex:1;min-width:0";

  van.derive(() => {
    const model = state.model.val;
    const activeLoad = state.activeLoad.val;
    const mode = state.mode.val;
    const layout = state.layout.val;
    const hasHistory = state.historyLen.val > 0;
    const editing = mode.mode === "edit";
    const maximised = layout.collapsed.left && layout.collapsed.right && layout.collapsed.bottom;
    const loadOptions = [{ value: "", label: "All loads" }, ...loadSelectionOptions(model)];

    render(
      html`
        <img src=${logoUrl} alt="" style="height:var(--space-5);width:auto" />
        <span class="h3" style="white-space:nowrap">${state.modelName}</span>
        <span class="sv-toolbar__sep"></span>
        <span class="ui" style="white-space:nowrap">Linear static</span>
        ${select({
          ariaLabel: "Load selection",
          options: loadOptions,
          value: activeLoad ?? "",
          onChange: (v) => state.chooseLoad(v),
        })}
        <span class="sv-toolbar__sep"></span>
        ${button({
          size: "sm",
          variant: "ghost",
          pressed: !editing,
          onClick: () => (state.mode.val = { mode: "view", entry: null }),
          content: "Select",
        })}
        ${button({
          size: "sm",
          variant: "ghost",
          pressed: editing,
          onClick: () => (state.mode.val = { mode: editing ? "view" : "edit", entry: null }),
          content: "Edit geometry",
        })}
        <span class="sv-toolbar__spacer"></span>
        ${button({
          size: "sm",
          variant: "ghost",
          disabled: !hasHistory,
          onClick: () => state.undo(),
          content: "Undo",
        })}
        ${button({
          size: "sm",
          variant: "ghost",
          onClick: () => state.getViewerInstance()?.fit(),
          content: "Fit view",
        })}
        <span class="sv-toolbar__sep"></span>
        ${button({
          size: "sm",
          variant: "ghost",
          pressed: !layout.collapsed.left,
          title: "Show or hide the model tree",
          onClick: () => state.setCollapsed("left", !layout.collapsed.left),
          content: "Tree",
        })}
        ${button({
          size: "sm",
          variant: "ghost",
          pressed: !layout.collapsed.bottom,
          title: "Show or hide the results",
          onClick: () => state.setCollapsed("bottom", !layout.collapsed.bottom),
          content: "Results",
        })}
        ${button({
          size: "sm",
          variant: "ghost",
          pressed: !layout.collapsed.right,
          title: "Show or hide the assign panel and inspector",
          onClick: () => state.setCollapsed("right", !layout.collapsed.right),
          content: "Inspector",
        })}
        ${button({
          size: "sm",
          variant: "ghost",
          pressed: maximised,
          title: "Hide every panel (M)",
          onClick: () => state.toggleMaximise(),
          content: maximised ? "Restore" : "Maximise",
        })}
        <span class="sv-toolbar__sep"></span>
        ${button({
          size: "sm",
          variant: "ghost",
          onClick: () => {
            const r = document.documentElement;
            r.dataset.theme = r.dataset.theme === "dark" ? "light" : "dark";
          },
          content: "Theme",
        })}
      `,
      el,
    );
  });

  return el;
}
