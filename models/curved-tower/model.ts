import type { AppConfig } from "../../data-model.ts";

// A 30 m four-legged steel tower whose legs curve inward with height: the
// square plan narrows from 10 m at the base to 3 m at the top along a
// parabola, b(z) = 1.5 + 3.5 (1 - z/H)^2 (b = half-width). Each 3 m level has
// a ring beam and one diagonal per face, alternating direction level to level.
// The curve is followed by straight leg segments between levels. The only load
// is the steel's self-weight; ring beams and braces are meshed so it bends them.

const H = 30; // height, m
const LEVELS = 10; // 3 m levels
const halfWidth = (z: number) => 1.5 + 3.5 * (1 - z / H) ** 2;

// Corners counter-clockwise from (-b, -b); point id = level * 4 + corner + 1
const CORNERS: [number, number][] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];
const pid = (level: number, corner: number) => level * 4 + (corner % 4) + 1;

const points: [number, number, number][] = [];
for (let i = 0; i <= LEVELS; i++) {
  const z = (H / LEVELS) * i;
  const b = Math.round(halfWidth(z) * 1000) / 1000;
  for (const [sx, sy] of CORNERS) points.push([sx * b, sy * b, z]);
}

const lines: [number, number][] = [];
const legs: number[] = [];
const rings: number[] = [];
const braces: number[] = [];
const add = (group: number[], line: [number, number]) => {
  lines.push(line);
  group.push(lines.length);
};

for (let i = 0; i < LEVELS; i++) {
  for (let c = 0; c < 4; c++) add(legs, [pid(i, c), pid(i + 1, c)]);
}
for (let i = 1; i <= LEVELS; i++) {
  for (let c = 0; c < 4; c++) add(rings, [pid(i, c), pid(i, c + 1)]);
}
for (let i = 0; i < LEVELS; i++) {
  for (let c = 0; c < 4; c++) {
    add(braces, i % 2 === 0 ? [pid(i, c), pid(i + 1, c + 1)] : [pid(i, c + 1), pid(i + 1, c)]);
  }
}

const levelGrid = Array.from({ length: LEVELS + 1 }, (_, i) => ({
  id: i === 0 ? "Base" : i === LEVELS ? "Top" : `L${i}`,
  ordinate: (H / LEVELS) * i,
  visible: true,
  bubble: "end" as const,
}));

export const curvedTower: AppConfig = {
  points,
  lines,

  loadCases: ["Self-weight"],

  gridLines: [
    {
      name: "Tower Grid",
      templateId: "grid-system",
      geometry: [],
      params: {
        x: [
          { id: "A", ordinate: -5, visible: true, bubble: "end" },
          { id: "B", ordinate: 0, visible: true, bubble: "end" },
          { id: "C", ordinate: 5, visible: true, bubble: "end" },
        ],
        y: [
          { id: "1", ordinate: -5, visible: true, bubble: "end" },
          { id: "2", ordinate: 0, visible: true, bubble: "end" },
          { id: "3", ordinate: 5, visible: true, bubble: "end" },
        ],
        z: levelGrid,
      },
    },
  ],

  supports: [
    {
      name: "Fixed Bases",
      templateId: "point-support",
      geometry: [pid(0, 0), pid(0, 1), pid(0, 2), pid(0, 3)],
      params: { type: "fixed" },
    },
  ],

  loads: [
    {
      name: "Self-weight",
      templateId: "self-weight",
      geometry: [],
      params: { factor: 1 },
      loadCase: "Self-weight",
    },
  ],

  releases: [
    {
      name: "Pinned Brace Ends",
      templateId: "releases",
      geometry: braces,
      params: { type: "both-ends" },
    },
  ],

  mesh: [
    {
      name: "Ring Beam and Brace Mesh",
      templateId: "line-mesh",
      geometry: [...rings, ...braces],
      params: { divisions: 4 },
    },
  ],

  design: [
    {
      name: "Legs HEB 300 S355",
      templateId: "steel-member",
      geometry: legs,
      params: { profile: "HEB 300", steelGrade: "S355", lengthFactor: 1 },
    },
    {
      name: "Ring Beams IPE 240 S355",
      templateId: "steel-member",
      geometry: rings,
      params: { profile: "IPE 240", steelGrade: "S355", lengthFactor: 1 },
    },
    {
      name: "Braces HEA 140 S355",
      templateId: "steel-member",
      geometry: braces,
      params: { profile: "HEA 140", steelGrade: "S355", lengthFactor: 1 },
    },
  ],

  display: { workPlane: "XY" },
};
