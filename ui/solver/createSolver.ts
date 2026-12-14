// Client for the solver worker: one solve at a time, and only the newest waiting request runs next.
import type { AnalysisResult } from "../../data-model";

type Job = {
  model: any;
  load: string | null | undefined;
  resolve: (result: AnalysisResult | null) => void;
  reject: (error: Error) => void;
};

export type Solver = ReturnType<typeof createSolver>;

export function createSolver() {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  let running: Job | null = null;
  let waiting: Job | null = null;
  let broken: Error | null = null;

  function start(job: Job) {
    if (broken) return job.reject(broken);
    running = job;
    try {
      worker.postMessage({ model: job.model, load: job.load });
    } catch (e) {
      running = null;
      job.reject(e instanceof Error ? e : new Error(String(e)));
      next();
    }
  }

  function next() {
    const job = waiting;
    waiting = null;
    if (job) start(job);
  }

  worker.onmessage = ({ data }) => {
    const job = running;
    running = null;
    if (data.error) job?.reject(new Error(data.error));
    else job?.resolve(data.result);
    next();
  };

  // The worker could not start (or crashed): fail this request and every later one
  worker.onerror = (e) => {
    e.preventDefault();
    broken = new Error(e.message || "The solver could not start. The terminal running serve.ts has the details.");
    running?.reject(broken);
    running = null;
    next();
  };

  return {
    // Resolves with the result, or with null when a newer request replaced this one before it ran
    solve(model: any, load: string | null | undefined): Promise<AnalysisResult | null> {
      return new Promise((resolve, reject) => {
        const job = { model, load, resolve, reject };
        if (!running) return start(job);
        waiting?.resolve(null);
        waiting = job;
      });
    },
  };
}
