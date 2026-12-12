<p align="center"><img src="docs/readme/banner.webp" alt="Dust Twins, BuilderSpace Challenge 2026, GDGoC IST, Islamabad: where on Earth does dust behave the way it does at a Mars landing site, and in which months? An AI agent plans the field test, on Gemini on Vertex AI and Google Cloud Run. Beside the title, InSight's final selfie with its solar panels covered in dust." width="100%"></p>

## Submission links

Everything the BuilderSpace Challenge 2026 checklist asks for, in the checklist's order. Every link opens without signing in.

| # | Required item | Where |
| --- | --- | --- |
| 1 | **Live deployment** | **App:** [dust-twins-mesh7rpqeq-el.a.run.app](https://dust-twins-mesh7rpqeq-el.a.run.app) · **Website:** [dust-twins-site-mesh7rpqeq-el.a.run.app](https://dust-twins-site-mesh7rpqeq-el.a.run.app). Both run on Google Cloud Run. In the app, the AI agent is *Plan a field-test campaign*, at the top of the right-hand panel |
| 2 | **GitHub repository** | [github.com/Salman-Labs/dust-twins](https://github.com/Salman-Labs/dust-twins) · [commit history](https://github.com/Salman-Labs/dust-twins/commits/main) · this README |
| 3 | **Architecture diagram** | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): the app and stack end to end, on one page |
| 4 | **Technical and product documentation** | [docs/TECHNICAL.md](docs/TECHNICAL.md): problem, solution, stack, Google tools used, setup guide |
| 5 | **Google Stitch artifact** | [docs/submission/stitch/](docs/submission/stitch/): the prompt, the generated screen, the export, and the built panel |
| 6 | **Google AI Studio and Antigravity proof** | [docs/submission/ai-studio/](docs/submission/ai-studio/): the prompts tested and six screenshots. Antigravity: see [Use of AI](#use-of-ai) |
| 7 | **Demo video (2 min 45 s)** | [watch](https://dust-twins-mesh7rpqeq-el.a.run.app/media/dust-twins-builderspace-3min.mp4) |
| 8 | **LinkedIn product announcement** | [the launch post on LinkedIn](https://lnkd.in/p/gpEyAD88) |
| 9 | **Team** | [Team](#team) |

**More to look at**

- **Story mode (guided 30-second walkthrough):** [open](https://dust-twins-mesh7rpqeq-el.a.run.app/?story=1)
- **Slides (7):** [view in browser](https://view.officeapps.live.com/op/view.aspx?src=https%3A%2F%2Fdust-twins-mesh7rpqeq-el.a.run.app%2Fmedia%2Fdust-twins-deck.pptx) · [download .pptx](https://dust-twins-mesh7rpqeq-el.a.run.app/media/dust-twins-deck.pptx)
- **How the agent works:** [The campaign agent](#the-campaign-agent)

BuilderSpace Challenge 2026 · Google Developer Groups on Campus, Institute of Space Technology (GDGoC IST) with Google Developer Group Islamabad · Islamabad

The Institute of Space Technology is Pakistan's space university, and the data ranks sites in Pakistan (Khairpur and Diplo in Sindh, Vihari in Punjab) among the top twins, so a student team could field-test Mars dust hardware close to home.

## Why it matters

Dust on its solar panels ended NASA's InSight lander in 2022, and a planet-wide dust storm ended the Opportunity rover in 2018. Dust Twins compares 13 Mars years of orbital dust records with 24 years of NASA's Earth dust record and finds the places on Earth whose dust *behaves* most like each landing site's, then turns each match into a month-by-month test calendar.

*These are **atmospheric dust-behaviour analogues** and **candidate test windows**: hypotheses to check on site, not predictions of dust settling or of solar power loss.*

## What we built

Dust Twins is our entry for the BuilderSpace Challenge 2026. These are its parts.

| Part | What it does | Where |
| --- | --- | --- |
| **Twin finder** | Compares 13 Mars years of dust records with 24 years of NASA's Earth dust record, and ranks the ten closest Earth twins of each of five Mars landing sites | [`pipeline/`](pipeline/) |
| **Two-globe app** | Shows each Mars site and its Earth twins on two globes, with a month-by-month test calendar and the checks behind every match | [`web/`](web/) |
| **Campaign agent** | Turns a team's goal, written in plain English, into a field-test plan. It plans its own steps, looks things up with tools, argues against its own pick and checks every number | [`web/app/api/agent/`](web/app/api/agent/) |
| **Live data** | The agent reads a 7-day dust, wind and rain forecast for the place it is considering | `campaign.ts` |
| **Google Cloud** | The app runs as a container on Cloud Run and calls Gemini on Vertex AI through a service account, with no API key stored | [`web/Dockerfile`](web/Dockerfile), [`cloudbuild.yaml`](cloudbuild.yaml) |
| **Infrastructure as code** | Terraform creates the service, the image repository and the service accounts | [`infra/`](infra/) |

## The campaign agent

*Plan a field-test campaign* takes a goal such as "We are a student team at the Institute of Space Technology in Islamabad. We want to field-test a dust-cleaning solar panel for an InSight-like site. We have two weeks and can only travel inside Pakistan." It returns a place, test months, a backup, a go / caution / no-go label for each of the coming days, a measurement protocol, risks and a confidence level.

It is an agent, not a single model call. Each step is shown on screen as it happens.

<p align="center"><img src="docs/readme/agent.webp" alt="Inside the agent, six steps. 1, Gemini makes a plan: reads the goal and writes its own steps. 2, Gemini looks things up: five tools, one of them live. 3, Gemini drafts a pick: site, months and a backup. 4, Gemini argues against itself: a second role with a fresh context. 5, Gemini keeps or changes its pick, and may look up more first. 6, code checks every number and sends the plan back, up to 2 rewrites. Tools it can call: Mars sites, Earth twins, one twin in full, method checks, live 7-day forecast." width="100%"></p>

<p align="center"><img src="docs/readme/agent-flow.webp" alt="The agent as a flow. Team's goal, then: makes a plan, looks things up, drafts a pick, argues against itself, decides whether to change, checks every number. If a check fails the plan is rewritten, at most twice. If it passes, the field-test plan is returned. Looking things up and deciding whether to change both use tools on the app data and the live forecast." width="100%"></p>

<details>
<summary>The same diagram as text</summary>

```mermaid
flowchart LR
  G(["Team's goal"]) --> P["Makes a plan"]
  P --> R["Looks things up"]
  R --> D["Drafts a pick"]
  D --> S["Argues against itself"]
  S --> V["Decides whether to change"]
  V --> C{"Checks every number"}
  C -->|"a check fails (at most twice)"| W["Rewrite"]
  W --> C
  C -->|"passes"| F(["Field-test plan"])
  R -.->|"tools"| T[("App data and live forecast")]
  V -.->|"tools"| T
```

</details>

| Step | What the agent does |
| --- | --- |
| 1. Makes a plan | Reads the goal, extracts the limits (time, travel, months) and writes its own list of steps. A goal that is not about testing Mars dust or solar hardware is refused here |
| 2. Looks things up | Calls tools in a loop and chooses which ones: the Mars sites, the Earth twins of a site, one twin in detail, the method checks, and the live forecast at a twin |
| 3. Drafts a pick | Chooses a site, test months and a backup from what it looked up |
| 4. Argues against itself | A second role with a fresh context sees only the facts and the draft, and attacks it. An objection that cites a figure not in the data is dropped |
| 5. Decides whether to change | Weighs the objections, may look up another twin and its forecast, then keeps or changes its pick and says why |
| 6. Checks every number | Code traces every figure in the plan to the data, checks the pick against the team's travel limits, and checks figures that are named ("the weakest part of the match"). A plan that fails goes back for a rewrite, at most twice. Anything still failing is shown to the user, not hidden |

**How this maps to agentic behaviour**

| Behaviour | In the agent |
| --- | --- |
| Multi-step planning | It writes its own plan first, shows it, and carries the plan and the limits into every later step |
| Tool use | Five tools in a function-calling loop. Four read the app's data; one calls a live forecast service |
| Self-correction | The sceptic's objections can reverse the pick. A failed number check forces a rewrite. Malformed model output is retried once |
| Autonomous decisions | The model chooses its tools, its pick, whether to look further and whether to change its mind |

**The model makes the choices; code does the arithmetic.** Matching countries, comparing two twins and turning a forecast into words ("wet", "strong gusts") are computed in code and handed to the model as stated facts, because a small model gets comparisons wrong.

**One recorded run** ([`web/public/data/campaign_example.json`](web/public/data/campaign_example.json), 12 December 2026). The goal was a team in Lahore testing a coating for an Opportunity-like site, able to travel in Pakistan or India. The agent drafted Vihari, Punjab, Pakistan (match 0.883). The sceptic raised a blocking objection: Vihari is in a different dust regime from the Mars site. The agent looked up Khuldabad, Maharashtra, India and its forecast, and changed its pick to Khuldabad (match 0.836, same dust regime). The plan states that trade as its first risk. The run took 13 model calls, 7 lookups and 21 seconds; 13 figures were checked and none failed. Over seven runs of this goal the agent changed its pick five times and kept it twice.

**What the agent does not do**

- It keeps no memory between runs and runs only when asked.
- It takes no action beyond writing the plan.
- The forecast covers the coming days, not the recommended test months. The plan says whether this week falls inside them.
- The go / caution / no-go labels follow rules in the prompt. Code checks the dates, not the labels.
- A figure given the wrong name is caught only for the weakest and strongest part of a match.

The live forecast comes from [Open-Meteo](https://open-meteo.com) (weather forecast, and dust and aerosol optical depth from the CAMS global forecast). Only the twin's coordinates are sent.

## The app

<p align="center"><img src="docs/readme/app.webp" alt="The Dust Twins app in a browser: landing sites on the left, the Mars and Earth globes joined by a dashed arc in the middle, a month bar below, and on the right the story button, the campaign planner (an AI agent on Gemini) with three example goals, and a planning question box." width="100%"></p>

- **Pick a Mars site** (InSight, Opportunity, Spirit, Perseverance, Curiosity). Earth lights up with its twin map and ten best regions.
- **Dust Ring.** One year of dust drawn as a ring. Two rings overlaid show a match; turning the Earth ring shows the season shift.
- **Test Card and Test Calendar.** For each twin: which Earth months line up with which Mars season, how well, what matches, and what can never match.
- **Dust regimes.** A second map layer: every cell on both planets grouped by the shape of its dust year.
- **Evidence.** Seven method checks, published whichever way they came out.
- **Plan a field-test campaign.** An AI agent turns a team's goal into a field-test plan ([how it works](#the-campaign-agent)).
- **Argue against this twin.** An AI model reads one twin's figures and gives the strongest reasons the match could fail.
- **Ask a planning question.** An AI model looks the answer up in the app's data, points the globes at it and states a caveat.
- **Story mode.** The InSight story in five beats, two of them hands-on. Add `?story=1` to the URL.

## Architecture and technology

<p align="center"><img src="docs/readme/cloud.webp" alt="On Google Cloud. The browser calls Cloud Run, one container that scales from 0 to 3 instances in asia-south1. Inside Cloud Run are two parts: the web app (Next.js, two globes, the twin data) and, highlighted, the AI agent, a campaign planner that plans, looks facts up, argues against itself and checks every number. The agent calls Vertex AI (Gemini, gemini-3.5-flash-lite, the agent's model, with function calling) and, outside Google Cloud, the Open-Meteo live forecast, the agent's live tool for wind, rain and CAMS dust, sending coordinates only. Build, release and security: Cloud Build builds the container, Artifact Registry stores each release, Cloud Storage holds the Terraform state, and service accounts mean no API key is stored. Terraform: the whole setup is code, and one command rebuilds it." width="100%"></p>

<details open>
<summary>Architecture diagrams: the AI workflow and the cloud setup</summary>

**The AI agent: workflow and function calls.** The left column is the agent's six steps. Every step calls Gemini. Two of them, Research and Revise, let Gemini ask for function calls, which the server runs against the app's own data and a live forecast. The last check is plain code, not a model.

<p align="center"><img src="docs/readme/arch-agent-workflow.webp" alt="The AI agent workflow. A team goal enters six steps on Cloud Run: Plan, Research (up to 8 rounds), Draft, Sceptic (a separate reviewer with fresh context), Revise, and Write. A code check with no model traces every figure and the travel limit; if it fails the plan is rewritten, at most twice; if it passes the field-test plan is returned. Every step calls Gemini on Vertex AI. Research and Revise make function calls: get_checks, get_twin_detail, get_twins and list_sites read the pipeline output shipped with the app, and get_live_conditions sends only coordinates to the Open-Meteo forecast." width="100%"></p>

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

**On Google Cloud.** Cloud Run runs one container with two parts: the web app and the AI agent, highlighted. The browser sends the goal to the agent and gets its steps and plan streamed back. The agent makes model calls to Gemini on Vertex AI, and function calls to the twin data and the Open-Meteo forecast.

<p align="center"><img src="docs/readme/arch-google-cloud.webp" alt="Google Cloud, with the AI agent as its own highlighted box. Inside Cloud Run, one container that scales 0 to 3, are the web app (Next.js server: pages and data files), the AI agent (campaign planner: plan, research, draft, critique, revise, verify) and the twin data shipped with the app. The browser loads pages from the web app and posts a goal to the agent at /api/agent; the agent streams its steps and plan back. The agent makes model calls to Gemini on Vertex AI with a service account and no API key, function calls to the twin data, and a function call with coordinates only to the Open-Meteo weather and dust forecast. Cloud Build builds and pushes the image to Artifact Registry, which supplies Cloud Run. Terraform creates Cloud Run and Artifact Registry. A Python pipeline over NASA and LMD data, run offline, produces the twin data." width="100%"></p>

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

</details>

| Layer | Technology |
| --- | --- |
| Web app | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| Globes | three.js with React Three Fiber |
| AI model | Google Gemini (`gemini-3.5-flash-lite`) on Vertex AI, with function calling |
| Agent | Plain TypeScript in [`web/app/api/agent/`](web/app/api/agent/): `core.ts` (tools, model call, number tracing), `campaign.ts` (the agent), `route.ts` (the endpoint and rate limits). No agent framework |
| Hosting | Cloud Run, 0 to 3 instances, 1 CPU and 1 GiB each, 300-second request limit |
| Build and release | Cloud Build, Artifact Registry, Terraform with state in Cloud Storage |
| Live data | Open-Meteo forecast and air-quality services |
| Data pipeline | Python: xarray, NumPy, SciPy, over NASA MERRA-2 and the Mars dust climatology |

How it would grow: Cloud Run adds instances on demand and the app holds no session state, so the instance limit is one Terraform value. Two things are sized for a demo and would change first: the rate limit is counted in memory per instance (3 agent runs and 8 other AI requests per visitor every 5 minutes), and the forecast cache is per instance. Both would move to a shared store.

## How it works

<p align="center"><img src="docs/readme/how.webp" alt="Three steps in the app's style. 1, fingerprint every place: InSight's dust year drawn as a ring. 2, turn Earth's year to fit: Bechar's ring turned 2 months onto InSight's. 3, read off the test window: the month bar, with May to August lit." width="100%"></p>

Every cell on both planets gets the same four-number fingerprint, on 12 bins per year (Earth calendar months; Mars 30° bins of solar longitude):

1. **Seasonal shape**: the yearly cycle divided by the cell's own average.
2. **Storminess**: share of months more than 1.5 times their own normal.
3. **Usual haze**: the cell's rank against the rest of its own planet.
4. **Year-to-year swing**: how far months stray from their usual level.

All four are ratios or ranks. A constant factor between the two measurements (Mars is infrared absorption, Earth is visible extinction; the usual conversion is ×2.6) cancels out and cannot change a result.

Matching: seasonal similarity is the best circular correlation over all 12 shifts, scaled by how similar the size of the cycle is; the winning shift builds the calendar. The score is a weighted mean (season 0.4, the other three 0.2 each). Earth cells must be land, ice-free and carry a measurable dust signal (2,230 cells).

Two further analyses run on the same data:

- **Dust regimes (unsupervised).** k-means on a shift-invariant description of each cell's dust year (the size of its first five seasonal harmonics, plus storminess and swing), with Mars and Earth cells in one space. The number of regimes is the fewest whose silhouette is within 0.03 of the best (5; silhouette 0.31, so the regimes shade into each other).
- **Storm-year detector.** For each year, the largest share of the planet sitting above twice its own median for that time of year. Years are flagged when they sit above the widest gap in those shares and that gap is wider than the spread of the years below it.

## Built on NASA data

<p align="center"><img src="docs/readme/data.webp" alt="Built on NASA open data. The app's two globes: InSight's site on Mars joined by a dashed arc to its Earth twin in Algeria. Mars: 13 Mars years of dust maps from NASA orbiters (TES, THEMIS, MCS), 7,200 cells. Earth: 24 years of NASA MERRA-2 dust, 2,230 dusty land cells, plus surface wind and land fraction. Ground truth: InSight r 0.94, Opportunity r 0.79, Spirit r 0.97." width="100%"></p>

| Data | Source | Use |
| --- | --- | --- |
| Mars column dust optical depth, Mars Years 24 to 36 | [Montabone et al. dust climatology](http://www-mars.lmd.jussieu.fr/mars/dust_climatology/index.html), LMD (built from NASA TES, THEMIS and MCS). CC BY-SA 3.0 | Mars fingerprints |
| MERRA-2 dust optical depth ([`M2TMNXAER`](https://disc.gsfc.nasa.gov/datasets/M2TMNXAER_5.12.4/summary), `DUEXTTAU`), 1999 to 2022 | NASA GES DISC | Earth fingerprints |
| MERRA-2 surface wind speed ([`M2TMNXFLX`](https://disc.gsfc.nasa.gov/datasets/M2TMNXFLX_5.12.4/summary)), land fraction ([`M2C0NXASM`](https://disc.gsfc.nasa.gov/datasets/M2C0NXASM_5.12.4/summary)) | NASA GES DISC | Wind tag, land mask |
| Rover atmospheric opacity: Opportunity and Spirit Pancam, InSight | [NASA PDS Geosciences Node](https://pds-geosciences.wustl.edu/); Lemmon et al. (Mendeley Data, CC BY 4.0) | Ground truth |
| Earth imagery; InSight's first and final selfies ([PIA22876](https://photojournal.jpl.nasa.gov/catalog/PIA22876), [PIA25287](https://photojournal.jpl.nasa.gov/catalog/PIA25287)) | [NASA Earth Observatory](https://earthobservatory.nasa.gov/features/BlueMarble); NASA/JPL-Caltech | Globe texture, opening, story |
| Mars texture | Solar System Scope, CC BY 4.0 | Globe texture |

Cite: Montabone et al. (2015), *Icarus* 251, 65-95; Montabone et al. (2020), *JGR Planets*, doi:10.1029/2019JE006111.

## What we found

<p align="center"><img src="docs/readme/found.webp" alt="Left: the app's list of InSight's Earth twins (Bechar, Algeria 0.89, May to Aug; Yendi, Ghana 0.89; Dakhla, Western Sahara 0.88; Khairpur, Pakistan 0.88; Ghat, Libya 0.87). Right: the closest Earth twin for each landing site: InSight to Bechar 0.89, Opportunity to Vihari 0.88, Spirit to Diplo 0.88, Perseverance to Ndele 0.91, Curiosity to Jambusar 0.89." width="100%"></p>

All ten top twins beat the shuffled-seasons baseline at every site. Perseverance and Curiosity are nuclear powered and are included for comparison.

**InSight in detail.** Its top twins are Bechar (Algeria), Yendi (Ghana), Dakhla (Western Sahara), Khairpur (Sindh, Pakistan) and Ghat (Libya). Best score 0.89; the best 1% of shuffled-season matches score 0.73.

- None of the ten is one of the famous Mars analog sites (Atacama, Iceland, Hawaii, Antarctica). Those sites do not keep a Mars dust year under this method: Atacama's 3 scored cells fall below the scrambled-seasons line for all five Mars sites, and Iceland, Hawaii and Antarctica have too little dust in the air, or are mostly ocean or ice at this grid size, to be scored at all (`pipeline/famous_check.py`).
- Southern Pakistan is the top twin for Opportunity (Vihari, Punjab) and Spirit (Diplo, Sindh), with candidate test months around March to July. Neither falls in the same dust regime as its Mars site, so treat them as matches on timing more than on character.
- Spirit (Gusev crater) and Perseverance (Jezero crater) share 7 of their 10 twins. Their dust years look alike in the orbital record, so at this resolution the method does not tell those two sites apart.

Full numbers for every site are in [`web/public/data/evidence.json`](web/public/data/evidence.json).

## Evidence, including what is weak

| Check | What it asks | Result across the five sites |
| --- | --- | --- |
| Shuffle baseline | Do real matches beat matches with scrambled months? | Top score 0.88 to 0.91 against a baseline of 0.73 to 0.76 |
| Rover ground truth | Does the orbital record agree with what the rover saw in its own sky? | Correlation 0.94 (InSight), 0.79 (Opportunity), 0.97 (Spirit) |
| Mars-to-Mars self test | Do a site's own neighbours rank top on Mars? | Above 99% of the planet |
| Pressure choice | Does using the 610 Pa product change the ranking? | Rank agreement 0.96 to 0.995 |
| Split years | Do odd and even years give the same twins? | **Moderate: rank agreement 0.56 to 0.75.** Spirit is below our 0.6 line |
| Weight robustness | Do twins stay in the top 50 under random weights? | **No twin reaches our 90% bar**; the best per site are 74 to 88% |
| Storm-year detector | With no list of storms, does it find the known global Mars storms? | Flags MY25, MY28 and MY34 (2001, 2007, 2018) and no Earth year. Our first rule found only one of the three; we replaced it and report both |
| Dust regimes | Do the twins share the Mars site's dust regime? | **Only 2 to 5 of each site's top 10 do.** All five landing sites sit in a regime that covers 46% of Mars and 3% of Earth's dusty land |
| Pre-registration | Did we write expectations before running? | **No.** The panel in the app says so |

The top ten scores for a site sit close together (about 0.85 to 0.89). Read the result as a set of similar regions, not one winner.

## Limits

- **Earth cannot copy Mars.** Thin air, 38% gravity, static-charged dust, finer iron-rich particles, and no rain or dew. Every Test Card lists these.
- **Some twins are wet for half the year.** Yendi, Kindia, Yei and other savanna towns get heavy summer rain. Their test months (January to April) fall in the dry Harmattan season, when dusty air blows off the Sahara, but check local humidity before planning a test. Guntur's window runs into the June monsoon.
- **Dust in the sky is not dust on a panel.** On Mars, wind cleaning mattered as much as dust loading: Spirit and Opportunity were cleaned by gusts, InSight was not. We show a wind tag per twin from MERRA-2 surface wind; it is context, not part of the score.
- **Monthly resolution.** Storminess is measured on monthly means, so short storms are smoothed out.
- **Coarse grids.** Mars cells are 3°; Earth cells are 2.5° × 2° and subsampled, not area-averaged. Match regions, not spots.
- **MERRA-2 is a reanalysis**, part model and part observation.
- **Demand is unproven.** The Mars dust hardware tests we found ran in lab chambers. We did not find a field site picked for its dust climate, but we did not survey every field campaign, so treat this as a lead, not a proven gap.

## Use of AI

AI tools (Claude) were used for background research, for proposing and writing the pipeline and web code, including the regime clustering, the storm-year detector and the three in-app AI features, and for drafting this README. Files written with AI assistance say so in their header comments. All numbers in the app come from the pipeline run on the data above; none were generated by an AI tool. No AI-generated images are used.

**In the app.** Three features call an AI model (Google Gemini) at run time: *Argue against this twin*, *Ask a planning question* and *Plan a field-test campaign*. The model only receives figures produced by the pipeline. Every number it writes is checked against those figures afterwards: a reason that cites an untraceable number is dropped and the count is shown, and an answer that does is flagged. All three are labelled as AI-written in the interface. When the shared key is unavailable the app replays saved runs, labelled as such, and a visitor can use their own key, which stays in their browser.

The third feature is an agent with its own checks; see [The campaign agent](#the-campaign-agent).

**Design.** The campaign panel was designed in Google Stitch and then built to follow that design. The prompt, the generated screen, the exported design and pictures of the built panel are in [`docs/submission/stitch/`](docs/submission/stitch/).

**Prompt testing.** The campaign agent's plan and research prompts were tested by hand in Google AI Studio, on the same model the app calls. The prompts, screenshots and results are in [`docs/submission/ai-studio/`](docs/submission/ai-studio/).

**Review.** Google Antigravity was used to review the whole project before release: security, infrastructure and code optimisation.

The story-mode narration (`web/public/audio/story-*.mp3`) is AI-generated speech, made with ElevenLabs text-to-speech from a script in `pipeline/narrate.py`. Each file carries that statement in its metadata.

## Run it

### The app

The pipeline's output is already in the repository (`web/public/data/`), so the app runs without downloading any NASA data.

Needs Node.js 20.9 or newer and pnpm (`npm install -g pnpm`).

```bash
cd web
pnpm install
pnpm dev                      # open http://localhost:3000
pnpm build && pnpm start      # production build
```

Optional: the three AI features (*Plan a field-test campaign*, *Argue against this twin*, *Ask a planning question*) call Google Gemini. Put a key in `web/.env.local`:

```bash
GOOGLE_GENERATIVE_AI_API_KEY=your-key
```

Without a key, each feature shows a saved example run, labelled as such, and a visitor can paste their own key in the app.

### Deploy on Google Cloud

The hosted app runs as a container on Cloud Run and calls Gemini on Vertex AI with a service account, so it needs no API key. Terraform in [`infra/`](infra/) creates the service, the image repository and the two service accounts; [`infra/README.md`](infra/README.md) has the commands. The script uploads the working folder, so commit first.

```bash
./scripts/deploy.sh    # builds the image with Cloud Build, then rolls it out with Terraform
```

### Rebuild the data from NASA sources

Needs Python 3 and a free NASA Earthdata login in `~/.netrc` (https://urs.earthdata.nasa.gov).

```bash
python3 -m venv .venv && .venv/bin/pip install earthaccess xarray netCDF4 numpy scipy pillow reverse_geocoder pycountry
.venv/bin/python pipeline/earth_fetch.py        # MERRA-2 monthly dust, 1999-2022
.venv/bin/python pipeline/earth_fetch.py wind   # MERRA-2 monthly surface wind, 2010-2019
# download the 13 dustscenario_MY*.nc files and the three rover tables into data/raw/ (URLs in pipeline/build.py docstring and the Data section above)
.venv/bin/python pipeline/build.py              # writes web/public/data/
.venv/bin/python pipeline/famous_check.py       # adds where the famous analog sites land to evidence.json
```

### Narration, videos and slides (optional)

- `pipeline/narrate.py` and `pipeline/narrate_take.py` regenerate the narration with ElevenLabs. They read `ELEVENLABS_API_KEY` from `web/.env.local`.
- `video/demo.mjs` and `video/demo60.mjs` record the demo videos from a running app with Playwright and ffmpeg. `deck/build.js` builds the slides with pptxgenjs. Each script sets `ROOT` to the author's folder at the top; change it to your clone first.

## Team

- Munsif Ali Misri
- Salman Khan
- Mansoor Rehman

## Licence

Code: MIT. Derived data in `web/public/data/`: CC BY-SA 3.0, as required by the Mars dust climatology.
