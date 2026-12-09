// Pure, deterministic member design pipeline: AnalysisResult + AppConfig -> per-line design results.
// Built-in code checks (e.g. Eurocode 3) plug in here via design templates implementing `getDesign`.
import { getDesigns, templates } from "./components/index.ts";
import { buildComponents } from "./analyze.ts";
import type { AnalysisResult, AppConfig } from "./data-model.ts";

export function design(
  result: AnalysisResult,
  config: AppConfig = {},
): Map<number, Record<string, any>> {
  if (!result.status.success) return new Map();
  const { components } = buildComponents(config);
  return getDesigns({
    mesh: {
      nodes: result.nodes,
      elements: result.elements,
      geometryMapping: result.geometryMapping,
      internalForces: result.internalForces,
    },
    components,
    templates,
    activeAnalysis: result.analysis,
  });
}
