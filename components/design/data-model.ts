import type { ImperfectionsParams } from "../imperfections/imperfections.ts";
import type { Mesh, ElementProps } from "../../data-model.ts";

export type ActiveAnalysis = "linear" | "nonlinear";

export type DesignTemplate<
  Params extends Record<string, unknown>,
  Design extends Record<string, any>,
> = {
  name: string;
  geometryKind: "line";
  defaultParams: Params;

  getElementsProps: ({ params }: { params: Params }) => ElementProps;

  getDesign?: ({
    params,
    lineElementForces,
    length,
    activeAnalysis,
    imperfections,
  }: {
    params: Params;
    lineElementForces: LineElementForces;
    length: number;
    activeAnalysis: ActiveAnalysis;
    imperfections?: ImperfectionsParams;
  }) => Design;

  // Optional 2D cross-section polygon in meters: [y, z] pairs (flange along y, web along z)
  getSection?: (params: Params) => [number, number][];
};

export type LineElementForces = {
  elementIndices: number[];
  elementForces: NonNullable<Mesh["internalForces"]["val"]> extends Map<
    number,
    infer V
  >
    ? V[]
    : never;
};
