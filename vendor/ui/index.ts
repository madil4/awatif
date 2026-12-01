// Types only. The plugin never loads awatif's own UI; these are the shapes
// the engine's states share with it.
import type { State } from "vanjs-core";
import type { ActiveLoadSelection } from "@awatif/components";

export type WorkPlane = "XZ" | "XY" | "YZ";

export type AnalysisStatus = State<{
  success: boolean;
  loading?: boolean;
  iterations?: number;
  unassignedLines?: number[];
  error?: string;
}>;

export type Display = {
  grid: {
    size: State<number>;
    spacing: State<number>;
    infinite: State<boolean>;
  };
  workPlane: { plane: State<WorkPlane>; offset: State<number> };
  displayScale: State<number>;
  deformationScale: State<number>;
  view2D: State<boolean>;
  geometry: State<boolean>;
  mesh: State<boolean>;
  deformedShape: State<boolean>;
  loads: State<boolean>;
  supports: State<boolean>;
  gridLines: State<boolean>;
  releases: State<boolean>;
  lineIndex: State<boolean>;
  pointIndex: State<boolean>;
  orientation: State<boolean>;
  extrude: State<boolean>;
  pointResult: State<"None" | "Displacements" | "Reactions">;
  lineResult: State<
    "None" | "Axial" | "ShearY" | "ShearZ" | "BendingY" | "BendingZ" | "Torsion"
  >;
  activeLoadSelection: State<ActiveLoadSelection>;
};
