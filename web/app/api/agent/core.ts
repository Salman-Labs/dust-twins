// Shared pieces of the AI agent routes: the facts the model may see, the number check, the Gemini/Vertex call
// and the read tools. Used by route.ts (challenge, ask) and campaign.ts (campaign planner).
import type { FamousSite } from "@/lib/types";
import evidenceFile from "@/public/data/evidence.json";
import sitesFile from "@/public/data/mars_sites.json";
import tCuriosity from "@/public/data/twins_curiosity.json";
import tInsight from "@/public/data/twins_insight.json";
import tOpportunity from "@/public/data/twins_opportunity.json";
import tPerseverance from "@/public/data/twins_perseverance.json";
import tSpirit from "@/public/data/twins_spirit.json";

/* eslint-disable @typescript-eslint/no-explicit-any */
// Low thinking: with the default, reasoning ate the output budget and replies took 20 to 50 seconds.
const MODEL = "gemini-flash-lite-latest";   // the lite model: several times cheaper and faster, so a public demo can take many visitors
const API = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
export const VERTEX_MODEL = process.env.VERTEX_MODEL || MODEL;
export const SITES: any[] = (sitesFile as any).sites;
export const EV: any = evidenceFile;
export const TWINS: Record<string, any[]> = {
  insight: (tInsight as any).twins, opportunity: (tOpportunity as any).twins, spirit: (tSpirit as any).twins,
  perseverance: (tPerseverance as any).twins, curiosity: (tCuriosity as any).twins,
};
export const REGIMES: any[] = EV.regimes.regimes;
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const LIMITS = [
  "Mars surface pressure is under 1% of Earth's, so wind lifts and drops dust differently",
  "Mars gravity is 38% of Earth's, so dust settles more slowly",
  "Dry Martian dust holds static charge; Earth humidity bleeds it away",
  "Martian dust is finer (about 1.5 micrometres) and iron-rich; Earth dust is coarser and mixed with pollution",
  "There is no rain or dew on Mars; on Earth both clean panels and cement dust onto them",
  "Mars dust is measured in infrared from orbit and Earth dust in visible light from a reanalysis model, so only patterns and ranks are compared",
  "Dust in the sky is not dust on a panel: wind cleaning mattered as much as dust loading on Mars",
  "Storminess is measured on monthly means, so short storms are smoothed out",
];

// ---------- facts the model is allowed to see ----------

export const siteFacts = (s: any) => ({
  id: s.id, lander: s.name, place: s.place, wind_cleaning_on_mars: s.cleaning, note: s.note,
  dust_regime: REGIMES[s.regime].name, regime_share_of_mars: REGIMES[s.regime].mars_share, regime_share_of_earth: REGIMES[s.regime].earth_share,
  share_of_months_stormy: s.storm, haze_rank_on_mars: s.haze, year_to_year_swing: s.var, orbital_data_reliability: s.reliability,
});

export const twinBrief = (t: any, i: number) => ({
  rank: i + 1, place: t.place, country: t.country, match_score: t.score, test_months: t.test_months,
  winds: t.wind_tag, same_dust_regime_as_site: t.same_regime, beats_shuffled_baseline: t.beats_null, known_famous_analog: t.famous,
});

const PART_NAMES: Record<string, string> = { season: "seasonal shape", storminess: "storminess", haze: "usual haze rank", variability: "year-to-year swing" };
function weakest(t: any, strongest = false) {
  const [k, v] = Object.entries(t.components as Record<string, number>).sort((a, b) => (strongest ? b[1] - a[1] : a[1] - b[1]))[0];
  return `${PART_NAMES[k]} at ${v}`;
}

export const twinFacts = (t: any, i: number) => ({
  ...twinBrief(t, i), lat: t.lat, lon: t.lon, dust_regime: REGIMES[t.regime].name,
  match_by_part: { seasonal_shape: t.components.season, storminess: t.components.storminess, usual_haze_rank: t.components.haze, year_to_year_swing: t.components.variability },
  // stated outright so the model never has to compare numbers itself (the lite model gets comparisons wrong)
  weakest_part_of_the_match: weakest(t), strongest_part_of_the_match: weakest(t, true),
  month_that_strays_most_often: MONTHS[t.off_years.indexOf(Math.max(...t.off_years))], years_that_month_strayed: Math.max(...t.off_years),
  earth_year_turned_by_months: t.shift,
  pattern_match_by_month: Object.fromEntries(MONTHS.map((m, j) => [m, t.month_match[j]])),
  years_each_month_strayed_from_normal: Object.fromEntries(MONTHS.map((m, j) => [m, t.off_years[j]])), years_of_record: t.n_years,
  share_of_months_stormy: t.storm, haze_rank_on_earth: t.haze, year_to_year_swing: t.var,
  share_of_random_weightings_in_top_50: t.robust, wind_speed_percentile_among_scored_land: t.wind_pct,
});

export const checkFacts = (id: string) => {
  const e = EV.sites[id];
  return {
    best_score: e.top_score, shuffled_baseline_99th_percentile: e.shuffle.null_p99, top10_above_baseline: e.shuffle.top10_above_null,
    split_years_rank_agreement: e.split_years.spearman, split_years_top50_overlap: e.split_years.top50_overlap,
    mars_neighbours_percentile: e.mars_self_test.neighbour_percentile, pressure_choice_rank_agreement: e.pressure_sensitivity.spearman,
    rover_vs_orbit_correlation: e.rover?.r ?? null, rover_month_stretches_compared: e.rover?.n ?? null,
    top10_in_same_dust_regime: e.same_regime_in_top10, top10_famous_sites: e.famous_in_top10,
    famous_analog_sites: (EV.famous_sites as FamousSite[] | undefined)?.map((f) => ({ name: f.name, earth_cells_scored: f.scored, cells_above_shuffled_baseline: f.above_baseline[id] ?? 0 })) ?? null,
    expectations_registered_before_the_run: "no",
    storm_year_detector: { mars_years_flagged: EV.storm_years.found, known_global_storm_years: EV.storm_years.known, earth_years_flagged: EV.storm_years.earth_flagged },
  };
};

// ---------- number check ----------

export function allowedNumbers(obj: unknown, out = new Set<number>()): Set<number> {
  const add = (v: number) => { for (const d of [0, 1, 2, 3]) { out.add(+v.toFixed(d)); out.add(+(v * 100).toFixed(d)); } };
  if (typeof obj === "number") add(obj);
  else if (typeof obj === "string") for (const m of obj.match(/\d+(?:\.\d+)?/g) ?? []) add(parseFloat(m));
  else if (Array.isArray(obj)) obj.forEach((x) => allowedNumbers(x, out));
  else if (obj && typeof obj === "object") for (const [k, x] of Object.entries(obj)) { allowedNumbers(k, out); allowedNumbers(x, out); }   // names count too ("top 50", "99th percentile")
  return out;
}

/** Numbers in `text` that cannot be traced to the facts. Small whole numbers (counts, months) pass. */
export function untraceable(text: string, ok: Set<number>): string[] {
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).filter((m) => {
    const v = parseFloat(m);
    return !(ok.has(v) || (Number.isInteger(v) && v <= 12));
  });
}

export const modelUsed = (key: string) => (useVertex(key) ? VERTEX_MODEL : MODEL);

// Shared path on Cloud Run: no key from the visitor or the env, but a project, so call Vertex AI with the service account's token.
export const useVertex = (key: string) => !key && !!process.env.GOOGLE_CLOUD_PROJECT;
let vtoken: { value: string; exp: number } | null = null;
async function vertexToken() {
  if (process.env.VERTEX_ACCESS_TOKEN) return process.env.VERTEX_ACCESS_TOKEN;   // local development only; Cloud Run uses the metadata server
  if (vtoken && Date.now() < vtoken.exp) return vtoken.value;
  const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", { headers: { "Metadata-Flavor": "Google" }, signal: AbortSignal.timeout(5_000) });
  if (!r.ok) throw new Error("upstream");
  const j = await r.json();
  vtoken = { value: j.access_token, exp: Date.now() + Math.max(0, j.expires_in - 60) * 1000 };
  return vtoken.value;
}
function vertexUrl() {
  const project = process.env.GOOGLE_CLOUD_PROJECT, loc = process.env.VERTEX_LOCATION || "global";
  const host = loc === "global" ? "aiplatform.googleapis.com" : `${loc}-aiplatform.googleapis.com`;
  return `https://${host}/v1/projects/${project}/locations/${loc}/publishers/google/models/${VERTEX_MODEL}:generateContent`;
}

export async function gemini(key: string, body: unknown) {
  const vertex = useVertex(key);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (vertex) headers.Authorization = `Bearer ${await vertexToken()}`; else headers["x-goog-api-key"] = key;
  const r = await fetch(vertex ? vertexUrl() : API, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(45_000) });
  if (r.status === 429) throw new Error("quota");
  if (!vertex && (r.status === 400 || r.status === 401 || r.status === 403)) throw new Error("badkey");
  if (!r.ok) { console.error(vertex ? "vertex" : "gemini", r.status, (await r.text()).slice(0, 300)); throw new Error("upstream"); }
  return r.json();
}

export const SCOPE = "You work inside Dust Twins, a tool that matches places on Earth to Mars landing sites by how atmospheric dust behaves over a year, to suggest candidate sites and months for testing Mars solar and dust-cleaning hardware. " +
  "Only discuss that. If asked for anything else, say in one sentence that you only answer Dust Twins questions. " +
  "Every figure you state must be copied exactly from the data you are given; never estimate, convert or invent a number. " +
  "These are atmospheric dust-behaviour analogues and candidate test windows, not predictions of dust settling or power loss. " +
  "Write plain sentences with no markdown, no lists and no headings.";

export const TOOLS = [{ functionDeclarations: [
  { name: "list_sites", description: "The five Mars landing sites with their dust fingerprint and dust regime." },
  { name: "get_twins", description: "The ten best Earth twins of a Mars site, ranked, with country, score, test months, winds and regime match.",
    parameters: { type: "OBJECT", required: ["site"], properties: { site: { type: "STRING", enum: Object.keys(TWINS) } } } },
  { name: "get_twin_detail", description: "Everything known about one twin: match by part, month-by-month pattern match, how many years each month strayed from normal.",
    parameters: { type: "OBJECT", required: ["site", "rank"], properties: { site: { type: "STRING", enum: Object.keys(TWINS) }, rank: { type: "INTEGER" } } } },
  { name: "get_checks", description: "Method checks for a site: shuffled baseline, split years, rover ground truth, regimes, storm-year detector. Use it to state how far a result can be trusted.",
    parameters: { type: "OBJECT", required: ["site"], properties: { site: { type: "STRING", enum: Object.keys(TWINS) } } } },
  { name: "show", description: "Point the app at your answer: select a Mars site, optionally one of its twins by rank, optionally a month (1-12). Call this once before your final answer.",
    parameters: { type: "OBJECT", required: ["site"], properties: { site: { type: "STRING", enum: Object.keys(TWINS) }, rank: { type: "INTEGER" }, month: { type: "INTEGER" } } } },
] }];

export function runTool(name: string, a: any): unknown {
  if (name === "list_sites") return SITES.map(siteFacts);
  if (!TWINS[a?.site]) return { error: "unknown site" };
  if (name === "get_twins") return TWINS[a.site].map(twinBrief);
  if (name === "get_twin_detail") { const t = TWINS[a.site][(a.rank | 0) - 1]; return t ? twinFacts(t, (a.rank | 0) - 1) : { error: "rank must be 1 to 10" }; }
  if (name === "get_checks") return { ...checkFacts(a.site), what_earth_cannot_copy: LIMITS };
  if (name === "show") return { shown: true };
  return { error: "unknown tool" };
}

/** What a lookup found, in one plain line, built from the tool result (never from the model). */
export function found(name: string, a: any, result: any): string {
  const lander = SITES.find((x) => x.id === a?.site)?.name ?? "";
  if (name === "list_sites") return `${SITES.length} landing sites, each with its dust fingerprint`;
  if (result?.error) return String(result.error);
  if (name === "get_twins") return `10 twins of ${lander}'s site; the closest is ${result[0].place} at ${result[0].match_score}`;
  if (name === "get_twin_detail") return `${result.place}: match ${result.match_score}, test months ${result.test_months.join(", ")}, winds ${result.winds}`;
  if (name === "get_checks") return `split-years agreement ${result.split_years_rank_agreement}, ${result.top10_above_baseline} of 10 twins above the shuffled baseline` + (result.rover_vs_orbit_correlation ? `, rover agreement ${result.rover_vs_orbit_correlation}` : "");
  if (name === "show") { const t = TWINS[a.site]?.[(a.rank | 0) - 1]; return t ? `${t.place}${a.month ? `, ${MONTHS[a.month - 1]}` : ""}` : `${lander}'s site`; }
  return "";
}
