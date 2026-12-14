import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { analyze, getWeight, initSolver } from "../../../analyze.ts";
import type { AppConfig } from "../../../data-model.ts";
import { getLineWeights } from "../../design/getLineWeights.ts";
import { templates } from "../../templates.ts";

function closeTo(actual: number, expected: number, tol = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= tol, `Expected ${actual} to be close to ${expected} (±${tol})`);
}

const sumFz = (config: AppConfig, load: string | null) => {
  const result = analyze(config, load);
  assert.ok(result.status.success, result.status.error);
  return result.reactions.reduce((s, r) => s + (r?.[2] ?? 0), 0);
};

const HEB300_AREA = 14908e-6; // m²

// Two 4 m cantilever columns on fixed bases: line 1 steel, line 2 whatever `design2` says
function columns(design2: AppConfig["design"], extra: Partial<AppConfig> = {}): AppConfig {
  return {
    points: [
      [0, 0, 0],
      [0, 0, 4],
      [5, 0, 0],
      [5, 0, 4],
    ],
    lines: [
      [1, 2],
      [3, 4],
    ],
    loadCases: ["Dead"],
    supports: [{ name: "Bases", templateId: "point-support", geometry: [1, 3], params: { type: "fixed" } }],
    loads: [{ name: "Self-weight", templateId: "self-weight", geometry: [], params: { factor: 1 }, loadCase: "Dead" }],
    design: [
      { name: "Steel", templateId: "steel-member", geometry: [1], params: { profile: "HEB 300", steelGrade: "S355" } },
      ...(design2 ?? []),
    ],
    ...extra,
  };
}

describe("self-weight load", () => {
  before(async () => {
    await initSolver();
  });

  test("steel weighs 78.5 kN/m³ × A and a generic member its own unit weight", () => {
    const config = columns([
      { name: "Generic", templateId: "generic-member", geometry: [2], params: { area: 400, unitWeight: 20 } },
    ]);
    // Reactions point up: + (78.5 A L) + (20 kN/m³ × 0.04 m² × 4 m)
    closeTo(sumFz(config, "Dead"), 78.5 * HEB300_AREA * 4 + 20 * 0.04 * 4);
  });

  test("a line without a design entry gets the generic default of 25 kN/m³ on 625 cm²", () => {
    closeTo(sumFz(columns([]), "Dead"), 78.5 * HEB300_AREA * 4 + 25 * 0.0625 * 4);
  });

  test("factor and combination factors scale it", () => {
    const config = columns([], {
      loads: [{ name: "Self-weight", templateId: "self-weight", geometry: [], params: { factor: 1.1 }, loadCase: "Dead" }],
      loadCombinations: [{ name: "ULS", factors: { Dead: 1.35 } }],
    });
    const weight = 78.5 * HEB300_AREA * 4 + 25 * 0.0625 * 4;
    closeTo(sumFz(config, "Dead"), 1.1 * weight);
    closeTo(sumFz(config, "ULS"), 1.35 * 1.1 * weight);
  });

  test("a meshed line carries the same total weight", () => {
    const config = columns([], {
      mesh: [{ name: "Mesh", templateId: "line-mesh", geometry: [1, 2], params: { divisions: 6 } }],
    });
    closeTo(sumFz(config, "Dead"), 78.5 * HEB300_AREA * 4 + 25 * 0.0625 * 4);
  });

  test("applied load is reported for the reaction check", () => {
    const result = analyze(columns([]), "Dead");
    closeTo(result.appliedLoad![2], -(78.5 * HEB300_AREA * 4 + 25 * 0.0625 * 4));
  });

  test("geometry is refused: it always covers the whole model", () => {
    const config = columns([], {
      loads: [{ name: "Self-weight", templateId: "self-weight", geometry: [1], params: { factor: 1 }, loadCase: "Dead" }],
    });
    const result = analyze(config, "Dead");
    assert.equal(result.status.success, false);
    assert.match(result.status.error!, /covers the whole model/);
  });

  test("getLineWeights matches the analysis and skips unknown profiles", () => {
    const weights = getLineWeights({
      design: [
        { templateId: "steel-member", geometry: [1], params: { profile: "HEB 300" } },
        { templateId: "steel-member", geometry: [2], params: { profile: "XYZ 1" } },
      ],
      lineIds: [1, 2, 3],
      templates,
    });
    closeTo(weights.get(1)!, 78.5 * HEB300_AREA);
    assert.equal(weights.has(2), false);
    closeTo(weights.get(3)!, 25 * 0.0625);
  });
});

describe("model weight", () => {
  before(async () => {
    await initSolver();
  });

  const weight = 78.5 * HEB300_AREA * 4 + 25 * 0.0625 * 4; // kN

  test("is γ·A·L of every line, in kN and kg, and the self-weight reactions sum to it", () => {
    const config = columns([]);
    const w = getWeight(config);
    closeTo(w.kN, weight);
    closeTo(w.kg, weight * 100);
    closeTo(w.length, 8);
    assert.equal(w.lines, 2);
    assert.deepEqual(w.placeholders, [2]);
    assert.deepEqual(w.unknown, []);
    closeTo(sumFz(config, "Dead"), w.kN);
  });

  test("an IPE 300 weighs 42.2 kg/m, as in the section tables", () => {
    const w = getWeight({
      points: [
        [0, 0, 0],
        [10, 0, 0],
      ],
      lines: [[1, 2]],
      design: [{ name: "Beam", templateId: "steel-member", geometry: [1], params: { profile: "IPE 300", steelGrade: "S235" } }],
    });
    closeTo(w.kg / 10, 42.2, 0.05);
    assert.deepEqual(w.placeholders, []);
  });

  test("leaves out the self-weight factor and counts without a self-weight load", () => {
    const factored = columns([], {
      loads: [{ name: "Self-weight", templateId: "self-weight", geometry: [], params: { factor: 1.1 }, loadCase: "Dead" }],
    });
    closeTo(getWeight(factored).kN, weight);
    closeTo(getWeight(columns([], { loads: [] })).kN, weight);
  });

  test("names lines with an unknown section and leaves them out", () => {
    const w = getWeight(
      columns([{ name: "Unknown", templateId: "steel-member", geometry: [2], params: { profile: "XYZ 1", steelGrade: "S235" } }]),
    );
    assert.deepEqual(w.unknown, [2]);
    closeTo(w.kN, 78.5 * HEB300_AREA * 4);
  });
});
