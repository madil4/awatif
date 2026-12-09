// Left sidebar: Model tree panel with Add menu and collapsible tree groups.
import van from "vanjs-core";
import { html, nothing, render, type TemplateResult } from "lit-html";
import { chevronOpen, collapseButton, cx, select } from "../controls";
import { COMPONENT_FIELDS, FIELD_LABELS } from "../model";
import { buildTree, type SelectOption, type TreeNode } from "../uiData";
import type { AppState } from "../state";

export function getTree(state: AppState): HTMLElement {
  const el = document.createElement("section");
  el.className = "sv-panel sv-panel--flush";

  const expanded = van.state<Record<string, boolean>>({});
  let lastGroupKey = "";

  const toggle = (id: string) => {
    expanded.val = { ...expanded.val, [id]: !expanded.val[id] };
  };

  function renderNodes(nodes: TreeNode[], depth: number, selectedId: string | null, exp: Record<string, boolean>): TemplateResult[] {
    return nodes.map((n) => {
      const has = !!(n.children && n.children.length);
      const open = !!exp[n.id];
      const sel = selectedId === n.id;
      const activate = () => {
        if (has) toggle(n.id);
        if (!n.group) state.select(n.id);
      };
      return html`<li role="none">
        <div
          role="treeitem"
          aria-level=${depth + 1}
          aria-selected=${n.group ? nothing : String(sel)}
          aria-expanded=${has ? String(open) : nothing}
          tabindex="0"
          class=${cx("sv-tree__row", sel && "is-selected", n.group && "is-group")}
          style="padding-left: calc(var(--space-2) + ${depth * 16}px)"
          @click=${activate}
          @keydown=${(e: KeyboardEvent) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              activate();
            } else if (e.key === "ArrowRight" && has && !open) {
              e.preventDefault();
              toggle(n.id);
            } else if (e.key === "ArrowLeft" && has && open) {
              e.preventDefault();
              toggle(n.id);
            }
          }}
        >
          ${has ? chevronOpen(open) : html`<span class="sv-tree__spacer"></span>`}
          <span class=${cx(n.group ? "overline sv-caps" : sel ? "ui-strong" : "ui", "sv-tree__label")}>${n.label}</span>
          ${n.meta != null ? html`<span class="caption sv-tree__meta">${n.meta}</span>` : nothing}
        </div>
        ${has && open ? html`<ul role="group" class="sv-tree__group">${renderNodes(n.children!, depth + 1, selectedId, exp)}</ul>` : nothing}
      </li>`;
    });
  }

  van.derive(() => {
    const model = state.model.val;
    const mode = state.mode.val;
    const selId = mode.mode === "assign" ? mode.entry : state.selId.val;
    const tree = buildTree(model);

    // Default-expand every top-level group except "geometry" whenever top-level groups change
    const groupKey = tree.map((g) => g.id).join(",");
    if (groupKey !== lastGroupKey) {
      lastGroupKey = groupKey;
      const init: Record<string, boolean> = {};
      tree.forEach((g) => {
        if (g.id !== "geometry") init[g.id] = true;
      });
      expanded.val = init;
    }

    const exp = expanded.val;
    const addOptions: SelectOption[] = [
      { value: "", label: "Add" },
      {
        label: "Loading",
        options: [
          { value: "case", label: "Load case" },
          ...(model.loadCases.length ? [{ value: "combo", label: "Load combination" }] : []),
        ],
      },
      ...COMPONENT_FIELDS.map((f) => ({
        label: FIELD_LABELS[f],
        options: [...state.templatesOf(f).keys()].map((id: string) => ({
          value: `${f}|${id}`,
          label: state.templateLabel(id),
        })),
      })).filter((g) => g.options.length),
    ];

    render(
      html`
        <header class="sv-panel__head">
          <h2 class="sv-panel__title overline sv-caps">Model</h2>
          <div class="sv-panel__actions">
            ${select({
              ariaLabel: "Add to model",
              options: addOptions,
              value: "",
              onChange: (v) => state.addItem(v),
            })}
            ${collapseButton({
              dir: "left",
              label: "Hide model tree",
              onClick: () => state.setCollapsed("left", true),
            })}
          </div>
        </header>
        <div class="sv-panel__body">
          <ul role="tree" class="sv-tree">
            ${renderNodes(tree, 0, selId, exp)}
          </ul>
        </div>
      `,
      el,
    );
  });

  return el;
}
