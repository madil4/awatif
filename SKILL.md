---
name: awatif
description: Use only for creating structural models and running structural analysis. Do not use for design tasks.
---

# Awatif

Structural frame modeling and linear static 3D analysis harness.

## Workflow

1. Create `models/<model-name>/model.ts` exporting one `AppConfig` (see `data-model.ts` and `examples/`). Do not create extra files (`models/index.ts`, HTML, images, or reports).
2. Analyze headlessly with `analyze.ts`:

   ```
   node <repo root>/analyze.ts models/<model-name>/model.ts
   ```

   Runs all load cases and combinations and prints status, max displacement, reactions (with sum), and member force envelopes (`--export <name>` if the file exports multiple configs; run `npm install` in the repo root once before first use). For custom studies (e.g. parameter sweeps), import `initSolver`, `analyze` from `analyze.ts` and `design` from `design.ts`.
3. Verify the run succeeded, no line is missing a design entry, and reaction sums balance applied loads. Fix `model.ts` and rerun if not.
4. Launch the live interactive 3D app in the background and share the URL:

   ```
   node <repo root>/serve.ts models/<model-name>/model.ts
   ```

   Pass `--port <n>` if 5173 is taken, `--open` to open a browser, or `--export <name>` for multi-config files. Stop the server when the user is done.
5. Report key results (max displacement, reactions, governing forces per member) with units, state that member design uses a `generic-member` placeholder and why, and note that the user can inspect and edit geometry, loads, supports, and results live in the app.
6. **Live edits (`model.live.json`):** `serve.ts` never overwrites `model.ts`; in-app edits autosave to `models/<model-name>/model.live.json` in `AppConfig` shape. Read `model.live.json` to inspect what the user sees in the app, and fold its edits into `model.ts` before updating `model.ts` (saving `model.ts` reloads the app from the file).

## Rules

- **Units & sign:** positions in **m**, forces in **kN** (section properties in MPa, cm², cm⁴). Gravity on `global-z` is negative (`w < 0`, `Fz < 0`).
- **No invented loads:** add loads, load cases, or combinations only when the user or source specifies them. A model without loads still runs and returns zero results.
- **Every line needs a design entry (`generic-member` placeholder):** `generic-member` is the only built-in design template (no steel, concrete, or timber templates or section library). Omit `params` for defaults, or pass explicit properties (`elasticity`, `area`, `momentInertiaZ`, `momentInertiaY`, `shearModulus`, `torsionalConstant`) when given. Include `placeholder` in the entry's `name`, mention it in the final reply, and do not size or code-check members.
- **Grid lines first:** always define `gridLines` (`grid-system`) at column lines, load positions, major transitions, symmetry lines, and floor/eaves levels before modeling geometry.
- **Work plane:** 2D frames lie in `XZ` (Z up, default). For 3D models, set `display: { workPlane: "XY" }`.
- **Supports & 3D stability:** use `fixed` supports for building foundations unless specified otherwise. Because the solver is 3D, every rigid-body motion—including torsion about a member's own axis—must be restrained (`pinned` + `x-roller` or collinear pins cause `Linear solver failed`). To model a pin without a torsion mechanism, use a `fixed` support plus a `releases` entry (`start` or `end`) on the member end. Never alter loads to make the solver run.
- **Frame-only linear static:** use `points` and `lines` only. Do not use `polygons` (shells, slabs, walls) or `analysis: "nonlinear"`.
- **Always solve & launch:** never hand-compute results and never draw a static image, SVG, or 2D canvas. Always run `analyze.ts` and launch `serve.ts` (`ui/` provides the interactive three.js viewer).

## Model Schema & Built-in Templates

`AppConfig` (defined in `data-model.ts`; import with `import type`) accepts `points` (`[x, y, z]` list or `[id, pt][]`, 1-based ids), `lines` (`[p1, p2]`), `loadCases` (`string[]`), `loadCombinations` (`{ name, factors: Record<loadCaseName, number> }[]`), `display`, and component arrays (`gridLines`, `loads`, `supports`, `releases`, `localAxes`, `imperfections`, `mesh`, `design`) of `{ name, templateId, geometry: number[], params?, loadCase? }`.

| Field | `templateId` | `geometry` | `params` (defaults) |
| --- | --- | --- | --- |
| `gridLines` | `grid-system` | `[]` | `{ x, y, z: { id, ordinate, visible, bubble: "start" \| "end" }[] }` |
| `loads` | `point-load` | point ids | `{ Fx, Fy, Fz, Mx, My, Mz }` (all `0`) + `loadCase` name |
| `loads` | `distributed-load` | line ids | `{ w, direction: "local-y" \| "local-z" \| "global-x" \| "global-y" \| "global-z" }` (`0`, `"local-z"`) + `loadCase` name |
| `supports` | `point-support` | point ids | `{ type: "fixed" \| "pinned" \| "x-roller" \| "y-roller" \| "z-roller" }` (`"pinned"`) |
| `releases` | `releases` | line ids | `{ type: "both-ends" \| "start" \| "end" }` (`"both-ends"`) — releases `My`, `Mz` |
| `localAxes` | `local-axes` | line ids | `{ angle: 0 \| 90 }` (`0`) |
| `imperfections` | `imperfections` | line ids | `{ globalInclination: true, theta0: 0.005, localBow: false, bowRatioDenominator: 400, direction: "z-negative" }` |
| `mesh` | `line-mesh` | line ids | `{ divisions: number }` (`8`) |
| `design` | `generic-member` | line ids | `{ elasticity: 32836, area: 625, momentInertiaZ: 32552, momentInertiaY: 32552, shearModulus: 13682, torsionalConstant: 54912 }` |

See `examples/` (`simpleBeam.ts`, `portalFrame.ts`, `demo.ts`, `blank.ts`) for complete working models.
