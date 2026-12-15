// Client-side loader for model.ts / .js / .json files: strips TypeScript with sucrase
// and evaluates the module in the browser, with no server required (works in both
// `serve.ts` and `serve.ts --static` single-file HTML).
import { transform } from "sucrase";
import type { Model } from "../data-model.ts";
import { validateModel } from "../validateModel.ts";
import { pickConfig } from "./model.ts";

const ALLOWED_EXT = /\.(?:[cm]?[tj]s|json)$/i;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

function baseName(fileName: string): string {
  const leaf = fileName.replace(/^.*[/\\]/, "");
  return leaf.replace(/\.[^.]+$/, "") || "model";
}

function isConfigObject(v: unknown): v is Model {
  return !!v && typeof v === "object" && !Array.isArray(v) && ("points" in v || "lines" in v || "loadCases" in v);
}

async function evalModule(source: string, fileName: string): Promise<Record<string, unknown>> {
  const { code: esm } = transform(source, { transforms: ["typescript"] });

  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function" && typeof Blob !== "undefined") {
    const url = URL.createObjectURL(new Blob([esm], { type: "text/javascript" }));
    try {
      return await import(/* @vite-ignore */ url);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const isLoadFailure =
        /module specifier|Relative references|Failed to fetch dynamically imported module|Content Security Policy|Only URLs with a scheme|ERR_UNSUPPORTED_ESM_URL_SCHEME/i.test(
          msg,
        );
      if (!isLoadFailure) throw e;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Fallback for sandboxes that block blob: module scripts (e.g. strict preview iframes)
  // and for Node tests where blob: ESM imports are unsupported.
  const { code: cjs } = transform(source, { transforms: ["typescript", "imports"] });
  const exports: Record<string, unknown> = {};
  const req = (spec: string) => {
    throw new Error(
      `Runtime import "${spec}" cannot be loaded standalone. Use \`import type\` for types and keep ${fileName} self-contained.`,
    );
  };
  try {
    // TODO(security): Deliberate client-side evaluation of user-provided model.ts, sandboxed to this browser tab.
    // Environments whose CSP blocks both blob: and unsafe-eval can still load .json models (e.g. model.live.json).
    new Function("exports", "require", cjs)(exports, req);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/unsafe-eval|Content Security Policy|EvalError/i.test(msg)) {
      throw new Error(
        "This sandbox blocks running TypeScript files directly. Open the HTML file in a browser tab, or load a .json model instead.",
      );
    }
    throw e;
  }
  return exports;
}

export async function parseModelSource(
  source: string,
  fileName = "model.ts",
): Promise<{ config: Model; name: string; source: string }> {
  const trimmed = source.trim();
  const stem = baseName(fileName);

  if (/\.json$/i.test(fileName) || trimmed.startsWith("{")) {
    const parsed: unknown = JSON.parse(trimmed);
    if (!isConfigObject(parsed)) {
      throw new Error(`${fileName} is not an Awatif model (expected points, lines, or loadCases).`);
    }
    validateModel(parsed);
    return { config: parsed, name: stem, source };
  }

  const mod = await evalModule(source, fileName);
  const config = pickConfig(mod, null) as Model;
  validateModel(config);

  let name = stem;
  if (stem.toLowerCase() === "model") {
    const named = Object.entries(mod).find(([k, v]) => k !== "default" && k !== "model" && v === config);
    if (named) name = named[0];
  }
  return { config, name, source };
}

export async function loadModelFile(file: File): Promise<{ config: Model; name: string; source: string }> {
  const fileName = file.name || "model.ts";
  if (!ALLOWED_EXT.test(fileName)) {
    throw new Error(`Unsupported file "${fileName}". Drop a .ts, .js, or .json model file.`);
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`"${fileName}" is too large (${(file.size / 1e6).toFixed(1)} MB; limit is 5 MB).`);
  }
  const source = await file.text();
  return parseModelSource(source, fileName);
}
