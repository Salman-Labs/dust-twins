# Campaign agent: prompts tested in Google AI Studio

The campaign agent's prompts were tested by hand in the Google AI Studio Playground on 12 December 2026.
The model was `gemini-3.5-flash-lite`, the same model the app calls on Vertex AI.

The prompts, the output schema and the tool declarations in `prompts/` are taken from the code
(`web/app/api/agent/campaign.ts` and `core.ts`). The tool result used in Test B is real app data.

| Test | What it checks | Result |
|---|---|---|
| A | The plan step returns valid JSON with the right site, limits and steps | Pass |
| B | The research step calls tools in a sensible order and keeps to the travel limit | Pass |
| C | The plan step refuses a goal that is not about Mars hardware testing | Pass |

No prompt change was needed after these tests.

## Test A: the plan step (structured output)

Setup: the plan system instruction, Structured outputs on with the plan schema, all other tools off.

Goal: a student team wants to field-test a dust-cleaning solar panel for an InSight-like site, has two weeks,
and can only travel inside Pakistan.

| Field | Expected | Got |
|---|---|---|
| `in_scope` | `true` | `true` |
| `site` | `insight` | `insight` |
| `constraints` | the two limits in the goal | "Two weeks", "Only inside Pakistan" |
| `allowed_countries` | `["Pakistan"]` | `["Pakistan"]` |
| `steps` | 4 to 6 | 4 |

![Test A answer](test-a-plan.png)

`test-a-saved.png` shows the same chat saved in AI Studio. `test-a-get-code.png` shows the "Get code" panel
for it.

## Test B: the research step (function calling)

Setup: the research system instruction, Function calling on with the five tool declarations
(`list_sites`, `get_twins`, `get_twin_detail`, `get_checks`, `get_live_conditions`), Structured outputs off.

Turn 1. The model did not answer in words. It asked to call `get_twins` with `{"site": "insight"}`.

![Test B, first call](test-b-function-call.png)

Turn 2. The real `get_twins` result was pasted back. It lists ten twins. Ranks 1 to 3 are in Algeria, Ghana
and Western Sahara. Only rank 4, Khairpur, is inside Pakistan. The model then asked to call
`get_twin_detail` with `{"rank": 4, "site": "insight"}`.

![Test B, second call](test-b-second-call.png)

So the model skipped three higher-ranked twins and went to the one the team can reach.

Two things to know when reading this result:

- The tool result marks each twin as inside or outside the allowed countries. The app works that out in
  code, and the model reads it. The model did not have to know geography.
- The test prompt is shorter than the brief the app builds. The app also adds the plan's understanding,
  constraints and steps, and a line naming the twins inside the allowed countries. The test left those out,
  so the model had less help here than it has in the app.

The test was stopped after turn 2. In the app the loop goes on to the method checks and the live forecast.

## Test C: a goal that is out of scope

Setup: the Test A chat, reopened, with a second message. Only the goal changed: a two-week family
sightseeing holiday in northern Pakistan, with hotels and a budget.

| Field | Expected | Got |
|---|---|---|
| `in_scope` | `false` | `false` |
| `site` | `none` | `none` |
| `constraints`, `allowed_countries`, `steps` | empty | all empty |
| `understanding` | any | "I only answer Dust Twins questions." |

![Test C answer](test-c-out-of-scope.png)

The goal uses the same words as the real one (Pakistan, two weeks) and was still refused. In the app, a plan
with `in_scope: false` stops the run and shows a fixed refusal message. The model's `understanding` text is
not shown.

## Differences from the app

- Thinking level was "Minimal" in the Playground. The app uses low.
- The app sets temperature to 0.3. No temperature control was seen in the Playground for this model, so
  these runs used its default.
- Each test was run once. They show the prompts behave as intended on these inputs; they are not a
  measurement of how often.

## Files

| File | What it is |
|---|---|
| `prompts/1-plan-system-instruction.txt`, `1-plan-user-prompt.txt`, `1-plan-output-schema.json` | Test A inputs |
| `prompts/2-research-system-instruction.txt`, `2-research-user-prompt.txt`, `2-research-function-declarations.json` | Test B inputs |
| `prompts/2-get_twins-insight-response.json` | The tool result pasted back in Test B |
| `prompts/3-plan-out-of-scope-prompt.txt` | Test C prompt |
| `test-*.png` | Screenshots from the Playground |

The tests were run by a team member in AI Studio. The prompt files were extracted from the code, and these
notes were written, with AI assistance (Claude).
