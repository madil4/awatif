// Right sidebar (bottom): Inspector panel with PropertyGrid, Pick/Duplicate/Delete actions, and GridEditor.
import van from "vanjs-core";
import { html, nothing, render, type TemplateResult } from "lit-html";
import { keyed } from "lit-html/directives/keyed.js";
import {
  actions,
  button,
  checkbox,
  chevronOpen,
  cx,
  hint,
  select,
  statusBadge,
} from "../controls";
import { formatIdList, utilizationStatus } from "../model";
import { UNITS, humanize, inspector, parseId, type PropertyGroup, type PropertyRow } from "../uiData";
import {
  EMPTY_SELECTION,
  KINDS,
  KIND_LABEL,
  POINT_LOAD_KEYS,
  RELEASE_TYPES,
  SUPPORT_TYPES,
  asNumber,
  nextGridId,
  num,
  type AppState,
  type GeoKind,
} from "../state";

function renderPropertyGrid(
  groups: PropertyGroup[],
  onChange: (key: string, value: any) => void,
  onGroupToggle: (title: string, open: boolean) => void,
): TemplateResult {
  return html`<div class="sv-props" role="group">
    ${groups.map((g, gi) => {
      const titleKey = g.title || String(gi);
      const open = !g.collapsible ? true : g.open !== undefined ? !!g.open : g.defaultOpen !== false;
      return html`<div class="sv-props__group">
        ${g.title
          ? g.collapsible
            ? html`<button
                type="button"
                class="sv-props__title sv-props__toggle overline sv-caps"
                aria-expanded=${String(open)}
                @click=${() => onGroupToggle(titleKey, !open)}
              >
                ${chevronOpen(open)} ${g.title}
              </button>`
            : html`<div class="sv-props__title overline sv-caps">${g.title}</div>`
          : nothing}
        ${!open
          ? nothing
          : (g.rows || []).map((r, ri) => {
              const isNum = r.numeric || typeof r.value === "number";
              const id = `sv-prop-${gi}-${ri}`;
              const ctrl = r.control || (r.editable ? "input" : null);
              const emit = (v: any) => onChange(r.key || r.label, v);
              let ctrlEl: unknown;
              if (ctrl === "select") {
                ctrlEl = select({
                  options: r.options || [],
                  value: String(r.value ?? ""),
                  labelledBy: id,
                  onChange: emit,
                });
              } else if (ctrl === "checkbox") {
                ctrlEl = checkbox({
                  checked: !!r.value,
                  labelledBy: id,
                  onChange: emit,
                });
              } else if (ctrl === "input") {
                ctrlEl = html`<input
                  class=${cx("sv-input", isNum ? "data is-num" : "ui")}
                  .value=${String(r.value ?? "")}
                  placeholder=${r.placeholder ?? nothing}
                  aria-labelledby=${id}
                  @change=${(e: Event) => emit((e.target as HTMLInputElement).value)}
                />`;
              } else {
                ctrlEl = html`<span class=${cx(isNum ? "data" : "ui", "sv-props__value")}>${r.value}</span>`;
              }
              return html`<div class="sv-props__row">
                <span class="ui sv-props__label" id=${id}>${r.label}</span>
                <span class="sv-props__valuewrap">
                  ${ctrlEl}
                  ${r.unit ? html`<span class="caption sv-props__unit">${r.unit}</span>` : nothing}
                </span>
              </div>`;
            })}
      </div>`;
    })}
  </div>`;
}

function renderGridEditor(entry: any, onChange: (params: any, key?: string) => void): TemplateResult {
  const p = entry.params || {};
  const all = ["x", "y", "z"].flatMap((a) => (p[a] || []).map((g: any) => g.id));
  const update = (axis: string, list: any[], key?: string) => onChange({ ...p, [axis]: list }, key);

  return html`${["x", "y", "z"].map((axis) => {
    const lines: any[] = p[axis] || [];
    return html`<div class="sv-props__group">
      <div class="sv-props__title overline sv-caps">${axis.toUpperCase()} grid lines</div>
      ${lines.map(
        (g, i) => html`<div class="sv-props__row" style="gap:var(--space-1)">
          <input
            class="sv-input ui"
            style="max-width:56px"
            .value=${g.id}
            aria-label="${axis} grid line ${i + 1} id"
            @change=${(e: Event) => {
              const v = (e.target as HTMLInputElement).value.trim();
              if (v) update(axis, lines.map((x, j) => (j === i ? { ...x, id: v } : x)), `${axis}${i}id`);
            }}
          />
          <input
            class="sv-input data is-num"
            .value=${String(g.ordinate)}
            aria-label="${axis} grid line ${g.id} ordinate"
            @change=${(e: Event) => {
              const v = asNumber((e.target as HTMLInputElement).value);
              if (v !== null) update(axis, lines.map((x, j) => (j === i ? { ...x, ordinate: v } : x)), `${axis}${i}ord`);
            }}
          />
          <span class="caption sv-props__unit">m</span>
          ${checkbox({
            checked: g.visible !== false,
            onChange: (v) => update(axis, lines.map((x, j) => (j === i ? { ...x, visible: v } : x))),
          })}
          ${button({
            size: "sm",
            variant: "ghost",
            ariaLabel: `Remove grid line ${g.id}`,
            title: "Remove",
            onClick: () => update(axis, lines.filter((_, j) => j !== i)),
            content: "×",
          })}
        </div>`,
      )}
      ${actions(
        button({
          size: "sm",
          variant: "secondary",
          onClick: () => {
            const last = lines[lines.length - 1];
            const prev = lines[lines.length - 2];
            const ordinate = last ? last.ordinate + (prev ? last.ordinate - prev.ordinate || 5 : 5) : 0;
            const first = axis === "x" ? "A" : axis === "y" ? "1" : "Z1";
            const id = last ? nextGridId(last.id, all) : all.includes(first) ? nextGridId(first, all) : first;
            update(axis, [...lines, { id, ordinate, visible: true, bubble: last?.bubble ?? (axis === "y" ? "start" : "end") }]);
          },
          content: `Add ${axis.toUpperCase()} line`,
        }),
      )}
    </div>`;
  })}`;
}

export function getInspector(state: AppState): HTMLElement {
  const el = document.createElement("section");
  el.className = "sv-panel sv-panel--flush";

  function designRows(design: any, entry: any, line?: number): PropertyRow[] {
    const st = utilizationStatus(design);
    const rows: PropertyRow[] = [];
    if (entry) rows.push({ label: "Member", value: entry.name });
    if (line != null) rows.push({ label: "Governing line", value: `Line ${line}` });
    if (design?.sectionClass) rows.push({ label: "Section class", value: `Class ${design.sectionClass}` });
    if (design?.governingCheck) rows.push({ label: "Governing check", value: design.governingCheck });
    rows.push({ label: "Utilization", value: st.u === null ? "–" : num(st.u), numeric: true });
    rows.push({ label: "Status", value: statusBadge(st.status as any, st.word) });
    return rows;
  }

  function loadRows(model: any, kind: GeoKind, id: number): PropertyRow[] {
    const rows: PropertyRow[] = [];
    model.loads.forEach((e: any, i: number) => {
      if (state.kindOf(e) !== kind || !e.geometry.includes(id)) return;
      const params = state.paramsOf(e);
      const keys =
        e.templateId === "point-load"
          ? POINT_LOAD_KEYS.filter((k) => params[k])
          : e.templateId === "distributed-load"
            ? ["w"]
            : Object.keys(params).filter((k) => typeof params[k] === "number");
      const shared = e.geometry.length > 1 ? ` · ${e.geometry.length} ${KIND_LABEL[kind].toLowerCase()}` : "";
      (keys.length ? keys : ["Fz"]).forEach((k) =>
        rows.push({
          label: `${e.name} (${e.loadCase ?? model.loadCases[0] ?? ""}${shared}) ${k}`,
          value: String(params[k] ?? 0),
          unit: UNITS[k],
          numeric: true,
          control: "input",
          key: `__load:${i}:${k}`,
        }),
      );
    });
    return rows;
  }

  van.derive(() => {
    const model = state.model.val;
    const summary = state.summary.val;
    const selId = state.selId.val;
    const selection = state.selection.val;
    const mode = state.mode.val;
    const layout = state.layout.val;
    const remountKey = `${state.inspectorRev.val}:${state.version.val}`;

    const isOpen = layout.panels.inspector !== false;
    el.classList.toggle("is-collapsed", !isOpen);

    const selCount = KINDS.reduce((n, k) => n + selection[k].length, 0);
    const kindsShown = KINDS.filter((k) => k !== "polygon" || model.polygons.length);
    const msg = (text: string) =>
      html`<p class="ui" style="margin:0;padding:var(--space-3);color:var(--ink-muted)">${text}</p>`;

    let body: unknown;
    if (!selId) {
      if (!selCount) {
        body = msg("Select an item in the model tree or the viewport.");
      } else {
        body = html`
          <div style="padding:var(--space-3);border-bottom:1px solid var(--border)">
            <div class="h3">${selCount} items selected</div>
            <div class="caption" style="color:var(--ink-muted)">
              ${kindsShown
                .filter((k) => selection[k].length)
                .map((k) => `${KIND_LABEL[k]}: ${formatIdList(selection[k])}`)
                .join(" · ")}
            </div>
          </div>
          ${msg("Use the Assign panel to give the selection loads, supports, sections, releases or mesh.")}
        `;
      }
    } else {
      const ins = inspector(state.withDefaults(model), selId);
      const p = parseId(selId);
      if (!p || !ins.groups) {
        body = nothing;
      } else if (ins.title === "Nothing selected") {
        body = msg("This item no longer exists.");
      } else {
        let groups: PropertyGroup[] = ins.groups.map((g) => ({ ...g, rows: [...g.rows] }));
        const nameRow: PropertyRow = { label: "Name", value: ins.title, control: "input", key: "__name" };
        let entry: any = null;
        let kind: GeoKind | null = null;

        if (p.kind === "point") {
          groups[0].rows = groups[0].rows.map((r) => ({ ...r, control: "input", key: `__${r.label}` }));
          const support = model.supports.find((e: any) => state.kindOf(e) === "point" && e.geometry.includes(p.id));
          groups.push({
            title: "Assigned",
            rows: [
              {
                label: "Support",
                value: support ? (state.paramsOf(support).type ?? "") : "",
                control: "select",
                key: "__support",
                options: [{ value: "", label: "None" }, ...SUPPORT_TYPES.map((v) => ({ value: v, label: humanize(v) }))],
              },
              ...loadRows(model, "point", p.id),
            ],
          });
          const d = summary?.displacements.find((x: any) => x.point === p.id);
          if (d) {
            groups.push({
              title: "Displacement",
              rows: ["ux", "uy", "uz"].map((k) => ({ label: k, value: num(d[k], 5), unit: "m", numeric: true })),
            });
          }
          const r = summary?.reactions.find((x: any) => x.point === p.id);
          if (r) {
            groups.push({
              title: "Reaction",
              rows: [
                ...["Fx", "Fy", "Fz"].map((k) => ({ label: k, value: num(r[k]), unit: "kN", numeric: true })),
                ...["Mx", "My", "Mz"].map((k) => ({ label: k, value: num(r[k]), unit: "kN·m", numeric: true })),
              ],
            });
          }
        } else if (p.kind === "line") {
          const pointOptions = model.points.map(([id]: [number, any]) => ({ value: String(id), label: `Point ${id}` }));
          groups[0].rows = groups[0].rows.map((r) =>
            r.label === "Start point"
              ? { ...r, control: "select", key: "__start", options: pointOptions }
              : r.label === "End point"
                ? { ...r, control: "select", key: "__end", options: pointOptions }
                : r,
          );
          const designIndex = model.design.findIndex((e: any) => state.kindOf(e) === "line" && e.geometry.includes(p.id));
          const release = model.releases.find((e: any) => state.kindOf(e) === "line" && e.geometry.includes(p.id));
          const mesh = model.mesh.find((e: any) => e.templateId === "line-mesh" && e.geometry.includes(p.id));
          groups.push({
            title: "Assigned",
            rows: [
              {
                label: "Design member",
                value: designIndex === -1 ? "" : String(designIndex),
                control: "select",
                key: "__design",
                options: [
                  ...(designIndex === -1 ? [{ value: "", label: "None" }] : []),
                  ...model.design
                    .map((e: any, i: number) => (state.kindOf(e) === "line" ? { value: String(i), label: e.name } : null))
                    .filter(Boolean),
                ],
              },
              {
                label: "Release",
                value: release ? (state.paramsOf(release).type ?? "") : "",
                control: "select",
                key: "__release",
                options: [{ value: "", label: "None" }, ...RELEASE_TYPES.map((v) => ({ value: v, label: humanize(v) }))],
              },
              ...(state.templateById.has("line-mesh")
                ? [{ label: "Mesh divisions", value: mesh ? String(state.paramsOf(mesh).divisions ?? "") : "", placeholder: "1", numeric: true, control: "input" as const, key: "__mesh" }]
                : []),
              ...loadRows(model, "line", p.id),
            ],
          });
          const f = summary?.lines.find((x: any) => x.line === p.id);
          if (f) {
            groups.push({
              title: "Internal forces (governing)",
              rows: [
                ...["N", "Vy", "Vz"].map((k) => ({ label: k, value: num(f[k]), unit: "kN", numeric: true })),
                ...["Mx", "My", "Mz"].map((k) => ({ label: k, value: num(f[k]), unit: "kN·m", numeric: true })),
              ],
            });
          }
          const d = summary?.designs.find((x: any) => x.line === p.id);
          groups.push({ title: "Design", rows: designRows(d?.design, designIndex === -1 ? null : model.design[designIndex]) });
        } else if (p.kind === "polygon") {
          groups[0].rows = groups[0].rows.map((r) => (r.label === "Points" ? { ...r, control: "input", key: "__polygon" } : r));
          const designIndex = model.design.findIndex((e: any) => state.kindOf(e) === "polygon" && e.geometry.includes(p.id));
          groups.push({
            title: "Assigned",
            rows: [
              {
                label: "Design member",
                value: designIndex === -1 ? "" : String(designIndex),
                control: "select",
                key: "__design",
                options: [
                  ...(designIndex === -1 ? [{ value: "", label: "None" }] : []),
                  ...model.design
                    .map((e: any, i: number) => (state.kindOf(e) === "polygon" ? { value: String(i), label: e.name } : null))
                    .filter(Boolean),
                ],
              },
            ],
          });
        } else if (p.kind === "case" || p.kind === "combo") {
          groups.unshift({ title: "General", rows: [nameRow] });
        } else if (p.kind === "entry") {
          entry = model[p.field]?.[p.index];
          kind = entry ? state.kindOf(entry) : null;
          if (entry?.templateId === "grid-system") {
            groups = groups.filter((g) => !["X", "Y", "Z"].includes(g.title || ""));
          }
          let assign = groups.find((g) => g.title === "Assignment");
          if (!assign) {
            assign = { title: "Assignment", rows: [] };
            groups.unshift(assign);
          }
          assign.rows = assign.rows.filter((r) => r.key !== "__geometry");
          if (kind) {
            assign.rows.unshift({
              label: KIND_LABEL[kind],
              value: formatIdList(entry.geometry),
              control: "input",
              key: "__geometry",
              placeholder: "None, e.g. 1, 3, 5-8",
            });
          }
          const templates: string[] = [...state.templatesOf(p.field).keys()].filter(
            (id: string) => (id === "grid-system") === (entry.templateId === "grid-system"),
          );
          if (templates.length > 1) {
            assign.rows.unshift({
              label: "Template",
              value: entry.templateId,
              control: "select",
              key: "__template",
              options: templates.map((id) => ({ value: id, label: state.templateLabel(id) })),
            });
          }
          assign.rows.unshift(nameRow);
          if (p.field === "design" && summary) {
            const ds = summary.designs.filter((x: any) => entry.geometry.includes(x.line) && kind === "line");
            const worst = ds.reduce(
              (w: any, x: any) => ((utilizationStatus(x.design).u ?? -1) > (utilizationStatus(w?.design).u ?? -1) ? x : w),
              null,
            );
            groups.push({ title: "Design", rows: designRows(worst?.design, entry, worst?.line) });
          }
        }

        groups = groups.map((g) => ({ ...g, collapsible: true, open: state.groupOpen(`i:${g.title}`) }));
        const assigning = mode.mode === "assign" && mode.entry === selId;
        const caseInUse = p.kind === "case" && model.loads.some((e: any) => e.loadCase === p.name);

        body = html`
          <div style="padding:var(--space-3);border-bottom:1px solid var(--border)">
            <div class="h3">${ins.title}</div>
            <div class="caption" style="color:var(--ink-muted)">${ins.sub}</div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:var(--space-2);padding:var(--space-3);border-bottom:1px solid var(--border)">
            ${kind
              ? button({
                  size: "sm",
                  variant: assigning ? "primary" : "secondary",
                  pressed: assigning,
                  onClick: () =>
                    (state.mode.val = assigning ? { mode: "view", entry: null } : { mode: "assign", entry: selId }),
                  content: assigning ? "Done" : `Pick ${KIND_LABEL[kind].toLowerCase()}`,
                })
              : nothing}
            ${kind && entry.geometry.length
              ? button({
                  size: "sm",
                  variant: "secondary",
                  title: "Select this entry's geometry, to assign more to it",
                  onClick: () => state.changeSelection({ ...EMPTY_SELECTION, [kind!]: [...entry.geometry] }),
                  content: "Select geometry",
                })
              : nothing}
            ${p.kind === "entry"
              ? button({
                  size: "sm",
                  variant: "secondary",
                  onClick: () => state.duplicateSelectedEntry(p.field, p.index),
                  content: "Duplicate",
                })
              : nothing}
            ${button({
              size: "sm",
              variant: "danger",
              disabled: caseInUse,
              title: caseInUse ? "Remove or move its loads first" : undefined,
              onClick: () => state.deleteSelected(),
              content: "Delete",
            })}
          </div>
          ${assigning && kind
            ? hint(`Drag left to right to add ${KIND_LABEL[kind].toLowerCase()}, right to left to remove. Click toggles one. Right-click or Esc to finish.`)
            : nothing}
          ${keyed(
            remountKey,
            renderPropertyGrid(
              groups,
              (k, v) => state.onInspectorChange(k, v),
              (title, open) => state.setGroup(`i:${title}`, open),
            ),
          )}
          ${entry?.templateId === "grid-system" && p.kind === "entry"
            ? keyed(
                `grid:${remountKey}`,
                renderGridEditor(entry, (params, key) =>
                  state.commit(
                    { ...model, [p.field]: model[p.field].map((e: any, i: number) => (i === p.index ? { ...e, params } : e)) },
                    key ? `${selId}|${key}` : undefined,
                  ),
                ),
              )
            : nothing}
        `;
      }
    }

    render(
      html`
        <header class="sv-panel__head">
          <button
            type="button"
            class="sv-panel__toggle"
            aria-expanded=${String(isOpen)}
            @click=${() => state.setPanel("inspector", !isOpen)}
          >
            ${chevronOpen(isOpen)}
            <span class="overline sv-caps">Inspector</span>
          </button>
        </header>
        ${isOpen ? html`<div class="sv-panel__body">${body}</div>` : nothing}
      `,
      el,
    );
  });

  return el;
}
