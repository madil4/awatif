import type { LoadTemplate } from "../data-model.ts";

type SelfWeightParams = {
  factor: number; // multiplies the weight, e.g. 1.1 for connections and coatings
};

// The weight of every member of the model: γ·A per metre, downward on global Z,
// from the unit weight and area of the member's section (its design entry).
// It covers the whole model, so it takes no geometry.
export const selfWeight: LoadTemplate<SelfWeightParams> = {
  name: "Self-weight",
  geometryKind: "model",
  defaultParams: {
    factor: 1,
  },

  getLoad: ({ params, element }) => ({
    load: [0, 0, -(element?.unitWeight ?? 0) * (element?.area ?? 0) * params.factor, 0, 0, 0],
    coordinateSystem: "global",
  }),
};
