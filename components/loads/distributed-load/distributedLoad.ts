import type { LoadTemplate } from "../data-model.ts";

type DistributedLoadParams = {
  w: number; // kN/m
  direction: "local-y" | "local-z" | "global-x" | "global-y" | "global-z";
};

export const distributedLoad: LoadTemplate<DistributedLoadParams> = {
  name: "Distributed Load",
  geometryKind: "line",
  defaultParams: {
    w: 0,
    direction: "local-z",
  },

  // Returns load per unit length.
  // For "local" coordinateSystem: [Nx, Qy, Qz, Mx, My, Mz] in element local coords.
  // For "global" coordinateSystem: [Fx, Fy, Fz, Mx, My, Mz] in global coords.
  getLoad: ({ params }) => {
    const w = params.w;
    const direction = params.direction ?? "local-y";
    switch (direction) {
      case "local-y":
        return { load: [0, w, 0, 0, 0, 0], coordinateSystem: "local" };
      case "local-z":
        return { load: [0, 0, w, 0, 0, 0], coordinateSystem: "local" };
      case "global-x":
        return { load: [w, 0, 0, 0, 0, 0], coordinateSystem: "global" };
      case "global-y":
        return { load: [0, w, 0, 0, 0, 0], coordinateSystem: "global" };
      case "global-z":
        return { load: [0, 0, w, 0, 0, 0], coordinateSystem: "global" };
    }
  },
};
