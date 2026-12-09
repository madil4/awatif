import type { SupportTemplate } from "./data-model.ts";
import { type Components, ComponentsType } from "../../data-model.ts";

export function getSupports({
  components,
  geometryMapping,
  templates,
}: {
  components: Components["val"];
  geometryMapping: {
    pointToNodes: Map<number, number[]>;
    lineToElements: Map<number, number[]>;
  };
  templates: Map<ComponentsType, Map<string, any>>;
}): Map<number, [boolean, boolean, boolean, boolean, boolean, boolean]> {
  const supports = new Map<
    number,
    [boolean, boolean, boolean, boolean, boolean, boolean]
  >();

  const supportComponents = components.get(ComponentsType.SUPPORTS) ?? [];

  supportComponents.forEach((component) => {
    const template = templates
      .get(ComponentsType.SUPPORTS)
      ?.get(component.templateId) as SupportTemplate<any>;
    if (!template) return;

    const { support } = template.getSupport({
      params: ({ ...template.defaultParams, ...component.params }) as Parameters<
        typeof template.getSupport
      >[0]["params"],
    });

    component.geometry.forEach((pointId) => {
      const nodeIndices = geometryMapping.pointToNodes.get(pointId);
      if (!nodeIndices) return;

      nodeIndices.forEach((nodeIdx) => {
        const existingSupport = supports.get(nodeIdx);
        if (existingSupport) {
          // Several supports on one node: a DOF is restrained if any of them restrains it
          supports.set(nodeIdx, [
            existingSupport[0] || support[0],
            existingSupport[1] || support[1],
            existingSupport[2] || support[2],
            existingSupport[3] || support[3],
            existingSupport[4] || support[4],
            existingSupport[5] || support[5],
          ]);
        } else {
          supports.set(nodeIdx, [
            support[0],
            support[1],
            support[2],
            support[3],
            support[4],
            support[5],
          ]);
        }
      });
    });
  });

  return supports;
}
