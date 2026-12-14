import type { DesignTemplate } from "../data-model.ts";

export type GenericMemberParams = {
  elasticity: number; // MPa
  area: number; // cm²
  momentInertiaZ: number; // cm⁴
  momentInertiaY: number; // cm⁴
  shearModulus: number; // MPa
  torsionalConstant: number; // cm⁴
  unitWeight: number; // kN/m³, used by the self-weight load
};

export const genericMember: DesignTemplate<GenericMemberParams, any> = {
  name: "Generic Frame",
  geometryKind: "line",
  defaultParams: {
    elasticity: 32836, // MPa ≈ C30 Ecm
    area: 625, // cm² = 250×250 mm
    momentInertiaZ: 32552, // cm⁴ = (250×250³)/12 mm⁴ → cm⁴
    momentInertiaY: 32552, // cm⁴ = (250³×250)/12 mm⁴ → cm⁴ (symmetric square)
    shearModulus: 13682, // MPa ≈ C30 Gcm = E/(2(1+0.2))
    torsionalConstant: 54912, // cm⁴ ≈ 0.1406×250⁴ mm⁴ → cm⁴ (square section)
    unitWeight: 25, // kN/m³ ≈ reinforced concrete (EN 1991-1-1 Table A.1)
  },

  getElementsProps: ({ params }) => ({
    elasticity: params.elasticity * 1e3, // MPa → kN/m²
    area: params.area / 1e4, // cm² → m²
    momentInertiaZ: params.momentInertiaZ / 1e8, // cm⁴ → m⁴
    momentInertiaY: params.momentInertiaY / 1e8, // cm⁴ → m⁴
    shearModulus: params.shearModulus * 1e3, // MPa → kN/m²
    torsionalConstant: params.torsionalConstant / 1e8, // cm⁴ → m⁴
    unitWeight: params.unitWeight, // kN/m³
  }),
};
