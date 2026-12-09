// Right sidebar (top): Assign panel for Selection, Loads, Support, Section, Release, and Mesh/other.
import van from "vanjs-core";
import { html, nothing, render } from "lit-html";
import {
  actions,
  button,
  checkbox,
  chevronOpen,
  collapseButton,
  hint,
  row,
  section,
  select,
  textInput,
} from "../controls";
import { FIELD_LABELS, allNames, formatIdList, parseIdList, uniqueName } from "../model";
import { ENUMS, UNITS, humanize } from "../uiData";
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

export function getAssign(state: AppState): HTMLElement {
  const el = document.createElement("section");
  el.className = "sv-panel sv-panel--flush";

  // Local text & validation state for the 3 geometry id inputs, kept in sync with viewer selection
  const idsText: Record<GeoKind, { text: string; bad: string[]; lastKey: string }> = {
    point: { text: "", bad: [], lastKey: "" },
    line: { text: "", bad: [], lastKey: "" },
    polygon: { text: "", bad: [], lastKey: "" },
  };
  const idsRev = van.state(0);

  van.derive(() => {
    void idsRev.val;
    const model = state.model.val;
    const selection = state.selection.val;
    const filter = state.filter.val;
    const activeLoad = state.activeLoad.val;
    const layout = state.layout.val;
    const loadForm = state.loadForm.val;
    const supportType = state.supportType.val;
    const releaseType = state.releaseType.val;
    const sectionVal = state.section.val;
    const other = state.other.val;

    const isOpen = layout.panels.assign !== false;
    el.classList.toggle("is-collapsed", !isOpen);

    const valid: Record<GeoKind, number[]> = {
      point: model.points.map(([id]: [number, any]) => id),
      line: model.lines.map(([id]: [number, any]) => id),
      polygon: model.polygons.map(([id]: [number, any]) => id),
    };
    const selCount = KINDS.reduce((n, k) => n + selection[k].length, 0);
    const kindsShown = KINDS.filter((k) => k !== "polygon" || model.polygons.length);

    // Sync typed id fields when selection changes outside the input
    for (const k of KINDS) {
      const key = selection[k].join(",");
      if (key !== idsText[k].lastKey) {
        idsText[k].lastKey = key;
        idsText[k].text = formatIdList(selection[k]);
        idsText[k].bad = [];
      }
    }

    const caseOptions = [
      ...model.loadCases.map((n: string) => ({ value: n, label: n })),
      { value: "__new", label: "New load case…" },
    ];
    const loadCase = model.loadCases.includes(loadForm.loadCase)
      ? loadForm.loadCase
      : model.loadCases.includes(activeLoad)
        ? (activeLoad as string)
        : (model.loadCases[0] ?? "");
    const loadType =
      selection.point.length && !selection.line.length
        ? "point-load"
        : selection.line.length && !selection.point.length
          ? "distributed-load"
          : loadForm.type;
    const loadKind: GeoKind = loadType === "point-load" ? "point" : "line";

    const chooseLoadCase = (value: string) => {
      if (value !== "__new") {
        state.loadForm.val = { ...loadForm, loadCase: value };
        return;
      }
      const name = uniqueName(allNames(model), "Case");
      state.commit({ ...model, loadCases: [...model.loadCases, name] });
      state.loadForm.val = { ...loadForm, loadCase: name };
    };

    const loadParams = () => {
      if (loadType === "point-load") {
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

    const numLoadRow = (k: string, unit: string) =>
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

    // Section
    const sectionKind: GeoKind | null = selection.line.length ? "line" : selection.polygon.length ? "polygon" : null;
    const designTemplates = [...state.templatesOf("design").keys()].filter(
      (id: string) => state.kindOf({ templateId: id }) === sectionKind,
    );
    const sectionOptions = sectionKind
      ? [
          ...model.design
            .map((e: any, i: number) => (state.kindOf(e) === sectionKind ? { value: String(i), label: e.name } : null))
            .filter(Boolean),
          ...designTemplates.map((id: string) => ({ value: `new|${id}`, label: `New ${state.templateLabel(id)}…` })),
        ]
      : [];
    const sectionValue = sectionOptions.some((o: any) => o.value === sectionVal)
      ? sectionVal
      : ((sectionOptions[0] as any)?.value ?? "");

    // Mesh & other
    const OTHER_FIELDS = ["mesh", "localAxes", "imperfections"].filter((f) => state.templatesOf(f).size);
    const otherField = OTHER_FIELDS.includes(other.field) ? other.field : OTHER_FIELDS[0];
    const otherTemplates: string[] = otherField ? [...state.templatesOf(otherField).keys()] : [];
    const otherTemplate = otherTemplates.includes(other.templateId) ? other.templateId : otherTemplates[0];
    const otherKind = otherTemplate ? state.kindOf({ templateId: otherTemplate }) : null;
    const otherDefaults = otherTemplate ? state.primitiveDefaults(otherTemplate) : {};
    const otherValue = (k: string) =>
      other.templateId === otherTemplate && other.params[k] !== undefined ? other.params[k] : otherDefaults[k];

    const applyOther = (remove: boolean) => {
      if (!otherField || !otherTemplate || !otherKind) return;
      if (remove) {
        state.assignOtherToSelection(otherField, otherTemplate, otherKind, {}, true);
        return;
      }
      const params: Record<string, any> = {};
      for (const [k, d] of Object.entries(otherDefaults)) {
        const v = otherValue(k);
        if (typeof d === "number") {
          const n = asNumber(String(v));
          if (n === null) return;
          params[k] = n;
        } else {
          params[k] = typeof d === "boolean" ? !!v : v;
        }
      }
      state.assignOtherToSelection(otherField, otherTemplate, otherKind, params, false);
    };

    const currentParams = loadParams();

    const body = html`
      ${section({
        title: "Selection",
        open: state.groupOpen("a:selection"),
        onToggle: (v) => state.setGroup("a:selection", v),
        body: html`
          ${kindsShown.map((k) => {
            const st = idsText[k];
            return row({
              label: KIND_LABEL[k],
              content: html`<span
                title=${st.bad.length ? `Not in the model: ${st.bad.join(", ")}` : nothing}
                style="display:flex;flex:1"
              >
                ${textInput({
                  value: st.text,
                  label: `${KIND_LABEL[k]} ids`,
                  wide: true,
                  placeholder: "e.g. 1, 3, 5-8",
                  invalid: st.bad.length > 0,
                  onChange: (v) => {
                    st.text = v;
                    const r = parseIdList(v, valid[k]);
                    st.bad = r.bad;
                    st.lastKey = r.ids.join(",");
                    idsRev.val++;
                    state.changeSelection({ ...selection, [k]: r.ids });
                  },
                })}
              </span>`,
            });
          })}
          ${row({
            label: "Pick in view",
            content: html`<span style="display:flex;flex-wrap:wrap;gap:var(--space-2);justify-content:flex-end">
              ${kindsShown.map((k) =>
                checkbox({
                  checked: filter[k],
                  label: KIND_LABEL[k],
                  onChange: (v) => (state.filter.val = { ...filter, [k]: v }),
                }),
              )}
            </span>`,
          })}
          ${actions(html`
            ${button({
              size: "sm",
              variant: "secondary",
              onClick: () => state.changeSelection({ point: valid.point, line: [], polygon: [] }),
              content: "All points",
            })}
            ${button({
              size: "sm",
              variant: "secondary",
              onClick: () => state.changeSelection({ point: [], line: valid.line, polygon: [] }),
              content: "All lines",
            })}
            ${button({
              size: "sm",
              variant: "ghost",
              disabled: !selCount,
              onClick: () => state.select(null),
              content: "Clear",
            })}
            ${button({
              size: "sm",
              variant: "danger",
              disabled: !selCount,
              onClick: () => state.deleteSelection(),
              content: "Delete",
            })}
          `)}
          ${hint("Shift+click toggles an item in the view; Shift+drag left to right adds, right to left removes. Or type ids.")}
        `,
      })}
      ${section({
        title: "Loads",
        open: state.groupOpen("a:loads"),
        onToggle: (v) => state.setGroup("a:loads", v),
        body: html`
          ${selection.point.length && selection.line.length
            ? row({
                label: "Type",
                content: select({
                  ariaLabel: "Load type",
                  options: [
                    { value: "point-load", label: "Point load (points)" },
                    { value: "distributed-load", label: "Distributed load (lines)" },
                  ],
                  value: loadType,
                  onChange: (v) => (state.loadForm.val = { ...loadForm, type: v }),
                }),
              })
            : !selCount
              ? row({
                  label: "Type",
                  content: select({
                    ariaLabel: "Load type",
                    options: [
                      { value: "point-load", label: "Point load" },
                      { value: "distributed-load", label: "Distributed load" },
                    ],
                    value: loadType,
                    onChange: (v) => (state.loadForm.val = { ...loadForm, type: v }),
                  }),
                })
              : row({
                  label: "Type",
                  content: html`<span class="ui sv-props__value">${loadType === "point-load" ? "Point load" : "Distributed load (UDL)"}</span>`,
                })}
          ${row({
            label: "Load case",
            content: select({
              ariaLabel: "Load case",
              options: caseOptions,
              value: loadCase || "__new",
              onChange: chooseLoadCase,
            }),
          })}
          ${loadType === "point-load"
            ? POINT_LOAD_KEYS.map((k) => numLoadRow(k, k.startsWith("F") ? "kN" : "kN·m"))
            : html`
                ${numLoadRow("w", "kN/m")}
                ${row({
                  label: "Direction",
                  content: select({
                    ariaLabel: "Direction",
                    options: UDL_DIRECTIONS.map((v) => ({ value: v, label: humanize(v) })),
                    value: loadForm.direction,
                    onChange: (v) => (state.loadForm.val = { ...loadForm, direction: v }),
                  }),
                })}
              `}
          ${actions(html`
            ${button({
              size: "sm",
              variant: "primary",
              disabled: !selection[loadKind].length || !currentParams,
              onClick: () => state.assignLoadToSelection("add", loadType, loadKind, loadCase, currentParams),
              content: "Add",
            })}
            ${button({
              size: "sm",
              variant: "secondary",
              disabled: !selection[loadKind].length || !currentParams,
              title: `Replace this case's ${loadKind === "point" ? "point" : "distributed"} loads on the selection`,
              onClick: () => state.assignLoadToSelection("replace", loadType, loadKind, loadCase, currentParams),
              content: "Replace",
            })}
            ${button({
              size: "sm",
              variant: "ghost",
              disabled: !selection[loadKind].length,
              title: "Remove this case's loads of this type from the selection",
              onClick: () => state.assignLoadToSelection("remove", loadType, loadKind, loadCase, null),
              content: "Remove",
            })}
          `)}
          ${hint(
            selection[loadKind].length
              ? `Applies to ${selection[loadKind].length} ${KIND_LABEL[loadKind].toLowerCase()}. Gravity is a negative ${loadType === "point-load" ? "Fz" : "w on global z"}.`
              : `Select ${KIND_LABEL[loadKind].toLowerCase()} to load.`,
          )}
        `,
      })}
      ${section({
        title: "Support",
        open: state.groupOpen("a:support"),
        onToggle: (v) => state.setGroup("a:support", v),
        body: html`
          ${row({
            label: "Type",
            content: select({
              ariaLabel: "Support type",
              options: SUPPORT_TYPES.map((v) => ({ value: v, label: humanize(v) })),
              value: supportType,
              onChange: (v) => (state.supportType.val = v),
            }),
          })}
          ${actions(html`
            ${button({
              size: "sm",
              variant: "primary",
              disabled: !selection.point.length,
              onClick: () => state.applyTyped("supports", "point-support", "point", supportType),
              content: `Assign to ${selection.point.length} points`,
            })}
            ${button({
              size: "sm",
              variant: "ghost",
              disabled: !selection.point.length,
              onClick: () => state.applyTyped("supports", "point-support", "point", ""),
              content: "Remove",
            })}
          `)}
        `,
      })}
      ${section({
        title: "Section",
        open: state.groupOpen("a:section"),
        onToggle: (v) => state.setGroup("a:section", v),
        body: sectionKind
          ? html`
              ${row({
                label: "Design member",
                content: select({
                  ariaLabel: "Design member",
                  options: sectionOptions as any,
                  value: sectionValue,
                  onChange: (v) => (state.section.val = v),
                }),
              })}
              ${actions(
                button({
                  size: "sm",
                  variant: "primary",
                  onClick: () => state.assignSectionToSelection(sectionKind, sectionValue),
                  content: `Assign to ${selection[sectionKind].length} ${KIND_LABEL[sectionKind].toLowerCase()}`,
                }),
              )}
              ${hint("Each line has one design member: assigning moves it from its current one. Edit the member's properties by selecting it in the tree.")}
            `
          : hint("Select lines or polygons to assign a section."),
      })}
      ${section({
        title: "Release",
        open: state.groupOpen("a:release"),
        onToggle: (v) => state.setGroup("a:release", v),
        body: html`
          ${row({
            label: "Type",
            content: select({
              ariaLabel: "Release type",
              options: RELEASE_TYPES.map((v) => ({ value: v, label: humanize(v) })),
              value: releaseType,
              onChange: (v) => (state.releaseType.val = v),
            }),
          })}
          ${actions(html`
            ${button({
              size: "sm",
              variant: "primary",
              disabled: !selection.line.length,
              onClick: () => state.applyTyped("releases", "releases", "line", releaseType),
              content: `Assign to ${selection.line.length} lines`,
            })}
            ${button({
              size: "sm",
              variant: "ghost",
              disabled: !selection.line.length,
              onClick: () => state.applyTyped("releases", "releases", "line", ""),
              content: "Remove",
            })}
          `)}
        `,
      })}
      ${otherField
        ? section({
            title: "Mesh and other",
            open: state.groupOpen("a:other"),
            onToggle: (v) => state.setGroup("a:other", v),
            body: html`
              ${row({
                label: "Component",
                content: select({
                  ariaLabel: "Component",
                  options: OTHER_FIELDS.map((f) => ({ value: f, label: FIELD_LABELS[f] })),
                  value: otherField,
                  onChange: (v) => (state.other.val = { field: v, templateId: "", params: {} }),
                }),
              })}
              ${otherTemplates.length > 1
                ? row({
                    label: "Template",
                    content: select({
                      ariaLabel: "Template",
                      options: otherTemplates.map((id) => ({ value: id, label: state.templateLabel(id) })),
                      value: otherTemplate,
                      onChange: (v) => (state.other.val = { field: otherField, templateId: v, params: {} }),
                    }),
                  })
                : nothing}
              ${Object.entries(otherDefaults).map(([k, d]) => {
                const enumKey = `${otherTemplate}.${k}`;
                const updateParam = (val: any) => {
                  state.other.val = {
                    field: otherField,
                    templateId: otherTemplate,
                    params: { ...(other.templateId === otherTemplate ? other.params : {}), [k]: val },
                  };
                };
                return row({
                  label: humanize(k),
                  unit: UNITS[k],
                  content:
                    typeof d === "boolean"
                      ? checkbox({ checked: !!otherValue(k), onChange: updateParam })
                      : ENUMS[enumKey]
                        ? select({
                            ariaLabel: k,
                            options: ENUMS[enumKey].map((v) => ({ value: v, label: humanize(v) })),
                            value: String(otherValue(k)),
                            onChange: (v) => updateParam(typeof d === "number" ? Number(v) : v),
                          })
                        : textInput({
                            numeric: typeof d === "number",
                            label: k,
                            value: String(otherValue(k)),
                            onChange: updateParam,
                          }),
                });
              })}
              ${actions(html`
                ${button({
                  size: "sm",
                  variant: "primary",
                  disabled: !otherKind || !selection[otherKind].length,
                  onClick: () => applyOther(false),
                  content: `Assign to ${otherKind ? `${selection[otherKind].length} ${KIND_LABEL[otherKind].toLowerCase()}` : ""}`,
                })}
                ${button({
                  size: "sm",
                  variant: "ghost",
                  disabled: !otherKind || !selection[otherKind].length,
                  onClick: () => applyOther(true),
                  content: "Remove",
                })}
              `)}
            `,
          })
        : nothing}
    `;

    render(
      html`
        <header class="sv-panel__head">
          <button
            type="button"
            class="sv-panel__toggle"
            aria-expanded=${String(isOpen)}
            @click=${() => state.setPanel("assign", !isOpen)}
          >
            ${chevronOpen(isOpen)}
            <span class="overline sv-caps">Assign</span>
          </button>
          <div class="sv-panel__actions">
            ${collapseButton({
              dir: "right",
              label: "Hide inspector",
              onClick: () => state.setCollapsed("right", true),
            })}
          </div>
        </header>
        ${isOpen ? html`<div class="sv-panel__body">${body}</div>` : nothing}
      `,
      el,
    );
  });

  return el;
}
