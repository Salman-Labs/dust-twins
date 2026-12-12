# Campaign panel: designed in Google Stitch

The "Plan a field-test campaign" panel was designed in Google Stitch, then built to follow that design.

| File | What it is |
|---|---|
| `prompt.txt` | The prompt we gave Stitch |
| `campaign-panel-stitch.png` | The screen Stitch generated |
| `stitch-iteration.png` | Stitch working on a refinement: make the "Changed its pick" card stand out, and give each day in the strip an icon and a text label |
| `campaign-panel-stitch-export.html` | The design as exported from Stitch (HTML and CSS) |
| `built-trace.png`, `built-plan.png` | The panel as built in the app, replaying the saved run |

## The screenshots

**The screen Stitch generated**

![The campaign panel as generated in Google Stitch](campaign-panel-stitch.png)

**Stitch working on a refinement**

![Google Stitch refining the design: a louder Changed its pick card, and an icon and label for each day](stitch-iteration.png)

**The panel as built in the app**

![The built panel showing the agent trace](built-trace.png)

![The built panel showing the field-test plan](built-plan.png)

## What the built panel takes from the design

- The header: a small eyebrow line, the title, and the "AI agent · Gemini" pill.
- Section labels in small capitals ("Campaign goal", "Agent trace").
- The full-width orange "Plan the campaign" button.
- The timeline: one circle per step on a line, a Waiting / Working / Done badge, and the "N / 6 complete" counter.
- Lookups in an inset box with a search icon per line.
- Objection cards with a severity badge.
- The "Changed its pick" card as the loudest element of the trace.
- The plan card: pick and backup side by side, months, the seven-day strip, numbered protocol steps, risks and confidence.
- The accent and status colours, with the exact values from the export (`#e5733b`, `#34b887`, `#e09f3e`, `#d95b5b`).

## What it does not take

- **The sample content.** Stitch filled the design with made-up site names, months, lookup lines and a confidence of "0.89". None of that is in the app. The panel shows only what the agent returns.
- **The cool grey background.** The panel keeps the app's warm dark tones, so it still looks like part of Dust Twins.
- **The five-bar confidence meter with a number.** The agent returns low, medium or high, so the panel shows three bars and the word.

The code is in `web/components/Campaign.tsx`; the colours are in `web/app/globals.css`. The code was written with AI assistance (Claude), following the Stitch export.
