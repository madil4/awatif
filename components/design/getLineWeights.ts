import { ComponentsType } from "../../data-model.ts";
import type { DesignTemplate } from "./data-model.ts";
import { genericMember } from "./generic-member/genericMember.ts";

type DesignEntry = { templateId: string; geometry?: number[]; params?: Record<string, unknown> };

// Weight per metre (kN/m) of each line: the unit weight times the area of its
// section, resolved as getElementsProps does (a later design entry wins, and a
// line without one gets the generic-member defaults). A line whose section
// cannot be resolved, e.g. an unknown profile, is left out of the map.
export function getLineWeights({
  design,
  lineIds,
  templates,
}: {
  design: DesignEntry[];
  lineIds: Iterable<number>;
  templates: Map<ComponentsType, Map<string, any>>;
}): Map<number, number> {
  const weightOf = (template: DesignTemplate<any, any>, params: Record<string, unknown> | undefined) => {
    try {
      const props = template.getElementsProps({ params: { ...template.defaultParams, ...params } });
      return (props.unitWeight ?? 0) * props.area;
    } catch {
      return undefined;
    }
  };

  const byLine = new Map<number, number | undefined>();
  for (const entry of design) {
    const template = templates.get(ComponentsType.DESIGN)?.get(entry.templateId) as DesignTemplate<any, any>;
    if (!template) continue;
    const w = weightOf(template, entry.params);
    for (const id of entry.geometry ?? []) byLine.set(id, w);
  }

  const fallback = weightOf(genericMember, undefined);
  const weights = new Map<number, number>();
  for (const id of lineIds) {
    const w = byLine.has(id) ? byLine.get(id) : fallback;
    if (w !== undefined) weights.set(id, w);
  }
  return weights;
}
