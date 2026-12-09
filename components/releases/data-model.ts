export type ReleaseTemplate<Params extends Record<string, unknown>> = {
  name: string;
  geometryKind: "line";
  defaultParams: Params;

  getRelease: ({ params }: { params: Params }) => {
    release: [boolean, boolean, boolean, boolean]; // [My_start, Mz_start, My_end, Mz_end]
  };
};
