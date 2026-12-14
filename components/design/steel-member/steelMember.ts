import type { DesignTemplate } from "../data-model.ts";
import { getDesign, type SteelMemberDesign } from "./getDesign.ts";
import { E_STEEL, GAMMA_STEEL, G_STEEL, STEEL_PROFILES } from "./steelProfiles.ts";

export type SteelMemberParams = {
  profile: string; // e.g. "IPE 300"
  steelGrade: string; // e.g. "S235"
  lengthFactor?: number; // l₀/l — effective buckling length ratio
};

export const steelMember: DesignTemplate<SteelMemberParams, SteelMemberDesign> = {
  name: "Steel Frame",
  geometryKind: "line",
  defaultParams: {
    profile: "IPE 300",
    steelGrade: "S235",
    lengthFactor: 1,
  },

  // Z-up solver maps My/Vz to momentInertiaY (strong axis Iy) and Mz/Vy to momentInertiaZ (weak axis Iz)
  getElementsProps: ({ params }) => {
    const profile = STEEL_PROFILES[params.profile];
    if (!profile) throw new Error(`Unknown steel profile "${params.profile}".`);
    return {
      elasticity: E_STEEL * 1e3, // MPa → kN/m²
      area: profile.A / 1e6, // mm² → m²
      momentInertiaY: profile.Iy / 1e12, // mm⁴ → m⁴ (strong axis)
      momentInertiaZ: profile.Iz / 1e12, // mm⁴ → m⁴ (weak axis)
      shearModulus: G_STEEL * 1e3, // MPa → kN/m²
      torsionalConstant: profile.It / 1e12, // mm⁴ → m⁴
      unitWeight: GAMMA_STEEL, // kN/m³
    };
  },

  getDesign,

  // 12-point I/H-section polygon in meters: [y, z] with flange width b along y and web depth h along z
  getSection: (params) => {
    const p = STEEL_PROFILES[params.profile];
    if (!p) return [];
    const hh = p.h / 2000; // half height
    const bh = p.b / 2000; // half flange width
    const wh = p.tw / 2000; // half web thickness
    const tf = p.tf / 1000; // flange thickness
    return [
      [-bh, -hh],
      [bh, -hh],
      [bh, -hh + tf],
      [wh, -hh + tf],
      [wh, hh - tf],
      [bh, hh - tf],
      [bh, hh],
      [-bh, hh],
      [-bh, hh - tf],
      [-wh, hh - tf],
      [-wh, -hh + tf],
      [-bh, -hh + tf],
    ];
  },
};
