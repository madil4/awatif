// Bottom card under the 3D view: the result tables (Design, Reactions, Displacements, Forces).
// A row selects its point or line.
import van from "vanjs-core";
import { html, nothing, render, type TemplateResult } from "lit-html";
import { collapseButton, cx, statusBadge, tabs } from "../controls";
import { utilizationStatus } from "../model";
import { num, type AppState } from "../state";

type Column = { key: string; label: string; unit?: string; numeric?: boolean; render?: (value: any, row: any) => unknown };
type Row = { id: string } & Record<string, any>;

const kN = (key: string): Column => ({ key, label: key, unit: "kN", numeric: true, render: (v) => num(v) });
const kNm = (key: string): Column => ({ key, label: key, unit: "kN·m", numeric: true, render: (v) => num(v) });
const mm = (key: string): Column => ({ key, label: key, unit: "mm", numeric: true, render: (v) => num(v * 1000) });

// Numeric columns that are zero on every row say nothing: leave them out
const nonZero = (columns: Column[], rows: Row[]) =>
  columns.filter((c) => !c.numeric || c.key === "u" || rows.some((r) => Math.abs(r[c.key] ?? 0) >= 0.005 * (c.unit === "mm" ? 0.001 : 1)));

function renderTable(columns: Column[], rows: Row[], selectedId: string | null, onSelect: (id: string) => void, sum?: Record<string, number>): TemplateResult {
  const cols = nonZero(columns, rows);
  return html`<div class="sv-table-wrap">
    <table class="sv-table sv-table--compact">
      <thead>
        <tr>
          ${cols.map(
            (c) => html`<th scope="col" class=${cx("caption", c.numeric && "is-num")}>
              ${c.label}${c.unit ? html`<span class="sv-table__unit"> ${c.unit}</span>` : nothing}
            </th>`,
          )}
        </tr>
      </thead>
      <tbody>
        ${rows.map((r) => {
          const sel = selectedId === r.id;
          return html`<tr
            class=${cx(sel && "is-selected")}
            aria-selected=${String(sel)}
            tabindex="0"
            @click=${() => onSelect(r.id)}
            @keydown=${(e: KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(r.id);
              }
            }}
          >
            ${cols.map((c) => html`<td class=${cx("ui", c.numeric && "is-num")}>${c.render ? c.render(r[c.key], r) : r[c.key]}</td>`)}
          </tr>`;
        })}
      </tbody>
      ${sum
        ? html`<tfoot>
            <tr>
              ${cols.map((c, i) => html`<td class=${cx("ui", c.numeric && "is-num")}>${i === 0 ? "Σ" : c.key in sum ? num(sum[c.key]) : ""}</td>`)}
            </tr>
          </tfoot>`
        : nothing}
    </table>
  </div>`;
}

export function getTables(state: AppState): HTMLElement {
  const el = document.createElement("div");
  el.style.cssText = "display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden";

  van.derive(() => {
    const model = state.model.val;
    const summary = state.summary.val;
    const results = state.results.val;
    const tab = state.tab.val;
    const selId = state.selId.val;

    // Tables
    const designEntryOf = (line: number) => model.design.find((e: any) => state.kindOf(e) === "line" && e.geometry.includes(line));
    const tabList = [
      { id: "design", label: "Design", meta: summary?.designs.length ?? 0 },
      { id: "reactions", label: "Reactions", meta: summary?.reactions.length ?? 0 },
      { id: "displacements", label: "Displacements", meta: summary?.displacements.length ?? 0 },
      { id: "forces", label: "Forces", meta: summary?.lines.length ?? 0 },
    ];
    const select = (id: string) => state.select(id);
    let table: unknown = nothing;
    if (summary) {
      if (tab === "reactions") {
        const rows = summary.reactions.map((r: any) => ({ ...r, id: `point-${r.point}`, label: `Point ${r.point}` }));
        const sum = Object.fromEntries(["Fx", "Fy", "Fz"].map((k) => [k, rows.reduce((s: number, r: any) => s + r[k], 0)]));
        table = renderTable([{ key: "label", label: "Point" }, kN("Fx"), kN("Fy"), kN("Fz"), kNm("Mx"), kNm("My"), kNm("Mz")], rows, selId, select, sum);
      } else if (tab === "displacements") {
        const rows = summary.displacements.map((r: any) => ({ ...r, id: `point-${r.point}`, label: `Point ${r.point}` }));
        table = renderTable([{ key: "label", label: "Point" }, mm("ux"), mm("uy"), mm("uz")], rows, selId, select);
      } else if (tab === "forces") {
        const rows = summary.lines.map((r: any) => ({ ...r, id: `line-${r.line}`, label: `Line ${r.line}` }));
        table = renderTable([{ key: "label", label: "Line" }, kN("N"), kN("Vy"), kN("Vz"), kNm("Mx"), kNm("My"), kNm("Mz")], rows, selId, select);
      } else if (!summary.designs.length) {
        table = html`<p class="ui sv-empty">No members with code checks.</p>`;
      } else {
        // Highest utilization first
        const rows = summary.designs
          .map(({ line, design }: any) => {
            const st = utilizationStatus(design);
            return { id: `line-${line}`, label: `Line ${line}`, member: designEntryOf(line)?.name ?? "", check: design?.governingCheck ?? "", u: st.u, st };
          })
          .sort((a: any, b: any) => (b.u ?? -1) - (a.u ?? -1));
        table = renderTable(
          [
            { key: "label", label: "Line" },
            { key: "member", label: "Section" },
            { key: "check", label: "Governing check" },
            { key: "u", label: "Utilization", numeric: true, render: (_, r) => statusBadge(r.st.status, r.u === null ? "–" : num(r.u)) },
          ],
          rows,
          selId,
          select,
        );
      }
    }

    if (!summary) table = html`<p class="ui sv-empty">${results.status?.error ? `No results: ${results.status.error}` : "No results yet."}</p>`;

    render(
      html`<div class="sv-tables__head">
          ${tabs({ tabs: tabList, value: tab, onChange: (id) => (state.tab.val = id) })}
          ${collapseButton({ dir: "down", label: "Hide the tables", onClick: () => state.setCollapsed("bottom", true) })}
        </div>
        <div style="flex:1;min-height:0;overflow:auto">${table}</div>`,
      el,
    );
  });

  return el;
}
