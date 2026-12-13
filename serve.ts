#!/usr/bin/env node
// Serves a model as the live Awatif app (lit-html + vanjs-core UI and three.js
// viewer in ui/, backed by analyze.ts and design.ts running in the browser).
// Every edit re-runs the analysis. Saving model.ts reloads the app.
//
// Usage: node serve.ts <path/to/model.ts> [--export <name>] [--port <n>] [--open]
//
// Edits made in the app are saved to `model.live.json` next to the model, in
// the AppConfig shape of model.ts, so they can be folded back into it. They do
// not overwrite model.ts.
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const TOOLS_INDEX_URL = "https://awatif.co/tools/index.json";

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
const modelPath = args[0] && resolve(args[0]);
if (!modelPath || !existsSync(modelPath)) {
  console.error("Usage: node serve.ts <model.ts> [--export <name>] [--port <n>] [--open]");
  process.exit(2);
}
const livePath = join(dirname(modelPath), "model.live.json");
const modelName =
  exportName ?? (basename(modelPath).replace(/\.[^.]+$/, "") === "model" ? basename(dirname(modelPath)) : basename(modelPath).replace(/\.[^.]+$/, ""));

const toUrl = (path) => path.replaceAll("\\", "/");
// Served from the repo root (Vite's root)
const APP_ENTRY = "/ui/main.ts";
const CONFIG = "virtual:awatif-app-config";

const html = `<!doctype html>
<html lang="en" data-theme="light">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Awatif</title>
    <link rel="icon" href="/ui/styles/logo.svg" type="image/svg+xml" />
    <style>
      html, body, #root { height: 100%; margin: 0; }
      body { background: var(--surface-canvas); color: var(--ink); font-family: var(--font-sans); }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module">
      import(${JSON.stringify(APP_ENTRY)}).catch((e) => {
        const p = document.createElement("p");
        p.className = "ui";
        p.style.cssText = "margin: 0; padding: var(--space-4, 16px);";
        p.textContent = "The app failed to load: " + e.message + ". The terminal running serve.ts has the details.";
        document.getElementById("root").replaceChildren(p);
      });
    </script>
  </body>
</html>`;

// What the app needs to know about the model it serves
const configModule = `
export * as modelModule from ${JSON.stringify(toUrl(modelPath))};
export const exportName = ${JSON.stringify(exportName ?? null)};
export const modelName = ${JSON.stringify(modelName)};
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
    if (id === "\0" + CONFIG) return configModule;
  },
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const url = req.url?.split("?")[0];
      if (req.method === "POST" && url === "/__awatif/live") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        writeFileSync(livePath, JSON.stringify(JSON.parse(Buffer.concat(chunks).toString()), null, 2));
        res.statusCode = 204;
        return res.end();
      }
      // Same-origin proxy for the tools index (awatif.co sends no CORS headers)
      if (req.method === "GET" && url === "/__awatif/tools") {
        res.setHeader("Content-Type", "application/json");
        try {
          const upstream = await fetch(TOOLS_INDEX_URL);
          if (!upstream.ok) throw new Error(`Tools index returned HTTP ${upstream.status}`);
          return res.end(await upstream.text());
        } catch (e) {
          res.statusCode = 502;
          return res.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }));
        }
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
console.log(`Awatif app for ${modelPath}\n  ${url}\nEdits in the app are saved to ${livePath}\nPress Ctrl+C to stop.`);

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
