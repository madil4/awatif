// Pure, deterministic linear static 3D frame solver: AppConfig -> AnalysisResult.
// Also runnable directly in Node 22.18+ (it strips the types itself): `node analyze.ts <path/to/model.ts> [--export <name>]`
// Positions are in meters and forces are in kN.
import {
  ComponentsType,
  applyLocalAxesToForces,
  applyLocalAxesToProps,
  getElementsProps,
  getLoads,
  getLocalAxes,
  getMesh,
  getModelWeight,
  getPositionsAndForcesCpp,
  getReactions,
  getReleases,
  getSupports,
  initPositionsAndForcesCpp,
  templates,
  type ActiveLoadSelection,
  type ComponentEntry,
  type ModelWeight,
} from "./components/index.ts";
import type { AnalysisResult, AppConfig, Entry, Ided, Line, Model, Point } from "./data-model.ts";

// `moduleArg` goes to the Emscripten module, e.g. `instantiateWasm` to supply the WASM bytes
export async function initSolver(moduleArg?: object): Promise<void> {
  await initPositionsAndForcesCpp(moduleArg);
}

// A list of values gets 1-based ids; a list of [id, value] pairs keeps them
export function toIdedMap<T>(input: Ided<T> | undefined): Map<number, T> {
  if (!input) return new Map();
  if (input instanceof Map) return new Map(input);
  const isPairs = input.every((e) => Array.isArray(e) && e.length === 2 && Array.isArray(e[1]));
  return isPairs
    ? new Map(input as [number, T][])
    : new Map((input as T[]).map((value, i) => [i + 1, value]));
}

// Total weight of the structure: Σ γ·A·L of every line from its section, bare
// members (no self-weight factor), in kN and kg. It does not depend on the
// loads, so it needs no solver.
export function getWeight(config: AppConfig): ModelWeight {
  return getModelWeight({
    design: config.design ?? [],
    points: toIdedMap<Point>(config.points),
    lines: toIdedMap<Line>(config.lines),
    templates,
  });
}

export function assertSupported(config: AppConfig & { analysis?: string }): void {
  const polygons = config.polygons;
  const size = !polygons ? 0 : polygons instanceof Map ? polygons.size : polygons.length;
  if (size > 0) {
    throw new Error(
      "Awatif models frames only: polygons (shells, slabs, walls) are not supported. Model them with lines.",
    );
  }
  if (config.analysis && config.analysis !== "linear") {
    throw new Error('Awatif only runs linear static analysis; set `analysis: "linear"` or omit it.');
  }
}

function resolveLoadCase(name: string | undefined, ids: Map<string, string>): string | undefined {
  if (name === undefined) return undefined;
  const id = ids.get(name);
  if (!id) throw new Error(`Unknown load case "${name}". Declare it in \`loadCases\` first.`);
  return id;
}

function toEntries(entries: Entry[] | undefined, ids: Map<string, string>): ComponentEntry[] {
  return (entries ?? []).map((e) => ({
    ...e,
    ...(e.loadCase !== undefined ? { loadCase: resolveLoadCase(e.loadCase, ids) } : {}),
  }));
}

export function buildComponents(model: Model): {
  components: Map<ComponentsType, ComponentEntry[]>;
  loadCaseIds: Map<string, string>;
  combinationIds: Map<string, string>;
} {
  const loadCaseIds = new Map<string, string>(
    (model.loadCases ?? []).map((name, i) => [name, `case-${i}`]),
  );
  const combinationIds = new Map<string, string>();
  const components = new Map<ComponentsType, ComponentEntry[]>();

  const set = (type: ComponentsType, list: ComponentEntry[]) => {
    if (list.length) components.set(type, list);
  };

  set(
    ComponentsType.LOAD_CASES,
    [...loadCaseIds].map(([name, id]) => ({
      id,
      name,
      templateId: "load-case",
      geometry: [],
    })),
  );

  set(
    ComponentsType.LOAD_COMBINATIONS,
    (model.loadCombinations ?? []).map((combination, i) => {
      const id = `combo-${i}`;
      combinationIds.set(combination.name, id);
      return {
        id,
        name: combination.name,
        templateId: "load-combination",
        geometry: [],
        params: {
          entries: Object.entries(combination.factors).map(([name, factor]) => ({
            loadCaseId: resolveLoadCase(name, loadCaseIds),
            factor,
          })),
        },
      };
    }),
  );

  set(ComponentsType.GRID_LINES, toEntries(model.gridLines, loadCaseIds));
  set(ComponentsType.LOADS, toEntries(model.loads, loadCaseIds));
  set(ComponentsType.SUPPORTS, toEntries(model.supports, loadCaseIds));
  set(ComponentsType.RELEASES, toEntries(model.releases, loadCaseIds));
  set(ComponentsType.LOCAL_AXES, toEntries(model.localAxes, loadCaseIds));
  set(ComponentsType.IMPERFECTIONS, toEntries(model.imperfections, loadCaseIds));
  set(ComponentsType.MESH, toEntries(model.mesh, loadCaseIds));
  set(ComponentsType.DESIGN, toEntries(model.design, loadCaseIds));

  model.extraComponents?.forEach((list, type) => {
    components.set(type, [...(components.get(type) ?? []), ...list]);
  });

  return { components, loadCaseIds, combinationIds };
}

function resolveActiveSelection(
  config: AppConfig,
  activeLoad: string | null | undefined,
  loadCaseIds: Map<string, string>,
  combinationIds: Map<string, string>,
): { activeLoad: string | null; activeSelection: ActiveLoadSelection } {
  const name =
    activeLoad !== undefined
      ? activeLoad
      : (config.display?.activeLoadCase ?? config.loadCases?.[0] ?? null);

  if (name === null) return { activeLoad: null, activeSelection: null };

  const caseId = loadCaseIds.get(name);
  if (caseId) return { activeLoad: name, activeSelection: { kind: "case", id: caseId } };

  const comboId = combinationIds.get(name);
  if (comboId) return { activeLoad: name, activeSelection: { kind: "combination", id: comboId } };

  throw new Error(`Unknown load case or combination "${name}".`);
}

// Run one linear static analysis for `activeLoad` (load case/combination name,
// `null` for all loads, or `undefined` for the model's default load case).
// Requires `await initSolver()` to have been called once beforehand.
export function analyze(
  config: AppConfig = {},
  activeLoad?: string | null,
): AnalysisResult {
  assertSupported(config);

  const points = toIdedMap<Point>(config.points);
  const lines = toIdedMap<Line>(config.lines);
  const { components, loadCaseIds, combinationIds } = buildComponents(config);
  const { activeLoad: resolvedLoad, activeSelection } = resolveActiveSelection(
    config,
    activeLoad,
    loadCaseIds,
    combinationIds,
  );

  const assignedLineIds = new Set<number>();
  (components.get(ComponentsType.DESIGN) ?? []).forEach((c) => {
    const template = templates.get(ComponentsType.DESIGN)?.get(c.templateId);
    if (template?.geometryKind !== "line") return;
    c.geometry.forEach((id) => assignedLineIds.add(id));
  });
  const unassignedLines = [...lines.keys()].filter((id) => !assignedLineIds.has(id));
  const warningPayload = unassignedLines.length > 0 ? { unassignedLines } : {};

  try {
    const meshData = getMesh({
      geometry: { points, lines },
      components,
      templates,
    });

    const supports = getSupports({
      components,
      geometryMapping: meshData.geometryMapping,
      templates,
    });

    const releases = getReleases({
      components,
      geometryMapping: meshData.geometryMapping,
      templates,
    });

    const localAxes = getLocalAxes({
      components,
      geometryMapping: meshData.geometryMapping,
      templates,
    });

    const elementsProps = applyLocalAxesToProps(
      getElementsProps({
        components,
        geometryMapping: meshData.geometryMapping,
        templates,
        elements: meshData.elements,
      }),
      localAxes,
    );

    // After the section properties: self-weight reads each element's area and unit weight
    const loads = getLoads({
      components,
      geometryMapping: meshData.geometryMapping,
      templates,
      activeSelection,
      nodes: meshData.nodes,
      elements: meshData.elements,
      elementsProps,
    });
    const appliedLoad: [number, number, number] = [0, 0, 0];
    loads.forEach((l) => {
      appliedLoad[0] += l[0];
      appliedLoad[1] += l[1];
      appliedLoad[2] += l[2];
    });

    const solved = getPositionsAndForcesCpp(
      meshData.nodes,
      meshData.elements,
      loads,
      supports,
      elementsProps,
      releases,
    );

    const displacements = meshData.nodes.flat().map((coord, i) => solved.positions[i] - coord);

    // getReactions transforms with the coordinate-derived (fixed) local frame,
    // so it must see the solver's raw forces, not the section-frame ones
    const reactions = getReactions(
      meshData.nodes,
      meshData.elements,
      solved.internalForces,
      loads,
      supports,
    );

    const internalForces = applyLocalAxesToForces(solved.internalForces, localAxes);

    return {
      status: { success: true, ...warningPayload },
      analysis: "linear",
      activeLoad: resolvedLoad,
      nodes: meshData.nodes,
      elements: meshData.elements,
      geometryMapping: meshData.geometryMapping,
      displacements,
      reactions,
      internalForces,
      appliedLoad,
      designs: new Map(),
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return {
      status: { success: false, error: message, ...warningPayload },
      analysis: "linear",
      activeLoad: resolvedLoad,
      nodes: [],
      elements: [],
      geometryMapping: {
        pointToNodes: new Map(),
        lineToElements: new Map(),
      },
      displacements: [],
      reactions: [],
      internalForces: new Map(),
      designs: new Map(),
    };
  }
}

// ---------- CLI runner when invoked directly: `node analyze.ts <model.ts> [--export <name>]` ----------

// Imports a model file for the CLIs. Node runs it by stripping its types, not by
// compiling it, so a few TypeScript habits fail with errors that do not say how to
// fix them: print the error and the fix, without Node's internal stack.
export async function loadModel(url: string): Promise<Record<string, any>> {
  try {
    return await import(/* @vite-ignore */ url);
  } catch (e: any) {
    const fix = modelFix(e);
    if (!fix) throw e;
    console.error(`${String(e.stack ?? e).split("\n    at ")[0]}\n\nFix: ${fix}`);
    process.exit(2);
  }
}

function modelFix(e: any): string | null {
  const message = String(e?.message ?? "");
  if (e?.name === "SyntaxError" && message.includes("does not provide an export named"))
    return "import types with `import type { … }`. Node strips types; it does not resolve them.";
  if (e?.code === "ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX")
    return "use only TypeScript that Node can strip: no `enum` (use a plain object), `namespace` or constructor parameter properties.";
  if (e?.code === "ERR_MODULE_NOT_FOUND" && /\/[^/.]+$/.test(e.url ?? ""))
    return "write relative imports with their extension, e.g. `./helper.ts`.";
  return null;
}

export function pickConfig(mod: Record<string, any>, name: string | undefined, modelPath: string): AppConfig {
  if (name) {
    if (!(name in mod)) throw new Error(`"${name}" is not exported by ${modelPath}`);
    return mod[name];
  }
  if (mod.default) return mod.default;
  const configs = Object.values(mod).filter(
    (v) => v && typeof v === "object" && ("points" in v || "lines" in v || "loadCases" in v),
  );
  if (configs.length !== 1) {
    throw new Error(
      `Expected one exported AppConfig in ${modelPath}, found ${configs.length}; pass --export <name>`,
    );
  }
  return configs[0];
}

function summarizeRun(results: AnalysisResult, config: AppConfig) {
  const { pointToNodes, lineToElements } = results.geometryMapping;
  const supported = new Set((config.supports ?? []).flatMap((s) => s.geometry));

  const reactions: any[] = [];
  pointToNodes.forEach((nodes, pointId) => {
    if (!supported.has(pointId)) return;
    const r = results.reactions[nodes[0]];
    if (!r) return;
    const [Fx, Fy, Fz, Mx, My, Mz] = r;
    reactions.push({ point: pointId, Fx, Fy, Fz, Mx, My, Mz });
  });

  const lines: any[] = [];
  lineToElements.forEach((elements, lineId) => {
    const forces = elements.map((e) => results.internalForces.get(e)).filter(Boolean);
    if (!forces.length) return;
    const envelope: Record<string, { min: number; max: number }> = {};
    for (const key of ["N", "Vy", "Vz", "Mx", "My", "Mz"] as const) {
      const values = forces.flatMap((f) => f![key]);
      envelope[key] = { min: Math.min(...values), max: Math.max(...values) };
    }
    lines.push({ line: lineId, ...envelope });
  });

  const maxDisplacement: { position: number[] | null; u: number } = { position: null, u: 0 };
  results.nodes.forEach((position, node) => {
    const [ux, uy, uz] = results.displacements.slice(node * 3, node * 3 + 3);
    const u = Math.hypot(ux, uy, uz);
    if (u > maxDisplacement.u) Object.assign(maxDisplacement, { position, u });
  });

  return {
    load: results.activeLoad,
    analysis: results.analysis,
    status: results.status,
    maxDisplacement,
    appliedLoad: results.appliedLoad ?? [0, 0, 0],
    reactions,
    lines,
  };
}

function printWeight(w: ModelWeight) {
  const ids = (list: number[]) => `${list.length === 1 ? "line" : "lines"} ${list.join(", ")}`;
  if (w.unknown.length) {
    console.log(`Total weight: unknown, ${ids(w.unknown)} with an unknown section`);
  } else {
    console.log(
      `Total weight: ${Math.round(w.kg)} kg (${w.kN.toFixed(2)} kN), ${w.lines} lines, ${w.length.toFixed(2)} m` +
        " (bare members: γ·A·L without the self-weight factor; kg = kN × 100)",
    );
  }
  if (w.placeholders.length) console.log(`  Placeholder weight (generic-member): ${ids(w.placeholders)}`);
}

function printSummary(runs: ReturnType<typeof summarizeRun>[]) {
  const f = (n: number) => (Math.abs(n) < 1e-9 ? 0 : n).toFixed(3);
  for (const run of runs) {
    const label = run.load ?? "All loads";
    if (!run.status.success) {
      console.log(`\n## ${label}: FAILED - ${run.status.error}`);
      continue;
    }
    console.log(`\n## ${label} (${run.analysis})`);
    if (run.status.unassignedLines?.length) {
      console.log(`Warning: lines without a design entry: ${run.status.unassignedLines.join(", ")}`);
    }
    const m = run.maxDisplacement;
    console.log(
      m.position === null
        ? "Max displacement: 0 mm"
        : `Max displacement: ${(m.u * 1000).toFixed(2)} mm at (${m.position.map((c) => c.toFixed(2)).join(", ")}) m`,
    );
    console.log("Reactions [kN, kNm]:");
    const sum = [0, 0, 0];
    for (const r of run.reactions) {
      console.log(
        `  Point ${r.point}: Fx ${f(r.Fx)}  Fy ${f(r.Fy)}  Fz ${f(r.Fz)}  Mx ${f(r.Mx)}  My ${f(r.My)}  Mz ${f(r.Mz)}`,
      );
      sum[0] += r.Fx;
      sum[1] += r.Fy;
      sum[2] += r.Fz;
    }
    console.log(`  Sum: Fx ${f(sum[0])}  Fy ${f(sum[1])}  Fz ${f(sum[2])}`);
    const a = run.appliedLoad;
    console.log(`  Applied: Fx ${f(a[0])}  Fy ${f(a[1])}  Fz ${f(a[2])} (the sum should be its opposite)`);
    console.log("Line force envelopes [kN, kNm] (min / max):");
    for (const l of run.lines) {
      const cell = (k: string) => `${k} ${f(l[k].min)}/${f(l[k].max)}`;
      console.log(`  Line ${l.line}: ${["N", "Vz", "My", "Vy", "Mz", "Mx"].map(cell).join("  ")}`);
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
      console.error("Usage: node analyze.ts <model.ts> [--export <name>]");
      process.exit(2);
    }

    const modelMod = await loadModel(pathToFileURL(modelPath).href);
    const config = pickConfig(modelMod, exportName, modelPath);
    await initSolver();

    const loadNames = [
      ...(config.loadCases ?? []),
      ...(config.loadCombinations ?? []).map((c) => c.name),
    ];
    const runs = (loadNames.length ? loadNames : [null]).map((name) =>
      summarizeRun(analyze(config, name), config),
    );
    printWeight(getWeight(config));
    printSummary(runs);
    process.exit(runs.every((r) => r.status.success) ? 0 : 1);
  })();
}
