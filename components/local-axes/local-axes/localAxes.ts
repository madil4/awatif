import type { LocalAxesAngle, LocalAxesTemplate } from "../data-model.ts";

type LocalAxesParams = {
  angle: LocalAxesAngle;
};

export const localAxes: LocalAxesTemplate<LocalAxesParams> = {
  name: "Local Axes",
  geometryKind: "line",
  defaultParams: {
    angle: 0,
  },

  getAngle: ({ params }) => params.angle,
};
