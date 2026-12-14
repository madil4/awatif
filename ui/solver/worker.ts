// Runs analysis and design off the main thread, so the app stays responsive while a model solves.
// It imports the model module itself, so its config (and anything the module sets up) matches the app's.
import { analyze, initSolver } from "../../analyze";
import { design } from "../../design";
import { modelModule, exportName } from "virtual:awatif-app-config";
import { pickConfig } from "../model";

const config = pickConfig(modelModule, exportName);
const extra = config.extraComponents ? { extraComponents: config.extraComponents } : {};
const ready = initSolver();

self.onmessage = async ({ data }: MessageEvent<{ model: any; load: string | null | undefined }>) => {
  try {
    await ready;
    const full = { ...config, ...data.model, ...extra };
    const res = analyze(full, data.load);
    const designs = res.status.success ? design(res, full) : new Map();
    self.postMessage({ result: { ...res, designs } });
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : String(e) });
  }
};
