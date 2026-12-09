import type { SupportTemplate } from "../data-model.ts";

type PointSupportType =
  | "fixed"
  | "pinned"
  | "x-roller"
  | "y-roller"
  | "z-roller";

type PointSupportParams = {
  type: PointSupportType;
};

const supportMap: Record<
  PointSupportType,
  [boolean, boolean, boolean, boolean, boolean, boolean]
> = {
  fixed: [true, true, true, true, true, true],
  pinned: [true, true, true, false, false, false],
  "x-roller": [false, true, true, false, false, false],
  "y-roller": [true, false, true, false, false, false],
  "z-roller": [true, true, false, false, false, false],
};

export const pointSupport: SupportTemplate<PointSupportParams> = {
  name: "Point Support",
  geometryKind: "point",
  defaultParams: {
    type: "pinned",
  },

  getSupport: ({ params }) => ({ support: supportMap[params.type] }),
};
