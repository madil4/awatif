import type { LoadTemplate } from "../data-model.ts";

type PointLoadParams = {
  Fx: number;
  Fy: number;
  Fz: number;
  Mx: number;
  My: number;
  Mz: number;
};

export const pointLoad: LoadTemplate<PointLoadParams> = {
  name: "Point Load",
  geometryKind: "point",
  defaultParams: {
    Fx: 0,
    Fy: 0,
    Fz: 0,
    Mx: 0,
    My: 0,
    Mz: 0,
  },

  getLoad: ({ params }) => ({
    load: [params.Fx, params.Fy, params.Fz, params.Mx, params.My, params.Mz],
  }),
};
