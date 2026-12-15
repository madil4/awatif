// Header: logo (links to awatif.co), Beta badge, model name, the load being viewed, analysis status while it runs or when it failed, and Undo.
import van from "vanjs-core";
import { html, nothing, render } from "lit-html";
import { button, select, statusBadge } from "../controls";
import { loadSelectionOptions } from "../uiData";
import type { AppState } from "../state";

// The Awatif mark (website logo.svg), drawn in the brand colour so it follows the theme
const LOGO_PATHS = [
  "M2,29.14l9.86-16.87c1.86,3.34,4.56,7.62,3.34,11.57a7.61,7.61,0,0,1-2.61,3.68,7.78,7.78,0,0,1-5,1.61c-1.48,0-3,0-4.47,0A4.5,4.5,0,0,0,2,29.14Z",
  "M12.86,10.43l5.71-10L35.12,29.14H31a13.92,13.92,0,0,1-8.44-3.54,18.23,18.23,0,0,1-3.44-4.5c-.55-.92-1.08-1.85-1.61-2.79-1.25-2.21-2.56-4.39-3.85-6.58Z",
];

export function getToolbar(state: AppState): HTMLElement {
  const el = document.createElement("div");
  el.className = "sv-toolbar";

  van.derive(() => {
    const model = state.model.val;
    const modelName = state.modelName.val;
    const activeLoad = state.activeLoad.val;
    const hasHistory = state.historyLen.val > 0;
    const status = state.results.val.status ?? ({} as any);
    const failed = !!state.engineError.val || !status.success;
    const analyzing = state.analyzing.val;
    const loadOptions = [{ value: "", label: "All loads" }, ...loadSelectionOptions(model)];

    render(
      html`
        <a
          href="https://awatif.co/"
          target="_blank"
          rel="noopener"
          title="awatif.co"
          class="sv-toolbar__brand"
        >
          <svg viewBox="0 -3 35 35" aria-hidden="true" style="width:22px;height:22px;flex:none;fill:var(--brand)">
            <path d=${LOGO_PATHS[0]}></path>
            <path d=${LOGO_PATHS[1]}></path>
          </svg>
          <span class="h3 sv-wordmark">Awatif</span>
        </a>
        <span class="caption sv-badge sv-toolbar__beta" title="Beta: results may be wrong. Check them independently before relying on them.">Beta</span>
        <span class="sv-toolbar__sep"></span>
        <span class="h3 sv-product" title=${modelName}>${modelName}</span>
        ${select({
          ariaLabel: "Load case or combination",
          className: "sv-select--chip sv-toolbar__load",
          options: loadOptions,
          value: activeLoad ?? "",
          onChange: (v) => state.chooseLoad(v),
        })}
        ${analyzing ? statusBadge("info", "Running") : failed ? statusBadge("fail", "Analysis failed") : nothing}
        <span class="sv-toolbar__spacer"></span>
        <span class="sv-toolbar__group">
          ${button({
            size: "sm",
            variant: "ghost",
            disabled: !hasHistory,
            title: "Undo (Ctrl+Z)",
            onClick: () => state.undo(),
            content: "Undo",
          })}
        </span>
      `,
      el,
    );
  });

  return el;
}
