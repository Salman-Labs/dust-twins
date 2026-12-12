// Contract between /api/agent (mode "campaign") and the campaign screen.
// The server streams one CampaignEvent per line (NDJSON), in the order the agent works.

export type CampaignPhase = "plan" | "research" | "draft" | "critique" | "revise" | "verify";

/** One Earth twin of one Mars site. `site` is the Mars site id, `rank` is 1 to 10. */
export type Pick = { site: string; rank: number; place: string; country: string };

export type Objection = { title: string; detail: string; severity: "blocking" | "serious" | "minor"; figures: string[] };

/** The agent's read of one forecast day at the chosen site. `date` is YYYY-MM-DD and always comes from the live data. */
export type DayOutlook = { date: string; verdict: "go" | "caution" | "no-go"; reason: string };

export type CampaignPlan = {
  headline: string;              // one sentence: where and when
  pick: Pick;
  backup: Pick | null;
  months: string[];              // recommended test months, three-letter names
  why: string;                   // two or three sentences resting on figures from the data
  thisWeek: { summary: string; days: DayOutlook[]; source: string } | null;   // null when the live forecast could not be read
  protocol: string[];            // three to five short steps: what to measure on site
  risks: string[];               // two to four, including how the sceptic's objections were handled
  confidence: "low" | "medium" | "high";
  confidenceWhy: string;
  caveat: string;                // what Earth cannot copy
};

export type CampaignStats = { modelCalls: number; toolCalls: number; figuresChecked: number; rewrites: number; seconds: number };

export type CampaignEvent =
  | { type: "phase"; phase: CampaignPhase; text: string }                                     // a phase begins
  | { type: "plan"; understanding: string; constraints: string[]; steps: string[] }           // the agent's own step list
  | { type: "step"; phase: CampaignPhase; tool: string; args: Record<string, unknown>; found: string }   // one tool call and what it returned
  | { type: "draft"; pick: Pick; months: string[]; reason: string }
  | { type: "critique"; objections: Objection[]; removed: number }                            // removed = objections dropped for an untraceable figure
  | { type: "revision"; changed: boolean; from: Pick; to: Pick; reason: string }
  | { type: "verify"; attempt: number; checked: number; unverified: string[]; problems: string[] }   // empty lists mean the attempt passed
  | { type: "final"; mode: "campaign"; plan: CampaignPlan; action: { site: string; rank: number; month?: number }; stats: CampaignStats; unverified: string[]; model: string }
  | { type: "refused"; text: string }                                                         // the goal is not a Dust Twins field-test goal
  | { type: "error"; error: string };                                                         // quota | badkey | rate | upstream
