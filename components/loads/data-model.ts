export type LoadTemplate<Params extends Record<string, unknown>> = {
  name: string;
  geometryKind: "point" | "line";
  defaultParams: Params;

  getLoad: ({ params }: { params: Params }) => {
    load: [number, number, number, number, number, number]; // [Fx, Fy, Fz, Mx, My, Mz]
    coordinateSystem?: "local" | "global";
  };
};
