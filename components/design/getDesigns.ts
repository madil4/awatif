import { type Mesh, type Components, ComponentsType } from "../../data-model.ts";
import type { DesignTemplate, LineElementForces } from "./data-model.ts";
import type { ActiveAnalysis } from "./data-model.ts";
import type { ImperfectionsParams } from "../imperfections/imperfections.ts";

export const getDesigns = ({
  mesh,
  components,
  templates,
  activeAnalysis,
}: {
  mesh: {
    nodes: Mesh["nodes"]["val"];
    elements: Mesh["elements"]["val"];
    geometryMapping: Mesh["geometryMapping"]["val"];
    internalForces: Mesh["internalForces"]["val"];
  };
  components: Components["val"];
  templates: Map<ComponentsType, Map<string, any>>;
  activeAnalysis?: ActiveAnalysis;
}): Map<number, Record<string, any>> => {
  const designComponents = components.get(ComponentsType.DESIGN) || [];

  const internalForces = mesh.internalForces;
  if (!internalForces) {
    return new Map();
  }

  const { lineToElements } = mesh.geometryMapping;

  const imperfectionComponents =
    components.get(ComponentsType.IMPERFECTIONS) ?? [];
  const lineToImperfections = new Map<number, ImperfectionsParams>();
  for (const mc of imperfectionComponents) {
    const impTemplate = templates
      .get(ComponentsType.IMPERFECTIONS)
      ?.get(mc.templateId);
    const impParams = ({ ...impTemplate?.defaultParams, ...mc.params }) as
      | ImperfectionsParams
      | undefined;
    if (!impParams) continue;
    for (const lineId of mc.geometry) {
      lineToImperfections.set(lineId, impParams);
    }
  }

  const designResults = new Map<number, Record<string, any>>();

  for (const component of designComponents) {
    const template = templates
      .get(ComponentsType.DESIGN)
      ?.get(component.templateId) as DesignTemplate<any, any>;

    if (!template?.getDesign) {
      continue;
    }

    for (const lineId of component.geometry) {
      const elementIndices = lineToElements.get(lineId);
      if (!elementIndices || elementIndices.length === 0) {
        continue;
      }

      const elementForces = elementIndices
        .map((elemIdx) => internalForces.get(elemIdx))
        .filter((forces): forces is typeof forces & {} => forces !== undefined);

      if (elementForces.length === 0) {
        continue;
      }

      const lineElementForces: LineElementForces = {
        elementIndices,
        elementForces,
      };

      let length = 0;
      const nodes = mesh.nodes;
      const elements = mesh.elements;

      for (const elemIdx of elementIndices) {
        const [node1Idx, node2Idx] = elements[elemIdx];
        const node1 = nodes[node1Idx];
        const node2 = nodes[node2Idx];

        const dx = node2[0] - node1[0];
        const dy = node2[1] - node1[1];
        const dz = node2[2] - node1[2];

        length += Math.sqrt(dx * dx + dy * dy + dz * dz);
      }

      const designResult = template.getDesign({
        params: { ...template.defaultParams, ...component.params },
        lineElementForces,
        length,
        activeAnalysis: activeAnalysis ?? "linear",
        imperfections: lineToImperfections.get(lineId),
      });

      // Several components on one line: keep the worst utilization
      const existingResult = designResults.get(lineId);
      if (
        !existingResult ||
        designResult.utilization > existingResult.utilization
      ) {
        designResults.set(lineId, designResult);
      }
    }
  }

  return designResults;
};
