// Verification of the membrane solver against closed-form answers.
//   node --test components/analysis/m-solver/solveMembrane.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { initMembrane, solveMembrane } from "./solveMembrane.mjs";

await initMembrane();

const close = (a, b, rel, abs = 1e-9) =>
  assert.ok(Math.abs(a - b) <= Math.max(rel * Math.abs(b), abs), `${a} vs ${b}`);

// Rectangle L x H meshed nx x ny, nodes row by row from (0,0); optional
// distortion moves the interior nodes so the mesh is irregular.
function grid(L, H, nx, ny, distort = 0) {
  const nodes = [];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      let x = (L * i) / nx, y = (H * j) / ny;
      if (distort && i > 0 && i < nx && j > 0 && j < ny) {
        x += distort * (L / nx) * Math.sin(1.7 * i + 2.3 * j);
        y += distort * (H / ny) * Math.cos(1.1 * i + 0.7 * j);
      }
      nodes.push([x, y]);
    }
  const id = (i, j) => j * (nx + 1) + i;
  const quads = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) quads.push([id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]);
  return { nodes, quads, id };
}

// consistent nodal forces of a uniform traction (tx, ty) along a straight edge
function edgeLoad(nodes, ids, tx, ty) {
  const out = [];
  for (let k = 0; k + 1 < ids.length; k++) {
    const [a, b] = [ids[k], ids[k + 1]];
    const L = Math.hypot(nodes[b][0] - nodes[a][0], nodes[b][1] - nodes[a][1]);
    out.push([a, (tx * L) / 2, (ty * L) / 2], [b, (tx * L) / 2, (ty * L) / 2]);
  }
  return out;
}

for (const integration of ["full", "selective"]) {
  test(`patch test, pure shear on a distorted mesh (${integration})`, () => {
    const L = 10, H = 6, tau = 3.5;
    const { nodes, quads, id } = grid(L, H, 4, 3, 0.25);
    const bottom = [0, 1, 2, 3, 4].map((i) => id(i, 0));
    const top = [0, 1, 2, 3, 4].map((i) => id(i, 3));
    const left = [0, 1, 2, 3].map((j) => id(0, j));
    const right = [0, 1, 2, 3].map((j) => id(4, j));
    // shear traction on each face: Nxy acting along the face
    const loads = [
      ...edgeLoad(nodes, top, tau, 0),
      ...edgeLoad(nodes, bottom, -tau, 0),
      ...edgeLoad(nodes, right, 0, tau),
      ...edgeLoad(nodes, left, 0, -tau),
    ];
    const r = solveMembrane({
      nodes, quads, integration,
      quadProps: [[200, 150, 40, 25]],
      fixed: [{ node: id(0, 0), x: true, y: true }, { node: id(4, 0), y: true }],
      loadCases: { shear: loads },
    }).shear;
    for (const [nx, ny, nxy] of r.quads) {
      close(nxy, tau, 1e-8);
      close(nx, 0, 0, 1e-8);
      close(ny, 0, 0, 1e-8);
    }
  });
}

test("patch test, uniaxial tension on a distorted mesh", () => {
  const L = 10, H = 6, s = 12;
  const { nodes, quads, id } = grid(L, H, 4, 3, 0.25);
  const right = [0, 1, 2, 3].map((j) => id(4, j));
  const fixed = [0, 1, 2, 3].map((j) => ({ node: id(0, j), x: true, y: j === 0 }));
  const r = solveMembrane({
    nodes, quads,
    quadProps: [[200, 150, 40, 25]],
    fixed,
    loadCases: { t: edgeLoad(nodes, right, s, 0) },
  }).t;
  for (const [nx, ny, nxy] of r.quads) {
    close(nx, s, 1e-8);
    close(ny, 0, 0, 1e-8);
    close(nxy, 0, 0, 1e-8);
  }
  close(r.equilibrium.supportX, s * H, 1e-10);
});

test("simply supported diaphragm with chords: section shear = V, section moment = M", () => {
  // span L along x, depth d along y, uniform load w (force/length) in +y on
  // the bottom edge, end lines supported in y, chords as bars on both long
  // edges. Statics must hold exactly at every section whatever the deck
  // stiffness; beam theory gives the chord force when the chords dominate.
  const L = 240, d = 60, w = 0.4, nx = 48, ny = 12;
  const { nodes, quads, id } = grid(L, d, nx, ny);
  const bars = [];
  for (let i = 0; i < nx; i++) bars.push([id(i, 0), id(i + 1, 0)], [id(i, ny), id(i + 1, ny)]);
  const fixed = [];
  for (let j = 0; j <= ny; j++) fixed.push({ node: id(0, j), y: true }, { node: id(nx, j), y: true });
  fixed.push({ node: id(0, Math.floor(ny / 2)), x: true, y: true });
  const bottom = Array.from({ length: nx + 1 }, (_, i) => id(i, 0));
  const res = solveMembrane({
    nodes, quads, integration: "selective",
    quadProps: [[5, 5, 0, 30]],
    bars, barEA: 1e6,
    fixed,
    loadCases: { w: edgeLoad(nodes, bottom, 0, w) },
  }).w;
  close(res.equilibrium.supportY, w * L, 1e-9);
  const dy = d / ny;
  for (const i of [0, 1, 3, 6, 12, 18, 23]) {
    const xc = (i + 0.5) * (L / nx);
    // shear
    let V = 0;
    for (let j = 0; j < ny; j++) V += res.quads[j * nx + i][2] * dy;
    close(Math.abs(V), w * (L / 2 - xc), 0.01, 1e-3);
    // moment about mid-depth: chords + deck normal resultants
    let M = (res.bars[2 * i + 1] - res.bars[2 * i]) * (d / 2);
    for (let j = 0; j < ny; j++) M += res.quads[j * nx + i][0] * dy * ((j + 0.5) * dy - d / 2);
    close(Math.abs(M), (w * xc * (L - xc)) / 2, 0.02);
  }
  // with stiff chords the chords carry almost all of the moment: N = M/d
  const xm = (nx / 2 - 0.5) * (L / nx);
  const Mm = (w * xm * (L - xm)) / 2;
  for (const k of [2 * (nx / 2 - 1), 2 * (nx / 2 - 1) + 1]) close(Math.abs(res.bars[k]), Mm / d, 0.03);
});

test("springs carry the load and equilibrium closes, including an inclined spring", () => {
  const { nodes, quads, id } = grid(20, 10, 4, 2);
  const springs = [
    { node: id(0, 0), dir: [1, 0], k: 500 },
    { node: id(0, 2), dir: [1, 0], k: 500 },
    { node: id(4, 0), dir: [0, 1], k: 800 },
    { node: id(0, 0), dir: [0, 1], k: 800 },
    { node: id(4, 2), dir: [1, 1], k: 300 },
  ];
  const r = solveMembrane({
    nodes, quads,
    quadProps: [[300, 300, 60, 100]],
    springs,
    loadCases: { a: [[id(2, 2), 7, -3], [id(4, 1), -2, 5]] },
  }).a;
  close(r.equilibrium.supportX, 5, 1e-9);
  close(r.equilibrium.supportY, 2, 1e-9);
});

test("an unsupported model is reported as singular", () => {
  const { nodes, quads } = grid(4, 4, 2, 2);
  assert.throws(
    () => solveMembrane({ nodes, quads, quadProps: [[1, 1, 0, 1]], loadCases: { a: [[0, 1, 0]] } }),
    /singular/,
  );
});

test("a clockwise quad is rejected", () => {
  const nodes = [[0, 0], [1, 0], [1, 1], [0, 1]];
  assert.throws(
    () =>
      solveMembrane({
        nodes, quads: [[0, 3, 2, 1]], quadProps: [[1, 1, 0, 1]],
        fixed: [{ node: 0, x: true, y: true }, { node: 1, y: true }],
        loadCases: { a: [[2, 1, 0]] },
      }),
    /inverted/,
  );
});
