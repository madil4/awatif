# Awatif

The open-source harness for agentic structural engineering: model, solve and report 3D frames in the browser. Try it at [awatif.co/app](https://awatif.co/app/).

| Path | What it is |
| --- | --- |
| `components/` | The engineering core: `analysis` (C++/WASM linear solver and a TypeScript reference), `design`, `mesh`, `loads`, `supports`, `releases`, `local-axes`, `imperfections`. |
| `ui/` | The interface: 3D viewer, canvas, layout, display controls, analysis status, undo. |
| `main.ts` | The app entry point. |

```bash
npm install
npm run dev     # npm test, npm run build
```

Requires Node.js 22+. Want an agent for your own workflow? See the [course](https://awatif.co/course/).

## License

MIT © Mohamed Adil
