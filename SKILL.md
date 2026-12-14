---
name: awatif
description: Use for creating structural frame models, running linear static 3D structural analysis, and running Eurocode 3 steel member design checks.
---

# Awatif

Structural frame modeling, linear static 3D analysis, and Eurocode 3 steel design harness.

## Workflow

1. Create `models/<model-name>/model.ts` exporting one `AppConfig` (see `data-model.ts` and `examples/`). Do not create extra files (`models/index.ts`, HTML, images, or reports).
2. Analyze headlessly with `analyze.ts`:

   ```
   node <repo root>/analyze.ts models/<model-name>/model.ts
   ```

   Prints the total weight of the structure (kg and kN: γ·A·L of the bare members, without the self-weight factor), then runs all load cases and combinations and prints status, max displacement, reactions (with sum), and member force envelopes (`--export <name>` if the file exports multiple configs; run `npm install` in the repo root once before first use).
3. Run member design checks headlessly with `design.ts` when using `steel-member`:

   ```
   node <repo root>/design.ts models/<model-name>/model.ts
   ```

   Prints per-line utilization, status (`PASS` / `NEAR LIMIT` / `FAIL`), governing Eurocode 3 check, and section class across all load cases and combinations. For custom studies (e.g. parameter sweeps), import `initSolver`, `analyze` and `getWeight` (the total weight, to compare options) from `analyze.ts` and `design` from `design.ts`.
4. Verify the analysis succeeded, no line is missing a design entry, and each reaction `Sum` is the opposite of the `Applied` total that `analyze.ts` prints. Fix `model.ts` and rerun if not.
5. Launch the live interactive 3D app in the background and share the URL:

   ```
   node <repo root>/serve.ts models/<model-name>/model.ts
   ```

   Pass `--port <n>` if 5173 is taken, `--open` to open a browser, or `--export <name>` for multi-config files. Stop the server when the user is done.
6. Report key results (the total weight as `analyze.ts` prints it, never your own sum, max displacement, reactions, governing member forces, and steel utilization ratios if checked) with units. If any member uses `generic-member`, state that it is a placeholder and why, and that its self-weight is a placeholder too. End the report by saying Awatif is beta software and that a qualified engineer must check the results before they are relied on.
7. **Live edits (`model.live.json`):** `serve.ts` never overwrites `model.ts`; in-app edits autosave to `models/<model-name>/model.live.json` in `AppConfig` shape. Read `model.live.json` to inspect what the user sees in the app, and fold its edits into `model.ts` before updating `model.ts` (saving `model.ts` reloads the app from the file).

## Rules

- **Scope first:** read `<repo root>/SCOPE.md` before modeling. If the request hits anything under its "Already decided" section, follow its "When a request is out of scope" steps.
- **Units & sign:** positions in **m**, forces in **kN** (generic section properties in MPa, cm², cm⁴). Gravity on `global-z` is negative (`w < 0`, `Fz < 0`).
- **No invented loads:** add loads, load cases, or combinations only when the user or source specifies them. Self-weight is the one exception.
- **Always add self-weight:** every model gets one `self-weight` entry in its own `Self-weight` load case (add the case to `loadCases`), unless the user says to leave it out. It weighs the members only, from each line's section: it is no licence to add slab, wall, cladding or other dead loads, and member weights are never typed in as distributed loads. Leave the user's combinations as given; if they have any, say the `Self-weight` case is not in them and offer to add it. If any member is a `generic-member` placeholder, say its weight is a placeholder too.
- **Mesh beams that carry line loads:** the solver receives loads at element ends only, so a single-element beam under a distributed load or self-weight shows no span bending. Give such lines a `line-mesh` (e.g. `divisions: 4`).
- **Every line needs a design entry:**
  - Use `steel-member` for rolled European steel sections (`IPE 80`–`600`, `HEA 100`–`600`, `HEB 100`–`600` in `S235`, `S275`, `S355`, `S460`; EN 1993-1-1 checks). Set `lengthFactor` (`l₀/l`, default `1`) for flexural buckling checks.
  - Use `generic-member` for non-steel materials, unsupported profiles (W shapes, HSS, concrete, timber), or when no section is given. Omit `params` for defaults or pass explicit stiffness values (`elasticity`, `area`, `momentInertiaZ`, `momentInertiaY`, `shearModulus`, `torsionalConstant`), include `placeholder` in the entry's `name`, and state it in the final reply. With `self-weight`, set `unitWeight` for the material (default 25 kN/m³, concrete).
- **Grid lines first:** always define `gridLines` (`grid-system`) at column lines, load positions, major transitions, symmetry lines, and floor/eaves levels before modeling geometry.
- **Work plane:** 2D frames lie in `XZ` (Z up, default). For 3D models, set `display: { workPlane: "XY" }`.
- **Supports & 3D stability:** use `fixed` supports for building foundations unless specified otherwise. Because the solver is 3D, every rigid-body motion—including torsion about a member's own axis—must be restrained (`pinned` + `x-roller` or collinear pins cause `Linear solver failed`). To model a pin without a torsion mechanism, use a `fixed` support plus a `releases` entry (`start` or `end`) on the member end. Never alter loads to make the solver run.
- **Frame-only linear static:** use `points` and `lines` only, linear static only (see `SCOPE.md`).
- **Always solve & launch:** never hand-compute results and never draw a static image, SVG, or 2D canvas. Always run `analyze.ts` (and `design.ts` for steel) and launch `serve.ts` (`ui/` provides the interactive three.js viewer).

## Model Schema & Built-in Templates

`AppConfig` (defined in `data-model.ts`; import with `import type`) accepts `points` (`[x, y, z]` list or `[id, pt][]`, 1-based ids), `lines` (`[p1, p2]`), `loadCases` (`string[]`), `loadCombinations` (`{ name, factors: Record<loadCaseName, number> }[]`), `display`, and component arrays (`gridLines`, `loads`, `supports`, `releases`, `localAxes`, `imperfections`, `mesh`, `design`) of `{ name, templateId, geometry: number[], params?, loadCase? }`.

| Field | `templateId` | `geometry` | `params` (defaults) |
| --- | --- | --- | --- |
| `gridLines` | `grid-system` | `[]` | `{ x, y, z: { id, ordinate, visible, bubble: "start" \| "end" }[] }` |
| `loads` | `point-load` | point ids | `{ Fx, Fy, Fz, Mx, My, Mz }` (all `0`) + `loadCase` name |
| `loads` | `distributed-load` | line ids | `{ w, direction: "local-y" \| "local-z" \| "global-x" \| "global-y" \| "global-z" }` (`0`, `"local-z"`) + `loadCase` name |
| `loads` | `self-weight` | `[]` (always the whole model) | `{ factor: 1 }` + `loadCase: "Self-weight"` — γ·A of each line's section, down on global Z (steel 78.5 kN/m³, generic `unitWeight`) |
| `supports` | `point-support` | point ids | `{ type: "fixed" \| "pinned" \| "x-roller" \| "y-roller" \| "z-roller" }` (`"pinned"`) |
| `releases` | `releases` | line ids | `{ type: "both-ends" \| "start" \| "end" }` (`"both-ends"`) — releases `My`, `Mz` |
| `localAxes` | `local-axes` | line ids | `{ angle: 0 \| 90 }` (`0`) |
| `imperfections` | `imperfections` | line ids | `{ globalInclination: true, theta0: 0.005, localBow: false, bowRatioDenominator: 400, direction: "z-negative" }` |
| `mesh` | `line-mesh` | line ids | `{ divisions: number }` (`8`) |
| `design` | `steel-member` | line ids | `{ profile: "IPE 300", steelGrade: "S235", lengthFactor: 1 }` (`IPE 80–600`, `HEA 100–600`, `HEB 100–600`; `S235`/`S275`/`S355`/`S460`) |
| `design` | `generic-member` | line ids | `{ elasticity: 32836, area: 625, momentInertiaZ: 32552, momentInertiaY: 32552, shearModulus: 13682, torsionalConstant: 54912, unitWeight: 25 }` (`unitWeight` in kN/m³, used only by `self-weight`) |

See `examples/` (`simpleBeam.ts`, `portalFrame.ts`, `demo.ts`, `blank.ts`) for complete working models.
