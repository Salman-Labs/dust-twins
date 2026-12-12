# Dust Twins: architecture

BuilderSpace Challenge 2026. One page that shows the app and its stack end to end: how a request flows, what runs on Google Cloud, how the AI agent works, and where the data comes from.

- **Live app:** https://dust-twins-mesh7rpqeq-el.a.run.app
- **Full technical documentation:** [TECHNICAL.md](TECHNICAL.md)

## 1. End to end

The AI agent is the highlighted box. It runs inside Cloud Run, next to the web app.

1. A person types a goal in the browser. The goal goes to the AI agent.
2. The agent calls Gemini on Vertex AI at every step.
3. The agent makes function calls: to the app's own twin data, and to a live forecast (only coordinates are sent).
4. The agent streams its steps and the checked plan back to the browser.

<p align="center"><img src="readme/arch-end-to-end.webp" alt="End to end. The AI agent, a campaign planner, is highlighted inside Cloud Run on Google Cloud, next to the web app and the twin data shipped with the app. 1: the browser sends a goal to the agent. 2: the agent makes model calls to Gemini on Vertex AI with a service account. 3: the agent makes function calls to the twin data and, with coordinates only, to the Open-Meteo forecast. 4: the agent streams its steps and the checked plan back to the browser. The browser also loads pages from the web app. Offline, before release, a Python pipeline over NASA MERRA-2 and Mars dust records produces the twin data." width="100%"></p>

<details>
<summary>The same diagram as text</summary>

```mermaid
flowchart LR
  U["Browser<br/>globes and agent screen"]
  subgraph CR ["Cloud Run on Google Cloud: one container"]
    AG["AI agent: campaign planner<br/>plan, research, draft, critique, revise, verify"]
    W["Web app<br/>Next.js server"]
    DATA[("Twin data<br/>shipped with the app")]
  end
  VX["Vertex AI: Gemini"]
  OM["Open-Meteo forecast"]
  PIPE["Offline: Python pipeline over<br/>NASA MERRA-2 and Mars dust records"]
  U -->|"1. goal"| AG
  AG <-->|"2. model calls, service account"| VX
  AG -->|"3. function calls"| DATA
  AG -->|"3. function call, coordinates only"| OM
  AG -->|"4. steps and checked plan, streamed"| U
  U -->|"pages"| W
  W --> DATA
  PIPE -->|"before release"| DATA
  style AG fill:#fde9b8,stroke:#b45309,stroke-width:3px,color:#1f1300
```

</details>

## 2. On Google Cloud

Cloud Run runs one container with two parts: the web app and the AI agent. The agent is the part that calls Vertex AI and the live forecast.

<p align="center"><img src="readme/cloud.webp" alt="On Google Cloud. The browser calls Cloud Run, one container that scales from 0 to 3 instances in asia-south1. Inside Cloud Run are two parts: the web app (Next.js, two globes, the twin data) and, highlighted, the AI agent, a campaign planner that plans, looks facts up, argues against itself and checks every number. The agent calls Vertex AI (Gemini, gemini-3.5-flash-lite, the agent's model, with function calling) and, outside Google Cloud, the Open-Meteo live forecast, the agent's live tool for wind, rain and CAMS dust, sending coordinates only. Build, release and security: Cloud Build builds the container, Artifact Registry stores each release, Cloud Storage holds the Terraform state, and service accounts mean no API key is stored. Terraform: the whole setup is code, and one command rebuilds it." width="100%"></p>

<details>
<summary>The same diagram as text</summary>

```mermaid
flowchart TB
  B["Browser: Next.js and React app with two three.js globes"]
  subgraph GCP ["Google Cloud (asia-south1)"]
    subgraph CR ["Cloud Run: one container, scales 0 to 3"]
      W["Web app<br/>Next.js server: pages and data files"]
      AG["AI agent: campaign planner<br/>plan, research, draft, critique, revise, verify"]
      DATA[("Twin data<br/>pipeline output shipped with the app")]
    end
    X["Vertex AI: Gemini"]
    AR["Artifact Registry"] -->|"image"| CR
    CB["Cloud Build"] -->|"builds and pushes"| AR
  end
  B -->|"pages"| W
  B <-->|"POST /api/agent: goal in, steps and plan streamed back"| AG
  AG <-->|"model calls: service account, no API key"| X
  AG -->|"function calls"| DATA
  W --> DATA
  AG -->|"function call, coordinates only"| OM["Open-Meteo: weather and dust forecast"]
  PIPE["Python pipeline over NASA and LMD data"] -->|"run offline"| DATA
  TF["Terraform"] -.->|"creates"| CR
  TF -.->|"creates"| AR
  style AG fill:#fde9b8,stroke:#b45309,stroke-width:3px,color:#1f1300
```

</details>

## 3. Inside the AI agent: workflow and function calls

The left column is the agent's six steps. Every step calls Gemini. Research and Revise let Gemini ask for function calls, which the server runs against the app's own data and a live forecast. The last check is plain code, not a model.

<p align="center"><img src="readme/arch-agent-workflow.webp" alt="The AI agent workflow. A team goal enters six steps on Cloud Run: Plan, Research (up to 8 rounds), Draft, Sceptic (a separate reviewer with fresh context), Revise, and Write. A code check with no model traces every figure and the travel limit; if it fails the plan is rewritten, at most twice; if it passes the field-test plan is returned. Every step calls Gemini on Vertex AI. Research and Revise make function calls: get_checks, get_twin_detail, get_twins and list_sites read the pipeline output shipped with the app, and get_live_conditions sends only coordinates to the Open-Meteo forecast." width="100%"></p>

<details>
<summary>The same diagram as text</summary>

```mermaid
flowchart TB
  G(["Team's goal, typed in the browser"])

  subgraph AG ["Agent workflow, on Cloud Run: six steps, each streamed to the browser"]
    P["1. Plan<br/>reads the goal, writes its own steps"]
    R["2. Research<br/>looks facts up, up to 8 rounds"]
    D["3. Draft<br/>a first pick, months and a backup"]
    Q["4. Sceptic<br/>a separate reviewer, fresh context"]
    V["5. Revise<br/>weighs the objections, may change the pick"]
    W["6. Write<br/>the field-test plan"]
    K{"Code check, no model:<br/>every figure traced,<br/>travel limit kept"}
    P --> R --> D --> Q --> V --> W --> K
    K -->|"fails: rewrite, at most twice"| W
  end

  X["Vertex AI: Gemini<br/>gemini-3.5-flash-lite<br/>service account, no API key"]

  subgraph FC ["Function calls: Gemini asks, the server runs them"]
    F1["list_sites<br/>the five Mars sites"]
    F2["get_twins<br/>ten Earth twins of a site"]
    F3["get_twin_detail<br/>one twin, month by month"]
    F4["get_checks<br/>how far to trust a result"]
    F5["get_live_conditions<br/>7-day wind, rain and dust"]
  end

  DATA[("Pipeline output shipped with the app<br/>(NASA and LMD dust records)")]
  OM["Open-Meteo forecast"]
  OUT(["Field-test plan: pick, backup, months,<br/>this week's go or no-go days, risks"])

  G --> P
  K -->|"passes"| OUT
  AG <-->|"model calls from every step"| X
  R -.->|"function calls"| FC
  V -.->|"function calls"| FC
  F1 & F2 & F3 & F4 --> DATA
  F5 -->|"coordinates only"| OM
```

</details>

## 4. The stack

| Layer | Technology |
|---|---|
| Web app | Next.js, React, TypeScript, three.js globes |
| AI model | Gemini (`gemini-3.5-flash-lite`) on Vertex AI, with function calling |
| **AI agent** | The campaign planner. Six steps: plan, research, draft, critique, revise, verify. A route in the Next.js server on Cloud Run (`web/app/api/agent/`); no agent framework |
| Live data | Open-Meteo forecast (only coordinates are sent) |
| Data pipeline | Python over NASA MERRA-2 and Mars orbiter dust records; output shipped with the app |
| Hosting | Google Cloud Run, `asia-south1`, 0 to 3 instances |
| Build and release | Cloud Build, Artifact Registry |
| Security | Service accounts; no API key stored |
| Infrastructure as code | Terraform, state in Cloud Storage |

More detail on each part is in [TECHNICAL.md](TECHNICAL.md).
