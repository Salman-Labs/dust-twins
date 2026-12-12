// AI campaign planner: turns a team's goal into a field-test plan for Mars dust hardware.
// Plan -> research (tool loop) -> draft -> critique (a separate sceptic) -> revise (tool loop) -> write -> verify in code.
// Every phase is a real step with its own model call(s); the stream shows each one as it happens.
//
// Grounding is the same as the other modes: the model only sees figures from the data and the live forecast,
// every number it writes is checked in code, and anything that fails is sent back for a rewrite or reported.
import type { CampaignEvent, CampaignPhase, CampaignPlan, DayOutlook, Objection, Pick } from "@/lib/campaign-types";
import { LIMITS, MONTHS, SCOPE, SITES, TOOLS, TWINS, allowedNumbers, checkFacts, found, gemini, modelUsed, runTool, siteFacts, twinBrief, twinFacts, untraceable } from "./core";

/* eslint-disable @typescript-eslint/no-explicit-any */
const SITE_IDS = Object.keys(TWINS);
const GEN = { temperature: 0.3, thinkingConfig: { thinkingLevel: "low" } };

// ---------- countries (matched in code, never by the model) ----------

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z' ]/g, "").trim();
const ALIAS: Record<string, string> = { turkey: "turkiye", "ivory coast": "cote d'ivoire", "car": "central african republic" };
const countryKey = (s: string) => ALIAS[norm(s)] ?? norm(s);
const ALL_COUNTRIES = [...new Set(Object.values(TWINS).flat().map((t) => t.country as string))].sort();
const inAllowed = (country: string, allowed: string[]) => !allowed.length || allowed.some((a) => countryKey(a) === countryKey(country));

// ---------- live conditions (Open-Meteo; only coordinates leave the server) ----------

const liveCache = new Map<string, { at: number; value: any }>();
const r1 = (v: number) => Math.round(v * 10) / 10, r2 = (v: number) => Math.round(v * 100) / 100;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

async function liveConditions(a: any): Promise<any> {
  const t = TWINS[a?.site]?.[(a?.rank | 0) - 1];
  if (!t) return { error: !TWINS[a?.site] ? "unknown site" : "rank must be 1 to 10" };
  const where = `latitude=${t.lat}&longitude=${t.lon}`, ck = `${t.lat},${t.lon}`;
  let raw = liveCache.get(ck);
  if (!raw || Date.now() - raw.at > 30 * 60_000) {
    try {
      const get = async (url: string) => { const r = await fetch(url, { signal: AbortSignal.timeout(8_000) }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
      const [aq, wx] = await Promise.all([
        get(`https://air-quality-api.open-meteo.com/v1/air-quality?${where}&hourly=dust,aerosol_optical_depth&forecast_days=7&timezone=auto`),
        get(`https://api.open-meteo.com/v1/forecast?${where}&daily=wind_speed_10m_max,wind_gusts_10m_max,precipitation_sum&forecast_days=7&timezone=auto`),
      ]);
      if (!wx?.daily?.time?.length || !aq?.hourly?.time?.length) throw new Error("empty");
      raw = { at: Date.now(), value: { aq, wx } };
      liveCache.set(ck, raw);
      if (liveCache.size > 200) liveCache.clear();
    } catch (e) {
      console.error("open-meteo", e instanceof Error ? e.message : e);
      return { error: "live forecast unavailable" };
    }
  }
  const { aq, wx } = raw.value, d = wx.daily, h = aq.hourly;
  const days = (d.time as string[]).map((date, i) => {
    const idx = (h.time as string[]).flatMap((x, j) => (x.startsWith(date) ? [j] : []));
    const dust = idx.map((j) => h.dust[j]).filter((v) => typeof v === "number"), aod = idx.map((j) => h.aerosol_optical_depth[j]).filter((v) => typeof v === "number");
    const md = mean(dust), ma = mean(aod), gust = d.wind_gusts_10m_max[i] ?? null, rain = d.precipitation_sum[i] ?? null;
    return {
      date, max_wind_kmh: d.wind_speed_10m_max[i] ?? null, max_gust_kmh: gust, rain_mm: rain,
      dust_mean: md === null ? null : r1(md), dust_max: dust.length ? r1(Math.max(...dust)) : null, aerosol_optical_depth_mean: ma === null ? null : r2(ma),
      // the lite model misreads thresholds, so each day is also put in words here
      in_words: {
        rain: rain === null ? "no rain data" : rain >= 0.5 ? "wet" : "dry",
        gusts: gust === null ? "no gust data" : gust >= 50 ? "strong gusts, a hazard" : gust >= 30 ? "breezy" : "light",
        dust_in_air: md === null ? "no dust forecast for this day" : md >= 100 ? "high" : md >= 20 ? "moderate" : "low",
      },
    };
  });
  const today = days[0].date, thisMonth = MONTHS[Number(today.slice(5, 7)) - 1];
  return {
    place: t.place, country: t.country, test_months: t.test_months, today, this_month: thisMonth,
    this_month_is_a_recommended_test_month: t.test_months.includes(thisMonth),   // computed here, not by the model
    units: { wind_and_gust: "km/h", rain: "mm", dust: "micrograms per cubic metre near the ground" },
    days, source: "Open-Meteo weather and air-quality forecast (dust and aerosol optical depth from the CAMS global forecast, Copernicus)",
  };
}

function foundLive(r: any): string {
  if (r?.error) return String(r.error);
  const gust = Math.max(...r.days.map((x: any) => x.max_gust_kmh ?? 0)), wet = r.days.filter((x: any) => (x.rain_mm ?? 0) > 0).length;
  return `${r.place}: ${r.days.length}-day forecast, strongest gust ${gust} km/h, rain on ${wet} day${wet === 1 ? "" : "s"}; ${r.this_month} is ${r.this_month_is_a_recommended_test_month ? "" : "not "}a recommended test month`;
}

const CAMPAIGN_TOOLS = [{ functionDeclarations: [
  ...TOOLS[0].functionDeclarations.filter((f) => f.name !== "show"),
  { name: "get_live_conditions", description: "The 7-day weather and dust forecast at one Earth twin (wind, gusts, rain, dust near the ground), and whether this month is one of its recommended test months.",
    parameters: { type: "OBJECT", required: ["site", "rank"], properties: { site: { type: "STRING", enum: SITE_IDS }, rank: { type: "INTEGER" } } } },
] }];

// ---------- the agent ----------

const PLANNER = SCOPE + " You are the planner of a field-test campaign. You work in steps, look facts up with the tools before deciding, and keep to the team's constraints.";
const SCEPTIC = SCOPE + " You are a sceptical reviewer. You did not write the plan you are shown; your job is to find what could make it fail.";

const pickOf = (site: string, rank: number): Pick | null => {
  const t = TWINS[site]?.[rank - 1];
  return t ? { site, rank, place: t.place, country: t.country } : null;
};
const monthsOk = (ms: unknown) => (Array.isArray(ms) ? ms.map(String).filter((m) => MONTHS.includes(m)) : []);
/** Booleans and nulls as words, so the model explains a fact instead of copying "false" or "null". */
const SAID: Record<string, [string, string]> = {   // yes/no facts the model tends to copy as "is no": say them as sentences instead
  same_dust_regime_as_site: ["this twin is in the same dust regime as the Mars site", "this twin is in a different dust regime from the Mars site"],
  beats_shuffled_baseline: ["this twin scores above the shuffled baseline", "this twin does not score above the shuffled baseline"],
  inside_allowed_countries: ["inside the countries the team can travel to", "outside the countries the team can travel to"],
  this_month_is_a_recommended_test_month: ["this month is one of the recommended test months", "this month is not one of the recommended test months"],
};
const words = (o: unknown, k = ""): unknown => (typeof o === "boolean" ? (SAID[k]?.[o ? 0 : 1] ?? (o ? "yes" : "no")) : o === null ? "none"
  : Array.isArray(o) ? o.map((x) => words(x))
  : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([key, v]) => (key === "expectations_registered_before_the_run"
    ? ["note_on_expectations", "No expectations were written down before the analysis ran, so no result was predicted in advance."] : [key, words(v, key)]))) : o);
const text = (out: any) => out.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("") ?? "";
/** The number check cannot see a real figure given the wrong name, so the two named parts are checked outright:
 *  a sentence about the weakest (or strongest) part of the match must carry that twin's real value. */
function misnamed(s: string, t: any): string[] {
  const vals = Object.values(t.components as Record<string, number>), lo = String(Math.min(...vals)), hi = String(Math.max(...vals));
  return s.split(/(?<=[.!?])\s+|\n/).flatMap((x) => [
    ...(/weakest/i.test(x) && /\d/.test(x) && !x.includes(lo) ? [`A sentence names the weakest part of the match with the wrong figure; for ${t.place} it is ${lo}.`] : []),
    ...(/strongest/i.test(x) && /\d/.test(x) && !x.includes(hi) ? [`A sentence names the strongest part of the match with the wrong figure; for ${t.place} it is ${hi}.`] : []),
  ]);
}
/** Interim reasons are shown to the user too: drop any sentence that cites a figure the agent never saw. */
const traceable = (s: string, ok: Set<number>, fallback: string) =>
  s.split(/(?<=[.!?])\s+/).filter((x) => untraceable(x, ok).length === 0).join(" ").trim() || fallback;   // split after a full stop and a space, so decimals stay whole

/** Streams one CampaignEvent per line (NDJSON), from the plan to the checked final plan. */
export function campaign(key: string, goal: string) {
  const t0 = Date.now(), stats = { modelCalls: 0, toolCalls: 0, figuresChecked: 0, rewrites: 0, seconds: 0 };
  const seen: unknown[] = [goal, LIMITS];                        // everything the agent saw; the number check uses all of it
  const gathered: { tool: string; args: any; result: any }[] = [];
  const live = new Map<string, any>();                          // site:rank -> live result
  const enc = new TextEncoder();

  const call = (body: unknown) => { stats.modelCalls++; return gemini(key, body); };
  async function json(system: string, contents: any[], schema: unknown, maxOutputTokens = 3000) {
    for (let attempt = 0; attempt < 2; attempt++) {   // the model occasionally returns malformed JSON
      const out = await call({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { ...GEN, maxOutputTokens, responseMimeType: "application/json", responseSchema: schema } });
      const raw = text(out);
      try { return { parsed: JSON.parse(raw), raw }; } catch { console.error("campaign: unparseable", out.candidates?.[0]?.finishReason, raw.length); }
    }
    throw new Error("upstream");
  }
  const user = (s: string) => [{ role: "user", parts: [{ text: s }] }];

  const stream = new ReadableStream({
    async start(ctrl) {
      const send = (o: CampaignEvent) => ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      const phase = (p: CampaignPhase, t: string) => send({ type: "phase", phase: p, text: t });
      let allowed: string[] = [];

      async function tool(p: CampaignPhase, name: string, args: any) {
        stats.toolCalls++;
        let result: any = name === "get_live_conditions" ? await liveConditions(args) : runTool(name, args);
        if (name === "get_twins" && Array.isArray(result) && allowed.length)   // stated outright so the model never matches countries itself
          result = result.map((t: any) => ({ ...t, inside_allowed_countries: inAllowed(t.country, allowed) }));
        if (name === "get_live_conditions" && !result.error) live.set(`${args.site}:${args.rank | 0}`, result);
        send({ type: "step", phase: p, tool: name, args: args ?? {}, found: name === "get_live_conditions" ? foundLive(result) : found(name, args, result) });
        seen.push(result);
        gathered.push({ tool: name, args, result });
        return result;
      }

      /** Function-calling loop; keeps the model's turns verbatim so thought signatures survive. Returns its closing text. */
      async function loop(p: CampaignPhase, system: string, contents: any[], cap: number) {
        for (let turn = 0; turn < cap; turn++) {
          const out = await call({ systemInstruction: { parts: [{ text: system }] }, contents, tools: CAMPAIGN_TOOLS, generationConfig: { ...GEN, maxOutputTokens: 3000 } });
          const content = out.candidates?.[0]?.content;
          if (!content?.parts) throw new Error("upstream");
          const calls = content.parts.filter((x: any) => x.functionCall);
          contents.push(content);
          if (!calls.length) return content.parts.map((x: any) => x.text ?? "").join("").trim();
          const parts = [];
          for (const c of calls) {
            const { name, args } = c.functionCall;
            parts.push({ functionResponse: { name, response: { result: await tool(p, name, args) } } });
          }
          contents.push({ role: "user", parts });
        }
        return "";   // cap reached: carry on with what was gathered
      }

      try {
        // ---- 1. plan ----
        phase("plan", "Reading the goal and planning the steps");
        const { parsed: plan } = await json(SCOPE + " You plan field-test campaigns. Decide what the team is asking and how you will work it out.", user(
          `GOAL: ${goal}\n\n` +
          `Mars landing sites (id: lander, place): ${SITES.map((s) => `${s.id}: ${s.name}, ${s.place}`).join("; ")}.\n` +
          `Countries that have Earth twins in the data: ${ALL_COUNTRIES.join(", ")}.\n\n` +
          "Is this goal about testing Mars solar or dust hardware (or planning such a test) on Earth? If not, set in_scope to false. " +
          "Set `site` to the Mars site id the goal points at (a lander or mission with a site like it), or 'none' if it names none. " +
          "`understanding`: one plain sentence saying what the team wants. `constraints`: each limit in the goal as a short plain phrase, for example 'Only inside Pakistan' or 'Two weeks'. " +
          "`allowed_countries`: if the goal limits where the team can travel, the countries it allows, spelled as in the list above when they appear there; otherwise an empty list. " +
          "`steps`: four to six short steps you will take, in order, using lookups of the Mars sites, their ten Earth twins, a twin's detail, the method checks and the live 7-day forecast at a twin."), {
          type: "OBJECT", required: ["in_scope", "site", "understanding", "constraints", "allowed_countries", "steps"], properties: {
            in_scope: { type: "BOOLEAN" }, site: { type: "STRING", enum: [...SITE_IDS, "none"] }, understanding: { type: "STRING" },
            constraints: { type: "ARRAY", items: { type: "STRING" } }, allowed_countries: { type: "ARRAY", items: { type: "STRING" } }, steps: { type: "ARRAY", items: { type: "STRING" } } } }, 1500);
        if (!plan.in_scope) { send({ type: "refused", text: "I only plan field tests of Mars solar or dust hardware at Dust Twins sites. Tell me what you want to test and any limits on travel or time." }); return ctrl.close(); }
        allowed = Array.isArray(plan.allowed_countries) ? plan.allowed_countries.map(String).filter(Boolean) : [];
        const siteId: string | null = TWINS[plan.site] ? plan.site : null;
        const steps = (Array.isArray(plan.steps) ? plan.steps.map(String) : []).slice(0, 6);
        const constraints = Array.isArray(plan.constraints) ? plan.constraints.map(String) : [];
        send({ type: "plan", understanding: String(plan.understanding ?? ""), constraints, steps });
        // which twins meet the travel limit, worked out in code and handed to the model as a stated fact
        const fits = allowed.length ? SITE_IDS.flatMap((s) => TWINS[s].flatMap((t, i) => (inAllowed(t.country, allowed) ? [{ site: s, rank: i + 1, place: t.place, country: t.country }] : []))) : null;
        const fitsLine = fits === null ? "The goal sets no limit on countries." : fits.length
          ? `Twins inside the allowed countries (${allowed.join(", ")}): ${fits.map((f) => `${f.site} rank ${f.rank}, ${f.place}`).join("; ")}.`
          : `No twin of any Mars site is inside the allowed countries (${allowed.join(", ")}); the plan must say so plainly and offer the nearest option.`;
        const planBrief = `GOAL: ${goal}\nYOUR UNDERSTANDING: ${plan.understanding}\nCONSTRAINTS: ${constraints.join("; ") || "none"}\n${fitsLine}\n` +
          `MARS SITE: ${siteId ? siteId : "the goal names none; you must choose one and say why"}\nYOUR STEPS: ${steps.join(" | ")}`;

        // ---- 2. research ----
        phase("research", "Looking up sites, twins, checks and the live forecast");
        const research: any[] = user(planBrief + "\n\nCarry out your steps now with the tools. Look up the twins of the site, the detail of the twin or twins that fit the constraints best, the method checks, and the live forecast for your likely pick. " +
          "When you have enough, reply in two or three plain sentences with the twin you lean towards and why.");
        await loop("research", PLANNER, research, 8);
        if (!gathered.some((g) => g.tool === "get_twins")) await tool("research", "get_twins", { site: siteId ?? "insight" });   // never draft blind

        // ---- 3. draft ----
        phase("draft", "Drafting a first pick");
        const { parsed: dr } = await json(PLANNER, user(planBrief + "\n\nEVERYTHING YOU LOOKED UP:\n" + JSON.stringify(gathered.map(({ tool, args, result }) => ({ tool, args, result }))) + "\n\n" +
          "Draft your pick: the Mars site id and the twin rank, the recommended test months (three-letter names, from the twin's test months), a backup twin (site and rank; rank 0 if none), and a reason of at most 50 words. " +
          "If twins inside the allowed countries are listed above, pick one of them. If the goal named no site, say in the reason why you chose this one. Copy any figure exactly from what you looked up."), {
          type: "OBJECT", required: ["site", "rank", "months", "backup_site", "backup_rank", "reason"], properties: {
            site: { type: "STRING", enum: SITE_IDS }, rank: { type: "INTEGER" }, months: { type: "ARRAY", items: { type: "STRING", enum: MONTHS } },
            backup_site: { type: "STRING", enum: SITE_IDS }, backup_rank: { type: "INTEGER" }, reason: { type: "STRING" } } }, 1500);
        let draftPick = pickOf(dr.site, dr.rank | 0);
        if (!draftPick) {   // a pick that is not a real twin falls back to the best twin that fits, so the run can go on
          const f = fits?.find((x) => !siteId || x.site === siteId) ?? fits?.[0];
          draftPick = f ? pickOf(f.site, f.rank)! : pickOf(siteId ?? "insight", 1)!;
        }
        const draftMonths = monthsOk(dr.months).length ? monthsOk(dr.months) : TWINS[draftPick.site][draftPick.rank - 1].test_months;
        const dTwin = TWINS[draftPick.site][draftPick.rank - 1];
        send({ type: "draft", pick: draftPick, months: draftMonths, reason: traceable(String(dr.reason ?? ""), allowedNumbers(seen), `${draftPick.place} is twin rank ${draftPick.rank} with a match of ${dTwin.score}.`) });

        // ---- 4. critique (fresh context, separate role) ----
        phase("critique", "A separate sceptic attacks the draft");
        const dsite = SITES.find((s) => s.id === draftPick.site);
        const cFacts = {
          goal, constraints, mars_site: siteFacts(dsite), earth_twin: twinFacts(TWINS[draftPick.site][draftPick.rank - 1], draftPick.rank - 1),
          method_checks: checkFacts(draftPick.site), live_forecast_at_twin: live.get(`${draftPick.site}:${draftPick.rank}`) ?? "not looked up",
          twins_inside_allowed_countries: fits, what_earth_cannot_copy: LIMITS,
        };
        const { parsed: cr } = await json(SCEPTIC, user(
          "FACTS:\n" + JSON.stringify(words(cFacts)) + "\n\nDRAFT PLAN: test at " + `${draftPick.place} (twin rank ${draftPick.rank} of the ${draftPick.site} site) in ${draftMonths.join(", ")}. Reason given: ${dr.reason}\n\n` +
          "Attack this draft. Give up to four objections, strongest first, each with a severity: 'blocking' if the plan cannot work as written, 'serious' if it weakens the test a lot, 'minor' otherwise. " +
          "Each objection must rest on one or two specific figures from FACTS and must say what that means for the team's field test. Check the plan against the team's constraints too. " +
          "Copy figures exactly; you may write a share between 0 and 1 as a percentage, but do no other arithmetic and state no figure that is not in FACTS. " +
          "Write for a field engineer in plain words: never write a field name or anything with an underscore, describe what the figure measures instead. " +
          "Keep each title under 8 words and each detail under 45 words. " +
          "Prefer the weakest evidence: low agreement between odd and even years, a different dust regime or wind, the month that strays most often, the weakest part of the match (use the one FACTS names; do not work it out yourself), no expectations registered before the run. " +
          "The test months are a window to choose the trip from, not the length of the trip: a short trip inside them is fine, so do not object to that. Do object if the team cannot reach the twin or if its time limit rules out the recommended months. " +
          "Never write true, false, null, 'is no', 'is yes', 'set to' or 'listed as'; say what the fact means in a normal sentence. " +
          "Never say one figure is higher or lower than another unless FACTS says so. " +
          "In `figures`, list each figure you used as a short plain label and its value, for example 'Split-years agreement: 0.67'."), {
          type: "OBJECT", required: ["objections"], properties: { objections: { type: "ARRAY", items: { type: "OBJECT", required: ["title", "detail", "severity", "figures"], properties: {
            title: { type: "STRING" }, detail: { type: "STRING" }, severity: { type: "STRING", enum: ["blocking", "serious", "minor"] }, figures: { type: "ARRAY", items: { type: "STRING" } } } } } } }, 3000);
        const cOk = allowedNumbers([cFacts, seen]);
        const all: Objection[] = (cr.objections ?? []).slice(0, 4).map((o: any) => ({ title: String(o.title ?? ""), detail: String(o.detail ?? ""), severity: ["blocking", "serious", "minor"].includes(o.severity) ? o.severity : "minor", figures: (o.figures ?? []).map(String) }));
        const objections = all.filter((o) => untraceable(`${o.title} ${o.detail} ${o.figures.join(" ")}`, cOk).length === 0 && misnamed(`${o.title}. ${o.detail}\n${o.figures.join("\n")}`, dTwin).length === 0);
        stats.figuresChecked += all.reduce((n, o) => n + (`${o.title} ${o.detail} ${o.figures.join(" ")}`.match(/\d+(?:\.\d+)?/g) ?? []).length, 0);
        seen.push(cFacts);
        send({ type: "critique", objections, removed: all.length - objections.length });

        // ---- 5. revise: the planner weighs the objections, may look again, then decides ----
        phase("revise", "Weighing the objections and deciding whether to change the pick");
        // the other twins of the same site that meet the constraints, each compared with the draft in code
        const dt = TWINS[draftPick.site][draftPick.rank - 1];
        const alts = TWINS[draftPick.site].flatMap((t, i) => (i + 1 === draftPick.rank || !inAllowed(t.country, allowed) ? [] : [
          `rank ${i + 1}, ${t.place}: match ${t.score} (${t.score > dt.score ? "higher than" : t.score < dt.score ? "lower than" : "same as"} the draft), ` +
          `${t.same_regime ? "same" : "different"} dust regime as the Mars site (draft: ${dt.same_regime ? "same" : "different"}), winds ${t.wind_tag} (draft: ${dt.wind_tag}), test months ${t.test_months.join(", ")}`])).slice(0, 9);
        const altLine = `OTHER TWINS OF THIS SITE THAT MEET THE CONSTRAINTS (compared for you):\n${alts.length ? alts.join("\n") : "none"}`;
        seen.push(altLine);
        const ask = "A separate reviewer raised these objections to your draft (" + `${draftPick.place}, ${draftPick.site} rank ${draftPick.rank}, ${draftMonths.join(", ")}` + "):\n" +
          (objections.length ? objections.map((o, i) => `${i + 1}. [${o.severity}] ${o.title}: ${o.detail}`).join("\n") : "none that survived the figure check") +
          `\n\n${altLine}\n\nYou may look up any of these twins and its live forecast first (a few lookups at most). ` +
          "Then decide on the facts; either answer is fine. Change the pick if another twin avoids a blocking or serious objection, or fits what the team asked for better, at a fair cost in match score. " +
          "Keep it if the objections apply just as much to the others, are minor, or the others cost too much. Reply in two plain sentences with your decision and why.";
        const last = research[research.length - 1];
        if (last?.role === "user") last.parts.push({ text: ask }); else research.push(...user(ask));   // never two user turns in a row
        const said = await loop("revise", PLANNER, research, 4);
        const { parsed: dec } = await json(PLANNER, user(planBrief + `\n\nYOUR DRAFT: ${draftPick.site} rank ${draftPick.rank} (${draftPick.place}), months ${draftMonths.join(", ")}.\n` +
          "OBJECTIONS:\n" + JSON.stringify(objections) + `\n\n${altLine}` + "\n\nEVERYTHING YOU LOOKED UP:\n" + JSON.stringify(gathered) + `\n\nWHAT YOU DECIDED, IN YOUR WORDS: ${said || "(no words)"}\n\n` +
          "State your decision as data: the site id and rank you now pick (the same as the draft if you keep it), the test months, and a plain reason of at most 40 words that answers the objections."), {
          type: "OBJECT", required: ["site", "rank", "months", "reason"], properties: {
            site: { type: "STRING", enum: SITE_IDS }, rank: { type: "INTEGER" }, months: { type: "ARRAY", items: { type: "STRING", enum: MONTHS } }, reason: { type: "STRING" } } }, 1000);
        const decided = pickOf(dec.site, dec.rank | 0) ?? draftPick;
        const changed = decided.site !== draftPick.site || decided.rank !== draftPick.rank;
        const decidedMonths = monthsOk(dec.months).length ? monthsOk(dec.months) : changed ? TWINS[decided.site][decided.rank - 1].test_months : draftMonths;
        send({ type: "revision", changed, from: draftPick, to: decided, reason: traceable(String(dec.reason ?? ""), allowedNumbers(seen), changed ? `${decided.place} answers the objections better.` : "The objections apply as much to the other twins that fit.") });

        // ---- 6. write + verify ----
        phase("verify", "Writing the plan and checking every figure");
        let liveNow = live.get(`${decided.site}:${decided.rank}`);
        if (!liveNow) { const r = await tool("verify", "get_live_conditions", { site: decided.site, rank: decided.rank }); liveNow = r.error ? null : r; }
        const fTwin = TWINS[decided.site][decided.rank - 1];
        const backupGuess = pickOf(dr.backup_site, dr.backup_rank | 0);
        const backupHint = backupGuess && !(backupGuess.site === decided.site && backupGuess.rank === decided.rank) ? backupGuess : changed ? draftPick : null;
        const wFacts = {
          goal, constraints, twins_inside_allowed_countries: fits, decided_pick: { ...decided, months: decidedMonths },
          mars_site: siteFacts(SITES.find((s) => s.id === decided.site)), earth_twin: twinFacts(TWINS[decided.site][decided.rank - 1], decided.rank - 1),
          suggested_backup: backupHint ? twinBrief(TWINS[backupHint.site][backupHint.rank - 1], backupHint.rank - 1) : null, suggested_backup_site: backupHint?.site ?? null,
          method_checks: checkFacts(decided.site),
          ...(changed ? { objections_raised_against_the_earlier_draft_pick: { earlier_draft_pick: draftPick.place, objections,
            what_the_change_did: `The pick changed from ${draftPick.place} to ${decided.place}. ${draftPick.place}: ${dTwin.same_regime ? "same" : "different"} dust regime as the Mars site, match ${dTwin.score}, winds ${dTwin.wind_tag}. ` +
              `${decided.place}: ${fTwin.same_regime ? "same" : "different"} dust regime as the Mars site, match ${fTwin.score} (${fTwin.score > dTwin.score ? "higher" : fTwin.score < dTwin.score ? "lower" : "the same"}), winds ${fTwin.wind_tag}.`,
            how_to_use: "These objections were about the earlier draft pick. In the risks, say which of them the change answered and what it cost. Do not state them as facts about the final pick; describe the final pick only from earth_twin above." } }
            : { objections_to_this_pick_that_survived: objections }),
          live_forecast_at_pick: liveNow ?? "unavailable", what_earth_cannot_copy: LIMITS,
        };
        seen.push(wFacts);
        const ok = allowedNumbers(seen);
        const pickSchema = { type: "OBJECT", required: ["site", "rank"], properties: { site: { type: "STRING", enum: SITE_IDS }, rank: { type: "INTEGER" } } };
        const writer: any[] = user("FACTS:\n" + JSON.stringify(words(wFacts)) + "\n\n" +
          "Write the field-test plan for the team. Keep the decided pick and months unless they break the team's constraints. " +
          "`headline`: one sentence, where and when. `backup`: another twin (site and rank) or rank 0 for none. `months`: three-letter names. " +
          "`why`: two or three sentences resting on figures from FACTS. " +
          (liveNow ? "`thisWeek`: label each forecast day go, caution or no-go for the hardware in the goal, with a reason under 15 words, using the day's description in words: " +
            "wet is no-go (rain cleans panels and so spoils a dust test); strong gusts are no-go (a hazard to people and kit); breezy is caution; low dust is caution (little to measure); no dust forecast is caution (cannot tell); a dry day with light gusts and moderate or high dust is go. " +
            "Use only dates from the forecast. Its `summary` must say plainly whether this week falls inside the recommended test months (FACTS states it), because the forecast only covers the coming days. "
            : "The live forecast is unavailable: give `thisWeek` an empty summary and no days. ") +
          "`protocol`: three to five short steps saying what to measure on site. `risks`: two to four, including how the sceptic's objections were handled. " +
          "`confidence` low, medium or high, and `confidenceWhy` in one sentence. `caveat`: one sentence on what Earth cannot copy. " +
          "If no twin is inside the allowed countries, say so plainly in the headline and the risks. " +
          "Copy every figure exactly from FACTS; you may write a share between 0 and 1 as a percentage, but do no other arithmetic. Plain words, no field names, no underscores, no markdown; never write true, false, null, 'is no', 'is yes', 'set to' or 'listed as', say what the fact means in a normal sentence.");
        const schema = { type: "OBJECT", required: ["headline", "pick", "backup", "months", "why", "thisWeek", "protocol", "risks", "confidence", "confidenceWhy", "caveat"], properties: {
          headline: { type: "STRING" }, pick: pickSchema, backup: pickSchema, months: { type: "ARRAY", items: { type: "STRING", enum: MONTHS } }, why: { type: "STRING" },
          thisWeek: { type: "OBJECT", required: ["summary", "days"], properties: { summary: { type: "STRING" }, days: { type: "ARRAY", items: { type: "OBJECT", required: ["date", "verdict", "reason"], properties: {
            date: { type: "STRING" }, verdict: { type: "STRING", enum: ["go", "caution", "no-go"] }, reason: { type: "STRING" } } } } } },
          protocol: { type: "ARRAY", items: { type: "STRING" } }, risks: { type: "ARRAY", items: { type: "STRING" } },
          confidence: { type: "STRING", enum: ["low", "medium", "high"] }, confidenceWhy: { type: "STRING" }, caveat: { type: "STRING" } } };

        let final: CampaignPlan | null = null, leftover: string[] = [], leftProblems: string[] = [];
        for (let attempt = 1; attempt <= 3; attempt++) {
          const { parsed: w, raw } = await json(PLANNER, writer, schema, 4000);
          const { plan: p, unverified, problems, checked } = verify(w);
          send({ type: "verify", attempt, checked, unverified, problems });
          final = p; leftover = unverified; leftProblems = problems;
          if (attempt === 3 || (!unverified.length && !problems.length)) { stats.figuresChecked += checked; break; }
          stats.rewrites++;
          writer.push({ role: "model", parts: [{ text: raw }] }, ...user("Your plan failed the check. " +
            (unverified.length ? `These figures are not in FACTS: ${unverified.join(", ")}. Remove them or copy the exact figure from FACTS. ` : "") +
            (problems.length ? `Problems: ${problems.join(" ")} ` : "") + "Rewrite the whole plan with these fixed."));
        }

        function verify(w: any) {
          const problems: string[] = [];
          let pick = pickOf(w?.pick?.site, w?.pick?.rank | 0);
          if (!pick) { problems.push(`The pick (${w?.pick?.site} rank ${w?.pick?.rank}) is not one of the ten twins of a Mars site.`); pick = decided; }
          const sitesFits = TWINS[pick.site].some((t) => inAllowed(t.country, allowed));
          if (allowed.length && sitesFits && !inAllowed(pick.country, allowed))
            problems.push(`The pick ${pick.place} is in ${pick.country}, but the goal only allows ${allowed.join(", ")}, and this site has a twin there.`);
          let backup: Pick | null = null;
          if ((w?.backup?.rank | 0) > 0) {
            backup = pickOf(w.backup.site, w.backup.rank | 0);
            if (!backup) problems.push(`The backup (${w.backup.site} rank ${w.backup.rank}) is not a real twin.`);
          }
          const dates = new Set<string>((liveNow?.days ?? []).map((x: any) => x.date));
          const days: DayOutlook[] = liveNow ? (w?.thisWeek?.days ?? []).filter((x: any) => dates.has(String(x.date))).map((x: any) => ({ date: String(x.date), verdict: ["go", "caution", "no-go"].includes(x.verdict) ? x.verdict : "caution", reason: String(x.reason ?? "") })) : [];
          if (liveNow && !days.length) problems.push("The forecast has days but the plan labels none of them.");
          const months = monthsOk(w?.months).length ? monthsOk(w.months) : decidedMonths;
          const plan: CampaignPlan = {
            headline: String(w?.headline ?? ""), pick, backup, months, why: String(w?.why ?? ""),
            thisWeek: liveNow ? { summary: String(w?.thisWeek?.summary ?? ""), days, source: liveNow.source } : null,
            protocol: (w?.protocol ?? []).map(String).slice(0, 5), risks: (w?.risks ?? []).map(String).slice(0, 4),
            confidence: ["low", "medium", "high"].includes(w?.confidence) ? w.confidence : "low", confidenceWhy: String(w?.confidenceWhy ?? ""), caveat: String(w?.caveat ?? ""),
          };
          const texts = [plan.headline, plan.why, plan.thisWeek?.summary ?? "", ...days.map((x) => x.reason), ...plan.protocol, ...plan.risks, plan.confidenceWhy, plan.caveat].join("\n");
          const checked = (texts.match(/\d+(?:\.\d+)?/g) ?? []).length;
          // raw data words ("false", "null", field names) mean the writer copied a field instead of explaining it
          const jargon = [...new Set(texts.match(/\b(?:true|false|null|undefined)\b|\bis (?:no|yes|none)(?=[.,;:!?]|$)|\b[a-z]+_[a-z_]+\b/gi) ?? [])];
          problems.push(...new Set(misnamed(texts, TWINS[pick.site][pick.rank - 1])));
          if (jargon.length) problems.push(`Plain words: replace ${jargon.map((j) => `'${j}'`).join(", ")} with what the fact means.`);
          return { plan, unverified: [...new Set(untraceable(texts, ok))], problems, checked };
        }

        // ---- 7. final ----
        const out = final!, m = MONTHS.indexOf(out.months[0]) + 1;
        stats.seconds = Math.round((Date.now() - t0) / 1000);
        send({ type: "final", mode: "campaign", plan: out, action: { site: out.pick.site, rank: out.pick.rank, ...(m ? { month: m } : {}) }, stats,
          unverified: [...leftover, ...leftProblems], model: modelUsed(key) });   // never hide what failed the check
        ctrl.close();
      } catch (e) {
        const msg = e instanceof Error ? e.message : "";
        send({ type: "error", error: ["quota", "badkey"].includes(msg) ? msg : "upstream" });
        ctrl.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
