# Awatif

The open-source harness for agentic structural engineering: the agent builds 3D frame models, Awatif solves and checks them deterministically, and the engineer inspects and edits in a live app.

> [!WARNING]
> **Beta.** Awatif is under active development and its results may be wrong. It assists a qualified structural engineer; it does not replace one. Check every result independently before relying on it. Provided as is, without warranty or liability: see [LICENSE](LICENSE).

```mermaid
flowchart TD
    subgraph Legend
        direction LR
        L1["Probabilistic (AI)"]:::prob
        L2["Deterministic (Code / Solver)"]:::det
        L3(["Human (Engineer)"]):::human
        L1 ~~~ L2 ~~~ L3
    end

    Legend ~~~ A

    A["Agent writes model.ts<br/>SKILL.md · data-model.ts"]:::prob
    B["Analyze (analyze.ts)<br/>components/ · C++/WASM 3D solver"]:::det
    C["Design (design.ts)<br/>Member code checks & utilization"]:::det
    D["Agent reviews summary<br/>Checks status, warnings, reactions & utilization"]:::prob
    E["Live app (serve.ts · ui/)<br/>3D viewer + live analysis & design · saves model.live.json"]:::det
    F(["Engineer inspects & edits"]):::human

    A --> B
    B --> C
    C --> D
    D -->|fix| A
    D -->|ok| E
    E <--> F

    classDef prob fill:#FEF3C7,stroke:#D97706,stroke-width:2px,stroke-dasharray:5 5,color:#78350F
    classDef det fill:#DBEAFE,stroke:#2563EB,stroke-width:2px,color:#1E3A8A
    classDef human fill:#DCFCE7,stroke:#16A34A,stroke-width:2px,color:#14532D
    style Legend fill:transparent,stroke:#94A3B8,stroke-dasharray:3 3,color:#64748B
```

## Run it

Awatif needs Node 22.18 or newer (`node -v`; `nvm install 24` reads `.nvmrc`). Node runs the `.ts` files as they are, with no build step. The agent follows [SKILL.md](SKILL.md).

```sh
node analyze.ts examples/demo.ts        # analysis, no install needed
node design.ts examples/portalFrame.ts  # Eurocode 3 checks, no install needed

npm ci                                  # once, for the app
node serve.ts examples/demo.ts          # live app at http://localhost:5173
node serve.ts examples/demo.ts --static demo.html  # the app as one HTML file
```

In a cloud sandbox (Claude Code on the web, Codex cloud, a claude.ai chat) you cannot open the sandbox's localhost: use `--static` and publish the HTML file as an artifact or download it. For Codex cloud, put `nvm install 24 && npm ci` in the environment's setup script, because the agent has no network after setup.

## Learn it

Awatif is the tool behind *Become an Agentic Structural Engineer*, a cohort course for practising structural engineers: [awatif.co](https://awatif.co/).
