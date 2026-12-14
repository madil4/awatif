import type { State } from "vanjs-core";
import type { ActiveLoadSelection } from "./components/loads/activeSelection.ts";

export type Geometry = {
  points: State<Map<number, [number, number, number]>>;
  lines: State<Map<number, [number, number]>>;

  selection: State<{
    points: number[];
    lines: number[];
  } | null>;

  designs: State<Map<number, any>>;
};

export type Mesh = {
  nodes: State<number[][]>; // [[x, y, z], [x, y, z], ...]
  elements: State<number[][]>; // [[node1, node2], ...]
  geometryMapping: State<{
    pointToNodes: Map<number, number[]>;
    lineToElements: Map<number, number[]>;
  }>;

  supports: State<
    Map<number, [boolean, boolean, boolean, boolean, boolean, boolean]>
  >;
  loads: State<Map<number, [number, number, number, number, number, number]>>; // [Fx, Fy, Fz, Mx, My, Mz]
  releases: State<
    Map<number, [boolean, boolean, boolean, boolean]> // [My_start, Mz_start, My_end, Mz_end]
  >;
  elementsProps: State<Map<number, ElementProps>>;

  positions: State<number[]>; // [x1, y1, z1, x2, y2, z2, ...]
  displacements: State<number[]>; // [u1x, u1y, u1z, u2x, u2y, u2z, ...]
  reactions: State<[number, number, number, number, number, number][]>;
  internalForces: State<
    Map<
      number,
      {
        N: [number, number]; // Axial force at start and end
        Vy: [number, number]; // Local-y shear; paired with sagging-negative bending
        Vz: [number, number]; // Local-z shear; paired with sagging-negative bending
        Mx: [number, number]; // Torsional moment at start and end
        My: [number, number]; // Local-y bending moment; sagging is negative
        Mz: [number, number]; // Local-z bending moment; sagging is negative
      }
    >
  >;
};

export type ElementProps = {
  elasticity: number;
  area: number;
  momentInertiaZ: number;
  momentInertiaY: number;
  shearModulus: number;
  torsionalConstant: number;
  unitWeight?: number; // kN/m³, read by the self-weight load; the solver ignores it
};

export type Nodes = NonNullable<Mesh["nodes"]>["val"];
export type Elements = NonNullable<Mesh["elements"]>["val"];

export const ComponentsType = {
  MESH: 0,
  LOADS: 1,
  SUPPORTS: 2,
  RELEASES: 3,
  ANALYSIS: 4,
  DESIGN: 5,
  IMPERFECTIONS: 6,
  SPECIAL: 7,
  LOCAL_AXES: 8,
  LOAD_CASES: 9,
  LOAD_COMBINATIONS: 10,
  GRID_LINES: 11,
} as const;
export type ComponentsType = (typeof ComponentsType)[keyof typeof ComponentsType];

export type ActiveComponent = {
  type: ComponentsType;
  index: number;
} | null;

export type ComponentEntry = {
  id?: string;
  name: string;
  templateId: string;
  geometry: number[];
  params?: Record<string, unknown>;
  loadCase?: string; // id of a LOAD_CASES component
};

export type Components = State<Map<ComponentsType, ComponentEntry[]>>;

export type WorkPlane = "XZ" | "XY" | "YZ";

export type AnalysisStatus = {
  success: boolean;
  loading?: boolean;
  iterations?: number;
  unassignedLines?: number[];
  error?: string;
};

export type AnalysisResult = {
  status: AnalysisStatus;
  analysis: "linear";
  // Load case or combination name the run used; `null` applies every load
  activeLoad: string | null;
  nodes: Mesh["nodes"]["val"];
  elements: Mesh["elements"]["val"];
  geometryMapping: Mesh["geometryMapping"]["val"];
  displacements: Mesh["displacements"]["val"];
  reactions: Mesh["reactions"]["val"];
  internalForces: Mesh["internalForces"]["val"];
  // Sum of the nodal forces the run applied [Fx, Fy, Fz] in kN, to check the reactions against
  appliedLoad?: [number, number, number];
  designs: Map<number, Record<string, any>>;
};

// Ids are optional everywhere in a template: a plain list gets 1-based ids,
// a list of pairs or a Map keeps the ids the author wrote
export type Ided<T> = Map<number, T> | [number, T][] | T[];

export type Point = [number, number, number];
export type Line = [number, number];
export type Polygon = number[];

// Same shape as ComponentEntry, except `loadCase` is the load case *name*
// declared in `loadCases`, so no uuid juggling is needed in a template
export type Entry = Omit<ComponentEntry, "id" | "loadCase"> & {
  loadCase?: string;
};

export type LoadCombination = {
  name: string;
  // load case name -> factor
  factors: Record<string, number>;
};

// Everything that describes a structural model
export type Model = {
  points?: Ided<Point>;
  lines?: Ided<Line>;
  polygons?: Ided<Polygon>;

  loadCases?: string[];
  loadCombinations?: LoadCombination[];

  // Named grid lines; `params` is `{ x, y, z }` lists of `{ id, ordinate, visible, bubble }`
  gridLines?: Entry[];
  loads?: Entry[];
  supports?: Entry[];
  releases?: Entry[];
  localAxes?: Entry[];
  imperfections?: Entry[];
  mesh?: Entry[];
  design?: Entry[];

  // Escape hatch for component types without a dedicated field
  extraComponents?: Map<ComponentsType, ComponentEntry[]>;
};

export type DisplayOptions = {
  gridSize?: number;
  gridSpacing?: number;
  gridInfinite?: boolean;
  workPlane?: WorkPlane;
  workPlaneOffset?: number;
  displayScale?: number;
  deformationScale?: number;
  view2D?: boolean;
  geometry?: boolean;
  mesh?: boolean;
  deformedShape?: boolean;
  loads?: boolean;
  supports?: boolean;
  gridLines?: boolean;
  releases?: boolean;
  lineIndex?: boolean;
  pointIndex?: boolean;
  orientation?: boolean;
  extrude?: boolean;
  pointResult?: "None" | "Displacements" | "Reactions";
  lineResult?: "None" | "Axial" | "ShearY" | "ShearZ" | "BendingY" | "BendingZ" | "Torsion";
  // Name of the load case shown on start; defaults to the first load case
  activeLoadCase?: string;
};

export type AppConfig = Model & {
  display?: DisplayOptions;
  analysis?: "linear" | "nonlinear";
  autoCenter?: boolean;
};

export type { ActiveLoadSelection };
