import type { ElementProps } from "../../data-model.ts";

export type LoadTemplate<Params extends Record<string, unknown>> = {
  name: string;
  // "model": applies to every element of the model and takes no geometry
  geometryKind: "point" | "line" | "model";
  defaultParams: Params;

  // Line and model loads return a load per unit length. A model load is asked
  // once per element, with that element's section properties.
  getLoad: ({ params, element }: { params: Params; element?: ElementProps }) => {
    load: [number, number, number, number, number, number]; // [Fx, Fy, Fz, Mx, My, Mz]
    coordinateSystem?: "local" | "global";
  };
};
