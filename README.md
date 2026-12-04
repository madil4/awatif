# Awatif

The open-source harness for agentic structural engineering: a Claude Code (and Codex) plugin that models, solves and reports 3D frames.

Want an agent for your own workflow? The four-week course [Become an Agentic Structural Engineer](https://awatif.co/) shows you how to build one from a repetitive task in your own projects.

## How it works

The agent builds the model. Awatif verifies it deterministically. The engineer reviews and signs.

```
Agent builds the model
  → Model checks: consistency, equilibrium, input tracing   deterministic: the gate (pass/fail)
  → Reviewer agent: reads the drawings and brief on its own,
    and code compares its reading with the model             advisory: flags only, never clears
  → Code checks (Eurocode 3 first)                           deterministic
  → Review package
  → Engineer reviews and signs
```

| Stage | What it does | Status |
| --- | --- | --- |
| Agent builds the model | `awatif-model` writes `model.ts`, runs the linear analysis and opens the live app. | Available |
| Model checks | Fail on missing design entries, broken references, unsupported parts and mechanisms. Check that reactions balance the applied loads (ΣF = 0, ΣM = 0) for every load case and combination, with the applied loads computed from `model.ts`, not read back from the solver. Require a source, or a stated assumption, for every load, support, section and combination. Warn on implausible deflections, section properties and load levels. | Planned. Today `analyze.mjs` prints the reaction sums and the agent compares them. |
| Reviewer agent | A second agent, on a different model family, reads the drawings and brief without seeing the model. Code compares the two readings, and every mismatch goes to the engineer. | Planned |
| Code checks | Member checks clause by clause, validated against published worked examples. Starts with Eurocode 3 steel members. | Planned. `generic-member` does no checks today. |
| Review package | Every input with its source, the assumptions, each check with its clause, values and result, and what was not checked. | Planned |
| Engineer signs | The engineer stays responsible. Awatif supplies the evidence. | |

No AI step can pass a check or approve anything. The [IStructE guidance on large language models](https://www.istructe.org/resources/technology-digital/calculation-models-artificial-intelligence-large-l/) is that LLMs can't yet be relied on as independent checkers.

## Install

The marketplace is `.claude-plugin/marketplace.json` at the root of this repo:

```
/plugin marketplace add madil4/awatif
/plugin install awatif-structural@awatif-marketplace
```

The scripts need the plugin's own npm dependencies (`vite`, `three`, `react`, ... and the Awatif engine, vendored in `vendor/`). `analyze.mjs` and `serve.mjs` install them into the plugin folder on first run (`scripts/deps.mjs`), so nothing has to be done by hand; `npm install` in the plugin root does the same.

Awatif is a linear static 3D frame engine: points and lines, `generic-member` as the only design template, no polygons/shells and no nonlinear solver. The plugin follows that: `scripts/engine.ts` rejects polygons and nonlinear analysis, and `scripts/runAnalysis.ts` runs the linear analysis on `@awatif/components`.

## Skills

| Skill | Use it for |
| --- | --- |
| `awatif-model` | Building a structural model, running the analysis and launching it as a live app. |
| `awatif-ui` | The design system (tokens, React components, three.js viewer) that the live app and any custom viewer are built with. |

Awatif itself is only the analysis engine (`createEngine`). Its bundled UI (`createApp`, `@awatif/ui`) is never used.

## What `awatif-model` produces

For a request like "model a 6 m portal frame", the skill creates one folder per model:

```
models/<model-name>/
  model.ts         written by Claude: exports the AppConfig; the source of truth
  model.live.json  written by the live app: the model as edited in the browser
```

and hands over a URL to the live app. Nothing else is written (no `models/index.ts`, no static images or HTML).

1. **Author** `model.ts` (see `skills/awatif-model/references/data-model.md`).
2. **Check** it headlessly. Runs every load case and combination and prints a summary:
   ```
   node skills/awatif-model/scripts/analyze.mjs models/<name>/model.ts [--export <name>]
   ```
3. **Launch** the live app, the deliverable:
   ```
   node skills/awatif-model/scripts/serve.mjs models/<name>/model.ts [--port <n>] [--open] [--export <name>]
   ```
   Box-select nodes and members for loads and supports, draw and move geometry, edit parameters in the inspector; the analysis re-runs on every change and reactions, displacements, line forces and design utilization show in the results drawer, and the Display panel draws internal force diagrams (N, V, M) on the members. Edits are autosaved to `model.live.json`; `model.ts` is never overwritten, and saving `model.ts` reloads the app from it (discarding in-app edits).

## Layout

- `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`: Claude Code manifest and marketplace
- `.codex-plugin/plugin.json`: Codex manifest (keep its version in step with the Claude one)
- `skills/awatif-model/`: `SKILL.md`, `references/` (data model, engine), `scripts/` (`analyze.mjs`, `serve.mjs`, `engine.ts`, the live app in `app/`), `assets/templates/` (example models)
- `skills/awatif-ui/`: design system (`assets/`, `references/`, `scripts/scaffold.py`)
- `evals/`: plugin eval cases (`prompt.md` + `graders/`, image cases add `case.yaml`, `fixture.sh`, `resources/`)
- `scripts/`: eval helpers (below)
- `vendor/`: the Awatif engine the scripts run on: `components/` (`@awatif/components`, with the C++/WASM linear solver), `awatif/templates/` (the model description and `createStates`), `ui/` (types only)
- `agents/`, `commands/`: placeholder examples only; `hooks/hooks.json` is empty

`skills/awatif-model/references/data-model.md` and `skills/awatif-ui/references/awatif-data-model.md` are the same file, so each skill is self-contained. Edit both together.

## Dev

```
claude --plugin-dir .
```

## Evals

Each case in `evals/` checks the files above (`model.ts`) and the final reply; the negative cases check that no `models/` folder is created.

Run evals on Linux or macOS. On Windows, run them in WSL, since the shell sandbox needs Linux.

```
npm run eval           # run every case
npm run eval:collect   # copy the kept sandbox dirs into evals/results/<timestamp>/runs
npm run eval:inspect   # browse collected runs
```

`node_modules` holds native binaries for the OS that installed it (Vite's Rolldown, lightningcss). On Windows, install it from WSL and never from PowerShell or cmd in the same folder. Otherwise the sandbox can't load Vite and the analysis fails. If that happens, delete `node_modules` and run `npm install` again from WSL. For speed, clone the repo inside the WSL filesystem (e.g. `~/code/awatif-plugin`) rather than under `/mnt/c`.

## License

Awatif License 4.0 © Mohamed Adil. See [LICENSE](LICENSE).
