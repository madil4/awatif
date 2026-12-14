// Shared property list (label · control · unit rows in titled groups) and the grid-line editor.
import { html, nothing, type TemplateResult } from "lit-html";
import { actions, button, checkbox, cx, select } from "../controls";
import type { PropertyGroup } from "../uiData";
import { asNumber, nextGridId } from "../state";

let uid = 0;

export function renderPropertyGrid(groups: PropertyGroup[], onChange: (key: string, value: any) => void): TemplateResult {
  const base = `sv-prop-${uid++}`;
  return html`<div class="sv-props" role="group">
    ${groups.map(
      (g, gi) => html`<div class="sv-props__group">
        ${g.title ? html`<div class="caption sv-props__title">${g.title}</div>` : nothing}
        ${(g.rows || []).map((r, ri) => {
          const isNum = r.numeric || typeof r.value === "number";
          const id = `${base}-${gi}-${ri}`;
          const ctrl = r.control || (r.editable ? "input" : null);
          const emit = (v: any) => onChange(r.key || r.label, v);
          let ctrlEl: unknown;
          if (ctrl === "select") {
            ctrlEl = select({ options: r.options || [], value: String(r.value ?? ""), labelledBy: id, onChange: emit });
          } else if (ctrl === "checkbox") {
            ctrlEl = checkbox({ checked: !!r.value, labelledBy: id, onChange: emit });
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
            <span class="ui sv-props__label" id=${id} title=${r.label}>${r.label}</span>
            <span class="sv-props__valuewrap">
              ${ctrlEl} ${r.unit ? html`<span class="caption sv-props__unit">${r.unit}</span>` : nothing}
            </span>
          </div>`;
        })}
      </div>`,
    )}
  </div>`;
}

export function renderGridEditor(entry: any, onChange: (params: any, key?: string) => void): TemplateResult {
  const p = entry.params || {};
  const all = ["x", "y", "z"].flatMap((a) => (p[a] || []).map((g: any) => g.id));
  const update = (axis: string, list: any[], key?: string) => onChange({ ...p, [axis]: list }, key);

  return html`${["x", "y", "z"].map((axis) => {
    const lines: any[] = p[axis] || [];
    return html`<div class="sv-props__group">
      <div class="caption sv-props__title">${axis.toUpperCase()} grid lines</div>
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
          variant: "ghost",
          className: "sv-btn--link",
          onClick: () => {
            const last = lines[lines.length - 1];
            const prev = lines[lines.length - 2];
            const ordinate = last ? last.ordinate + (prev ? last.ordinate - prev.ordinate || 5 : 5) : 0;
            const first = axis === "x" ? "A" : axis === "y" ? "1" : "Z1";
            const id = last ? nextGridId(last.id, all) : all.includes(first) ? nextGridId(first, all) : first;
            update(axis, [...lines, { id, ordinate, visible: true, bubble: last?.bubble ?? (axis === "y" ? "start" : "end") }]);
          },
          content: `+ ${axis.toUpperCase()} line`,
        }),
      )}
    </div>`;
  })}`;
}
