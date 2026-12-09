import type { ReleaseTemplate } from "../data-model.ts";

type ReleasesParams = {
  type: "both-ends" | "start" | "end";
};

const releaseMap: Record<
  ReleasesParams["type"],
  [boolean, boolean, boolean, boolean]
> = {
  "both-ends": [true, true, true, true],
  start: [true, true, false, false],
  end: [false, false, true, true],
};

export const releases: ReleaseTemplate<ReleasesParams> = {
  name: "Releases",
  geometryKind: "line",
  defaultParams: {
    type: "both-ends",
  },

  getRelease: ({ params }) => ({ release: releaseMap[params.type] }),
};
