import type { AppConfig } from "awatif/templates";

// Great Court roof, British Museum (approximate, from photos):
// a triangulated steel grid shell that spans from the rectangular courtyard
// perimeter to a circular ring beam around the Reading Room drum. The ring
// beam is carried by 20 columns standing around the drum; the perimeter edge
// beam sits on bearings on top of the existing courtyard walls.
//
// Assumed dimensions (none were given):
//   courtyard 92 m (E-W, X) x 73 m (N-S, Y); drum radius 22 m, centred
//   perimeter bearing level +20 m; ring beam level +26 m; ground 0 m
//   100 lattice nodes per ring, 12 bays from the drum to the perimeter

const HALF_X = 46; // half courtyard length, m
const HALF_Y = 36.5; // half courtyard width, m
const R_DRUM = 22; // ring beam radius, m
const Z_EDGE = 20; // perimeter bearing level, m
const Z_RING = 26; // ring beam level, m
const N_AROUND = 100; // nodes per ring (multiple of N_COLUMNS)
const N_BAYS = 12; // bays from ring to perimeter
const N_COLUMNS = 20;
const CAMBER = 0.08; // mid-span camber as a fraction of the local span

const PERIMETER = 4 * (HALF_X + HALF_Y);

// Perimeter node spacing per wall, chosen so every corner is a node
const N_HALF_EW = Math.round((N_AROUND * HALF_Y) / PERIMETER); // half of an E or W wall
const N_NS = N_AROUND / 2 - 2 * N_HALF_EW; // a whole N or S wall

// Point on the rectangle at node position k (0 = east midpoint, CCW)
function rectangle(k: number): [number, number] {
  let d = ((k % N_AROUND) + N_AROUND) % N_AROUND;
  const legs: [number, number, (t: number) => [number, number]][] = [
    [N_HALF_EW, HALF_Y, (t) => [HALF_X, t]], // east, up to NE corner
    [N_NS, 2 * HALF_X, (t) => [HALF_X - t, HALF_Y]], // north
    [2 * N_HALF_EW, 2 * HALF_Y, (t) => [-HALF_X, HALF_Y - t]], // west
    [N_NS, 2 * HALF_X, (t) => [-HALF_X + t, -HALF_Y]], // south
    [N_HALF_EW, HALF_Y, (t) => [HALF_X, -HALF_Y + t]], // east, back to midpoint
  ];
  for (const [count, length, at] of legs) {
    if (d <= count) return at((d / count) * length);
    d -= count;
  }
  return [HALF_X, 0];
}

// Point on the drum ring at the same fraction of its circumference
function circle(s: number): [number, number] {
  const a = 2 * Math.PI * s;
  return [R_DRUM * Math.cos(a), R_DRUM * Math.sin(a)];
}

// Lattice node: u = 0 on the ring beam, 1 on the perimeter. Alternate rings
// are offset half a step so the lattice is triangulated in three directions.
function node(i: number, j: number): [number, number, number] {
  const u = i / N_BAYS;
  const k = j + (i % 2) * 0.5;
  const [cx, cy] = circle(k / N_AROUND);
  const [rx, ry] = rectangle(k);
  const span = Math.hypot(rx - cx, ry - cy);
  const x = cx + u * (rx - cx);
  const y = cy + u * (ry - cy);
  const z = Z_RING + u * (Z_EDGE - Z_RING) + CAMBER * span * Math.sin(Math.PI * u);
  return [round(x), round(y), round(z)];
}

const round = (v: number) => Math.round(v * 1000) / 1000;

// Points: lattice rings first (ids 1..), then column bases
const points: [number, number, number][] = [];
const nodeId = (i: number, j: number) => i * N_AROUND + (((j % N_AROUND) + N_AROUND) % N_AROUND) + 1;
for (let i = 0; i <= N_BAYS; i++) for (let j = 0; j < N_AROUND; j++) points.push(node(i, j));

const step = N_AROUND / N_COLUMNS;
const columnTops = Array.from({ length: N_COLUMNS }, (_, k) => nodeId(0, k * step));
const columnBases = columnTops.map((top) => {
  const [x, y] = points[top - 1];
  points.push([x, y, 0]);
  return points.length;
});

// Lines
const lines: [number, number][] = [];
const add = (a: number, b: number) => (lines.push([a, b]), lines.length);
const ringBeam: number[] = [];
const edgeBeam: number[] = [];
const hoops: number[] = [];
const diagonals: number[] = [];

for (let i = 0; i <= N_BAYS; i++)
  for (let j = 0; j < N_AROUND; j++) {
    const id = add(nodeId(i, j), nodeId(i, j + 1));
    (i === 0 ? ringBeam : i === N_BAYS ? edgeBeam : hoops).push(id);
  }

for (let i = 0; i < N_BAYS; i++)
  for (let j = 0; j < N_AROUND; j++) {
    // ring i node j sits between nodes j-1+p and j+p of ring i+1 (p = i parity)
    const p = i % 2;
    diagonals.push(add(nodeId(i, j), nodeId(i + 1, j - 1 + p)));
    diagonals.push(add(nodeId(i, j), nodeId(i + 1, j + p)));
  }

const columns = columnTops.map((top, k) => add(columnBases[k], top));

// Perimeter bearings: free to slide normal to the wall (no thrust on the
// old facades), pinned at the four corners for horizontal stability
const perimeter = Array.from({ length: N_AROUND }, (_, j) => nodeId(N_BAYS, j));
const isCorner = (id: number) => {
  const [x, y] = points[id - 1];
  return Math.abs(Math.abs(x) - HALF_X) < 1e-6 && Math.abs(Math.abs(y) - HALF_Y) < 1e-6;
};
const onEastWest = (id: number) => Math.abs(Math.abs(points[id - 1][0]) - HALF_X) < 1e-6;
const corners = perimeter.filter(isCorner);
const eastWest = perimeter.filter((id) => !isCorner(id) && onEastWest(id));
const northSouth = perimeter.filter((id) => !isCorner(id) && !onEastWest(id));

const supports: AppConfig["supports"] = [
  { name: "Column bases", templateId: "point-support", geometry: columnBases, params: { type: "fixed" } },
  { name: "E/W wall bearings (slide in X)", templateId: "point-support", geometry: eastWest, params: { type: "x-roller" } },
  { name: "N/S wall bearings (slide in Y)", templateId: "point-support", geometry: northSouth, params: { type: "y-roller" } },
];
if (corners.length)
  supports.push({ name: "Corner bearings", templateId: "point-support", geometry: corners, params: { type: "pinned" } });

const grid = (id: string, ordinate: number, bubble: "start" | "end" = "end") => ({ id, ordinate, visible: true, bubble });

export const greatCourt: AppConfig = {
  points,
  lines,

  gridLines: [
    {
      name: "Great Court grid",
      templateId: "grid-system",
      geometry: [],
      params: {
        x: [grid("W", -HALF_X), grid("Drum W", -R_DRUM), grid("CL", 0), grid("Drum E", R_DRUM), grid("E", HALF_X)],
        y: [
          grid("S", -HALF_Y, "start"),
          grid("Drum S", -R_DRUM, "start"),
          grid("CL", 0, "start"),
          grid("Drum N", R_DRUM, "start"),
          grid("N", HALF_Y, "start"),
        ],
        z: [grid("Court floor", 0), grid("Wall bearings", Z_EDGE), grid("Ring beam", Z_RING)],
      },
    },
  ],

  supports,

  design: [
    { name: "Grid shell members (generic-member placeholder)", templateId: "generic-member", geometry: [...hoops, ...diagonals] },
    { name: "Drum ring beam (generic-member placeholder)", templateId: "generic-member", geometry: ringBeam },
    { name: "Perimeter edge beam (generic-member placeholder)", templateId: "generic-member", geometry: edgeBeam },
    { name: "Drum columns (generic-member placeholder)", templateId: "generic-member", geometry: columns },
  ],

  display: { workPlane: "XY" },
};
