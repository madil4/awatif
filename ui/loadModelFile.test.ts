import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadModelFile, parseModelSource } from "./loadModelFile.ts";

const awatifRoot = dirname(dirname(fileURLToPath(import.meta.url)));

test("loads all built-in example .ts models", async () => {
  for (const name of ["demo", "portalFrame", "simpleBeam", "blank"]) {
    const src = readFileSync(join(awatifRoot, "examples", `${name}.ts`), "utf8");
    const res = await parseModelSource(src, `${name}.ts`);
    assert.equal(res.name, name);
    assert.ok(res.config && typeof res.config === "object");
  }
});

test("loads a procedural TypeScript footbridge model with types, interfaces, generics, and loops", async () => {
  const src = `
import type { Model, Point, Line } from "../../data-model.ts";

interface BaySpec {
  span: number;
  depth: number;
  bays: number;
}

const spec: BaySpec = { span: 20, depth: 2.5, bays: 4 } as const;
const pts = new Map<number, Point>();
const lines: Line[] = [];

function addPoint(id: number, x: number, y: number, z: number): number {
  pts.set(id, [x, y, z]);
  return id;
}

for (let i = 0; i <= spec.bays; i++) {
  const x = (i * spec.span) / spec.bays;
  addPoint(i + 1, x, 0, 0);
  addPoint(spec.bays + 2 + i, x, 0, spec.depth);
}
for (let i = 1; i <= spec.bays; i++) {
  lines.push([i, i + 1]);
}

export const prattBridge: Model = {
  points: pts,
  lines,
  loadCases: ["Self-weight", "Pedestrian"],
  loadCombinations: [{ name: "ULS", factors: { "Self-weight": 1.35, Pedestrian: 1.5 } }],
  design: [{ name: "Chords", templateId: "steel-member", geometry: [1, 2, 3, 4], params: { profile: "IPE 240", steelGrade: "S355" } }],
};
`;
  // When filename is model.ts, derive name from the exported identifier
  const res = await parseModelSource(src, "model.ts");
  assert.equal(res.name, "prattBridge");
  assert.equal((res.config.points as Map<number, unknown>).size, 10);
  assert.equal((res.config.lines as unknown[]).length, 4);
});

test("erases type-only imports even when the author omits the type keyword", async () => {
  const src = `
import { Model } from "../data-model.ts";
export const frame: Model = { points: [[0, 0, 0], [5, 0, 0]], lines: [[1, 2]] };
`;
  const res = await parseModelSource(src, "alice-frame.ts");
  assert.equal(res.name, "alice-frame");
  assert.equal((res.config.lines as unknown[]).length, 1);
});

test("loads JSON model files (e.g. model.live.json)", async () => {
  const json = JSON.stringify({
    points: [[1, [0, 0, 0]], [2, [6, 0, 0]]],
    lines: [[1, [1, 2]]],
    loadCases: ["Dead"],
  });
  const res = await parseModelSource(json, "model.live.json");
  assert.equal(res.name, "model.live");
  assert.equal((res.config.lines as unknown[]).length, 1);
});

test("reports clear errors for runtime imports, bad JSON, unsupported extensions, and oversized files", async () => {
  await assert.rejects(
    () =>
      parseModelSource(
        `import { makePts } from "./helper.ts";\nexport const m = { points: makePts(), lines: [] };`,
        "model.ts",
      ),
    /Runtime import "\.\/helper\.ts"/,
  );

  await assert.rejects(() => parseModelSource(`[1, 2, 3]`, "bad.json"), /not an Awatif model/);

  const badExt = new File(["export const x = {}"], "notes.txt", { type: "text/plain" });
  await assert.rejects(() => loadModelFile(badExt), /Unsupported file/);

  const huge = new File([new Uint8Array(6 * 1024 * 1024)], "huge.ts");
  await assert.rejects(() => loadModelFile(huge), /too large/);
});

test("validateModel catches unknown fields, bad points/lines, unknown templateId, and missing geometry refs", async () => {
  await assert.rejects(
    () => parseModelSource(`export const m = { points: [[0,0,0]], support: [] };`, "m.ts"),
    /Unknown model field "support"/,
  );
  await assert.rejects(
    () => parseModelSource(`export const m = { points: [[0, 0]] };`, "m.ts"),
    /points\[1\]: expected \[x, y, z\]/,
  );
  await assert.rejects(
    () => parseModelSource(`export const m = { points: [[0,0,0], [5,0,0]], lines: [[1, 9]] };`, "m.ts"),
    /lines\[1\]: references missing point id \(9\)/,
  );
  await assert.rejects(
    () =>
      parseModelSource(
        `export const m = { points: [[0,0,0],[5,0,0]], lines: [[1,2]], design: [{ name: "B", templateId: "steel-beam", geometry: [1] }] };`,
        "m.ts",
      ),
    /unknown templateId "steel-beam"/,
  );
  await assert.rejects(
    () =>
      parseModelSource(
        `export const m = { points: [[0,0,0],[5,0,0]], lines: [[1,2]], supports: [{ name: "S", templateId: "point-support", geometry: [5] }] };`,
        "m.ts",
      ),
    /references missing point id 5/,
  );
  await assert.rejects(
    () =>
      parseModelSource(
        `export const m = { points: [[0,0,0]], loadCases: ["Dead"], loadCombinations: [{ name: "ULS", factors: { Live: 1.5 } }] };`,
        "m.ts",
      ),
    /unknown load case "Live"/,
  );
});
