// Left sidebar (bottom): Tools panel listing community tools from the awatif.co tools index.
// Read-only for now; each row has an actions slot reserved for install and related controls.
import van from "vanjs-core";
import { html, nothing, render } from "lit-html";
import { button, chevronOpen, hint } from "../controls";
import type { AppState } from "../state";

export type ToolEntry = { name: string; repo: string; description?: string };

type ToolsStatus =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; tools: ToolEntry[] }
  | { status: "error"; error: string };

// Served by serve.ts, which proxies https://awatif.co/tools/index.json (no CORS upstream)
const TOOLS_ENDPOINT = "/__awatif/tools";

function parseIndex(data: unknown): ToolEntry[] {
  const list = (data as { tools?: unknown })?.tools;
  if (!Array.isArray(list)) throw new Error("Tools index has no tools list");
  return list
    .filter((t: any) => t && typeof t.name === "string" && typeof t.repo === "string")
    .map((t: any) => ({
      name: t.name,
      repo: t.repo,
      description: typeof t.description === "string" ? t.description : undefined,
    }));
}

export function getTools(state: AppState): HTMLElement {
  const el = document.createElement("section");
  el.className = "sv-panel sv-panel--flush";

  const data = van.state<ToolsStatus>({ status: "idle" });

  async function load() {
    data.val = { status: "loading" };
    try {
      const res = await fetch(TOOLS_ENDPOINT);
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
      data.val = { status: "ready", tools: parseIndex(body) };
    } catch (e) {
      data.val = { status: "error", error: e instanceof Error ? e.message : String(e) };
    }
  }

  van.derive(() => {
    const isOpen = state.layout.val.panels.tools !== false;
    const d = data.val;
    el.classList.toggle("is-collapsed", !isOpen);

    // Fetch lazily, the first time the pane is open
    if (isOpen && d.status === "idle") queueMicrotask(load);

    const body =
      d.status === "ready"
        ? d.tools.length
          ? html`<ul class="sv-toollist">
              ${d.tools.map(
                (t) => html`<li class="sv-toollist__row">
                  <div class="sv-toollist__main">
                    <span class="ui-strong sv-toollist__name">${t.name}</span>
                    ${t.description ? html`<p class="caption sv-toollist__desc">${t.description}</p>` : nothing}
                    <a class="caption sv-toollist__link" href=${t.repo} target="_blank" rel="noopener noreferrer"
                      >${t.repo.replace(/^https?:\/\/(www\.)?/, "")}</a
                    >
                  </div>
                  <div class="sv-toollist__actions"></div>
                </li>`,
              )}
            </ul>`
          : hint("No tools available")
        : d.status === "error"
          ? html`${hint(`Could not load tools: ${d.error}`)}
              <div class="sv-toollist__retry">
                ${button({ variant: "ghost", size: "sm", content: "Retry", onClick: load })}
              </div>`
          : hint("Loading tools…");

    render(
      html`
        <header class="sv-panel__head">
          <button
            type="button"
            class="sv-panel__toggle"
            aria-expanded=${String(isOpen)}
            @click=${() => state.setPanel("tools", !isOpen)}
          >
            ${chevronOpen(isOpen)}
            <span class="overline sv-caps">Tools</span>
          </button>
        </header>
        ${isOpen ? html`<div class="sv-panel__body">${body}</div>` : nothing}
      `,
      el,
    );
  });

  return el;
}
