import type { ImperfectionsTemplate } from "./data-model.ts";

export type ImperfectionsParams = {
  // Global Inclination — EC2 §5.2(5)
  globalInclination: boolean;
  theta0: number; // Basic value θ₀ [rad] (default 1/200 = 0.005)
  // Local Initial Bow — EC2 §5.2(7), Table 5.1
  localBow: boolean;
  bowRatioDenominator: number; // d where e₀ = L/d (default 400)

  direction: string; // "y-positive" | "y-negative" | "z-positive" | "z-negative"
};

export const imperfections: ImperfectionsTemplate<ImperfectionsParams> = {
  name: "Imperfections",
  geometryKind: "line",
  defaultParams: {
    globalInclination: true,
    theta0: 0.005,
    localBow: false,
    bowRatioDenominator: 400,
    direction: "z-negative",
  },
};
