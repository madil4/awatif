import type { MeshTemplate } from "../data-model.ts";

type LineMeshParams = {
  divisions: number;
};

export const lineMesh: MeshTemplate<LineMeshParams> = {
  name: "Line Mesh",
  geometryKind: "line",
  defaultParams: {
    divisions: 8,
  },

  getMesh: ({ params }) => {
    const { divisions } = params;
    const nodes: number[][] = [];
    const elements: number[][] = [];

    for (let i = 0; i <= divisions; i++) {
      nodes.push([i / divisions]);
    }

    for (let i = 0; i < divisions; i++) {
      elements.push([i, i + 1]);
    }

    return { nodes, elements };
  },
};
