// Right card, the outputs: Review (the headline numbers) and the selected item's results.
import van from "vanjs-core";
import { html, nothing, render, type TemplateResult } from "lit-html";
import { getModelWeight, templates } from "../../components";
import { collapseButton, cx, statusBadge } from "../controls";
import { utilizationStatus } from "../model";
import { parseId, type PropertyGroup } from "../uiData";
import { EMPTY_SELECTION, num, type AppState } from "../state";
import { designChecks, equilibrium, lineStatuses, type Status } from "../checks";
import { renderPropertyGrid } from "../properties/propertyGrid";

// A member's code checks: the governing utilization, then every check with its clause and a bar
function designBlock(design: any): TemplateResult | typeof nothing {
  const st = utilizationStatus(design);
  if (st.u === null) return nothing;
  const checks = designChecks(design);
  const tone = (u: number) => (u > 1 ? "fail" : u > 0.9 ? "warn" : "ok");
  return html`<div class="sv-design">
    <div class="sv-design__head">
      ${statusBadge(st.status as any, `${st.word} · ${num(st.u)}`)}
      <span class="caption sv-design__meta">
        ${[design.profile, design.steelGrade, design.sectionClass ? `class ${design.sectionClass}` : ""].filter(Boolean).join(" · ")}
      </span>
    </div>
    ${checks.map(
      (c) => html`<div class="sv-check-row">
        <span class="ui">${c.label}</span>
        <span class="caption sv-check-row__clause">${c.clause}</span>
        <span class="sv-check-row__bar"><i class="is-${tone(c.u)}" style="width:${Math.min(100, c.u * 100)}%"></i></span>
        <span class="ui sv-check-row__u">${num(c.u)}</span>
      </div>`,
    )}
  </div>`;
}

export function getResultsPanel(state: AppState): HTMLElement {
  const el = document.createElement("section");
  el.className = "sv-panel sv-panel--flush";

  // Node of the largest displacement -> its point, if it sits on one
  const pointOfNode = (results: any, node: number): number | null => {
    let found: number | null = null;
    results.geometryMapping?.pointToNodes?.forEach((nodes: number[], point: number) => {
      if (found === null && nodes.includes(node)) found = point;
    });
    return found;
  };

  function selectedResults(model: any, summary: any, selId: string | null): TemplateResult | typeof nothing {
    const p = parseId(selId);
    if (!p || !summary) return nothing;
    let title = "";
    let design: any = null;
    const groups: PropertyGroup[] = [];
    if (p.kind === "point") {
      title = `Point ${p.id}`;
      const d = summary.displacements.find((x: any) => x.point === p.id);
      if (d) groups.push({ title: "Displacement", rows: ["ux", "uy", "uz"].map((k) => ({ label: k, value: num(d[k] * 1000), unit: "mm", numeric: true })) });
      const r = summary.reactions.find((x: any) => x.point === p.id);
      if (r)
        groups.push({
          title: "Reaction",
          rows: [
            ...["Fx", "Fy", "Fz"].map((k) => ({ label: k, value: num(r[k]), unit: "kN", numeric: true })),
            ...["Mx", "My", "Mz"].map((k) => ({ label: k, value: num(r[k]), unit: "kN·m", numeric: true })),
          ],
        });
    } else if (p.kind === "line" || (p.kind === "entry" && p.field === "design")) {
      let line: number | null = p.kind === "line" ? p.id : null;
      const entry = p.kind === "entry" ? model.design[p.index] : null;
      if (entry) {
        // The member's governing line
        const ds = summary.designs.filter((x: any) => entry.geometry.includes(x.line));
        const worst = ds.reduce((w: any, x: any) => ((utilizationStatus(x.design).u ?? -1) > (utilizationStatus(w?.design).u ?? -1) ? x : w), null);
        line = worst?.line ?? entry.geometry[0] ?? null;
        title = `${entry.name}${line != null ? ` · line ${line}` : ""}`;
      } else title = `Line ${line}`;
      design = summary.designs.find((x: any) => x.line === line)?.design ?? null;
      const f = summary.lines.find((x: any) => x.line === line);
      if (f)
        groups.push({
          title: "Internal forces (largest)",
          rows: [
            ...["N", "Vy", "Vz"].map((k) => ({ label: k, value: num(f[k]), unit: "kN", numeric: true })),
            ...["Mx", "My", "Mz"].map((k) => ({ label: k, value: num(f[k]), unit: "kN·m", numeric: true })),
          ],
        });
    } else return nothing;
    // Zero forces say nothing: leave them out
    for (const g of groups) if (g.title !== "Displacement") g.rows = g.rows.filter((r) => !r.unit || !/^−?0\.00$/.test(String(r.value)));
    const shown = groups.filter((g) => g.rows.length);
    if (!shown.length && !design) return nothing;
    return html`<div class="sv-results__section">
      <div class="sv-results__title ui-strong">${title}</div>
      ${design ? designBlock(design) : nothing} ${renderPropertyGrid(shown, () => {})}
    </div>`;
  }

  van.derive(() => {
    const model = state.model.val;
    const results = state.results.val;
    const summary = state.summary.val;
    const engineError = state.engineError.val;
    const selId = state.selId.val;
    const status = results.status ?? ({} as any);

    // Review: the headline numbers. One without an action is not a button.
    const metric = (value: string, label: string, onClick: (() => void) | null, tone?: string, title?: string) => {
      const cls = cx("sv-metric", tone && `is-${tone}`);
      const body = html`<span class="display">${value}</span><span class="caption sv-metric__label">${label}</span>`;
      return onClick
        ? html`<button type="button" class=${cls} title=${title ?? nothing} @click=${onClick}>${body}</button>`
        : html`<div class=${cls} title=${title ?? nothing}>${body}</div>`;
    };

    // The weight of the structure: from the sections, so it shows whatever load is viewed and even when the analysis fails
    const weight = getModelWeight({ design: model.design ?? [], points: new Map(model.points), lines: new Map(model.lines), templates });
    const weightTile = weight.lines
      ? metric(
          weight.unknown.length ? "–" : Math.round(weight.kg).toLocaleString("en-US").replace(/,/g, "\u202f"),
          `kg total weight${weight.placeholders.length ? " · incl. placeholders" : ""}`,
          null,
          undefined,
          weight.unknown.length
            ? `Not weighed: ${weight.unknown.length === 1 ? `line ${weight.unknown[0]} has` : `lines ${weight.unknown.join(", ")} have`} an unknown section`
            : `${num(weight.kN)} kN · ${num(weight.length, 1)} m of members · γ·A·L of the bare members, without the self-weight factor · kg = kN × 100`,
        )
      : nothing;

    let review: TemplateResult;
    if (engineError || !status.success) {
      review = html`<div class="sv-review">
        ${statusBadge("fail", "Analysis failed")}
        <p class="ui sv-review__note">${engineError ?? status.error ?? "The model could not be solved."}</p>
        ${weightTile === nothing ? nothing : html`<div class="sv-review__metrics">${weightTile}</div>`}
      </div>`;
    } else {
      const maxU = summary?.maxDisplacement;
      const maxPoint = maxU?.node != null ? pointOfNode(results, maxU.node) : null;
      const checked = (summary?.designs ?? []).map((d: any) => ({ line: d.line, st: utilizationStatus(d.design) })).filter((d: any) => d.st.u !== null);
      const worst = checked.reduce((w: any, d: any) => (!w || d.st.u > w.st.u ? d : w), null);
      const statuses = lineStatuses(summary);
      const linesWith = (st: Status) => [...statuses].filter(([, v]) => v === st).map(([l]) => l);
      const pill = (st: Status, word: string) => {
        const ids = linesWith(st);
        return ids.length
          ? html`<button type="button" class="sv-pill-btn" title="Select them" @click=${() => state.changeSelection({ ...EMPTY_SELECTION, line: ids })}>
              ${statusBadge(st, `${ids.length} ${word}`)}
            </button>`
          : nothing;
      };
      const eq = equilibrium(model, state.activeLoad.val, summary, state.kindOf);
      const problems: TemplateResult[] = [];
      if (status.unassignedLines?.length) problems.push(html`Lines ${status.unassignedLines.join(", ")} have no section.`);
      if (eq.checked && !eq.ok)
        problems.push(
          html`Reactions do not balance the loads: ΣF ${eq.applied.map((v) => num(v, 1)).join(" / ")} kN, ΣR ${eq.reactions
            .map((v) => num(v, 1))
            .join(" / ")} kN.`,
        );
      review = html`<div class="sv-review">
        <div class="sv-review__metrics">
          ${worst
            ? metric(num(worst.st.u), `Max utilization · line ${worst.line}`, () => state.select(`line-${worst.line}`), worst.st.status)
            : nothing}
          ${metric(
            maxU ? num(maxU.u * 1000, 1) : "0",
            `mm max displacement${maxPoint != null ? ` · point ${maxPoint}` : ""}`,
            maxPoint != null ? () => state.select(`point-${maxPoint}`) : null,
          )}
          ${weightTile}
        </div>
        ${checked.length
          ? html`<div class="sv-review__pills">${pill("fail", "fail")} ${pill("warn", "near limit")} ${pill("ok", "pass")}</div>`
          : html`<p class="caption sv-review__note">No code checks ran: the members are generic.</p>`}
        ${problems.map((p) => html`<p class="caption sv-review__note is-warn">${p}</p>`)}
        ${eq.checked && eq.ok
          ? html`<p class="caption sv-review__note is-ok" title=${`ΣF ${eq.applied.map((v) => num(v, 1)).join(" / ")} kN`}>
              ✓ Reactions balance the loads (ΣRz ${num(eq.reactions[2], 1)} kN)
            </p>`
          : !eq.checked
            ? html`<p class="caption sv-review__note">Equilibrium not checked: ${eq.reason}.</p>`
            : nothing}
      </div>`;
    }

    render(
      html`
        <header class="sv-panel__head">
          <h2 class="sv-panel__title overline">Results</h2>
          <div class="sv-panel__actions">
            ${collapseButton({ dir: "right", label: "Hide the results", onClick: () => state.setCollapsed("right", true) })}
          </div>
        </header>
        <div class="sv-panel__body">
          ${review} ${selectedResults(model, summary, selId)}
        </div>
      `,
      el,
    );
  });

  return el;
}
