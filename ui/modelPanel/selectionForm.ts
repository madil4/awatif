// The shared form for several selected points or lines: one value per property, "Mixed" where
// they differ, and a change applies to all of them. Loads are added to or removed from the selection.
import { html, nothing, type TemplateResult } from "lit-html";
import { button, row, select, textInput } from "../controls";
import { allNames, formatIdList, uniqueName } from "../model";
import { humanize } from "../uiData";
import {
  KINDS,
  KIND_LABEL,
  POINT_LOAD_KEYS,
  RELEASE_TYPES,
  SUPPORT_TYPES,
  UDL_DIRECTIONS,
  asNumber,
  type AppState,
  type GeoKind,
} from "../state";

const MIXED = "__mixed";

// The common value of `valueOf` over ids, or MIXED
function common(ids: number[], valueOf: (id: number) => string): string {
  const values = new Set(ids.map(valueOf));
  return values.size === 1 ? [...values][0] : MIXED;
}

function withMixed(options: { value: string; label: string }[], value: string) {
  return value === MIXED ? [{ value: MIXED, label: "Mixed" }, ...options] : options;
}

export function selectionForm(state: AppState): TemplateResult {
  const model = state.model.val;
  const selection = state.selection.val;
  const loadForm = state.loadForm.val;
  const kinds = KINDS.filter((k) => selection[k].length);
  const count = kinds.reduce((n, k) => n + selection[k].length, 0);

  const entryOf = (field: string, kind: GeoKind, id: number) =>
    model[field].find((e: any) => state.kindOf(e) === kind && e.geometry.includes(id));
  const typeOf = (field: string, kind: GeoKind) => (id: number) => {
    const e = entryOf(field, kind, id);
    return e ? String(state.paramsOf(e).type ?? "") : "";
  };

  const points = selection.point;
  const lines = selection.line;

  // Loads: point loads on points, distributed loads on lines
  const loadKind: GeoKind | null = lines.length ? "line" : points.length ? "point" : null;
  const loadType = loadKind === "point" ? "point-load" : "distributed-load";
  const loadCase = model.loadCases.includes(loadForm.loadCase)
    ? loadForm.loadCase
    : model.loadCases.includes(state.activeLoad.val)
      ? (state.activeLoad.val as string)
      : (model.loadCases[0] ?? "");
  const loadParams = () => {
    if (loadKind === "point") {
      const out: Record<string, number> = {};
      for (const k of POINT_LOAD_KEYS) {
        const v = asNumber(loadForm[k]);
        if (v === null) return null;
        out[k] = v;
      }
      return out;
    }
    const w = asNumber(loadForm.w);
    return w === null ? null : { w, direction: loadForm.direction };
  };
  const params = loadParams();
  const loadInput = (k: string, unit: string) =>
    row({
      label: k,
      unit,
      content: textInput({
        numeric: true,
        label: k,
        value: loadForm[k],
        invalid: asNumber(loadForm[k]) === null,
        onChange: (v) => (state.loadForm.val = { ...loadForm, [k]: v }),
      }),
    });
  const chooseLoadCase = (value: string) => {
    if (value !== "__new") {
      state.loadForm.val = { ...loadForm, loadCase: value };
      return;
    }
    const name = uniqueName(allNames(model), "Case");
    state.commit({ ...model, loadCases: [...model.loadCases, name] });
    state.loadForm.val = { ...loadForm, loadCase: name };
  };

  // Section (design member) for lines
  const sectionValue = common(lines, (id) => {
    const i = model.design.findIndex((e: any) => state.kindOf(e) === "line" && e.geometry.includes(id));
    return i === -1 ? "" : String(i);
  });
  const sectionOptions = [
    ...(sectionValue === "" ? [{ value: "", label: "None" }] : []),
    ...model.design
      .map((e: any, i: number) => (state.kindOf(e) === "line" ? { value: String(i), label: e.name } : null))
      .filter(Boolean),
    ...[...state.templatesOf("design").keys()]
      .filter((id: string) => state.kindOf({ templateId: id }) === "line")
      .map((id: string) => ({ value: `new|${id}`, label: `New ${state.templateLabel(id)}…` })),
  ];
  const meshValue = common(lines, (id) => {
    const e = model.mesh.find((m: any) => m.templateId === "line-mesh" && m.geometry.includes(id));
    return e ? String(state.paramsOf(e).divisions ?? "") : "";
  });

  const supportValue = common(points, typeOf("supports", "point"));
  const releaseValue = common(lines, typeOf("releases", "line"));
  const typeOptions = (types: string[]) => [{ value: "", label: "None" }, ...types.map((v) => ({ value: v, label: humanize(v) }))];

  return html`<div class="sv-selection">
    <div class="sv-selection__head">
      <span class="ui-strong">${count} selected</span>
      <span class="caption sv-selection__ids">
        ${kinds.map((k) => `${KIND_LABEL[k]} ${formatIdList(selection[k])}`).join(" · ")}
      </span>
    </div>
    <div class="sv-props">
      ${points.length
        ? row({
            label: "Support",
            content: select({
              ariaLabel: "Support",
              options: withMixed(typeOptions(SUPPORT_TYPES), supportValue),
              value: supportValue,
              onChange: (v) => v !== MIXED && state.applyTyped("supports", "point-support", "point", v),
            }),
          })
        : nothing}
      ${lines.length
        ? html`
            ${row({
              label: "Section",
              content: select({
                ariaLabel: "Section",
                options: withMixed(sectionOptions as any, sectionValue),
                value: sectionValue,
                onChange: (v) => v !== MIXED && v !== "" && state.assignSectionToSelection("line", v),
              }),
            })}
            ${row({
              label: "Release",
              content: select({
                ariaLabel: "Release",
                options: withMixed(typeOptions(RELEASE_TYPES), releaseValue),
                value: releaseValue,
                onChange: (v) => v !== MIXED && state.applyTyped("releases", "releases", "line", v),
              }),
            })}
            ${state.templateById.has("line-mesh")
              ? row({
                  label: "Mesh divisions",
                  content: html`<input
                    class="sv-input data is-num"
                    .value=${meshValue === MIXED ? "" : meshValue}
                    placeholder=${meshValue === MIXED ? "Mixed" : "1"}
                    aria-label="Mesh divisions"
                    @change=${(e: Event) => {
                      const n = asNumber((e.target as HTMLInputElement).value);
                      if (n !== null && n >= 1)
                        state.assignOtherToSelection("mesh", "line-mesh", "line", { divisions: Math.round(n) }, false);
                    }}
                  />`,
                })
              : nothing}
          `
        : nothing}
    </div>
    ${loadKind
      ? html`<div class="caption sv-props__title">
            ${loadKind === "point" ? "Point load" : "Distributed load"} on ${selection[loadKind].length}
            ${KIND_LABEL[loadKind].toLowerCase()}
          </div>
          <div class="sv-props">
            ${row({
              label: "Load case",
              content: select({
                ariaLabel: "Load case",
                options: [
                  ...model.loadCases.map((n: string) => ({ value: n, label: n })),
                  { value: "__new", label: "New load case…" },
                ],
                value: loadCase || "__new",
                onChange: chooseLoadCase,
              }),
            })}
            ${loadKind === "point"
              ? POINT_LOAD_KEYS.map((k) => loadInput(k, k.startsWith("F") ? "kN" : "kN·m"))
              : html`${loadInput("w", "kN/m")}
                ${row({
                  label: "Direction",
                  content: select({
                    ariaLabel: "Direction",
                    options: UDL_DIRECTIONS.map((v) => ({ value: v, label: humanize(v) })),
                    value: loadForm.direction,
                    onChange: (v) => (state.loadForm.val = { ...loadForm, direction: v }),
                  }),
                })}`}
          </div>
          <div class="sv-editor__actions">
            ${button({
              size: "sm",
              variant: "secondary",
              disabled: !params,
              onClick: () => state.assignLoadToSelection("add", loadType, loadKind, loadCase, params),
              content: "Add load",
            })}
            ${button({
              size: "sm",
              variant: "ghost",
              className: "sv-btn--link",
              title: `Remove this case's ${loadKind === "point" ? "point" : "distributed"} loads from the selection`,
              onClick: () => state.assignLoadToSelection("remove", loadType, loadKind, loadCase, null),
              content: "Remove loads",
            })}
          </div>`
      : nothing}
    <div class="sv-editor__actions sv-selection__foot">
      ${button({ size: "sm", variant: "ghost", className: "sv-btn--link", onClick: () => state.select(null), content: "Clear" })}
      <span style="flex:1"></span>
      ${button({ size: "sm", variant: "danger", className: "sv-btn--link", onClick: () => state.deleteSelection(), content: "Delete" })}
    </div>
  </div>`;
}
