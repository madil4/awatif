// Minimal runtime validator for Model objects — shared by analyze.ts (CLI) and the browser app.
import { ComponentsType, type Model } from "./data-model.ts";
import { templates } from "./components/templates.ts";

const FIELD_TYPE: Record<string, ComponentsType> = {
  gridLines: ComponentsType.GRID_LINES,
  loads: ComponentsType.LOADS,
  supports: ComponentsType.SUPPORTS,
  releases: ComponentsType.RELEASES,
  localAxes: ComponentsType.LOCAL_AXES,
  imperfections: ComponentsType.IMPERFECTIONS,
  mesh: ComponentsType.MESH,
  design: ComponentsType.DESIGN,
};

const COMPONENT_FIELDS = Object.keys(FIELD_TYPE);

const ALLOWED_KEYS = new Set<string>([
  "points",
  "lines",
  "polygons",
  "loadCases",
  "loadCombinations",
  "extraComponents",
  "analysis",
  ...COMPONENT_FIELDS,
]);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function readIded(input: unknown, field: string): [number, unknown][] {
  if (input === undefined) return [];
  if (input instanceof Map) return [...input.entries()];
  if (!Array.isArray(input)) throw new Error(`"${field}" must be an array or Map.`);
  const isPairs = input.length > 0 && input.every((e) => Array.isArray(e) && e.length === 2 && Array.isArray(e[1]));
  return isPairs ? (input as [number, unknown][]) : input.map((v, i) => [i + 1, v]);
}

export function validateModel(model: unknown): asserts model is Model {
  if (!isObj(model)) throw new Error("Model must be a plain object.");

  for (const key of Object.keys(model)) {
    if (!ALLOWED_KEYS.has(key)) throw new Error(`Unknown model field "${key}".`);
  }

  const pointIds = new Set<number>();
  for (const [id, pt] of readIded(model.points, "points")) {
    if (!Number.isInteger(id) || id < 1) throw new Error(`points: invalid id ${String(id)} (expected positive integer).`);
    if (!Array.isArray(pt) || pt.length !== 3 || !pt.every(isNum)) {
      throw new Error(`points[${id}]: expected [x, y, z] of 3 finite numbers.`);
    }
    pointIds.add(id);
  }

  const lineIds = new Set<number>();
  for (const [id, line] of readIded(model.lines, "lines")) {
    if (!Number.isInteger(id) || id < 1) throw new Error(`lines: invalid id ${String(id)} (expected positive integer).`);
    if (!Array.isArray(line) || line.length !== 2 || !line.every((n) => Number.isInteger(n))) {
      throw new Error(`lines[${id}]: expected [p1, p2] of 2 point ids.`);
    }
    const [a, b] = line;
    if (a === b) throw new Error(`lines[${id}]: start and end point cannot be the same (${a}).`);
    if (!pointIds.has(a) || !pointIds.has(b)) {
      throw new Error(`lines[${id}]: references missing point id (${!pointIds.has(a) ? a : b}).`);
    }
    lineIds.add(id);
  }

  const caseNames = new Set<string>();
  if (model.loadCases !== undefined) {
    if (!Array.isArray(model.loadCases)) throw new Error('"loadCases" must be an array of strings.');
    for (const name of model.loadCases) {
      if (typeof name !== "string" || !name.trim()) throw new Error("Each load case name must be a non-empty string.");
      caseNames.add(name);
    }
  }

  if (model.loadCombinations !== undefined) {
    if (!Array.isArray(model.loadCombinations)) throw new Error('"loadCombinations" must be an array.');
    for (const c of model.loadCombinations) {
      if (!isObj(c) || typeof c.name !== "string" || !c.name.trim()) {
        throw new Error('Each load combination needs a non-empty string "name".');
      }
      if (!isObj(c.factors)) throw new Error(`loadCombinations "${c.name}": "factors" must be an object.`);
      for (const [lc, factor] of Object.entries(c.factors)) {
        if (!caseNames.has(lc)) throw new Error(`loadCombinations "${c.name}": unknown load case "${lc}".`);
        if (!isNum(factor)) throw new Error(`loadCombinations "${c.name}": factor for "${lc}" must be a finite number.`);
      }
    }
  }

  for (const field of COMPONENT_FIELDS) {
    const entries = model[field];
    if (entries === undefined) continue;
    if (!Array.isArray(entries)) throw new Error(`"${field}" must be an array.`);
    const known = templates.get(FIELD_TYPE[field]);
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (!isObj(e)) throw new Error(`${field}[${i}]: must be an object.`);
      if (typeof e.name !== "string" || !e.name.trim()) throw new Error(`${field}[${i}]: needs a non-empty string "name".`);
      if (typeof e.templateId !== "string" || !e.templateId.trim()) {
        throw new Error(`${field}[${i}] ("${e.name}"): needs a string "templateId".`);
      }
      if (known && !known.has(e.templateId)) {
        throw new Error(`${field}[${i}] ("${e.name}"): unknown templateId "${e.templateId}".`);
      }
      if (!Array.isArray(e.geometry) || !e.geometry.every((g) => Number.isInteger(g))) {
        throw new Error(`${field}[${i}] ("${e.name}"): "geometry" must be an array of integer ids.`);
      }
      if (e.params !== undefined && !isObj(e.params)) {
        throw new Error(`${field}[${i}] ("${e.name}"): "params" must be an object.`);
      }
      if (e.loadCase !== undefined) {
        if (typeof e.loadCase !== "string" || !caseNames.has(e.loadCase)) {
          throw new Error(`${field}[${i}] ("${e.name}"): unknown loadCase "${String(e.loadCase)}".`);
        }
      }
      if (known && e.geometry.length) {
        const kind = known.get(e.templateId)?.geometryKind;
        const valid = kind === "point" ? pointIds : kind === "line" ? lineIds : null;
        if (valid) {
          const missing = e.geometry.find((g: number) => !valid.has(g));
          if (missing !== undefined) {
            throw new Error(`${field}[${i}] ("${e.name}"): references missing ${kind} id ${missing}.`);
          }
        }
      }
    }
  }
}
