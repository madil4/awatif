export type ImperfectionsTemplate<Params extends Record<string, unknown>> = {
  name: string;
  geometryKind: "line";
  defaultParams: Params;
};
