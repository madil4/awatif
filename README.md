# Awatif

The source-available harness for agentic structural engineering: model, solve and report 3D frames.

Want an agent for your own workflow? The four-week course [Become an Agentic Structural Engineer](https://awatif.co/) shows you how to build one from a repetitive task in your own projects.

| Path | What it is |
| --- | --- |
| `components/` | The engineering core: `analysis` (C++/WASM linear solver and a TypeScript reference), `design`, `mesh`, `loads`, `supports`, `releases`, `local-axes`, `imperfections`. |
| `ui/` | The interface: 3D viewer, canvas, layout, display controls, analysis status, undo. |
| `templates/` | `createApp`, the one call that turns a model description into a running app, plus starter models (`blank`, `simpleBeam`, `portalFrame`, `flatSlab`, `demo`). |
| `main.ts` | The app entry point: picks a model and calls `createApp`. |

```bash
npm install
npm run dev     # also: test, build
```

Requires Node.js 22+.

## License

Awatif License 4.0 © Mohamed Adil. See [LICENSE](LICENSE).
