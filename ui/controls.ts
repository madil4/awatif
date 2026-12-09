// Shared lit-html control templates styled by styles/controls.css + styles/tokens.css.
import { html, nothing, svg, type TemplateResult } from "lit-html";
import { live } from "lit-html/directives/live.js";
import type { SelectOption } from "./uiData";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function chevron(dir: "right" | "down" | "left" | "up" = "right"): TemplateResult {
  const rot = { right: 0, down: 90, left: 180, up: 270 }[dir];
  return html`<svg
    width="12"
    height="12"
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    style="transform: rotate(${rot}deg)"
  >
    <path d="M4.2 2.4L7.8 6L4.2 9.6"></path>
  </svg>`;
}

export function chevronOpen(open: boolean): TemplateResult {
  return html`<svg
    class=${cx("sv-chevron", open && "is-open")}
    width="12"
    height="12"
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M4.2 2.4L7.8 6L4.2 9.6"></path>
  </svg>`;
}

export function collapseButton(opts: {
  dir: "right" | "down" | "left" | "up";
  label: string;
  onClick: () => void;
}): TemplateResult {
  return html`<button
    type="button"
    class="sv-collapse-btn"
    title=${opts.label}
    aria-label=${opts.label}
    @click=${opts.onClick}
  >
    ${chevron(opts.dir)}
  </button>`;
}

export function button(opts: {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "md" | "sm";
  pressed?: boolean;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  className?: string;
  onClick?: () => void;
  content: unknown;
}): TemplateResult {
  const variant = opts.variant ?? "secondary";
  const size = opts.size ?? "md";
  return html`<button
    type="button"
    class=${cx("ui-strong", "sv-btn", `sv-btn--${variant}`, `sv-btn--${size}`, opts.className)}
    ?disabled=${!!opts.disabled}
    aria-pressed=${opts.pressed === undefined ? nothing : String(opts.pressed)}
    aria-label=${opts.ariaLabel ?? nothing}
    title=${opts.title ?? nothing}
    @click=${opts.onClick ?? nothing}
  >
    ${opts.content}
  </button>`;
}

const STATUS_ICON = {
  ok: svg`<path d="M3 7.4l2.8 2.8L11 4.6"></path>`,
  warn: svg`<path d="M7 2.2L12.6 12H1.4z"></path><path d="M7 6v2.6M7 10.4v.1"></path>`,
  fail: svg`<path d="M3.6 3.6l6.8 6.8M10.4 3.6l-6.8 6.8"></path>`,
  info: svg`<circle cx="7" cy="7" r="5.4"></circle><path d="M7 6.6v3.2M7 4.4v.1"></path>`,
  neutral: svg`<path d="M3.4 7h7.2"></path>`,
};

export function statusBadge(
  status: "ok" | "warn" | "fail" | "info" | "neutral",
  label: string,
): TemplateResult {
  return html`<span class=${cx("caption", "sv-badge", `sv-badge--${status}`)}>
    <svg
      width="12"
      height="12"
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      ${STATUS_ICON[status]}
    </svg>
    ${label}
  </span>`;
}

function renderOption(o: string | { value: string; label: string }, selected: string): TemplateResult {
  const v = typeof o === "string" ? o : o.value;
  const l = typeof o === "string" ? o : o.label;
  return html`<option value=${v} ?selected=${v === selected}>${l}</option>`;
}

export function select(opts: {
  options: SelectOption[];
  value: string;
  size?: "sm" | "md";
  disabled?: boolean;
  ariaLabel?: string;
  labelledBy?: string;
  className?: string;
  onChange: (value: string) => void;
}): TemplateResult {
  return html`<span class=${cx("sv-select", opts.size === "md" && "sv-select--md", opts.className)}>
    <select
      class="ui sv-select__el"
      ?disabled=${!!opts.disabled}
      aria-label=${opts.ariaLabel ?? nothing}
      aria-labelledby=${opts.labelledBy ?? nothing}
      .value=${live(opts.value)}
      @change=${(e: Event) => opts.onChange((e.target as HTMLSelectElement).value)}
    >
      ${opts.options.map((o) =>
        typeof o === "object" && "options" in o
          ? html`<optgroup label=${o.label}>${o.options.map((sub) => renderOption(sub, opts.value))}</optgroup>`
          : renderOption(o, opts.value),
      )}
    </select>
    <svg
      class="sv-select__chev"
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M2.8 4.6L6 7.8l3.2-3.2"></path>
    </svg>
  </span>`;
}

export function checkbox(opts: {
  checked: boolean;
  disabled?: boolean;
  labelledBy?: string;
  label?: string;
  className?: string;
  onChange: (checked: boolean) => void;
}): TemplateResult {
  return html`<label class=${cx("ui", "sv-check", opts.className)}>
    <input
      type="checkbox"
      class="sv-check__input"
      ?disabled=${!!opts.disabled}
      aria-labelledby=${opts.labelledBy ?? nothing}
      .checked=${live(!!opts.checked)}
      @change=${(e: Event) => opts.onChange((e.target as HTMLInputElement).checked)}
    />
    <span class="sv-check__box" aria-hidden="true">
      <svg
        width="12"
        height="12"
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M2.6 6.4l2.3 2.3L9.4 3.8"></path>
      </svg>
    </span>
    ${opts.label ? html`<span>${opts.label}</span>` : nothing}
  </label>`;
}

export function tabs(opts: {
  tabs: { id: string; label: string; meta?: string | number }[];
  value: string;
  onChange: (id: string) => void;
}): TemplateResult {
  return html`<div role="tablist" class="sv-tabs">
    ${opts.tabs.map((t) => {
      const on = t.id === opts.value;
      return html`<button
        type="button"
        role="tab"
        aria-selected=${String(on)}
        class=${cx("ui-strong", "sv-tab", on && "is-active")}
        @click=${() => opts.onChange(t.id)}
      >
        ${t.label}${t.meta != null ? html`<span class="caption sv-tab__meta">${t.meta}</span>` : nothing}
      </button>`;
    })}
  </div>`;
}

export function panel(opts: {
  title: string;
  collapsible?: boolean;
  open?: boolean;
  flush?: boolean;
  actions?: unknown;
  className?: string;
  onToggle?: (open: boolean) => void;
  body: unknown;
}): TemplateResult {
  const isOpen = opts.collapsible ? opts.open !== false : true;
  return html`<section class=${cx("sv-panel", opts.flush && "sv-panel--flush", !isOpen && "is-collapsed", opts.className)}>
    <header class="sv-panel__head">
      ${opts.collapsible
        ? html`<button
            type="button"
            class="sv-panel__toggle"
            aria-expanded=${String(isOpen)}
            @click=${() => opts.onToggle?.(!isOpen)}
          >
            ${chevronOpen(isOpen)}
            <span class="overline sv-caps">${opts.title}</span>
          </button>`
        : html`<h2 class="sv-panel__title overline sv-caps">${opts.title}</h2>`}
      ${opts.actions ? html`<div class="sv-panel__actions">${opts.actions}</div>` : nothing}
    </header>
    ${isOpen ? html`<div class="sv-panel__body">${opts.body}</div>` : nothing}
  </section>`;
}

export function row(opts: { label: string; unit?: string; content: unknown }): TemplateResult {
  return html`<div class="sv-props__row">
    <span class="ui sv-props__label">${opts.label}</span>
    <span class="sv-props__valuewrap">
      ${opts.content}
      ${opts.unit ? html`<span class="caption sv-props__unit">${opts.unit}</span>` : nothing}
    </span>
  </div>`;
}

export function section(opts: {
  title: string;
  open: boolean;
  onToggle: (open: boolean) => void;
  body: unknown;
}): TemplateResult {
  return html`<div class="sv-props__group">
    <button
      type="button"
      class="sv-props__title sv-props__toggle overline sv-caps"
      aria-expanded=${String(opts.open)}
      @click=${() => opts.onToggle(!opts.open)}
    >
      ${chevron(opts.open ? "down" : "right")} ${opts.title}
    </button>
    ${opts.open ? opts.body : nothing}
  </div>`;
}

export function actions(content: unknown): TemplateResult {
  return html`<div
    style="display:flex;flex-wrap:wrap;gap:var(--space-2);padding:var(--space-2) var(--space-3);border-bottom:1px solid var(--border)"
  >
    ${content}
  </div>`;
}

export function hint(text: string): TemplateResult {
  return html`<p
    class="caption"
    style="margin:0;padding:var(--space-2) var(--space-3);border-bottom:1px solid var(--border);color:var(--ink-muted)"
  >
    ${text}
  </p>`;
}

export function textInput(opts: {
  value: string;
  onChange: (value: string) => void;
  numeric?: boolean;
  label?: string;
  placeholder?: string;
  invalid?: boolean;
  wide?: boolean;
}): TemplateResult {
  const style = [opts.wide ? "max-width:none" : "", opts.invalid ? "border-color:var(--status-fail)" : ""]
    .filter(Boolean)
    .join(";");
  return html`<input
    class=${cx("sv-input", opts.numeric ? "data is-num" : "ui")}
    style=${style || nothing}
    .value=${live(opts.value)}
    placeholder=${opts.placeholder ?? nothing}
    aria-label=${opts.label ?? nothing}
    aria-invalid=${opts.invalid ? "true" : nothing}
    @input=${(e: Event) => opts.onChange((e.target as HTMLInputElement).value)}
  />`;
}

const SEQ_VARS = [
  "--contour-9", "--contour-8", "--contour-7", "--contour-6", "--contour-5",
  "--contour-4", "--contour-3", "--contour-2", "--contour-1",
];
const DIV_VARS = ["--div-pos-2", "--div-pos-1", "--div-mid", "--div-neg-1", "--div-neg-2"];

export function contourLegend(opts: {
  title: string;
  unit?: string;
  min?: number;
  max?: number;
  scale?: "sequential" | "diverging";
  ticks?: number;
  decimals?: number;
  height?: number;
  note?: string;
}): TemplateResult {
  const vars = opts.scale === "diverging" ? DIV_VARS : SEQ_VARS;
  const min = opts.min ?? 0;
  const max = opts.max ?? 1;
  const n = opts.ticks ?? 5;
  const dec = opts.decimals ?? 2;
  const labels: string[] = [];
  for (let i = 0; i < n; i++) {
    labels.push(Number(max - ((max - min) * i) / (n - 1)).toFixed(dec).replace("-", "−"));
  }
  return html`<figure class="sv-legend">
    <figcaption class="sv-legend__head">
      <span class="ui-strong">${opts.title}</span>
      ${opts.unit ? html`<span class="caption sv-legend__unit">${opts.unit}</span>` : nothing}
    </figcaption>
    <div class="sv-legend__body" style="height:${opts.height ?? 176}px">
      <div class="sv-legend__bar" aria-hidden="true">
        ${vars.map((v) => html`<span style="background:var(${v})"></span>`)}
      </div>
      <div class="sv-legend__ticks">
        ${labels.map(
          (l, k) => html`<span class="caption sv-legend__tick" style="top:${(k / (n - 1)) * 100}%">${l}</span>`,
        )}
      </div>
    </div>
    ${opts.note ? html`<div class="caption sv-legend__note">${opts.note}</div>` : nothing}
  </figure>`;
}
