#!/usr/bin/env node
// Command line for the 2D membrane solver.
//
//   node membrane-cli.mjs <model.json> [results.json]
//
// Reads a model (format in solveMembrane.mjs), solves every load case and
// writes the full results as JSON (to results.json, or next to the model as
// <model>.results.json). Prints a short summary per load case: the load and
// support totals (they must balance), the largest displacement, the largest
// membrane shear resultant |Nxy| and the largest bar force.
// Numbers are written to 7 significant figures. When the results would be over
// --split-mb (default 6) MB, each load case goes to its own file,
// <results>.<case>.json, and <results> holds only the index of those files.
// Exit code 0 on success, 1 on a model or solver error (message on stderr).
import { readFileSync, writeFileSync } from "node:fs";
import { initMembrane, solveMembrane } from "./solveMembrane.mjs";

const args = process.argv.slice(2);
let splitMb = 6;
const si = args.indexOf("--split-mb");
if (si >= 0) {
  splitMb = Number(args[si + 1]);
  args.splice(si, 2);
}
const [inPath, outArg] = args;
if (!inPath) {
  console.error("usage: node membrane-cli.mjs <model.json> [results.json]");
  process.exit(1);
}
const outPath = outArg ?? inPath.replace(/\.json$/i, "") + ".results.json";

try {
  const model = JSON.parse(readFileSync(inPath, "utf8"));
  await initMembrane();
  const t0 = Date.now();
  const results = solveMembrane(model);
  const round = (_k, v) => (typeof v === "number" && v !== 0 ? Number(v.toPrecision(7)) : v);
  const text = JSON.stringify(results, round);
  let written = outPath;
  if (text.length > splitMb * 1e6) {
    const base = outPath.replace(/\.json$/i, "");
    const index = {};
    for (const [name, r] of Object.entries(results)) {
      const p = `${base}.${name.replace(/[^A-Za-z0-9_-]/g, "_")}.json`;
      writeFileSync(p, JSON.stringify(r, round));
      index[name] = p;
    }
    writeFileSync(outPath, JSON.stringify({ split: true, files: index }));
    written = `${outPath} (index) + ${Object.keys(index).length} per-case files`;
  } else {
    writeFileSync(outPath, text);
  }
  const nq = (model.quads ?? []).length;
  console.log(
    `ok: ${model.nodes.length} nodes, ${nq} quads, ${(model.bars ?? []).length} bars,` +
      ` ${(model.springs ?? []).length} springs, ${Object.keys(results).length} load cases` +
      ` in ${Date.now() - t0} ms -> ${written}`,
  );
  const f = (v) => (Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(4) : v.toFixed(4));
  for (const [name, r] of Object.entries(results)) {
    const e = r.equilibrium;
    let dmax = 0, dNode = -1;
    r.displacements.forEach(([ux, uy], i) => {
      const d = Math.hypot(ux, uy);
      if (d > dmax) { dmax = d; dNode = i; }
    });
    let qmax = 0, qEl = -1;
    r.quads.forEach(([, , nxy], i) => {
      if (Math.abs(nxy) > qmax) { qmax = Math.abs(nxy); qEl = i; }
    });
    let bmax = 0, bEl = -1;
    r.bars.forEach((n, i) => {
      if (Math.abs(n) > bmax) { bmax = Math.abs(n); bEl = i; }
    });
    const imbalance = Math.hypot(e.appliedX - e.supportX, e.appliedY - e.supportY);
    console.log(
      `${name}: load (${f(e.appliedX)}, ${f(e.appliedY)}) support (${f(e.supportX)}, ${f(e.supportY)})` +
        ` imbalance ${f(imbalance)}; max |u| ${f(dmax)} at node ${dNode};` +
        ` max |Nxy| ${f(qmax)} at quad ${qEl}` +
        (r.bars.length ? `; max |bar| ${f(bmax)} at bar ${bEl}` : ""),
    );
  }
} catch (err) {
  console.error(`error: ${err.message}`);
  process.exit(1);
}
