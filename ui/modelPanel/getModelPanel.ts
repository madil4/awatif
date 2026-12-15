// Left card, the inputs: Find, the shared form for a multi-selection, and the model list
// whose selected item opens in place with its editable fields.
import van from "vanjs-core";
import { html, nothing, render, type TemplateResult } from "lit-html";
import { chevronOpen, collapseButton, cx, select } from "../controls";
import { COMPONENT_FIELDS, FIELD_LABELS, parseIdList } from "../model";
import { buildTree, parseId, type SelectOption, type TreeNode } from "../uiData";
import { EMPTY_SELECTION, KINDS, type AppState, type GeoKind } from "../state";
import { itemEditor } from "./itemEditor";
import { lineStatuses, worstStatus, type Status } from "../checks";

const STATUS_WORD: Record<string, string> = { ok: "Pass", warn: "Near limit", fail: "Fail" };
import { selectionForm } from "./selectionForm";

// The tree groups that hold an item, so selecting it in the view opens them
function ancestorsOf(id: string | null): string[] {
  const p = parseId(id);
  if (!p) return [];
  if (p.kind === "point" || p.kind === "line" || p.kind === "polygon") return ["geometry", `${p.kind}s`];
  if (p.kind === "case") return ["loadCases"];
  if (p.kind === "combo") return ["loadCombinations"];
  return [p.field];
}

// Keep the nodes whose label matches, and the groups that hold a match
function filterTree(nodes: TreeNode[], q: string): TreeNode[] {
  return nodes.flatMap((n) => {
    const kids = n.children ? filterTree(n.children, q) : [];
    if (kids.length) return [{ ...n, children: kids }];
    return !n.group && !n.children && n.label.toLowerCase().includes(q) ? [n] : [];
  });
}

// "line 12", "points 3, 5-8", "lines" (all of them)
function parseFind(text: string): { kind: GeoKind; ids: string } | null {
  const m = /^\s*(points?|lines?|polygons?|p|l)\b\s*(.*)$/i.exec(text);
  if (!m) return null;
  const word = m[1].toLowerCase();
  const kind: GeoKind = word.startsWith("poly") ? "polygon" : word.startsWith("p") ? "point" : "line";
  return { kind, ids: m[2] };
}

export function getModelPanel(state: AppState): HTMLElement {
  const el = document.createElement("section");
  el.className = "sv-panel sv-panel--flush";

  const head = document.createElement("header");
  head.className = "sv-panel__head";
  const treeBody = document.createElement("div");
  treeBody.className = "sv-panel__body";

  // Persistent code view so typing, cursor, scroll, and native Cmd+Z survive re-renders and tab switches
  const codeView = document.createElement("div");
  codeView.className = "sv-code";
  const textarea = document.createElement("textarea");
  textarea.className = "sv-code__input data-mono";
  textarea.spellcheck = false;
  textarea.setAttribute("autocapitalize", "off");
  textarea.setAttribute("autocomplete", "off");
  textarea.setAttribute("aria-label", "Model text");
  const codeStatus = document.createElement("div");
  codeStatus.className = "sv-code__status caption";
  codeView.append(textarea, codeStatus);

  el.append(head, treeBody, codeView);

  const panelView = van.state<"model" | "code">("model");
  const expanded = van.state<Record<string, boolean>>({});
  const query = van.state("");
  let lastGroupKey = "";
  let lastSel: string | null = null;
  let codeTimer: ReturnType<typeof setTimeout> | undefined;

  const scheduleRun = () => {
    clearTimeout(codeTimer);
    codeTimer = setTimeout(() => {
      state.applyCode(textarea.value);
    }, 400);
  };

  textarea.addEventListener("input", scheduleRun);
  textarea.addEventListener("keydown", (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      clearTimeout(codeTimer);
      state.applyCode(textarea.value);
      return;
    }
    if (e.key === "Tab" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      textarea.setRangeText("  ", start, end, "end");
      scheduleRun();
    }
  });

  van.derive(() => {
    const src = state.modelSource.val;
    if (textarea.value !== src) textarea.value = src;
  });

  van.derive(() => {
    const err = state.codeError.val;
    const diverged = state.codeDiverged.val;
    if (err) {
      codeStatus.textContent = err;
      codeStatus.className = "sv-code__status caption is-fail";
    } else if (diverged) {
      codeStatus.textContent = "Edited in UI — edit text to re-run";
      codeStatus.className = "sv-code__status caption is-note";
    } else {
      codeStatus.textContent = "";
      codeStatus.className = "sv-code__status caption";
    }
  });

  van.derive(() => {
    const isCode = panelView.val === "code";
    treeBody.style.display = isCode ? "none" : "";
    codeView.style.display = isCode ? "flex" : "none";
  });

  const toggle = (id: string) => {
    expanded.val = { ...expanded.val, [id]: !expanded.val[id] };
  };

  const onFindKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      query.val = "";
      (e.target as HTMLInputElement).value = "";
      return;
    }
    if (e.key !== "Enter") return;
    const f = parseFind(query.val);
    if (!f) return;
    const model = state.model.val;
    const valid = model[`${f.kind}s`].map(([id]: [number, any]) => id);
    const ids = f.ids.trim() ? parseIdList(f.ids, valid).ids : valid;
    if (!ids.length) return;
    state.changeSelection({ ...EMPTY_SELECTION, [f.kind]: ids });
    query.val = "";
    (e.target as HTMLInputElement).value = "";
  };

  function renderNodes(nodes: TreeNode[], depth: number, selId: string | null, exp: Record<string, boolean>, forceOpen: boolean): TemplateResult[] {
    return nodes.map((n) => {
      const has = !!(n.children && n.children.length);
      const open = forceOpen || !!exp[n.id];
      const sel = selId === n.id;
      const activate = () => {
        if (has) toggle(n.id);
        else state.select(sel ? null : n.id);
      };
      return html`<li role="none">
        <div
          role="treeitem"
          aria-level=${depth + 1}
          aria-selected=${has ? nothing : String(sel)}
          aria-expanded=${has ? String(open) : sel ? "true" : nothing}
          tabindex="0"
          class=${cx("sv-tree__row", sel && "is-selected", n.group && "is-group")}
          style="padding-left: calc(var(--space-2) + ${depth * 14}px)"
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
          <span class=${cx(n.group ? "overline" : "ui", "sv-tree__label")}>${n.label}</span>
          ${n.meta != null ? html`<span class="caption sv-tree__meta">${n.meta}</span>` : nothing}
          ${(n as any).status ? html`<i class="sv-dot is-${(n as any).status}" title=${STATUS_WORD[(n as any).status]}></i>` : nothing}
        </div>
        ${sel && !has ? itemEditor(state, n.id) : nothing}
        ${has && open
          ? html`<ul role="group" class="sv-tree__group">${renderNodes(n.children!, depth + 1, selId, exp, forceOpen)}</ul>`
          : nothing}
      </li>`;
    });
  }

  van.derive(() => {
    const model = state.model.val;
    void state.summary.val;
    const mode = state.mode.val;
    const selection = state.selection.val;
    void state.inspectorRev.val;
    void state.version.val;
    const selId = mode.mode === "assign" ? mode.entry : state.selId.val;
    const q = query.val.trim().toLowerCase();
    const selCount = KINDS.reduce((n, k) => n + selection[k].length, 0);
    // Status dots: each checked line, and each section by its worst line
    const statuses = lineStatuses(state.summary.val);
    const statusOf = (id: string): Status | null => {
      const p = parseId(id);
      if (id === "design") return worstStatus([...statuses.values()]);
      if (p?.kind === "line") return statuses.get(p.id) ?? null;
      if (p?.kind === "entry" && p.field === "design")
        return worstStatus((model.design[p.index]?.geometry ?? []).map((l: number) => statuses.get(l)));
      return null;
    };
    const withStatus = (nodes: TreeNode[]): TreeNode[] =>
      nodes.map((n) => ({ ...n, status: statusOf(n.id), children: n.children && withStatus(n.children) }) as TreeNode);
    const tree = withStatus(
      buildTree(model).map((g) => (g.id === "geometry" ? g : { ...g, meta: g.children?.length ?? 0 })),
    );

    // Open every top-level group except geometry when the groups change
    const groupKey = tree.map((g) => g.id).join(",");
    if (groupKey !== lastGroupKey) {
      lastGroupKey = groupKey;
      const init: Record<string, boolean> = { ...expanded.val };
      tree.forEach((g) => {
        if (g.id !== "geometry" && init[g.id] === undefined) init[g.id] = true;
      });
      expanded.val = init;
    }
    // Open the groups that hold a newly selected item
    let scroll = false;
    if (selId !== lastSel) {
      lastSel = selId;
      const need = ancestorsOf(selId).filter((g) => !expanded.val[g]);
      if (need.length) expanded.val = { ...expanded.val, ...Object.fromEntries(need.map((g) => [g, true])) };
      scroll = !!selId;
    }
    const exp = expanded.val;
    const shown = q && !parseFind(q) ? filterTree(tree, q) : tree;

    const addOptions: SelectOption[] = [
      { value: "", label: "+ Add" },
      {
        label: "Loading",
        options: [
          { value: "case", label: "Load case" },
          ...(model.loadCases.length ? [{ value: "combo", label: "Load combination" }] : []),
        ],
      },
      ...COMPONENT_FIELDS.map((f) => ({
        label: FIELD_LABELS[f],
        options: [...state.templatesOf(f).keys()].map((id: string) => ({ value: `${f}|${id}`, label: state.templateLabel(id) })),
      })).filter((g) => g.options.length),
    ];

    const isCode = panelView.val === "code";

    render(
      html`
        <div class="sv-panel__switch" role="tablist" aria-label="Inputs view">
          <button
            type="button"
            role="tab"
            aria-selected=${String(!isCode)}
            class=${cx("sv-panel__tab overline", !isCode && "is-active")}
            @click=${() => (panelView.val = "model")}
          >
            Model
          </button>
          <button
            type="button"
            role="tab"
            aria-selected=${String(isCode)}
            class=${cx("sv-panel__tab overline", isCode && "is-active")}
            @click=${() => (panelView.val = "code")}
          >
            Text
          </button>
        </div>
        <div class="sv-panel__actions">
          ${!isCode
            ? select({
                ariaLabel: "Add to model",
                className: "sv-select--ghost",
                options: addOptions,
                value: "",
                onChange: (v) => state.addItem(v),
              })
            : nothing}
          ${collapseButton({ dir: "left", label: "Hide the model", onClick: () => state.setCollapsed("left", true) })}
        </div>
      `,
      head,
    );

    render(
      html`
        <div class="sv-find">
          <input
            class="sv-input ui"
            type="search"
            placeholder="Find, or type line 12, points 3-8"
            aria-label="Find in the model, or select by id"
            @input=${(e: Event) => (query.val = (e.target as HTMLInputElement).value)}
            @keydown=${onFindKey}
          />
        </div>
        ${selCount > 1 ? selectionForm(state) : nothing}
        <ul role="tree" class="sv-tree">
          ${renderNodes(shown, 0, selId, exp, !!q && !parseFind(q))}
        </ul>
        ${q && !parseFind(q) && !shown.length ? html`<p class="ui sv-empty">Nothing matches.</p>` : nothing}
      `,
      treeBody,
    );

    if (scroll && !isCode) {
      requestAnimationFrame(() => treeBody.querySelector(".sv-tree__row.is-selected")?.scrollIntoView({ block: "nearest" }));
    }
  });

  return el;
}
