// Rotation of the section about the member's own axis, in degrees
export type LocalAxesAngle = 0 | 90;

export type LocalAxesTemplate<Params extends Record<string, unknown>> = {
  name: string;
  geometryKind: "line";
  defaultParams: Params;

  getAngle: ({ params }: { params: Params }) => LocalAxesAngle;
};
