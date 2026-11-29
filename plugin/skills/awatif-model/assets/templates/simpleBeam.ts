import type { AppConfig } from "awatif/templates";

// A 6 m simply supported beam with a mid-span point load. The solver is 3D, so
// a pinned + roller beam can spin about its own axis: the left end is fixed
// against torsion and released in bending (My, Mz) to act as a pin.
export const simpleBeam: AppConfig = {
  points: [
    [0, 0, 0],
    [3, 0, 0],
    [6, 0, 0],
  ],
  lines: [
    [1, 2],
    [2, 3],
  ],

  loadCases: ["Dead", "Live"],
  loadCombinations: [
    { name: "ULS", factors: { Dead: 1.35, Live: 1.5 } },
    { name: "SLS", factors: { Dead: 1, Live: 1 } },
  ],

  supports: [
    {
      name: "Pin (fixed + end release)",
      templateId: "point-support",
      geometry: [1],
      params: { type: "fixed" },
    },
    {
      name: "Roller",
      templateId: "point-support",
      geometry: [3],
      params: { type: "x-roller" },
    },
  ],

  loads: [
    {
      name: "Mid-span Load",
      templateId: "point-load",
      geometry: [2],
      params: { Fx: 0, Fy: 0, Fz: -50, Mx: 0, My: 0, Mz: 0 },
      loadCase: "Live",
    },
  ],

  releases: [
    {
      name: "Pin at Left End",
      templateId: "releases",
      geometry: [1],
      params: { type: "start" },
    },
  ],

  mesh: [
    {
      name: "Beam Mesh",
      templateId: "line-mesh",
      geometry: [1, 2],
      params: { divisions: 8 },
    },
  ],

  design: [
    {
      name: "Beam (generic-member placeholder)",
      templateId: "generic-member",
      geometry: [1, 2],
    },
  ],
};
