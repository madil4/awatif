import type { LineElementForces } from "../data-model.ts";
import type { SteelMemberParams } from "./steelMember.ts";
import {
  E_STEEL,
  GAMMA_M0,
  GAMMA_M1,
  STEEL_GRADES,
  STEEL_PROFILES,
  type SteelProfileProps,
} from "./steelProfiles.ts";

// Section-frame conventions (Z-up solver, upright I/H-section with web along local z):
//   N  : axial force (kN), positive = compression, negative = tension
//   My : strong-axis bending moment (kN·m), paired with web shear Vz (kN)
//   Mz : weak-axis bending moment (kN·m), paired with flange shear Vy (kN)

function maxAbs(lineElementForces: LineElementForces, key: "My" | "Mz" | "Vy" | "Vz"): number {
  let max = 0;
  for (const f of lineElementForces.elementForces) {
    max = Math.max(max, Math.abs(f[key][0]), Math.abs(f[key][1]));
  }
  return max;
}

function signedMaxAxial(lineElementForces: LineElementForces): number {
  let maxAbsVal = 0;
  let signed = 0;
  for (const f of lineElementForces.elementForces) {
    for (const n of f.N) {
      if (Math.abs(n) > maxAbsVal) {
        maxAbsVal = Math.abs(n);
        signed = n;
      }
    }
  }
  return signed;
}

function classifySection({
  b,
  tw,
  tf,
  r,
  h,
  fy,
  NEd,
  N_pl_Rd,
}: {
  b: number;
  tw: number;
  tf: number;
  r: number;
  h: number;
  fy: number;
  NEd: number;
  N_pl_Rd: number;
}) {
  const eps = Math.sqrt(235 / fy);

  // Flange (outstand element, EN 1993-1-1 Table 5.2 Sheet 2)
  const c_f = (b - tw - 2 * r) / 2;
  const flangeRatio = c_f / tf;
  const flangeClass =
    flangeRatio <= 9 * eps ? 1 : flangeRatio <= 10 * eps ? 2 : flangeRatio <= 14 * eps ? 3 : 4;

  // Web (internal element, Table 5.2 Sheet 1)
  const c_w = h - 2 * tf - 2 * r;
  const webRatio = c_w / tw;
  const significantAxial = Math.abs(NEd) > 0.1 * N_pl_Rd;
  const webClass = !significantAxial
    ? webRatio <= 72 * eps ? 1 : webRatio <= 83 * eps ? 2 : webRatio <= 124 * eps ? 3 : 4
    : webRatio <= 33 * eps ? 1 : webRatio <= 38 * eps ? 2 : webRatio <= 42 * eps ? 3 : 4;

  return {
    eps,
    flangeClass,
    webClass,
    sectionClass: Math.max(flangeClass, webClass) as 1 | 2 | 3 | 4,
  };
}

export type SteelMemberDesign = {
  profile: string;
  profileProps: SteelProfileProps;
  steelGrade: string;
  fy: number; // MPa
  gammaM0: number;
  gammaM1: number;

  // Cross-section classification (Cl. 5.2)
  eps: number;
  flangeClass: number;
  webClass: number;
  sectionClass: 1 | 2 | 3 | 4;

  // Section properties
  A: number; // mm²
  Wpl_y: number; // mm³
  Wpl_z: number; // mm³ (derived)
  Wel_z: number; // mm³ (derived)
  l: number; // Member length (m)

  // Governing internal forces
  NEd: number; // kN, positive = compression
  MEd: number; // Strong-axis |My| (kN·m)
  MEd_z: number; // Weak-axis |Mz| (kN·m)
  VEd: number; // Strong-axis web shear |Vz| (kN)
  VEd_y: number; // Weak-axis flange shear |Vy| (kN)

  // Resistances
  N_pl_Rd: number; // kN
  M_c_Rd: number; // Strong-axis bending resistance (kN·m)
  M_c_z_Rd: number; // Weak-axis bending resistance (kN·m)
  A_v: number; // Strong-axis shear area (mm²)
  A_v_y: number; // Weak-axis shear area (mm²)
  V_pl_Rd: number; // Strong-axis plastic shear resistance (kN)
  V_pl_y_Rd: number; // Weak-axis plastic shear resistance (kN)
  M_V_Rd: number; // Reduced bending resistance under high shear (kN·m)
  M_N_y_Rd: number; // Reduced bending resistance under axial force (kN·m)

  // Utilization ratios
  util_tension: number; // Cl. 6.2.3
  util_compression: number; // Cl. 6.2.4
  util_bending: number; // Cl. 6.2.5
  util_shear: number; // Cl. 6.2.6 strong axis (Vz)
  util_shear_y: number; // Cl. 6.2.6 weak axis (Vy)
  util_MV: number; // Cl. 6.2.8
  util_MN: number; // Cl. 6.2.9
  util_bending_biaxial: number; // Eq. 6.41

  utilization: number; // Governing (max of all)
  governingCheck: string;

  bucklingCheck?: {
    L_cr: number; // mm
    lambda_y: number;
    lambda_z: number;
    curve_y: string;
    curve_z: string;
    chi_y: number;
    chi_z: number;
    N_b_Rd: number; // kN
    governingAxis: "y" | "z";
    utilization: number;
  };
};

export function getDesign({
  params,
  lineElementForces,
  length,
  activeAnalysis,
}: {
  params: SteelMemberParams;
  lineElementForces: LineElementForces;
  length: number;
  activeAnalysis: "linear" | "nonlinear";
}): SteelMemberDesign {
  const profileProps = STEEL_PROFILES[params.profile];
  if (!profileProps) throw new Error(`Unknown steel profile "${params.profile}".`);

  const grade = STEEL_GRADES[params.steelGrade];
  if (!grade) throw new Error(`Unknown steel grade "${params.steelGrade}".`);

  const { A, Wpl_y, Wel_y, Iy, Iz, h, b, tw, tf, r } = profileProps;
  const { fy } = grade;
  const gammaM0 = GAMMA_M0;
  const gammaM1 = GAMMA_M1;

  // Internal forces (Z-up section frame: My/Vz = strong axis, Mz/Vy = weak axis)
  const NEd = signedMaxAxial(lineElementForces);
  const MEd = maxAbs(lineElementForces, "My");
  const MEd_z = maxAbs(lineElementForces, "Mz");
  const VEd = maxAbs(lineElementForces, "Vz");
  const VEd_y = maxAbs(lineElementForces, "Vy");

  // Plastic axial resistance (kN)
  const N_pl_Rd = (A * fy) / (gammaM0 * 1000);

  // Cross-section classification (EN 1993-1-1 Cl. 5.2)
  const { eps, flangeClass, webClass, sectionClass } = classifySection({
    b,
    tw,
    tf,
    r,
    h,
    fy,
    NEd,
    N_pl_Rd,
  });
  if (sectionClass === 4) {
    throw new Error(`Section ${params.profile} classifies as Class 4 under these loads — not supported.`);
  }

  // Bending resistances (kN·m): Class 1/2 plastic, Class 3 elastic
  const W_y = sectionClass <= 2 ? Wpl_y : Wel_y;
  const M_c_Rd = (W_y * fy) / (gammaM0 * 1e6);

  const Wel_z = (2 * Iz) / b;
  const Wpl_z = (tf * b * b) / 2 + ((h - 2 * tf) * tw * tw) / 4;
  const W_z = sectionClass <= 2 ? Wpl_z : Wel_z;
  const M_c_z_Rd = (W_z * fy) / (gammaM0 * 1e6);

  // Shear resistances (EN 1993-1-1 Cl. 6.2.6)
  const h_w = h - 2 * tf;
  const A_v = Math.max(A - 2 * b * tf + (tw + 2 * r) * tf, h_w * tw); // web shear area (Vz)
  const V_pl_Rd = (A_v * (fy / Math.sqrt(3))) / (gammaM0 * 1000);
  const A_v_y = 2 * b * tf; // flange shear area (Vy)
  const V_pl_y_Rd = (A_v_y * (fy / Math.sqrt(3))) / (gammaM0 * 1000);

  // Section checks
  const util_tension = NEd < 0 ? Math.abs(NEd) / N_pl_Rd : 0;
  const util_compression = NEd > 0 ? NEd / N_pl_Rd : 0;
  const util_bending = M_c_Rd > 0 ? MEd / M_c_Rd : 0;
  const util_shear = V_pl_Rd > 0 ? VEd / V_pl_Rd : 0;
  const util_shear_y = V_pl_y_Rd > 0 ? VEd_y / V_pl_y_Rd : 0;

  // M+V interaction (Cl. 6.2.8) — active when VEd > 0.5 * V_pl_Rd
  const A_w = h_w * tw;
  let M_V_Rd = M_c_Rd;
  let util_MV = 0;
  if (VEd > 0.5 * V_pl_Rd) {
    const rho = Math.pow((2 * VEd) / V_pl_Rd - 1, 2);
    M_V_Rd = Math.max(0, ((W_y - (rho * A_w ** 2) / (4 * tw)) * fy) / (gammaM0 * 1e6));
    util_MV = M_V_Rd > 0 ? MEd / M_V_Rd : 0;
  }

  // M+N interaction (Cl. 6.2.9) — active when NEd != 0 and MEd > 0
  const n = Math.abs(NEd) / N_pl_Rd;
  const a = Math.min((A - 2 * b * tf) / A, 0.5);
  const M_N_y_Rd = Math.min((M_c_Rd * (1 - n)) / (1 - 0.5 * a), M_c_Rd);
  const util_MN = NEd !== 0 && MEd > 0 ? MEd / M_N_y_Rd : 0;

  // Biaxial bending (Eq. 6.41) — conservative linear interaction
  const util_bending_biaxial = MEd_z > 0 ? MEd / M_c_Rd + MEd_z / M_c_z_Rd : 0;

  // Flexural buckling (EN 1993-1-1 Cl. 6.3.1)
  let bucklingCheck: SteelMemberDesign["bucklingCheck"];
  let util_buckling = 0;
  if (params.lengthFactor && NEd > 0 && activeAnalysis !== "nonlinear") {
    const L_cr = params.lengthFactor * length * 1000; // m → mm
    const i_y = Math.sqrt(Iy / A);
    const i_z = Math.sqrt(Iz / A);

    const lambda_y = (L_cr / i_y / Math.PI) * Math.sqrt(fy / E_STEEL);
    const lambda_z = (L_cr / i_z / Math.PI) * Math.sqrt(fy / E_STEEL);

    // Table 6.2 (rolled I- and H-sections)
    const hb = h / b;
    const [curve_y, curve_z] =
      tf <= 40
        ? hb > 1.2 ? ["a", "b"] : ["b", "c"]
        : hb > 1.2 ? ["b", "c"] : ["c", "d"];

    const alpha: Record<string, number> = { a: 0.21, b: 0.34, c: 0.49, d: 0.76 };
    const calcChi = (lambda: number, curve: string) => {
      if (lambda <= 0.2) return 1.0;
      const phi = 0.5 * (1 + alpha[curve] * (lambda - 0.2) + lambda * lambda);
      return Math.min(1.0, 1 / (phi + Math.sqrt(phi * phi - lambda * lambda)));
    };

    const chi_y = calcChi(lambda_y, curve_y);
    const chi_z = calcChi(lambda_z, curve_z);
    const N_b_Rd_y = (chi_y * A * fy) / (gammaM1 * 1000);
    const N_b_Rd_z = (chi_z * A * fy) / (gammaM1 * 1000);

    const governingAxis = N_b_Rd_y <= N_b_Rd_z ? "y" : "z";
    const N_b_Rd = Math.min(N_b_Rd_y, N_b_Rd_z);
    util_buckling = N_b_Rd > 0 ? NEd / N_b_Rd : 0;

    bucklingCheck = {
      L_cr,
      lambda_y,
      lambda_z,
      curve_y,
      curve_z,
      chi_y,
      chi_z,
      N_b_Rd,
      governingAxis,
      utilization: util_buckling,
    };
  }

  const checks = [
    { name: "Tension (Cl. 6.2.3)", value: util_tension },
    { name: "Compression (Cl. 6.2.4)", value: util_compression },
    { name: "Bending (Cl. 6.2.5)", value: util_bending },
    { name: "Shear z (Cl. 6.2.6)", value: util_shear },
    { name: "Shear y (Cl. 6.2.6)", value: util_shear_y },
    { name: "M+V Interaction (Cl. 6.2.8)", value: util_MV },
    { name: "M+N Interaction (Cl. 6.2.9)", value: util_MN },
    { name: "Biaxial Bending (Eq. 6.41)", value: util_bending_biaxial },
    { name: "Buckling (Cl. 6.3.1)", value: util_buckling },
  ];
  const governing = checks.reduce((max, c) => (c.value > max.value ? c : max));

  return {
    profile: params.profile,
    profileProps,
    steelGrade: params.steelGrade,
    fy,
    gammaM0,
    gammaM1,
    eps,
    flangeClass,
    webClass,
    sectionClass,
    A,
    Wpl_y,
    Wpl_z,
    Wel_z,
    l: length,
    NEd,
    MEd,
    MEd_z,
    VEd,
    VEd_y,
    N_pl_Rd,
    M_c_Rd,
    M_c_z_Rd,
    A_v,
    A_v_y,
    V_pl_Rd,
    V_pl_y_Rd,
    M_V_Rd,
    M_N_y_Rd,
    util_tension,
    util_compression,
    util_bending,
    util_shear,
    util_shear_y,
    util_MV,
    util_MN,
    util_bending_biaxial,
    utilization: governing.value,
    governingCheck: governing.name,
    bucklingCheck,
  };
}
