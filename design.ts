// Pure, deterministic member design pipeline: AnalysisResult + AppConfig -> per-line design results.
// Also runnable directly in Node 22.18+ (it strips the types itself): `node design.ts <path/to/model.ts> [--export <name>]`
import { getDesigns, templates } from "./components/index.ts";
import { analyze, buildComponents, initSolver, loadModel, pickConfig } from "./analyze.ts";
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

// ---------- CLI runner when invoked directly: `node design.ts <model.ts> [--export <name>]` ----------

function statusWord(u: number): string {
  if (u > 1) return "FAIL";
  if (u > 0.9) return "NEAR LIMIT";
  return "PASS";
}

function printDesignSummary(
  runs: { load: string | null; result: AnalysisResult; designs: Map<number, Record<string, any>> }[],
) {
  for (const { load, result, designs } of runs) {
    const label = load ?? "All loads";
    if (!result.status.success) {
      console.log(`\n## ${label}: FAILED - ${result.status.error}`);
      continue;
    }
    console.log(`\n## ${label} (${result.analysis})`);
    if (designs.size === 0) {
      console.log("  No design checks (members use placeholder templates without code checks).");
      continue;
    }
    for (const [lineId, d] of [...designs.entries()].sort((a, b) => a[0] - b[0])) {
      const u = typeof d.utilization === "number" ? d.utilization : null;
      const spec = [d.profile, d.steelGrade].filter(Boolean).join(" ");
      const ratio = u === null ? "–" : `${(u * 100).toFixed(1)}% (${u.toFixed(3)})`;
      const state = u === null ? "NO CHECK" : statusWord(u);
      const check = d.governingCheck ? ` · ${d.governingCheck}` : "";
      const cls = d.sectionClass ? ` · Class ${d.sectionClass}` : "";
      console.log(`  Line ${lineId}${spec ? ` [${spec}]` : ""}: ${ratio} [${state}]${check}${cls}`);
    }
  }
}

if (typeof process !== "undefined" && process.argv?.[1]) {
  const nodePathMod = "node:path";
  const nodeUrlMod = "node:url";
  (async () => {
    const [{ resolve }, { pathToFileURL }] = await Promise.all([
      import(/* @vite-ignore */ nodePathMod),
      import(/* @vite-ignore */ nodeUrlMod),
    ]);
    if (import.meta.url !== pathToFileURL(resolve(process.argv[1])).href) return;

    const args = process.argv.slice(2);
    const option = (flag: string) => {
      const i = args.indexOf(flag);
      return i === -1 ? undefined : args.splice(i, 2)[1];
    };
    const exportName = option("--export");
    const modelPath = args[0] && resolve(args[0]);
    if (!modelPath) {
      console.error("Usage: node design.ts <model.ts> [--export <name>]");
      process.exit(2);
    }

    const modelMod = await loadModel(pathToFileURL(modelPath).href);
    const config = pickConfig(modelMod, exportName, modelPath);
    await initSolver();

    const loadNames = [
      ...(config.loadCases ?? []),
      ...(config.loadCombinations ?? []).map((c) => c.name),
    ];
    const runs = (loadNames.length ? loadNames : [null]).map((name) => {
      const result = analyze(config, name);
      const designs = design(result, config);
      return { load: name, result, designs };
    });
    printDesignSummary(runs);
    process.exit(runs.every((r) => r.result.status.success) ? 0 : 1);
  })();
}
