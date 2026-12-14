import { ComponentsType } from "../../data-model.ts";
import type { DesignTemplate } from "./data-model.ts";
import { genericMember } from "./generic-member/genericMember.ts";

type DesignEntry = { templateId: string; geometry?: number[]; params?: Record<string, unknown> };
type Templates = Map<ComponentsType, Map<string, any>>;

// kg per kN of weight: g = 10 m/s², the rounding behind the unit weights the
// sections use (78.5 kN/m³ for 7850 kg/m³ steel, 25 kN/m³ for 2500 kg/m³
// concrete), so an IPE 300 weighs 42.2 kg/m as in the section tables.
export const KG_PER_KN = 100;

// Weight per metre (kN/m, undefined when the section cannot be resolved) and
// design template of each line, resolved as getElementsProps does: a later
// design entry wins, and a line without one gets the generic-member defaults.
function lineSections({
  design,
  lineIds,
  templates,
}: {
  design: DesignEntry[];
  lineIds: Iterable<number>;
  templates: Templates;
}): Map<number, { templateId: string; w: number | undefined }> {
  const weightOf = (template: DesignTemplate<any, any>, params: Record<string, unknown> | undefined) => {
    try {
      const props = template.getElementsProps({ params: { ...template.defaultParams, ...params } });
      return (props.unitWeight ?? 0) * props.area;
    } catch {
      return undefined;
    }
  };

  const byLine = new Map<number, { templateId: string; w: number | undefined }>();
  for (const entry of design) {
    const template = templates.get(ComponentsType.DESIGN)?.get(entry.templateId) as DesignTemplate<any, any>;
    if (!template) continue;
    const section = { templateId: entry.templateId, w: weightOf(template, entry.params) };
    for (const id of entry.geometry ?? []) byLine.set(id, section);
  }

  const fallback = { templateId: "generic-member", w: weightOf(genericMember, undefined) };
  const sections = new Map<number, { templateId: string; w: number | undefined }>();
  for (const id of lineIds) sections.set(id, byLine.get(id) ?? fallback);
  return sections;
}

// Weight per metre (kN/m) of each line: the unit weight times the area of its
// section. A line whose section cannot be resolved, e.g. an unknown profile,
// is left out of the map.
export function getLineWeights(args: { design: DesignEntry[]; lineIds: Iterable<number>; templates: Templates }): Map<number, number> {
  const weights = new Map<number, number>();
  for (const [id, { w }] of lineSections(args)) if (w !== undefined) weights.set(id, w);
  return weights;
}

export type ModelWeight = {
  kN: number; // Σ γ·A·L of the bare members: no self-weight factor
  kg: number; // kN × KG_PER_KN
  length: number; // m of members
  lines: number;
  placeholders: number[]; // lines weighed with generic-member values
  unknown: number[]; // lines whose section cannot be resolved; kN and kg leave them out
};

// The weight of the whole structure, from each line's section and length. It
// is what the self-weight load applies with factor 1, so in a Self-weight
// case the reactions sum to it. It counts even when the model has no
// self-weight load.
export function getModelWeight({
  design,
  points,
  lines,
  templates,
}: {
  design: DesignEntry[];
  points: Map<number, number[]>;
  lines: Map<number, number[]>;
  templates: Templates;
}): ModelWeight {
  const sections = lineSections({ design, lineIds: lines.keys(), templates });
  const weight: ModelWeight = { kN: 0, kg: 0, length: 0, lines: 0, placeholders: [], unknown: [] };
  for (const [id, [p1, p2]] of lines) {
    const a = points.get(p1);
    const b = points.get(p2);
    if (!a || !b) continue;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const { templateId, w } = sections.get(id)!;
    weight.lines++;
    weight.length += L;
    if (templateId === "generic-member") weight.placeholders.push(id);
    if (w === undefined) weight.unknown.push(id);
    else weight.kN += w * L;
  }
  weight.kg = weight.kN * KG_PER_KN;
  return weight;
}
