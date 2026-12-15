// Runs analysis and design off the main thread, so the app stays responsive while a model solves.
import { analyze, initSolver } from "../../analyze";
import { design } from "../../design";

const ready = initSolver();

self.onmessage = async ({ data }: MessageEvent<{ model: any; load: string | null | undefined }>) => {
  try {
    await ready;
    const res = analyze(data.model, data.load);
    const designs = res.status.success ? design(res, data.model) : new Map();
    self.postMessage({ result: { ...res, designs } });
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : String(e) });
  }
};
