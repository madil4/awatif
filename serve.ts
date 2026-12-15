#!/usr/bin/env node
// Serves a model as the live Awatif app (lit-html + vanjs-core UI and three.js
// viewer in ui/, backed by analyze.ts and design.ts running in a browser Web Worker).
// Every edit re-runs the analysis. Saving model.ts reloads the app.
//
// Usage: node serve.ts [path/to/model.ts] [--export <name>] [--port <n>] [--open]
//        node serve.ts [path/to/model.ts] [--export <name>] --static <out.html>
//
// Omit the model path to start on examples/demo.ts and open or drop any model.ts
// live in the browser. Edits made in the app are saved to `model.live.json` next to
// the model when a model path is given; they do not overwrite model.ts.
//
// `--static` starts no server: it writes the app and the model as one self-contained
// HTML file, for when the user cannot open this machine's localhost (a cloud sandbox).
// It opens from a file or as an artifact; edits in it are not saved.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build, createServer } from "vite";

const repoRoot = dirname(fileURLToPath(import.meta.url));

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? false : (args.splice(i, 1), true);
};
const option = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args.splice(i, 2)[1];
};
const open = flag("--open");
const exportName = option("--export");
const port = Number(option("--port") ?? 5173);
const wantsStatic = args.includes("--static");
const staticOut = option("--static");
const explicitModel = Boolean(args[0]);
const modelPath = explicitModel ? resolve(args[0]) : join(repoRoot, "examples/demo.ts");
if ((explicitModel && !existsSync(modelPath)) || (wantsStatic && !staticOut)) {
  console.error(
    "Usage: node serve.ts [model.ts] [--export <name>] [--port <n>] [--open]\n" +
      "       node serve.ts [model.ts] [--export <name>] --static <out.html>",
  );
  process.exit(2);
}
const livePath = explicitModel ? join(dirname(modelPath), "model.live.json") : null;
const modelName =
  exportName ?? (basename(modelPath).replace(/\.[^.]+$/, "") === "model" ? basename(dirname(modelPath)) : basename(modelPath).replace(/\.[^.]+$/, ""));

const toUrl = (path) => path.replaceAll("\\", "/");
// Served from the repo root (Vite's root)
const APP_ENTRY = "/ui/main.ts";
const CONFIG = "virtual:awatif-app-config";

const page = ({ title, icon, head = "", app }) => `<!doctype html>
<html lang="en">
  <head>
    <script>document.documentElement.dataset.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";</script>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <link rel="icon" href="${icon}" type="image/svg+xml" />
    <style>
      html, body, #root { height: 100%; margin: 0; }
      body { background: var(--surface-canvas); color: var(--ink); font-family: var(--font-sans); }
    </style>${head}
  </head>
  <body>
    <div id="root"></div>
    ${app}
  </body>
</html>`;

const html = page({
  title: "Awatif",
  icon: "/ui/styles/logo.svg",
  app: `<script type="module">
      import(${JSON.stringify(APP_ENTRY)}).catch((e) => {
        const p = document.createElement("p");
        p.className = "ui";
        p.style.cssText = "margin: 0; padding: var(--space-4, 16px);";
        p.textContent = "The app failed to load: " + e.message + ". The terminal running serve.ts has the details.";
        document.getElementById("root").replaceChildren(p);
      });
    </script>`,
});

// What the app needs to know about the model it serves. `live`: a server saves its edits.
const buildConfigModule = () => `
export * as modelModule from ${JSON.stringify(toUrl(modelPath))};
export const modelSource = ${JSON.stringify(readFileSync(modelPath, "utf8"))};
export const exportName = ${JSON.stringify(exportName ?? null)};
export const modelName = ${JSON.stringify(modelName)};
export const live = ${Boolean(!staticOut && livePath)};
`;

// Reject legacy bundled UI packages (`@awatif/ui`, `awatif/templates`).
// Type-only imports (`import type`) are erased before resolution, so they pass.
const isLegacyUi = (source) =>
  source === "@awatif/ui" ||
  source.startsWith("@awatif/ui/") ||
  source === "awatif/templates" ||
  /(^|\/)awatif\/templates\/(createApp|index)(\.ts)?$/.test(source);
const uiGuard = {
  name: "legacy-ui-guard",
  resolveId(source, importer) {
    if (isLegacyUi(source))
      throw new Error(
        `${importer ?? "The app"} imports legacy UI (${source}). The live app uses ui/; import analysis helpers (analyze.ts, design.ts, components/) or types with \`import type\`.`,
      );
  },
};

const awatifApp = {
  name: "awatif-app",
  enforce: "pre",
  async resolveId(source, importer, options) {
    if (source === CONFIG) return "\0" + CONFIG;
    uiGuard.resolveId(source, importer);
    // The model lives in the user's project, which has no node_modules of its own:
    // resolve its bare imports from this repo
    const bare = !/^([./\\]|\0|[a-zA-Z]:|\/)/.test(source) && !source.startsWith("virtual:");
    if (
      bare &&
      importer &&
      !importer.startsWith("\0") &&
      !toUrl(importer).startsWith(toUrl(repoRoot))
    )
      return this.resolve(source, join(repoRoot, "package.json"), { ...options, skipSelf: true });
  },
  load(id) {
    if (id === "\0" + CONFIG) return buildConfigModule();
  },
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const url = req.url?.split("?")[0];
      if (req.method === "POST" && url === "/__awatif/live" && livePath) {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        writeFileSync(livePath, JSON.stringify(JSON.parse(Buffer.concat(chunks).toString()), null, 2));
        res.statusCode = 204;
        return res.end();
      }
      if (url === "/" || url === "/index.html") {
        res.setHeader("Content-Type", "text/html");
        return res.end(await server.transformIndexHtml(req.url, html));
      }
      next();
    });
    // Reload when the model changes, even though it sits outside the repo root
    server.watcher.add(modelPath);
  },
};

if (staticOut) {
  await writeStatic(resolve(staticOut));
  process.exit(0);
}

const server = await createServer({
  root: repoRoot,
  // No config file, and the dependency cache wherever it can be written: the
  // repo folder and the temp folder can be read-only under a sandbox
  configFile: false,
  cacheDir: writableCacheDir(),
  logLevel: "error",
  plugins: [awatifApp],
  // Scan only the app entry
  optimizeDeps: {
    entries: [APP_ENTRY.slice(1)],
    rolldownOptions: { plugins: [uiGuard] },
  },
  server: { port, strictPort: false, open, fs: { allow: [repoRoot, dirname(modelPath)] } },
});
await server.listen();
const [url] = server.resolvedUrls.local;
console.log(
  `Awatif app for ${modelPath}\n  ${url}\n` +
    (livePath ? `Edits in the app are saved to ${livePath}\n` : "Drop any model.ts or edit Text to run it live.\n") +
    "Press Ctrl+C to stop.",
);

function writableCacheDir() {
  const candidates = [
    join(repoRoot, "node_modules", ".vite"),
    join(tmpdir(), "awatif-vite", createHash("sha1").update(repoRoot).digest("hex").slice(0, 12)),
    join(dirname(modelPath), ".awatif-cache"),
  ];
  for (const dir of candidates) {
    try {
      mkdirSync(dir, { recursive: true });
      const probe = join(dir, `.probe-${process.pid}`);
      writeFileSync(probe, "");
      rmSync(probe);
      return dir;
    } catch {
      // Not writable here; try the next one
    }
  }
  return candidates[0];
}

// The standalone page: one Vite build of ui/main.ts, inlined into page() with its CSS,
// fonts and the solver WASM, and the solver on the page instead of in a worker
async function writeStatic(outPath) {
  const WASM = "virtual:awatif-solver-wasm";
  const WASM_URL = 'new URL("lSolver.wasm",import.meta.url).href';
  const standalone = {
    name: "awatif-standalone",
    enforce: "pre",
    resolveId(source, importer) {
      if (source === WASM) return "\0" + WASM;
      // A worker is a second file to load: run the solver on the page instead
      if (source === "./solver/createSolver" && importer && toUrl(importer).endsWith("/ui/main.ts"))
        return join(repoRoot, "ui/solver/createInlineSolver.ts");
    },
    load(id) {
      if (id === "\0" + WASM) {
        const wasm = readFileSync(join(repoRoot, "components/analysis/l-solver/cpp/built/lSolver.wasm"));
        return `export default ${JSON.stringify(wasm.toString("base64"))};`;
      }
    },
    transform(code, id) {
      // createInlineSolver.ts hands Emscripten the bytes: keep Vite from bundling the file again
      if (!toUrl(id).endsWith("/cpp/built/lSolver.js")) return;
      if (!code.includes(WASM_URL))
        throw new Error(`lSolver.js no longer contains ${WASM_URL}; update writeStatic() in serve.ts`);
      return code.replace(WASM_URL, '""');
    },
  };

  const result = await build({
    root: repoRoot,
    configFile: false,
    cacheDir: writableCacheDir(),
    logLevel: "error",
    plugins: [awatifApp, standalone],
    build: {
      write: false,
      target: "es2022",
      cssCodeSplit: false,
      modulePreload: false,
      reportCompressedSize: false,
      // Fonts become data URLs; a .wasm asset would mean the transform above missed
      assetsInlineLimit: (file) => !file.endsWith(".wasm"),
      rolldownOptions: {
        input: join(repoRoot, APP_ENTRY.slice(1)),
        output: { codeSplitting: false },
      },
    },
  });

  const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output);
  const js = outputs.filter((o) => o.type === "chunk");
  const css = outputs.filter((o) => o.type === "asset" && o.fileName.endsWith(".css"));
  if (js.length !== 1 || js.length + css.length !== outputs.length)
    throw new Error(`The page must be one file, but the build made ${outputs.map((o) => o.fileName).join(", ")}`);

  // Neither may end the element it sits in
  const code = js[0].code.replace(/<\/script/gi, "<\\/script");
  const styles = css.map((a) => String(a.source).replace(/<\/style/gi, "<\\/style")).join("\n");
  const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const logo = readFileSync(join(repoRoot, "ui/styles/logo.svg")).toString("base64");

  const doc = page({
    title: escape(`${modelName} · Awatif`),
    icon: `data:image/svg+xml;base64,${logo}`,
    head: `\n    <style>${styles}</style>`,
    app: `<script>
      // Say why if the app fails before it opens, instead of leaving "Running the analysis…"
      (() => {
        const fail = (message) => {
          const root = document.getElementById("root");
          if (root.querySelector("#viewport")) return;
          const p = document.createElement("p");
          p.className = "ui";
          p.style.cssText = "margin: 0; padding: var(--space-4, 16px);";
          p.textContent = "The app failed to load: " + message;
          root.replaceChildren(p);
        };
        addEventListener("error", (e) => fail(e.message));
        addEventListener("unhandledrejection", (e) => fail(e.reason?.message ?? String(e.reason)));
      })();
    </script>
    <script type="module">${code}</script>`,
  });

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, doc);
  const mb = (Buffer.byteLength(doc) / 1e6).toFixed(1);
  console.log(
    `Standalone Awatif app for ${modelPath}\n  ${outPath} (${mb} MB)\n` +
      "Open it in a browser or publish it as an artifact. Edits in it are not saved.",
  );
}
