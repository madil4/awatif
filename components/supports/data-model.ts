export type SupportTemplate<Params extends Record<string, unknown>> = {
  name: string;
  geometryKind: "point";
  defaultParams: Params;

  getSupport: ({ params }: { params: Params }) => {
    support: [boolean, boolean, boolean, boolean, boolean, boolean]; // [Ux, Uy, Uz, Rx, Ry, Rz]
  };
};
