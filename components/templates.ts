import { lineMesh } from "./mesh/line-mesh/lineMesh.ts";
import { imperfections } from "./imperfections/imperfections.ts";
import { pointLoad } from "./loads/point-load/pointLoad.ts";
import { distributedLoad } from "./loads/distributed-load/distributedLoad.ts";
import { selfWeight } from "./loads/self-weight/selfWeight.ts";
import { loadCase } from "./load-cases/load-case/loadCase.ts";
import { loadCombination } from "./load-combinations/load-combination/loadCombination.ts";
import { pointSupport } from "./supports/point-support/pointSupport.ts";
import { releases } from "./releases/releases/releases.ts";
import { localAxes } from "./local-axes/local-axes/localAxes.ts";
import { genericMember } from "./design/generic-member/genericMember.ts";
import { steelMember } from "./design/steel-member/steelMember.ts";
import { gridSystem } from "./grid-lines/grid-system/gridSystem.ts";
import { ComponentsType } from "../data-model.ts";

// Todo: Analysis is actually a component and can be added to a geometry
export const templates = new Map<ComponentsType, Map<string, any>>([
  [ComponentsType.MESH, new Map<string, any>([["line-mesh", lineMesh]])],
  [
    ComponentsType.LOADS,
    new Map<string, any>([
      ["point-load", pointLoad],
      ["distributed-load", distributedLoad],
      ["self-weight", selfWeight],
    ]),
  ],
  [ComponentsType.LOAD_CASES, new Map<string, any>([["load-case", loadCase]])],
  [
    ComponentsType.LOAD_COMBINATIONS,
    new Map<string, any>([["load-combination", loadCombination]]),
  ],
  [ComponentsType.GRID_LINES, new Map([["grid-system", gridSystem]])],
  [ComponentsType.SUPPORTS, new Map([["point-support", pointSupport]])],
  [ComponentsType.RELEASES, new Map([["releases", releases]])],
  [ComponentsType.LOCAL_AXES, new Map([["local-axes", localAxes]])],
  [
    ComponentsType.DESIGN,
    new Map<string, any>([
      ["generic-member", genericMember],
      ["steel-member", steelMember],
    ]),
  ],
  [
    ComponentsType.IMPERFECTIONS,
    new Map<string, any>([["imperfections", imperfections]]),
  ],
]);
