// The inputs of one model item, opened in place under its row in the Model list:
// a point's coordinates and support, a line's ends, section and release, an entry's parameters.
import { html, nothing, type TemplateResult } from "lit-html";
import { keyed } from "lit-html/directives/keyed.js";
import { getLineWeights, templates } from "../../components";
import { button } from "../controls";
import { formatIdList } from "../model";
import { UNITS, humanize, inspector, parseId, type PropertyGroup, type PropertyRow } from "../uiData";
import { EMPTY_SELECTION, KIND_LABEL, POINT_LOAD_KEYS, RELEASE_TYPES, SUPPORT_TYPES, type AppState, type GeoKind } from "../state";
import { renderGridEditor, renderPropertyGrid } from "../properties/propertyGrid";

// Rows for the loads applied to one point or line, each value editable
function loadRows(state: AppState, model: any, kind: GeoKind, id: number): PropertyRow[] {
  const rows: PropertyRow[] = [];
  model.loads.forEach((e: any, i: number) => {
    if (e.templateId === "self-weight") {
      // Read-only: it follows the line's section; edit the factor on the entry
      if (kind !== "line") return;
      const w = getLineWeights({ design: model.design, lineIds: [id], templates }).get(id);
      if (w !== undefined) {
        const factor = state.paramsOf(e).factor ?? 1;
        rows.push({ label: `${e.name} w`, value: (-w * factor).toFixed(3), unit: "kN/m", numeric: true });
      }
      return;
    }
    if (state.kindOf(e) !== kind || !e.geometry.includes(id)) return;
    const params = state.paramsOf(e);
    const keys =
      e.templateId === "point-load"
        ? POINT_LOAD_KEYS.filter((k) => params[k])
        : e.templateId === "distributed-load"
          ? ["w"]
          : Object.keys(params).filter((k) => typeof params[k] === "number");
    (keys.length ? keys : ["Fz"]).forEach((k) =>
      rows.push({
        label: `${e.name} ${k}`,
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

function designOptions(model: any, state: AppState, kind: GeoKind, current: number) {
  return [
    ...(current === -1 ? [{ value: "", label: "None" }] : []),
    ...model.design
      .map((e: any, i: number) => (state.kindOf(e) === kind ? { value: String(i), label: e.name } : null))
      .filter(Boolean),
  ];
}

export function itemEditor(state: AppState, selId: string): TemplateResult | typeof nothing {
  const model = state.model.val;
  const mode = state.mode.val;
  const ins = inspector(state.withDefaults(model), selId);
  const p = parseId(selId);
  if (!p || !ins.groups || ins.title === "Nothing selected") return nothing;

  let groups: PropertyGroup[] = ins.groups.map((g) => ({ ...g, rows: [...g.rows] }));
  const nameRow: PropertyRow = { label: "Name", value: ins.title, control: "input", key: "__name" };
  let entry: any = null;
  let kind: GeoKind | null = null;

  if (p.kind === "point") {
    groups[0].rows = groups[0].rows.map((r) => ({ ...r, control: "input", key: `__${r.label}` }));
    const support = model.supports.find((e: any) => state.kindOf(e) === "point" && e.geometry.includes(p.id));
    groups[0].rows.push(
      {
        label: "Support",
        value: support ? (state.paramsOf(support).type ?? "") : "",
        control: "select",
        key: "__support",
        options: [{ value: "", label: "None" }, ...SUPPORT_TYPES.map((v) => ({ value: v, label: humanize(v) }))],
      },
      ...loadRows(state, model, "point", p.id),
    );
    groups[0].title = undefined;
  } else if (p.kind === "line") {
    const pointOptions = model.points.map(([id]: [number, any]) => ({ value: String(id), label: `Point ${id}` }));
    const designIndex = model.design.findIndex((e: any) => state.kindOf(e) === "line" && e.geometry.includes(p.id));
    const release = model.releases.find((e: any) => state.kindOf(e) === "line" && e.geometry.includes(p.id));
    const mesh = model.mesh.find((e: any) => e.templateId === "line-mesh" && e.geometry.includes(p.id));
    groups[0].rows = [
      ...groups[0].rows.map((r) =>
        r.label === "Start point"
          ? { ...r, label: "Start", control: "select" as const, key: "__start", options: pointOptions }
          : r.label === "End point"
            ? { ...r, label: "End", control: "select" as const, key: "__end", options: pointOptions }
            : r,
      ),
      {
        label: "Section",
        value: designIndex === -1 ? "" : String(designIndex),
        control: "select",
        key: "__design",
        options: designOptions(model, state, "line", designIndex),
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
      ...loadRows(state, model, "line", p.id),
    ];
    groups[0].title = undefined;
  } else if (p.kind === "polygon") {
    const designIndex = model.design.findIndex((e: any) => state.kindOf(e) === "polygon" && e.geometry.includes(p.id));
    groups[0].rows = [
      ...groups[0].rows.map((r) => (r.label === "Points" ? { ...r, control: "input" as const, key: "__polygon" } : r)),
      {
        label: "Section",
        value: designIndex === -1 ? "" : String(designIndex),
        control: "select",
        key: "__design",
        options: designOptions(model, state, "polygon", designIndex),
      },
    ];
    groups[0].title = undefined;
  } else if (p.kind === "case" || p.kind === "combo") {
    groups.unshift({ rows: [nameRow] });
  } else if (p.kind === "entry") {
    entry = model[p.field]?.[p.index];
    kind = entry ? state.kindOf(entry) : null;
    if (entry?.templateId === "grid-system") groups = groups.filter((g) => !["X", "Y", "Z"].includes(g.title || ""));
    let assign = groups.find((g) => g.title === "Assignment");
    if (!assign) {
      assign = { title: "Assignment", rows: [] };
      groups.unshift(assign);
    }
    assign.title = undefined;
    assign.rows = assign.rows.filter((r) => r.key !== "__geometry");
    if (kind) {
      assign.rows.unshift({
        label: KIND_LABEL[kind],
        value: formatIdList(entry.geometry),
        control: "input",
        key: "__geometry",
        placeholder: "e.g. 1, 3, 5-8",
      });
    }
    const templates: string[] = [...state.templatesOf(p.field).keys()].filter(
      (id: string) => (id === "grid-system") === (entry.templateId === "grid-system"),
    );
    if (templates.length > 1) {
      assign.rows.unshift({
        label: "Type",
        value: entry.templateId,
        control: "select",
        key: "__template",
        options: templates.map((id) => ({ value: id, label: state.templateLabel(id) })),
      });
    }
    assign.rows.unshift(nameRow);
    groups = groups.filter((g) => g.rows.length);
  }

  const assigning = mode.mode === "assign" && mode.entry === selId;
  const caseInUse = p.kind === "case" && model.loads.some((e: any) => e.loadCase === p.name);
  const remountKey = `${selId}:${state.inspectorRev.val}:${state.version.val}`;
  const link = (content: string, onClick: () => void, opts: { danger?: boolean; disabled?: boolean; title?: string; pressed?: boolean } = {}) =>
    button({
      size: "sm",
      variant: opts.danger ? "danger" : "ghost",
      className: "sv-btn--link",
      disabled: opts.disabled,
      title: opts.title,
      pressed: opts.pressed,
      onClick,
      content,
    });

  return html`<div class="sv-editor">
    ${keyed(remountKey, renderPropertyGrid(groups, (k, v) => state.onInspectorChange(k, v)))}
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
    ${assigning && kind
      ? html`<p class="caption sv-hint">
          Click ${KIND_LABEL[kind].toLowerCase()} in the view to add or remove them. Esc to finish.
        </p>`
      : nothing}
    <div class="sv-editor__actions">
      ${kind
        ? link(assigning ? "Done" : `Pick ${KIND_LABEL[kind].toLowerCase()}`, () =>
            (state.mode.val = assigning ? { mode: "view", entry: null } : { mode: "assign", entry: selId }),
          { pressed: assigning })
        : nothing}
      ${kind && entry.geometry.length
        ? link("Select in view", () => state.changeSelection({ ...EMPTY_SELECTION, [kind!]: [...entry.geometry] }), {
            title: "Select this item's geometry",
          })
        : nothing}
      ${p.kind === "entry" ? link("Duplicate", () => state.duplicateSelectedEntry(p.field, p.index)) : nothing}
      <span style="flex:1"></span>
      ${link("Delete", () => state.deleteSelected(), {
        danger: true,
        disabled: caseInUse,
        title: caseInUse ? "Remove or move its loads first" : undefined,
      })}
    </div>
  </div>`;
}
