import type { AppConfig } from "awatif/templates";

// The showcase model: a 3D frame of four fixed columns and four edge beams,
// with three load cases combined into two ULS combinations
export const demo: AppConfig = {
  points: [
    [0, 0, 0],
    [6, 0, 0],
    [6, 4, 0],
    [0, 4, 0],
    [0, 0, 3],
    [6, 0, 3],
    [6, 4, 3],
    [0, 4, 3],
  ],
  lines: [
    [1, 5],
    [2, 6],
    [3, 7],
    [4, 8],
    [5, 6],
    [6, 7],
    [7, 8],
    [8, 5],
  ],

  loadCases: ["Dead", "Live", "Wind"],
  loadCombinations: [
    { name: "ULS-1", factors: { Dead: 1.35, Live: 1.5, Wind: 0.9 } },
    { name: "ULS-2", factors: { Dead: 1.35, Live: 1.05, Wind: 1.5 } },
  ],

  gridLines: [
    {
      name: "Grid",
      templateId: "grid-system",
      geometry: [],
      params: {
        x: [
          { id: "A", ordinate: 0, visible: true, bubble: "end" },
          { id: "B", ordinate: 6, visible: true, bubble: "end" },
        ],
        y: [
          { id: "1", ordinate: 0, visible: true, bubble: "end" },
          { id: "2", ordinate: 4, visible: true, bubble: "end" },
        ],
        z: [
          { id: "Base", ordinate: 0, visible: true, bubble: "end" },
          { id: "Roof", ordinate: 3, visible: true, bubble: "end" },
        ],
      },
    },
  ],

  supports: [
    {
      name: "Fixed Bases",
      templateId: "point-support",
      geometry: [1, 2, 3, 4],
      params: { type: "fixed" },
    },
  ],

  loads: [
    {
      name: "Edge Beam Dead Load",
      templateId: "distributed-load",
      geometry: [5, 6, 7, 8],
      params: { w: -10, direction: "global-z" },
      loadCase: "Dead",
    },
    {
      name: "Edge Beam Live Load",
      templateId: "distributed-load",
      geometry: [5, 6, 7, 8],
      params: { w: -5, direction: "global-z" },
      loadCase: "Live",
    },
    {
      name: "Wind at Roof",
      templateId: "point-load",
      geometry: [5, 8],
      params: { Fx: 10, Fy: 0, Fz: 0, Mx: 0, My: 0, Mz: 0 },
      loadCase: "Wind",
    },
  ],

  mesh: [
    {
      name: "Frame Mesh",
      templateId: "line-mesh",
      geometry: [1, 2, 3, 4, 5, 6, 7, 8],
      params: { divisions: 8 },
    },
  ],

  design: [
    {
      name: "Frame (generic-member placeholder)",
      templateId: "generic-member",
      geometry: [1, 2, 3, 4, 5, 6, 7, 8],
    },
  ],

  display: { workPlane: "XY" },
};
