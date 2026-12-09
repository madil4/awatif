import type { Mesh } from "../../data-model.ts";

export type MeshTemplate<Params extends Record<string, unknown>> = {
  name: string;
  geometryKind: "line";
  defaultParams: Params;

  getMesh: ({ params }: { params: Params }) => {
    nodes: Mesh["nodes"]["val"];
    elements: Mesh["elements"]["val"];
  };
};
