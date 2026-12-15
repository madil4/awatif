# Changelog

## Unreleased

- `serve.ts --static <out.html>` writes the app and the model as one self-contained HTML file: no server, no network, the solver in the page. It is for cloud sandboxes (Claude Code on the web, Codex cloud, claude.ai), where the user cannot open the sandbox's localhost; publish the file as an artifact. Edits in it are not saved.
- `analyze.ts` and `design.ts` say how to fix a model that Node cannot load: a type imported without `import type`, a relative import without `.ts`, or an `enum`.
- Awatif states its Node requirement (22.18+, `engines` and `.nvmrc`) and ships a `package-lock.json`, so `npm ci` installs the same versions everywhere. The README says how to run it, and the skill says `analyze.ts` and `design.ts` need no install.
- Added a `self-weight` load: one entry weighs every member, γ·A per metre from its section (steel 78.5 kN/m³; `unitWeight` on `generic-member`, default 25 kN/m³). The app draws it, shows each line's weight and includes it in the reaction check.
- `analyze.ts` prints the applied load total next to the reaction sum.
- The total weight of the structure: γ·A·L of every member from its section, without the self-weight factor, in kg (kN × 100, so an IPE 300 weighs 42.2 kg/m as in the tables). The app shows it in the Review next to max utilization and displacement, whatever load is viewed and even when the analysis fails; `analyze.ts` prints it first; `getWeight(config)` returns it for sweeps; the agent reports it.
- The skill adds self-weight to every model, in its own `Self-weight` load case, unless the user says to leave it out; it stays the only load the agent adds unasked.
- Marked Awatif as beta: a notice in the README, a Beta badge in the app header, and a closing line in the agent's report saying a qualified engineer must check the results. The license adds an engineering-responsibility clause and the full no-warranty wording.
- The app runs analysis and design in a Web Worker, so it stays responsive while a model solves; the header shows "Running" for solves that take a while. Selecting members or switching loads no longer re-solves the model twice or re-saves `model.live.json`.
- The 3D viewer rebuilds only the layers a change touches (loads, supports, results, …) and recolours objects for selection and hover instead of redrawing the scene. On the 858-point industrial hall, clicking, hovering and switching loads no longer freeze the page.

## 4.0.0 - 2026-12-01

- Changed the license from MIT to the Awatif License 4.0; 3.1.0 and earlier remain MIT.
- Added the agent harness: model templates, custom component plugins, and an agent plugin.
- Added load cases and load combinations.
- Added a workplane, model centering, and grid lines.

## 3.1.0 - 2026-05-25

- Added a C++/WASM-backed linear solver with TypeScript wrapper tests.
- Added support reaction post-processing and viewer/report integration.
- Improved viewer controls for 3D/2D navigation, local axes, extrusion, deformation scale, and point/line indices.
- Reoriented modeling around vertical Z and updated loads, supports, and results to match.
- Made `@awatif/components` and `@awatif/ui` more self-contained for npm publishing.
- Fixed key geometry, camera, support direction, and internal-force sign convention issues.

## 3.0.0 - 2026-04-13

- Added a new three-layer data model based on semantic, smooth, and discrete representations, enabling more general, flexible, and scalable structural modeling.
- Added a component-based architecture that improves modularity and collaboration, making it easier to organize features, extend the platform, and develop workflows in parallel.
- Added an integrated end-to-end workflow that brings modeling, analysis, design, and reporting together in one unified environment.

## 2.0.0 - 2025-09-26

- Added a FEM solver capable of simulating both membrane and shell elements.
- Added a fast and efficient triangulation-based meshing algorithm.
- Enhanced the user interface with support for color maps, interactive tables, and automated reports.
- Added a drawing module that allows the creation of polylines.
- Added a new example, Slab Designer, that demonstrates all these capabilities in practice.

## 1.0.0 - 2024-07-20

- Added an efficient data structure that uses maps instead of arrays.
- Added a well-tested FEM solver that simulates both bar and beam elements. However, it is not possible to mix them in the same model. This will be resolved in future updates.
- Added a well-optimized and refactored 3D viewer with simple parameters and settings panels as core components. Additional components can be added as plugins to the app.
- Added multiple examples that demonstrate the platform's capabilities.
- Added a website that serves as a presentation and documentation of the platform.
