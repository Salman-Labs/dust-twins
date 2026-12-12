# Dust Twins: technical documentation

BuilderSpace Challenge 2026 · GDG on Campus, Institute of Space Technology, with GDG Islamabad. Written 12 December 2026 from the code on `main`.

## 1. Overview

What the submission checklist asks for, and where it is in this document:

| Asked for | Where |
|---|---|
| Problem and solution | This section |
| Stack | [2. Technology stack](#2-technology-stack) |
| Architecture | [3. Architecture](#3-architecture), and on one page in [ARCHITECTURE.md](ARCHITECTURE.md) |
| Google tools used | [6. Google tools and Google Cloud resources](#6-google-tools-and-google-cloud-resources) |
| Setup guide | [7. Setup](#7-setup) |

### Problem

Dust ends solar-powered Mars missions. Dust on its solar panels ended NASA's InSight lander in 2022, and a planet-wide dust storm ended the Opportunity rover in 2018. Teams that build dust-cleaning hardware need to test it somewhere on Earth where dust behaves like it does at the landing site. The tests we found ran in lab chambers, and we did not find a field site chosen for its dust climate. Choosing a place and a month by hand means reading two planets' dust records, and then checking the weather for the week of the trip.

### Solution

Dust Twins answers one question: **where on Earth, and in which months, does dust in the air behave the way it does at a Mars landing site?**

It compares 24 years of Earth dust data with the dust record at five Mars landing sites, ranks the ten
closest Earth "twins" of each site, and shows them on two globes. An AI agent then turns a team's goal
("two weeks, only inside Pakistan, a site like InSight's") into a checked field-test plan.

### Who it is for, and what they can do

Student teams and labs that build hardware for dusty Mars sites. In the app they can:

- **Pick a Mars landing site** and see its ten closest Earth twins on the two globes.
- **Read a test calendar** for each twin: which Earth months line up with which Mars season.
- **Plan a field-test campaign.** The AI agent takes a goal in plain English and returns a place, months, a backup, go or no-go days for the coming week, a protocol, risks and a confidence level.
- **Argue against a twin** and **ask a planning question**, two smaller AI features.
- **Check the evidence.** The method checks are shown whichever way they came out.

### Links

- **Live app:** https://dust-twins-mesh7rpqeq-el.a.run.app
- **Source:** https://github.com/Salman-Labs/dust-twins
- **Demo video (2 min 45 s):** https://dust-twins-mesh7rpqeq-el.a.run.app/media/dust-twins-builderspace-3min.mp4
- **Main parts:** the data pipeline, the two-globe app, the campaign agent, Google Cloud hosting, and Terraform.

## 2. Technology stack

| Layer | Technology |
|---|---|
| Web app | Next.js 16.4 (App Router, standalone output), React 19.3, TypeScript 5 |
| 3D globes | three.js with @react-three/fiber and @react-three/drei |
| Styling and motion | Tailwind CSS 4, Motion |
| AI model | Gemini (`gemini-3.5-flash-lite`) on Vertex AI, global endpoint |
| Agent runtime | A route handler in the Next.js server; no agent framework |
| Live data tool | Open-Meteo forecast and air-quality APIs (CAMS global forecast) |
| Data pipeline | Python (`pipeline/`); output is static JSON and PNG in `web/public/data/` |
| Source data | NASA MERRA-2 (Earth dust), Mars dust climatology from orbiter records |
| Hosting | Google Cloud Run, region `asia-south1` |
| Build and registry | Cloud Build, Artifact Registry |
| Infrastructure as code | Terraform (google provider 7.x), state in a Cloud Storage bucket |
| Package manager | pnpm 10 |

## 3. Architecture

The AI agent is its own component. It runs inside Cloud Run, next to the web app, and it is the part that
calls Gemini and the live forecast. It is the highlighted box in the diagram.

| Component | What it is | Where it runs | What it talks to |
|---|---|---|---|
| **AI agent (campaign planner)** | Six steps: plan, research, draft, critique, revise, verify. Code in `web/app/api/agent/` | Cloud Run, endpoint `POST /api/agent` | Gemini on Vertex AI (model calls), the twin data and Open-Meteo (function calls), the browser (streamed steps and plan) |
| Web app | Next.js server: pages, two globes, data files | Cloud Run, same container | The browser, the twin data |
| Twin data | Static JSON and images from the pipeline | Shipped inside the container | Read by the web app and by the agent's function calls |
| Gemini | `gemini-3.5-flash-lite`, with function calling | Vertex AI | Called by the agent with a service account |
| Live forecast | Wind, rain and dust for the coming week | Open-Meteo, outside Google Cloud | Called by the agent; only coordinates are sent |
| Data pipeline | Python over NASA MERRA-2 and Mars dust records | Offline, before release | Writes the twin data |
| Build and release | Cloud Build, Artifact Registry, Terraform | Google Cloud | Builds, stores and deploys the container |

The same architecture, drawn three ways on one page, is in [ARCHITECTURE.md](ARCHITECTURE.md).

<p align="center"><img src="readme/arch-google-cloud.webp" alt="Google Cloud, with the AI agent as its own highlighted box. Inside Cloud Run, one container that scales 0 to 3, are the web app (Next.js server: pages and data files), the AI agent (campaign planner: plan, research, draft, critique, revise, verify) and the twin data shipped with the app. The browser loads pages from the web app and posts a goal to the agent at /api/agent; the agent streams its steps and plan back. The agent makes model calls to Gemini on Vertex AI with a service account and no API key, function calls to the twin data, and a function call with coordinates only to the Open-Meteo weather and dust forecast. Cloud Build builds and pushes the image to Artifact Registry, which supplies Cloud Run. Terraform creates Cloud Run and Artifact Registry. A Python pipeline over NASA and LMD data, run offline, produces the twin data." width="100%"></p>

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

- **The science runs offline.** The pipeline scores every land cell on Earth against each Mars site and
  writes small result files. The web app only reads those files, so pages are fast and cheap to serve.
- **One container, two parts.** The Next.js server serves the pages and the data files (the web app) and
  runs the AI agent behind one endpoint (`POST /api/agent`).
- **No API key in production.** Cloud Run runs as a dedicated service account that holds one role,
  `roles/aiplatform.user`. The server asks the metadata server for a short-lived token and calls Vertex AI.
- **The agent streams its work.** Each step is sent to the browser as one JSON line as it happens.

## 4. The campaign agent

The workflow and its function calls, as a diagram. The left column is the agent's six steps; every step calls Gemini, Research and Revise may ask for function calls, and the last check is plain code.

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

Code: `web/app/api/agent/campaign.ts` (agent), `core.ts` (data facts, tools, number check, model call),
`route.ts` (endpoint and guards), `web/lib/campaign-types.ts` (the event contract), and
`web/components/Campaign.tsx` (the screen).

### 4.1 Phases

| # | Phase | What happens | Model calls |
|---|---|---|---|
| 1 | Plan | Reads the goal. Decides if it is in scope, which Mars site it points at, the constraints, the allowed countries, and its own list of 4 to 6 steps. | 1 (JSON schema) |
| 2 | Research | A function-calling loop. The model chooses which tools to call and in what order. | up to 8 |
| 3 | Draft | Picks a twin, the test months and a backup, with a reason. | 1 (JSON schema) |
| 4 | Critique | A second role, the sceptic, with its own instructions and a fresh context. It sees the draft and the facts, not the planner's reasoning, and raises up to four objections with a severity. | 1 (JSON schema) |
| 5 | Revise | The planner reads the surviving objections, may look up other twins and their live forecast, then keeps or changes its pick and says why. | up to 4, then 1 |
| 6 | Write and verify | Writes the full plan. Code checks it. A failed check goes back to the writer with the exact problems. | 1 to 3 |

A run took 8 to 13 model calls and 13 to 57 seconds in our tests.

### 4.2 Tools

| Tool | Source | Returns |
|---|---|---|
| `list_sites` | Pipeline data | The five Mars sites with their dust fingerprint |
| `get_twins` | Pipeline data | The ten ranked Earth twins of a site, and whether each is inside the allowed countries |
| `get_twin_detail` | Pipeline data | One twin in full: match by part, month-by-month match, years each month strayed |
| `get_checks` | Pipeline data | Method checks: shuffled baseline, split years, rover ground truth |
| `get_live_conditions` | Open-Meteo, live | 7-day wind, gusts and rain; about 5 days of dust near the ground; whether this month is a recommended test month |

### 4.3 Where the agentic behaviour is

| Behaviour | In the code |
|---|---|
| Multi-step planning | Phase 1 writes the step list; the later phases are seeded with it. |
| Tool use | Phases 2 and 5 are real function-calling loops; the model decides what to look up. One tool reads live data from outside the app. |
| Self-correction | (a) The sceptic attacks the draft. (b) The verifier rejects untraceable numbers, picks that are not real twins, picks outside the allowed countries, and raw field names, and sends the plan back for a rewrite, at most twice. |
| Autonomous decisions | The agent picks the site when the goal names none, chooses its lookups, and decides in phase 5 whether to change its pick. |

### 4.4 Grounding and guards

- **The model only sees figures from the data and the live forecast.** It is told to copy figures exactly.
- **Every number is checked in code.** `allowedNumbers` collects every figure the agent saw;
  `untraceable` lists any number in the output that is not among them. Objections that cite an
  untraceable figure are dropped and counted. Plan figures that fail are sent back for a rewrite.
- **Comparisons are made in code, not by the model.** For example which twins are inside the allowed
  countries, which part of a match is weakest, and whether a day is wet or dry. The lite model gets
  comparisons wrong, so it is handed the answer as a stated fact.
- **Nothing is hidden.** If the plan still fails after two rewrites, it is delivered with the failures
  listed beside it.
- **Limits.** Goal length 10 to 400 characters; capped loop turns; 45 s per model call; 8 s per forecast
  call; three campaign runs per five minutes per visitor on the shared path.
- **Privacy.** Only coordinates of the twin are sent to Open-Meteo. The goal text goes to Vertex AI only.
- **Honest wording.** The app states that these are dust-behaviour analogues and candidate test windows,
  not predictions of dust settling or power loss.

### 4.5 Event stream

The endpoint answers with `application/x-ndjson`. Event types, in order of appearance: `phase`, `plan`,
`step`, `draft`, `critique`, `revision`, `verify`, `final`, plus `refused` and `error`. The exact shapes
are in `web/lib/campaign-types.ts`, which both the server and the screen import.

## 5. Other AI features

- **Argue against this twin** (`mode: "challenge"`): one JSON-schema call that lists the strongest reasons
  a twin could fail, with the same number check.
- **Ask a planning question** (`mode: "ask"`): a function-calling loop over the four data tools that also
  turns the globes to its answer.

## 6. Google tools and Google Cloud resources

### Google tools used

| Google tool | What we used it for | Where to see it |
|---|---|---|
| Gemini on Vertex AI | The model behind the campaign agent and the two smaller AI features, with function calling and structured output | `web/app/api/agent/` |
| Cloud Run | Runs the app and the agent as a container | [Live app](https://dust-twins-mesh7rpqeq-el.a.run.app) |
| Cloud Build | Builds the container image | `cloudbuild.yaml` |
| Artifact Registry | Stores each release image | `infra/` |
| Cloud Storage | Holds the Terraform state | `infra/` |
| IAM service accounts | The app signs in to Vertex AI with a service account, so no API key is stored | `infra/` |
| Cloud Logging | Server and build logs | Enabled in `infra/` |
| Google Stitch | Designed the campaign panel | [submission/stitch/](submission/stitch/) |
| Google AI Studio | Tested the agent's prompts on the same model | [submission/ai-studio/](submission/ai-studio/) |
| Google Antigravity | Reviewed the project before release: security, infrastructure and code optimisation | [9. Use of AI tools](#9-use-of-ai-tools) |

### Google Cloud resources

All created by Terraform in `infra/`, in project `gdp-event-cwgd6l`.

| Resource | Name | Purpose |
|---|---|---|
| Cloud Run service | `dust-twins` | The web app and the AI agent, in one container. Port 8080, 1 CPU, 1 GiB, 0 to 3 instances, public. |
| Artifact Registry repository | `dust-twins` | Container images |
| Service account | `dust-twins-run` | Runtime identity; Vertex AI user only |
| Service account | `dust-twins-build` | Cloud Build identity; push images, write logs, read build source |
| Enabled services | run, artifactregistry, cloudbuild, aiplatform, logging | |
| Cloud Storage bucket | `gdp-event-cwgd6l-tfstate` | Terraform state (versioned, private). Created once by hand. |

## 7. Setup

### Run locally

```bash
cd web
pnpm install
pnpm dev
```

The globes and data work with no setup. For the AI features, do one of:

- put a Gemini API key in `web/.env.local` as `GOOGLE_GENERATIVE_AI_API_KEY`, or
- use Vertex AI: set `GOOGLE_CLOUD_PROJECT`, `VERTEX_LOCATION=global`, `VERTEX_MODEL=gemini-3.5-flash-lite`,
  and `VERTEX_ACCESS_TOKEN` to the output of `gcloud auth print-access-token` (local development only).

### Deploy

```bash
gcloud auth login
./scripts/deploy.sh
```

The script builds the image with Cloud Build, then runs `terraform apply` with the new image tag and
prints the service URL. First-time setup of the infrastructure is in `infra/README.md`.

### Rebuild the data

See "Rebuild the data from NASA sources" in the main README.

## 8. Scalability and known limits

- **Stateless server.** Any instance can serve any request; Cloud Run scales from 0 to 3 instances and the
  ceiling is one Terraform value.
- **Static data.** The heavy computation is done once, offline. Serving it costs almost nothing.
- **Cost control.** The lite Gemini model, low thinking level, capped turns and a per-visitor limit.
- **Limit: rate limiter and forecast cache are per instance**, held in memory. A shared store (for example
  Memorystore) is the next step if traffic grows.
- **Limit: the agent runs once per request.** It has no memory between runs and does not run on a schedule.
- **Limit: the forecast covers the coming days only.** The recommended test months come from the 24-year
  record, and the plan says whether this week is inside them.
- **Limit: five Mars sites, ten twins each.** A new site means a pipeline run.

## 9. Use of AI tools

| Tool | Used for |
|---|---|
| Gemini on Vertex AI | The three AI features inside the app |
| Google AI Studio | Tested the agent's real prompts in the Playground on `gemini-3.5-flash-lite`, the model the app calls. Three tests: the plan step with its output schema (right site, limits and steps); the research step with the five tool declarations (it called `get_twins`, then asked for the detail of the only twin inside the allowed country, skipping three higher-ranked ones); and an unrelated goal (refused, `in_scope: false`). All passed and no prompt change was needed. Prompts, screenshots and notes: `docs/submission/ai-studio/` |
| Google Stitch | Designed the "Plan a field-test campaign" panel from a written prompt, then refined it once (a louder "Changed its pick" card; an icon and a text label for each day). The built panel follows the exported design: layout, components, accent and status colours. The design's sample content is not used. Prompt, generated screen, export and pictures of the built panel: `docs/submission/stitch/` |
| Google Antigravity | Reviewed the whole project before release: security, infrastructure and code optimisation |
| Claude Code | Coding assistance: pipeline, web code, Terraform, the agent |

## 10. Team

- Munsif Ali Misri
- Salman Khan
- Mansoor Rehman

## 11. Data credits

Earth dust: NASA MERRA-2. Mars dust and mission imagery: NASA and partners, as listed in the main README.
Live forecast: Open-Meteo, with dust and aerosol data from the CAMS global forecast (Copernicus).
