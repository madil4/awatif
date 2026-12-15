// The solver of the standalone page (`serve.ts --static`): analysis and design run on
// the main thread with the WASM inlined, so the page needs no worker, no fetch and no
// server, and opens from a file or inside an artifact's sandboxed frame.
// serve.ts swaps it in for createSolver.ts; it has the same interface.
import type { AnalysisResult } from "../../data-model";
import { analyze, initSolver } from "../../analyze";
import { design } from "../../design";
import { modelModule, exportName } from "virtual:awatif-app-config";
import wasmBase64 from "virtual:awatif-solver-wasm";
import { pickConfig } from "../model";

export type Solver = ReturnType<typeof createSolver>;

export function createSolver() {
  const config = pickConfig(modelModule, exportName);
  const extra = config.extraComponents ? { extraComponents: config.extraComponents } : {};
  const bytes = Uint8Array.from(atob(wasmBase64), (c) => c.charCodeAt(0));

  // Emscripten waits for `receive` forever if compiling fails, so fail the race instead
  let fail: (e: unknown) => void = () => {};
  const failed = new Promise<never>((_, reject) => (fail = reject));
  const ready = Promise.race([
    initSolver({
      instantiateWasm(imports: WebAssembly.Imports, receive: (instance: WebAssembly.Instance) => void) {
        WebAssembly.instantiate(bytes, imports).then(({ instance }) => receive(instance), fail);
        return {};
      },
    }),
    failed,
  ]);

  return {
    async solve(model: any, load: string | null | undefined): Promise<AnalysisResult | null> {
      await ready;
      const full = { ...config, ...model, ...extra };
      const res = analyze(full, load);
      const designs = res.status.success ? design(res, full) : new Map();
      return { ...res, designs };
    },
  };
}
