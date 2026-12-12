# Dust Twins: architecture

BuilderSpace Challenge 2026. One page that shows the app and its stack end to end: how a request flows, what runs on Google Cloud, how the AI agent works, and where the data comes from.

- **Live app:** https://dust-twins-mesh7rpqeq-el.a.run.app
- **Full technical documentation:** [TECHNICAL.md](TECHNICAL.md)

## 1. End to end

A person types a goal in the browser. The app's server, on Cloud Run, runs the AI agent. The agent calls Gemini on Vertex AI, reads the app's own data and a live forecast, and streams its steps and the final plan back to the browser.

<p align="center"><img src="readme/arch-end-to-end.png" alt="End to end. The browser sends an HTTPS request to Cloud Run and gets a streamed answer. On Google Cloud, Cloud Build builds the image, Artifact Registry stores it, Cloud Run runs the Next.js server and the AI agent, and Cloud Run calls Gemini on Vertex AI with a service account token. Terraform creates Artifact Registry and Cloud Run. Cloud Run sends only coordinates to the Open-Meteo forecast. Offline, before release, a Python pipeline turns NASA MERRA-2 and Mars dust records into static JSON and images that ship with the app." width="100%"></p>

<details>
<summary>The same diagram as text</summary>

```mermaid
flowchart LR
  U["Browser: globes and agent screen"] <-->|"HTTPS request, streamed answer"| CR
  subgraph GCP ["Google Cloud"]
    CB["Cloud Build"] --> AR["Artifact Registry"]
    AR --> CR["Cloud Run: Next.js server and AI agent"]
    CR -->|"service account token"| VX["Vertex AI: Gemini"]
    TF["Terraform"] -.->|"creates"| AR
    TF -.->|"creates"| CR
  end
  CR -->|"coordinates only"| OM["Open-Meteo forecast"]
  subgraph Offline ["Offline, before release"]
    N["NASA MERRA-2 and Mars dust records"] --> P["Python pipeline"]
    P --> D["Static JSON and images"]
  end
  D -->|"shipped with the app"| CR
```

</details>

## 2. On Google Cloud

<p align="center"><img src="readme/cloud.png" alt="On Google Cloud. The browser calls Cloud Run, the agent server, which scales from 0 to 3 instances in asia-south1. Cloud Run calls Vertex AI (Gemini, gemini-3.5-flash-lite, function calling) and, outside Google Cloud, the Open-Meteo live forecast for wind, rain and CAMS dust, sending coordinates only. Build, release and security: Cloud Build builds the container, Artifact Registry stores each release, Cloud Storage holds the Terraform state, and service accounts mean no API key is stored. Terraform: the whole setup is code, and one command rebuilds it." width="100%"></p>

<details>
<summary>The same diagram as text</summary>

```mermaid
flowchart TB
  B["Browser: Next.js and React app with two three.js globes"] -->|"POST /api/agent, answer streamed line by line"| S
  subgraph GCP ["Google Cloud (asia-south1)"]
    S["Cloud Run: Next.js server in a container<br/>runs the agent workflow and its function calls"]
    S <-->|"model calls: service account, no API key"| X["Vertex AI: Gemini"]
    AR["Artifact Registry"] -->|"image"| S
    CB["Cloud Build"] -->|"builds and pushes"| AR
  end
  S -->|"coordinates only"| OM["Open-Meteo: weather and dust forecast"]
  S --> DATA[("Pipeline output shipped with the app")]
  PIPE["Python pipeline over NASA and LMD data"] -->|"run offline"| DATA
  TF["Terraform"] -.->|"creates"| S
  TF -.->|"creates"| AR
```

</details>

## 3. Inside the AI agent: workflow and function calls

The left column is the agent's six steps. Every step calls Gemini. Research and Revise let Gemini ask for function calls, which the server runs against the app's own data and a live forecast. The last check is plain code, not a model.

<p align="center"><img src="readme/arch-agent-workflow.png" alt="The AI agent workflow. A team goal enters six steps on Cloud Run: Plan, Research (up to 8 rounds), Draft, Sceptic (a separate reviewer with fresh context), Revise, and Write. A code check with no model traces every figure and the travel limit; if it fails the plan is rewritten, at most twice; if it passes the field-test plan is returned. Every step calls Gemini on Vertex AI. Research and Revise make function calls: get_checks, get_twin_detail, get_twins and list_sites read the pipeline output shipped with the app, and get_live_conditions sends only coordinates to the Open-Meteo forecast." width="100%"></p>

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
| Agent | A route in the Next.js server on Cloud Run; no agent framework |
| Live data | Open-Meteo forecast (only coordinates are sent) |
| Data pipeline | Python over NASA MERRA-2 and Mars orbiter dust records; output shipped with the app |
| Hosting | Google Cloud Run, `asia-south1`, 0 to 3 instances |
| Build and release | Cloud Build, Artifact Registry |
| Security | Service accounts; no API key stored |
| Infrastructure as code | Terraform, state in Cloud Storage |

More detail on each part is in [TECHNICAL.md](TECHNICAL.md).
