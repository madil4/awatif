import type { DesignTemplate } from "./data-model.ts";
import { type Components, ComponentsType, type ElementProps } from "../../data-model.ts";
import { genericMember } from "./generic-member/genericMember.ts";

export function getElementsProps({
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
}): Map<number, ElementProps> {
  const elementsProps = new Map<number, ElementProps>();

  const designComponents = components.get(ComponentsType.DESIGN) ?? [];

  designComponents.forEach((component) => {
    const template = templates
      .get(ComponentsType.DESIGN)
      ?.get(component.templateId) as DesignTemplate<any, any>;
    if (!template) return;

    component.geometry.forEach((lineId) => {
      const elementIndices = geometryMapping.lineToElements.get(lineId);
      if (!elementIndices) return;

      const props = template.getElementsProps({
        params: ({ ...template.defaultParams, ...component.params }) as any,
      });

      elementIndices.forEach((elementIdx) => {
        elementsProps.set(elementIdx, props);
      });
    });
  });

  const DEFAULT_PROPS = genericMember.getElementsProps({
    params: genericMember.defaultParams,
  });

  geometryMapping.lineToElements.forEach((elementIndices) => {
    elementIndices.forEach((elementIdx) => {
      if (!elementsProps.has(elementIdx)) {
        elementsProps.set(elementIdx, DEFAULT_PROPS);
      }
    });
  });

  return elementsProps;
}
