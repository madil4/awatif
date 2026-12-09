import { describe, test } from "node:test";
import assert from "node:assert/strict";
import type { LineElementForces } from "../data-model.ts";
import { getDesign } from "./getDesign.ts";

function closeTo(actual: number, expected: number, digits = 2) {
  const tol = Math.pow(10, -digits) / 2;
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `Expected ${actual} to be close to ${expected} (±${tol})`,
  );
}

// Z-up solver conventions: My/Vz = strong axis, Mz/Vy = weak axis, N > 0 = compression
function getForces(
  elements: {
    N: [number, number];
    My?: [number, number];
    Vz?: [number, number];
    Mz?: [number, number];
    Vy?: [number, number];
  }[],
): LineElementForces {
  return {
    elementIndices: elements.map((_, i) => i),
    elementForces: elements.map((e) => ({
      N: e.N,
      Vy: e.Vy ?? [0, 0],
      Vz: e.Vz ?? [0, 0],
      Mx: [0, 0],
      My: e.My ?? [0, 0],
      Mz: e.Mz ?? [0, 0],
    })),
  };
}

const defaultParams = { profile: "IPE 300", steelGrade: "S235" };

// IPE 300 + S235 reference values:
//   A = 5381 mm², Wpl_y = 628400 mm³, fy = 235 MPa, γ_M0 = 1.0
//   N_pl_Rd = 1264.535 kN, M_c_Rd = 147.674 kN·m
describe("steel-member (EN 1993-1-1)", () => {
  test("1: Pure tension", () => {
    const r = getDesign({
      params: defaultParams,
      lineElementForces: getForces([{ N: [-500, -500] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    closeTo(r.N_pl_Rd, 1264.535, 3);
    closeTo(r.util_tension, 500 / 1264.535, 4);
    assert.equal(r.util_compression, 0);
    assert.equal(r.util_bending, 0);
    assert.equal(r.governingCheck, "Tension (Cl. 6.2.3)");
  });

  test("2: Pure compression", () => {
    const r = getDesign({
      params: defaultParams,
      lineElementForces: getForces([{ N: [800, 800] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    closeTo(r.util_compression, 800 / 1264.535, 4);
    assert.equal(r.util_tension, 0);
    assert.equal(r.governingCheck, "Compression (Cl. 6.2.4)");
  });

  test("3: Pure strong-axis bending (My)", () => {
    const r = getDesign({
      params: defaultParams,
      lineElementForces: getForces([{ N: [0, 0], My: [0, 100] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    closeTo(r.M_c_Rd, 147.674, 3);
    closeTo(r.util_bending, 100 / 147.674, 4);
    assert.equal(r.governingCheck, "Bending (Cl. 6.2.5)");
  });

  test("4: Bending + tension", () => {
    const r = getDesign({
      params: defaultParams,
      lineElementForces: getForces([{ N: [-200, -200], My: [0, 50] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    closeTo(r.util_tension, 200 / 1264.535, 4);
    closeTo(r.util_bending, 50 / 147.674, 4);
    assert.equal(r.governingCheck, "Bending (Cl. 6.2.5)");
  });

  test("5: Different grade (S355)", () => {
    const r = getDesign({
      params: { profile: "IPE 300", steelGrade: "S355" },
      lineElementForces: getForces([{ N: [0, 0], My: [0, 100] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    assert.equal(r.fy, 355);
    closeTo(r.N_pl_Rd, (5381 * 355) / 1000, 2);
    closeTo(r.M_c_Rd, (628400 * 355) / 1e6, 2);
  });

  test("6: Different profile (HEB 300)", () => {
    const r = getDesign({
      params: { profile: "HEB 300", steelGrade: "S235" },
      lineElementForces: getForces([{ N: [1000, 1000] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    assert.equal(r.A, 14908);
    closeTo(r.N_pl_Rd, (14908 * 235) / 1000, 2);
    assert.equal(r.governingCheck, "Compression (Cl. 6.2.4)");
  });

  test("7: Pure strong-axis web shear (Vz)", () => {
    const r = getDesign({
      params: defaultParams,
      lineElementForces: getForces([{ N: [0, 0], Vz: [100, 100] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    closeTo(r.A_v, 2567.97, 1);
    closeTo(r.V_pl_Rd, (2567.97 * (235 / Math.sqrt(3))) / 1000, 2);
    closeTo(r.util_shear, 100 / r.V_pl_Rd, 3);
    assert.equal(r.governingCheck, "Shear z (Cl. 6.2.6)");
  });

  test("8: M+V interaction under high shear (Cl. 6.2.8)", () => {
    const r = getDesign({
      params: defaultParams,
      lineElementForces: getForces([{ N: [0, 0], My: [0, 130], Vz: [300, 300] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    const rho = Math.pow((2 * 300) / r.V_pl_Rd - 1, 2);
    const A_w = 278.6 * 7.1;
    const expectedM_V_Rd = ((628400 - (rho * A_w ** 2) / (4 * 7.1)) * 235) / 1e6;
    closeTo(r.M_V_Rd, expectedM_V_Rd, 2);
    closeTo(r.util_MV, 130 / expectedM_V_Rd, 3);
    assert.ok(r.util_MV > r.util_bending);
    assert.equal(r.governingCheck, "M+V Interaction (Cl. 6.2.8)");
  });

  test("9: M+V inactive under low shear (Cl. 6.2.8)", () => {
    const r = getDesign({
      params: defaultParams,
      lineElementForces: getForces([{ N: [0, 0], My: [0, 80], Vz: [100, 100] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    assert.equal(r.util_MV, 0);
    closeTo(r.M_V_Rd, r.M_c_Rd, 4);
  });

  test("10: M+N interaction under compression + bending (Cl. 6.2.9)", () => {
    const r = getDesign({
      params: defaultParams,
      lineElementForces: getForces([{ N: [500, 500], My: [0, 80] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    const n = 500 / r.N_pl_Rd;
    const a = Math.min((5381 - 2 * 150 * 10.7) / 5381, 0.5);
    const expected = Math.min((r.M_c_Rd * (1 - n)) / (1 - 0.5 * a), r.M_c_Rd);
    closeTo(r.M_N_y_Rd, expected, 2);
    closeTo(r.util_MN, 80 / expected, 3);
    assert.ok(r.util_MN > r.util_bending);
    assert.equal(r.governingCheck, "M+N Interaction (Cl. 6.2.9)");
  });

  test("11: M+N inactive when axial force is zero", () => {
    const r = getDesign({
      params: defaultParams,
      lineElementForces: getForces([{ N: [0, 0], My: [0, 80] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    assert.equal(r.util_MN, 0);
  });

  test("12: Classification — IPE 300 + S235 is Class 1 (Cl. 5.2)", () => {
    const r = getDesign({
      params: defaultParams,
      lineElementForces: getForces([{ N: [0, 0], My: [0, 100] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    closeTo(r.eps, 1.0, 4);
    assert.equal(r.sectionClass, 1);
    closeTo(r.M_c_Rd, 147.674, 3);
  });

  test("13: Classification — HEA 300 + S355 is Class 3, uses Wel_y", () => {
    const r = getDesign({
      params: { profile: "HEA 300", steelGrade: "S355" },
      lineElementForces: getForces([{ N: [0, 0], My: [0, 200] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    assert.equal(r.flangeClass, 3);
    assert.equal(r.webClass, 1);
    assert.equal(r.sectionClass, 3);
    closeTo(r.M_c_Rd, (1260000 * 355) / 1e6, 1);
  });

  test("14: Buckling — IPE 300 + S235, L = 5 m, z-axis governs (Cl. 6.3.1)", () => {
    const r = getDesign({
      params: { profile: "IPE 300", steelGrade: "S235", lengthFactor: 1 },
      lineElementForces: getForces([{ N: [100, 100] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    assert.ok(r.bucklingCheck);
    closeTo(r.bucklingCheck.L_cr, 5000, 1);
    closeTo(r.bucklingCheck.lambda_z, 1.591, 2);
    assert.equal(r.bucklingCheck.curve_z, "b");
    closeTo(r.bucklingCheck.chi_z, 0.311, 2);
    assert.equal(r.bucklingCheck.governingAxis, "z");
    assert.ok(r.bucklingCheck.N_b_Rd > 390 && r.bucklingCheck.N_b_Rd < 400);
    assert.equal(r.governingCheck, "Buckling (Cl. 6.3.1)");
  });

  test("15: Buckling — very short member (L = 0.3 m) gives χ = 1.0", () => {
    const r = getDesign({
      params: { profile: "IPE 300", steelGrade: "S235", lengthFactor: 1 },
      lineElementForces: getForces([{ N: [100, 100] }]),
      length: 0.3,
      activeAnalysis: "linear",
    });
    assert.equal(r.bucklingCheck?.chi_y, 1.0);
    assert.equal(r.bucklingCheck?.chi_z, 1.0);
  });

  test("16: Buckling skipped when lengthFactor omitted", () => {
    const r = getDesign({
      params: { profile: "IPE 300", steelGrade: "S235" },
      lineElementForces: getForces([{ N: [500, 500] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    assert.equal(r.bucklingCheck, undefined);
  });

  test("17: Derived weak-axis moduli Wel_z and Wpl_z for IPE 300", () => {
    const r = getDesign({
      params: defaultParams,
      lineElementForces: getForces([{ N: [0, 0] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    closeTo(r.Wel_z, 80507, 0);
    closeTo(r.Wpl_z, 123886, 0);
    closeTo(r.M_c_z_Rd, (123886 * 235) / 1e6, 2);
  });

  test("18: Pure weak-axis bending (Mz) activates biaxial check (Eq. 6.41)", () => {
    const r = getDesign({
      params: defaultParams,
      lineElementForces: getForces([{ N: [0, 0], Mz: [0, 10] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    closeTo(r.MEd_z, 10, 4);
    assert.equal(r.util_bending, 0);
    closeTo(r.util_bending_biaxial, 10 / r.M_c_z_Rd, 4);
    assert.equal(r.governingCheck, "Biaxial Bending (Eq. 6.41)");
  });

  test("19: Biaxial bending linear sum (My + Mz)", () => {
    const r = getDesign({
      params: defaultParams,
      lineElementForces: getForces([{ N: [0, 0], My: [0, 80], Mz: [0, 15] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    closeTo(r.util_bending_biaxial, r.MEd / r.M_c_Rd + r.MEd_z / r.M_c_z_Rd, 6);
    assert.ok(r.util_bending_biaxial > r.util_bending);
  });

  test("20: Pure weak-axis flange shear (Vy)", () => {
    const r = getDesign({
      params: defaultParams,
      lineElementForces: getForces([{ N: [0, 0], Vy: [100, 100] }]),
      length: 5,
      activeAnalysis: "linear",
    });
    closeTo(r.A_v_y, 2 * 150 * 10.7, 2);
    closeTo(r.util_shear_y, 100 / r.V_pl_y_Rd, 4);
    assert.equal(r.governingCheck, "Shear y (Cl. 6.2.6)");
  });
});
