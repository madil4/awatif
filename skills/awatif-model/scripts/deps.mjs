// The plugin's npm dependencies (vite, the vendored awatif, three, react, ...) live in
// <plugin root>/node_modules. A plugin installed from a marketplace arrives
// without them, so install them on first use instead of failing.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

const missingDeps = () => {
  const { dependencies = {} } = JSON.parse(readFileSync(join(pluginRoot, "package.json"), "utf8"));
  return Object.keys(dependencies).filter(
    (name) => !existsSync(join(pluginRoot, "node_modules", name, "package.json")),
  );
};

// The vendored awatif packages (./vendor) are file: dependencies, which npm
// links as node_modules/awatif and node_modules/@awatif/* -> ../vendor/*.
// Replace the links with real copies: where the plugin folder is mounted with
// symlink targets hidden (the plugin eval sandbox does this), the links resolve
// to empty folders.
export function materializeLinks() {
  const modules = join(pluginRoot, "node_modules");
  const scope = join(modules, "@awatif");
  const links = [join(modules, "awatif")];
  if (existsSync(scope)) links.push(...readdirSync(scope).map((name) => join(scope, name)));
  for (const link of links) {
    if (!existsSync(link) || !lstatSync(link).isSymbolicLink()) continue;
    const target = realpathSync(link);
    rmSync(link);
    cpSync(target, link, { recursive: true, dereference: true });
  }
}

export function ensureDeps() {
  const missing = missingDeps();
  if (!missing.length) {
    try {
      materializeLinks();
    } catch {
      // A read-only plugin folder keeps its links; they work outside such sandboxes
    }
    return;
  }
  console.error(`Installing the plugin's dependencies (${missing.join(", ")}) in ${pluginRoot} ...`);
  const run = spawnSync("npm", ["install", "--no-audit", "--no-fund", "--loglevel=error"], {
    cwd: pluginRoot,
    // npm is npm.cmd on Windows, which needs a shell
    shell: process.platform === "win32",
    stdio: ["ignore", "ignore", "inherit"],
  });
  if (run.status === 0) materializeLinks();
  if (run.status !== 0 || missingDeps().length) {
    console.error(`npm install failed${run.error ? `: ${run.error.message}` : ""}.`);
    console.error(`Run \`npm install\` in ${pluginRoot} by hand, then rerun this script.`);
    process.exit(2);
  }
}

// Imports a dependency, installing the dependencies first if needed
export async function importDep(name) {
  ensureDeps();
  return import(name).catch((e) => {
    // A "native binding" error means node_modules was installed on another OS
    // (e.g. Windows) than the one running this script (e.g. WSL)
    console.error(`Cannot load ${name}: ${e.message}`);
    console.error(
      `Delete ${join(pluginRoot, "node_modules")} and run \`npm install\` there on the OS that runs this script.`,
    );
    process.exit(2);
  });
}

// `node deps.mjs` (the package's postinstall) only fixes the links
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) materializeLinks();
