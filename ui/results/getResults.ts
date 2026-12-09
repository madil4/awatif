// Bottom drawer: Results tabs (Reactions, Displacements, Line forces, Design) + compact DataTable.
import van from "vanjs-core";
import { html, nothing, render, type TemplateResult } from "lit-html";
import { collapseButton, cx, statusBadge, tabs } from "../controls";
import { utilizationStatus } from "../model";
import { num, type AppState } from "../state";

type Column = {
  key: string;
  label: string;
  unit?: string;
  numeric?: boolean;
  mono?: boolean;
  render?: (value: any, row: any) => unknown;
};

function renderTable(
  columns: Column[],
  rows: ({ id: string } & Record<string, any>)[],
  selectedId: string | null,
  onSelect: (id: string) => void,
): TemplateResult {
  return html`<div class="sv-table-wrap">
    <table class="sv-table sv-table--compact">
      <thead>
        <tr>
          ${columns.map(
            (c) => html`<th scope="col" class=${cx("label", c.numeric && "is-num")}>
              ${c.label}${c.unit ? html`<span class="sv-table__unit"> (${c.unit})</span>` : nothing}
            </th>`,
          )}
        </tr>
      </thead>
      <tbody>
        ${rows.map((r) => {
          const sel = selectedId === r.id;
          const pick = () => onSelect(r.id);
          return html`<tr
            class=${cx(sel && "is-selected")}
            aria-selected=${String(sel)}
            tabindex="0"
            @click=${pick}
            @keydown=${(e: KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                pick();
              }
            }}
          >
            ${columns.map((c) => {
              const v = r[c.key];
              return html`<td class=${cx(c.numeric ? "data is-num" : c.mono ? "data-mono" : "ui")}>
                ${c.render ? c.render(v, r) : v}
              </td>`;
            })}
          </tr>`;
        })}
      </tbody>
    </table>
  </div>`;
}

export function getResults(state: AppState): HTMLElement {
  const el = document.createElement("div");
  el.style.cssText = "display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden";

  const kN = (key: string): Column => ({ key, label: key, unit: "kN", numeric: true, render: (v) => num(v) });
  const kNm = (key: string): Column => ({ key, label: key, unit: "kN·m", numeric: true, render: (v) => num(v) });
  const mCol = (key: string): Column => ({ key, label: key, unit: "m", numeric: true, render: (v) => num(v, 5) });

  van.derive(() => {
    const model = state.model.val;
    const results = state.results.val;
    const summary = state.summary.val;
    const tab = state.tab.val;
    const selId = state.selId.val;

    const designEntryOf = (line: number) =>
      model.design.find((e: any) => state.kindOf(e) === "line" && e.geometry.includes(line));

    const tabList = [
      { id: "reactions", label: "Reactions", meta: summary?.reactions.length ?? 0 },
      { id: "displacements", label: "Displacements", meta: summary?.displacements.length ?? 0 },
      { id: "forces", label: "Line forces", meta: summary?.lines.length ?? 0 },
      { id: "design", label: "Design", meta: summary?.designs.length ?? 0 },
    ];

    let table: TemplateResult;
    if (!summary) {
      table = html`<p class="ui" style="margin:0;padding:var(--space-3);color:var(--ink-muted)">
        ${results.status?.error ? `No results: ${results.status.error}` : "No results yet."}
      </p>`;
    } else if (tab === "reactions") {
      table = renderTable(
        [{ key: "label", label: "Point" }, kN("Fx"), kN("Fy"), kN("Fz"), kNm("Mx"), kNm("My"), kNm("Mz")],
        summary.reactions.map((r: any) => ({ ...r, id: `point-${r.point}`, label: `Point ${r.point}` })),
        selId,
        (id) => state.select(id),
      );
    } else if (tab === "displacements") {
      table = renderTable(
        [{ key: "label", label: "Point" }, mCol("ux"), mCol("uy"), mCol("uz")],
        summary.displacements.map((r: any) => ({ ...r, id: `point-${r.point}`, label: `Point ${r.point}` })),
        selId,
        (id) => state.select(id),
      );
    } else if (tab === "forces") {
      table = renderTable(
        [{ key: "label", label: "Line" }, kN("N"), kN("Vy"), kN("Vz"), kNm("Mx"), kNm("My"), kNm("Mz")],
        summary.lines.map((r: any) => ({ ...r, id: `line-${r.line}`, label: `Line ${r.line}` })),
        selId,
        (id) => state.select(id),
      );
    } else {
      table = renderTable(
        [
          { key: "label", label: "Line" },
          { key: "member", label: "Member" },
          { key: "template", label: "Template" },
          { key: "check", label: "Governing check" },
          { key: "u", label: "Utilization", numeric: true, render: (v) => (v === null ? "–" : num(v)) },
          { key: "status", label: "Status", render: (_, r) => statusBadge(r.st.status, r.st.word) },
        ],
        summary.designs.map(({ line, design }: any) => {
          const e = designEntryOf(line);
          const st = utilizationStatus(design);
          return {
            id: `line-${line}`,
            label: `Line ${line}`,
            member: e?.name ?? "",
            template: e ? state.templateLabel(e.templateId) : "",
            check: design?.governingCheck ?? "",
            u: st.u,
            st,
          };
        }),
        selId,
        (id) => state.select(id),
      );
    }

    render(
      html`
        <div style="display:flex;align-items:stretch;flex:none;background:var(--surface-panel)">
          <div style="flex:1;min-width:0">
            ${tabs({ tabs: tabList, value: tab, onChange: (id) => (state.tab.val = id) })}
          </div>
          <div style="display:flex;align-items:center;padding:0 var(--space-2);border-bottom:1px solid var(--border)">
            ${collapseButton({
              dir: "down",
              label: "Hide results",
              onClick: () => state.setCollapsed("bottom", true),
            })}
          </div>
        </div>
        <div style="flex:1;min-height:0;overflow:auto">${table}</div>
      `,
      el,
    );
  });

  return el;
}
