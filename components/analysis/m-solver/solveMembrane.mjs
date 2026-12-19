// Wrapper for the C++ 2D membrane solver (cpp/mSolver.cpp), plain ES module
// so it runs in any Node 18+ without TypeScript support.
//
// Model (units are the caller's own, used consistently):
//   nodes        [[x, y], ...]
//   quads        [[n1, n2, n3, n4], ...]   0-based node indices, counter-clockwise
//   quadProps    [[A11, A22, A12, A66], ...] per quad, or one row for all quads.
//                Membrane rigidity per unit length: Nx = A11 ex + A12 ey,
//                Ny = A12 ex + A22 ey, Nxy = A66 gxy.
//   integration  "full" (2x2 Gauss, default) or "selective" (shear term at the centre)
//   bars         [[n1, n2], ...]  axial bars (chords, collectors, struts)
//   barEA        [EA, ...]        per bar, or one value for all
//   springs      [{ node, dir: [cx, cy], k }, ...]  grounded springs
//   fixed        [{ node, x: true|false, y: true|false }, ...]
//   loadCases    { name: [[node, Fx, Fy], ...], ... }
//
// Result per load case:
//   displacements [[ux, uy], ...]
//   quads         [[Nx, Ny, Nxy], ...] at the quad centre
//   bars          [N, ...]  tension positive
//   springs       [F, ...]  k * (dir . u): the force the structure puts into the
//                           spring along dir
//   reactions     [{ node, Rx, Ry }, ...] at fixed DOFs (support on structure)
//   equilibrium   { appliedX, appliedY, supportX, supportY } where support* is the
//                 total force the supports and springs take; they balance the loads.
import createModule from "./cpp/built/mSolver.js";

let mod = null;

export async function initMembrane() {
  if (!mod) mod = await createModule();
  return mod;
}

const STATUS = {
  1: "stiffness is singular: the model has a mechanism or an unrestrained rigid-body motion",
  2: "solve failed",
  4: "quad is inverted or degenerate (check node order: counter-clockwise)",
  5: "bar has zero length",
  6: "an index in the input is out of range",
};

function alloc(m, arr, Ctor, heapName) {
  const n = Math.max(arr.length, 1);
  const ptr = m._malloc(n * Ctor.BYTES_PER_ELEMENT);
  const view = new Ctor(m[heapName].buffer, ptr, n);
  view.set(arr.length ? arr : [0]);
  return ptr;
}

function perItem(values, count, width) {
  if (!values || values.length === 0) throw new Error("missing properties");
  const rows = Array.isArray(values[0]) || width === 1 ? values : [values];
  if (rows.length === 1 && count > 1) return Array(count).fill(rows[0]);
  if (rows.length !== count)
    throw new Error(`expected ${count} property rows, got ${rows.length}`);
  return rows;
}

export function solveMembrane(model) {
  if (!mod) throw new Error("call initMembrane() first");
  const m = mod;
  const nodes = model.nodes ?? [];
  const quads = model.quads ?? [];
  const bars = model.bars ?? [];
  const springs = model.springs ?? [];
  const fixed = model.fixed ?? [];
  const caseNames = Object.keys(model.loadCases ?? {});
  const nn = nodes.length;
  const ndof = 2 * nn;
  if (nn === 0) throw new Error("model has no nodes");
  if (caseNames.length === 0) throw new Error("model has no load cases");

  const qProps = quads.length ? perItem(model.quadProps, quads.length, 4) : [];
  const ea = bars.length
    ? Array.isArray(model.barEA)
      ? model.barEA.length === 1
        ? Array(bars.length).fill(model.barEA[0])
        : model.barEA
      : Array(bars.length).fill(model.barEA)
    : [];
  if (ea.length !== bars.length) throw new Error("barEA length does not match bars");

  const fixedDofs = [];
  for (const f of fixed) {
    if (f.x) fixedDofs.push(2 * f.node);
    if (f.y) fixedDofs.push(2 * f.node + 1);
  }

  const loads = new Float64Array(caseNames.length * ndof);
  caseNames.forEach((name, c) => {
    for (const [n, fx, fy] of model.loadCases[name]) {
      if (n < 0 || n >= nn) throw new Error(`load case ${name}: node ${n} out of range`);
      loads[c * ndof + 2 * n] += fx ?? 0;
      loads[c * ndof + 2 * n + 1] += fy ?? 0;
    }
  });

  const gc = [];
  const A = (arr, C, heap) => {
    const p = alloc(m, arr, C, heap);
    gc.push(p);
    return p;
  };
  try {
    const pXY = A(nodes.flat(), Float64Array, "HEAPF64");
    const pQ = A(quads.flat(), Int32Array, "HEAP32");
    const pQP = A(qProps.flat(), Float64Array, "HEAPF64");
    const pB = A(bars.flat(), Int32Array, "HEAP32");
    const pEA = A(ea, Float64Array, "HEAPF64");
    const pSN = A(springs.map((s) => s.node), Int32Array, "HEAP32");
    const pSD = A(springs.flatMap((s) => s.dir ?? [1, 0]), Float64Array, "HEAPF64");
    const pSK = A(springs.map((s) => s.k), Float64Array, "HEAPF64");
    const pFD = A(fixedDofs, Int32Array, "HEAP32");
    const pL = A(Array.from(loads), Float64Array, "HEAPF64");
    const outs = Array.from({ length: 7 }, () => A([0, 0], Int32Array, "HEAP32"));
    // pointer-to-pointer slots: 5 outputs, status, bad index
    m._mSolve(
      nn, pXY,
      quads.length, pQ, pQP, model.integration === "selective" ? 1 : 0,
      bars.length, pB, pEA,
      springs.length, pSN, pSD, pSK,
      fixedDofs.length, pFD,
      caseNames.length, pL,
      outs[0], outs[1], outs[2], outs[3], outs[4], outs[5], outs[6],
    );
    const i32 = (p) => new Int32Array(m.HEAP32.buffer, p, 1)[0];
    const u32 = (p) => new Uint32Array(m.HEAPU32.buffer, p, 1)[0];
    const status = i32(outs[5]);
    const bad = i32(outs[6]);
    const ptrs = outs.slice(0, 5).map(u32);
    if (status !== 0) {
      ptrs.forEach((p) => p && m._free(p));
      const err = new Error(
        `membrane solver: ${STATUS[status] ?? "status " + status}${bad >= 0 ? ` (item ${bad})` : ""}`,
      );
      err.status = status;
      err.item = bad;
      throw err;
    }
    const read = (p, n) => Array.from(new Float64Array(m.HEAPF64.buffer, p, n));
    const nc = caseNames.length;
    const disp = read(ptrs[0], nc * ndof);
    const qo = read(ptrs[1], nc * quads.length * 3);
    const bo = read(ptrs[2], nc * bars.length);
    const so = read(ptrs[3], nc * springs.length);
    const ro = read(ptrs[4], nc * fixedDofs.length);
    ptrs.forEach((p) => p && m._free(p));

    const results = {};
    caseNames.forEach((name, c) => {
      const displacements = [];
      for (let i = 0; i < nn; i++)
        displacements.push([disp[c * ndof + 2 * i], disp[c * ndof + 2 * i + 1]]);
      const q = [];
      for (let e = 0; e < quads.length; e++) {
        const o = (c * quads.length + e) * 3;
        q.push([qo[o], qo[o + 1], qo[o + 2]]);
      }
      const b = bo.slice(c * bars.length, (c + 1) * bars.length);
      const s = so.slice(c * springs.length, (c + 1) * springs.length);
      const byNode = new Map();
      fixedDofs.forEach((d, i) => {
        const n = d >> 1;
        const r = byNode.get(n) ?? { node: n, Rx: 0, Ry: 0 };
        if (d % 2 === 0) r.Rx = ro[c * fixedDofs.length + i];
        else r.Ry = ro[c * fixedDofs.length + i];
        byNode.set(n, r);
      });
      const reactions = [...byNode.values()];
      let ax = 0, ay = 0, sx = 0, sy = 0;
      for (const [, fx, fy] of model.loadCases[name]) {
        ax += fx ?? 0;
        ay += fy ?? 0;
      }
      springs.forEach((sp, i) => {
        const [cx0, cy0] = sp.dir ?? [1, 0];
        const L = Math.hypot(cx0, cy0) || 1;
        sx += s[i] * (cx0 / L);
        sy += s[i] * (cy0 / L);
      });
      for (const r of reactions) {
        sx -= r.Rx;
        sy -= r.Ry;
      }
      results[name] = {
        displacements,
        quads: q,
        bars: b,
        springs: s,
        reactions,
        equilibrium: { appliedX: ax, appliedY: ay, supportX: sx, supportY: sy },
      };
    });
    return results;
  } finally {
    gc.forEach((p) => m._free(p));
  }
}
