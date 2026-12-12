"use client";
// The layout follows the Stitch design in docs/submission/stitch/ (campaign-panel-stitch-export.html); the content is the real agent run.
// The campaign planner: an AI agent takes a goal and returns a field-test plan. The screen shows each stage of its
// work as it happens (plan, research, draft, critique, revise, verify), then the plan itself. Events come from
// /api/agent (mode "campaign") as NDJSON; see lib/campaign-types.ts. A saved run replays through the same rendering.
// Where it draws: the sidebar keeps the goal form and a short summary card. The agent's steps and the plan open in a
// wide sheet over the globes (Sheet), so neither is squeezed into the 380px sidebar.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CampaignEvent, CampaignPhase, CampaignPlan, DayOutlook, Pick } from "@/lib/campaign-types";
import { ERR, Note, OwnKey, TOOL_WORDS, readKey } from "./Planner";

type Ev<T extends CampaignEvent["type"]> = Extract<CampaignEvent, { type: T }>;
type Final = Ev<"final">;

const PHASES: { id: CampaignPhase; label: string }[] = [
  { id: "plan", label: "Makes a plan" },
  { id: "research", label: "Looks things up" },
  { id: "draft", label: "Drafts a pick" },
  { id: "critique", label: "Argues against itself" },
  { id: "revise", label: "Decides whether to change" },
  { id: "verify", label: "Checks every number" },
];
const EXAMPLES = [
  "We are a student team at the Institute of Space Technology in Islamabad. We want to field-test a dust-cleaning solar panel for an InSight-like site. We have two weeks and can only travel inside Pakistan.",
  "We are a university team in Lahore testing a dust-repelling coating for an Opportunity-like site. We have three weeks and can travel inside Pakistan or India.",
  "Our lab wants to test a self-cleaning rover wheel cover for a Perseverance-like site. We have no limit on travel, so pick the best place on Earth.",
];
const RETRY = ["quota", "rate", "nokey", "upstream"];
// [word, badge classes]: the word is always shown, so colour is never the only cue
const SEVERITY = { blocking: ["Blocking", "border-nogo-border bg-nogo-soft text-nogo"], serious: ["Serious", "border-caution-border bg-caution-soft text-caution"], minor: ["Minor", "border-line text-dim"] } as const;
const VERDICT = { go: ["Go", "border-go-border bg-go-soft text-go"], caution: ["Caution", "border-caution-border bg-caution-soft text-caution"], "no-go": ["No-go", "border-nogo-border bg-nogo-soft text-nogo"] } as const;

const phaseOf = (e: CampaignEvent): CampaignPhase | null =>
  e.type === "phase" || e.type === "step" ? e.phase : e.type === "plan" ? "plan" : e.type === "draft" ? "draft" : e.type === "critique" ? "critique" : e.type === "revision" ? "revise" : e.type === "verify" ? "verify" : null;

/** Streams one campaign run. Resolves to an error code, or null when the run ended normally. */
async function campaignStream(goal: string, on: (e: CampaignEvent) => void): Promise<string | null> {
  const own = readKey();
  try {
    const r = await fetch("/api/agent", { method: "POST", headers: { "Content-Type": "application/json", ...(own ? { "x-user-key": own } : {}) }, body: JSON.stringify({ mode: "campaign", goal }) });
    if (!r.ok || !r.body) return (await r.json().catch(() => ({}))).error ?? "upstream";
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      buf += dec.decode(value ?? new Uint8Array(), { stream: !done });
      const lines = buf.split("\n");
      buf = done ? "" : (lines.pop() ?? "");
      for (const line of lines) if (line.trim()) { const e = JSON.parse(line) as CampaignEvent; if (e.type === "error") return e.error; on(e); }
      if (done) return null;
    }
  } catch { return "upstream"; }
}

const place = (p: Pick) => p.place;   // the place name already ends with its country
const day = (d: DayOutlook) => {
  const t = new Date(`${d.date}T00:00:00Z`);
  if (isNaN(t.getTime())) return { wd: d.date, dm: "" };
  return { wd: t.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }), dm: t.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) };
};

function planText(goal: string, p: CampaignPlan, unverified: string[]): string {
  const L: string[] = [p.headline, "", `Goal: ${goal}`, "", `Pick: ${place(p.pick)}`];
  if (p.backup) L.push(`Backup: ${place(p.backup)}`);
  L.push(`Months: ${p.months.join(", ")}`, "", "Why", p.why);
  if (p.thisWeek) {
    L.push("", "This week", p.thisWeek.summary, ...p.thisWeek.days.map((d) => `${d.date}: ${VERDICT[d.verdict][0]}. ${d.reason}`), `Source: ${p.thisWeek.source}`);
  }
  L.push("", "Protocol", ...p.protocol.map((s, i) => `${i + 1}. ${s}`), "", "Risks", ...p.risks.map((s) => `- ${s}`), "", `Confidence: ${p.confidence}. ${p.confidenceWhy}`, "", `Caveat: ${p.caveat}`);
  if (unverified.length) L.push("", `${unverified.length} figure${unverified.length === 1 ? "" : "s"} could not be traced to the data: ${unverified.join(", ")}`);
  return L.join("\n");
}

/* small inline icons, all currentColor so the status classes colour them */
type IP = { s?: number };
const Ico = ({ s = 12, children }: IP & { children: React.ReactNode }) => <svg width={s} height={s} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">{children}</svg>;
const CheckI = ({ s = 10 }: IP) => <Ico s={s}><path d="M3.5 8.5 6.5 11.5 12.5 4.5" strokeWidth="1.8" /></Ico>;
const SearchI = () => <Ico s={11}><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></Ico>;
const ArrowI = () => <Ico s={14}><path d="M3 8h10m0 0L9 4m4 4-4 4" strokeWidth="1.6" /></Ico>;
const SwapI = () => <Ico s={14}><path d="M2.5 5.5h11m0 0-3-3m3 3-3 3M13.5 10.5h-11m0 0 3-3m-3 3 3 3" /></Ico>;
const SparkI = () => <Ico s={11}><path d="M8 1.5 9.8 6.2 14.5 8 9.8 9.8 8 14.5 6.2 9.8 1.5 8 6.2 6.2 8 1.5Z" strokeWidth="1.4" /></Ico>;
const VerdictI = ({ v, s }: { v: DayOutlook["verdict"]; s: number }) => (
  <Ico s={s}>
    {v === "go" ? <><circle cx="8" cy="8" r="6" /><path d="m5.5 8.2 1.7 1.7 3.5-3.6" /></>
      : v === "caution" ? <><path d="M8 2.3 14.2 13.2H1.8L8 2.3Z" /><path d="M8 6.5v3M8 11.4v.2" /></>
      : <><circle cx="8" cy="8" r="6" /><path d="m5.8 5.8 4.4 4.4m0-4.4-4.4 4.4" /></>}
  </Ico>
);

const mono = "num uppercase tracking-[0.06em]";   // mono labels, as in the design
const Label = ({ children }: { children: React.ReactNode }) => <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-mute">{children}</p>;
const H = ({ children }: { children: React.ReactNode }) => <h4 className={`${mono} text-[10px] text-mute`}>{children}</h4>;
const Dim = ({ children }: { children: React.ReactNode }) => <p className="text-[12px] leading-[1.45] text-dim">{children}</p>;
const Wrap = "[overflow-wrap:anywhere]";   // long place names must wrap inside a narrow sidebar

const BADGE = {
  done: ["Done", "border-line bg-surface text-dim", "border-accent-border bg-accent-soft text-accent"],
  working: ["Working", "border-accent-border bg-accent-soft text-accent", "camp-pulse border-accent bg-accent text-bg"],
  waiting: ["Waiting", "border-line text-mute", "border-line bg-bg text-mute"],
} as const;

function PhaseRow({ label, state, last, text, children }: { label: string; state: "waiting" | "working" | "done"; last: boolean; text?: string; children?: React.ReactNode }) {
  const [word, badge, node] = BADGE[state];
  return (
    <li className="relative grid grid-cols-[20px_1fr] gap-x-2.5 pb-3.5 last:pb-0">
      {!last && <span className={`absolute bottom-0.5 left-[9.5px] top-5 w-px ${state === "done" ? "bg-accent/35" : "bg-line"}`} aria-hidden />}
      <span className={`mt-px grid h-[19px] w-[19px] place-items-center rounded-full border ${node}`} aria-hidden>
        {state === "done" ? <CheckI /> : state === "working" ? <svg width="10" height="10" viewBox="0 0 16 16"><circle cx="8" cy="8" r="3" fill="currentColor" /></svg> : <Ico s={10}><circle cx="8" cy="8" r="2" strokeWidth="1.4" /></Ico>}
      </span>
      <div className="min-w-0">
        <div className="flex min-h-[21px] items-center justify-between gap-2">
          <p className={`text-[13px] font-medium leading-5 ${state === "waiting" ? "text-mute" : ""}`}>{label}</p>
          <span className={`num shrink-0 rounded border px-1.5 py-px text-[10px] uppercase tracking-[0.05em] ${badge}`}>{word}</span>
        </div>
        <div className="mt-1.5 grid gap-2 empty:hidden">
          {state === "working" && text && <p className="text-[12px] leading-4 text-dim">{text}<span className="dots" aria-hidden><i>.</i><i>.</i><i>.</i></span></p>}
          {children}
        </div>
      </div>
    </li>
  );
}

function Steps({ steps }: { steps: Ev<"step">[] }) {
  if (!steps.length) return null;
  return (
    <ul className="grid gap-1 rounded-md border border-line bg-bg px-2.5 py-2">
      {steps.map((s, i) => (
        <li key={i} className={`num grid grid-cols-[11px_1fr] items-start gap-x-1.5 text-[11px] leading-[1.4] text-dim ${Wrap}`}>
          <span className="mt-[2px] text-mute"><SearchI /></span>
          <span>
            {TOOL_WORDS[s.tool] ?? s.tool.replace(/_/g, " ")}
            {s.found && <span className="block text-mute">{s.found}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Where a run stands: the state of each of the six steps, how many are done, and what the working one says. */
function progress(events: CampaignEvent[], busy: boolean) {
  const seen = new Set<CampaignPhase>();
  let cur: CampaignPhase | null = null, curText = "";
  for (const e of events) {
    const p = phaseOf(e);
    if (p) { seen.add(p); cur = p; }
    if (e.type === "phase") curText = e.text;
  }
  const finished = events.some((e) => e.type === "final");
  const states = PHASES.map(({ id }) => (!seen.has(id) ? "waiting" : finished ? "done" : (busy && cur === id) ? "working" : "done") as "waiting" | "working" | "done");
  const at = states.indexOf("working");
  return { states, complete: states.filter((x) => x === "done").length, curText, working: at < 0 ? null : PHASES[at].label };
}

function Trace({ events, busy, replay, children }: { events: CampaignEvent[]; busy: boolean; replay: boolean; children?: React.ReactNode }) {
  const { states, complete, curText } = progress(events, busy);
  const of = <T extends CampaignEvent["type"]>(t: T) => events.filter((e): e is Ev<T> => e.type === t);
  const steps = (p: CampaignPhase) => of("step").filter((s) => s.phase === p);
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <Label>Agent trace</Label>
        <span className="num text-[10.5px] text-mute">{complete} / {PHASES.length} complete</span>
      </div>
      {children}
      <ol className="mt-3.5" aria-label={replay ? "Saved run, step by step" : "What the AI agent is doing"}>
        {PHASES.map(({ id, label }, i) => {
          const state = states[i];
          const show = state !== "waiting";
          return (
            <PhaseRow key={id} label={label} state={state} last={i === PHASES.length - 1} text={curText}>
              {show && id === "plan" && of("plan").map((e, k) => (
                <div key={k} className="grid gap-2">
                  <p className="text-[13px] leading-5">{e.understanding}</p>
                  {e.constraints.length > 0 && <ul className="flex flex-wrap gap-1.5">{e.constraints.map((c, j) => <li key={j} className="rounded-md border border-line bg-surface px-2 py-0.5 text-[12px] leading-4 text-dim">{c}</li>)}</ul>}
                  <ol className="grid gap-1">{e.steps.map((s, j) => <li key={j} className="grid grid-cols-[18px_1fr] text-[12px] leading-4 text-dim"><span className="num text-mute">{j + 1}.</span><span>{s}</span></li>)}</ol>
                </div>
              ))}
              {show && id !== "plan" && <Steps steps={steps(id)} />}
              {show && id === "draft" && of("draft").map((e, k) => (
                <div key={k} className="grid gap-1">
                  <p className={`text-[13px] font-medium leading-5 ${Wrap}`}>{place(e.pick)} <span className="num font-normal text-dim">· {e.months.join(", ")}</span></p>
                  <Dim>{e.reason}</Dim>
                </div>
              ))}
              {show && id === "critique" && of("critique").map((e, k) => (
                <div key={k} className="grid gap-1.5">
                  {e.objections.map((o, j) => (
                    <div key={j} className="grid gap-1 rounded-md border border-line bg-surface px-2.5 py-2">
                      <div className="flex items-start justify-between gap-2">
                        <p className={`text-[12px] font-medium leading-4 ${Wrap}`}>{o.title}</p>
                        <span className={`num shrink-0 rounded border px-1.5 py-px text-[10px] font-medium uppercase tracking-[0.04em] ${SEVERITY[o.severity][1]}`}>{SEVERITY[o.severity][0]}</span>
                      </div>
                      <Dim>{o.detail}</Dim>
                      {o.figures.length > 0 && <p className="num text-[11px] leading-4 text-mute">{o.figures.join(" · ")}</p>}
                    </div>
                  ))}
                  {e.removed > 0 && <p className="text-[11px] leading-4 text-mute">{e.removed} objection{e.removed === 1 ? "" : "s"} dropped: {e.removed === 1 ? "it cited a figure" : "they cited figures"} not in the data</p>}
                </div>
              ))}
              {show && id === "revise" && of("revision").map((e, k) => (
                // a changed pick is the story of the run, so it is the loudest card; a kept pick is quiet
                <div key={k} className={`grid gap-1 rounded-lg p-3 ${e.changed ? "camp-decision border border-accent/55 border-l-[3px] border-l-accent" : "border border-line bg-surface"}`}>
                  <p className={`flex items-start gap-2 text-[13px] font-semibold leading-5 ${Wrap}`}>
                    <span className={`mt-0.5 ${e.changed ? "text-accent-hover" : "text-dim"}`}>{e.changed ? <SwapI /> : <CheckI s={14} />}</span>
                    <span>{e.changed ? <>Changed its pick: <span className="text-accent-hover">{e.from.place} → {e.to.place}</span></> : <>Kept its pick: <span className="text-ink">{e.to.place}</span></>}</span>
                  </p>
                  <p className={`text-[12px] leading-[1.45] ${e.changed ? "text-ink/80" : "text-dim"}`}>{e.reason}</p>
                </div>
              ))}
              {show && id === "verify" && of("verify").map((e, k) => {
                const bad = e.unverified.length > 0 || e.problems.length > 0;
                return (
                  <div key={k}>
                    <p className="flex items-center gap-1.5 text-[13px] leading-5">
                      {!bad && <span className="text-go"><CheckI s={12} /></span>}
                      <span>Checked {e.checked} figure{e.checked === 1 ? "" : "s"}{!bad && ", all traced to the data"}</span>
                    </p>
                    {bad && (
                      <div className={`mt-1 text-[12px] leading-4 text-caution ${Wrap}`}>
                        {e.unverified.length > 0 && <p>Could not trace: {e.unverified.join(", ")}</p>}
                        {e.problems.map((p, j) => <p key={j} className="mt-0.5">{p}</p>)}
                        <p className="mt-1 text-ink">{e.attempt >= 3 ? "Delivered with these flagged" : "Sent back for a rewrite"}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </PhaseRow>
          );
        })}
      </ol>
    </>
  );
}

/** A boxed fact: label over value, as the design's pick / backup / months tiles. */
const Meta = ({ k, children, span = "" }: { k: string; children: React.ReactNode; span?: string }) => (
  <div className={`grid min-w-0 content-start gap-0.5 rounded-[7px] border border-line bg-bg px-2.5 py-2 ${span}`}>
    <dt className={`${mono} text-[10px] text-mute`}>{k}</dt>
    <dd className={`text-[12.5px] font-medium leading-[1.35] ${Wrap}`}>{children}</dd>
  </div>
);

function Plan({ goal, final, onShow }: { goal: string; final: Final; onShow: () => void }) {
  const p = final.plan;
  const [sel, setSel] = useState<number | null>(null);
  const [copied, setCopied] = useState<"" | "ok" | "fail">("");
  const copy = async () => {
    try { await navigator.clipboard.writeText(planText(goal, p, final.unverified)); setCopied("ok"); } catch { setCopied("fail"); }
    setTimeout(() => setCopied(""), 2000);
  };
  const sd = sel != null ? p.thisWeek?.days[sel] : null;
  const s = final.stats;
  const bars = { low: 1, medium: 2, high: 3 }[p.confidence] ?? 0;   // decoration only; the word carries the meaning
  return (
    <>
      <section className="grid gap-3.5 xl:gap-4" aria-label="The campaign plan">
        <div className="grid gap-1">
          <p className={`${mono} text-[10px] text-accent`}>Plan · Twin #{p.pick.rank}</p>
          <h3 className="text-[15.5px] font-semibold leading-[1.3] tracking-[-0.015em] xl:text-[18px]">{p.headline}</h3>
        </div>
        {/* in the wide sheet the tiles sit in one row; in a narrow one the months take a full row */}
        <dl className={`grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 ${p.backup ? "xl:grid-cols-3" : ""}`}>
          <Meta k="Pick" span={p.backup ? "" : "col-span-full xl:col-span-1"}>{place(p.pick)}</Meta>
          {p.backup && <Meta k="Backup">{place(p.backup)}</Meta>}
          <Meta k="Months" span="col-span-full xl:col-span-1"><span className="num text-accent-hover">{p.months.join(", ")}</span></Meta>
        </dl>
        <div className="grid gap-1"><H>Why</H><p className="text-[12.5px] leading-[1.5] text-dim">{p.why}</p></div>

        <div className="grid gap-1.5">
          <H>This week</H>
          {p.thisWeek ? (
            <>
              <ul className="grid grid-cols-[repeat(auto-fit,minmax(38px,1fr))] gap-[3px]">
                {p.thisWeek.days.map((d, i) => {
                  const v = VERDICT[d.verdict], t = day(d);
                  return (
                    <li key={i} className="min-w-0">
                      <button onClick={() => setSel(sel === i ? null : i)} title={d.reason} aria-pressed={sel === i} aria-label={`${t.wd} ${t.dm}: ${v[0]}. ${d.reason}`}
                        className={`row grid h-full w-full min-w-0 justify-items-center gap-1 overflow-hidden rounded-[7px] border py-2 text-center ${v[1]} ${sel === i ? "ring-2 ring-ink/70" : "hover:brightness-125"}`}>
                        <span className="block text-[11px] leading-4 text-ink">{t.wd}</span>
                        <span className="block text-[9.5px] leading-3 text-dim">{t.dm}</span>
                        <VerdictI v={d.verdict} s={16} />
                        {/* sans, not mono: "caution" has to fit a 38px cell on a phone */}
                        <span className="block text-[8px] font-semibold uppercase leading-3 xl:text-[9.5px]">{v[0]}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="min-h-5 text-[12px] leading-4 text-dim" aria-live="polite">{sd ? `${day(sd).wd} ${day(sd).dm}: ${sd.reason}` : "Tap a day to see why"}</p>
              <p className="text-[13px] leading-5">{p.thisWeek.summary}</p>
              <p className="text-[11px] leading-4 text-mute">{p.thisWeek.source}</p>
            </>
          ) : <p className="text-[13px] leading-5 text-dim">The live forecast could not be read, so there is no this-week check</p>}
        </div>

        <div className="grid gap-3.5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] xl:gap-5">
        <div className="grid content-start gap-1.5">
          <H>Protocol</H>
          <ol className="grid gap-1.5">{p.protocol.map((x, i) => <li key={i} className="grid grid-cols-[19px_1fr] items-start gap-2 text-[12.5px] leading-[1.42] text-dim"><span className="num mt-px grid h-[19px] w-[19px] place-items-center rounded border border-line bg-bg text-[10.5px] text-ink">{i + 1}</span><span className={Wrap}>{x}</span></li>)}</ol>
        </div>
        <div className="grid content-start gap-1.5">
          <H>Risks</H>
          <ul className="grid gap-1.5">{p.risks.map((x, i) => <li key={i} className="flex items-start gap-2 text-[12px] leading-[1.42] text-dim"><span className="mt-[6px] h-[5px] w-[5px] shrink-0 rounded-full bg-caution" aria-hidden /><span className={Wrap}>{x}</span></li>)}</ul>
        </div>
        </div>

        <div className="grid gap-1.5 border-t border-line pt-2.5">
          <div className="flex items-center justify-between gap-3">
            <H>Confidence</H>
            <span className="num inline-flex items-center gap-2 text-[11.5px] font-medium capitalize">
              <span className="inline-flex gap-[3px]" aria-hidden>{[0, 1, 2].map((n) => <span key={n} className={`h-1 w-2.5 rounded-sm ${n < bars ? "bg-accent" : "bg-ink/15"}`} />)}</span>
              {p.confidence}
            </span>
          </div>
          <p className="text-[12px] leading-[1.45] text-dim">{p.confidenceWhy}</p>
          <p className="text-[12px] leading-[1.45] text-dim"><span className="text-mute">Earth cannot copy: </span>{p.caveat}</p>
        </div>

        {final.unverified.length > 0 && (
          <p className={`rounded-lg border border-caution-border bg-caution-soft px-3 py-2 text-[12px] leading-4 text-caution ${Wrap}`}>
            {final.unverified.length} figure{final.unverified.length === 1 ? "" : "s"} could not be traced to the data: {final.unverified.join(", ")}
          </p>
        )}
        <div className="grid gap-2 min-[360px]:grid-cols-2">
          <button onClick={copy} className="row h-9 rounded-lg border border-line bg-bg px-3.5 text-[13px] font-medium hover:border-ink/25 hover:bg-white/[0.04]">{copied === "ok" ? "Copied" : copied === "fail" ? "Could not copy" : "Copy plan"}</button>
          <button onClick={onShow} className="row h-9 rounded-lg border border-accent-border bg-accent-soft px-3.5 text-[13px] font-medium text-accent-hover hover:brightness-125">Show the pick on the globes</button>
        </div>
        <span className="sr-only" aria-live="polite">{copied ? "Plan copied" : ""}</span>
      </section>
      <p className="num mt-3 text-center text-[10.5px] leading-4 text-mute">
        {s.modelCalls} model calls · {s.toolCalls} lookups · {s.figuresChecked} figures checked · {s.rewrites} rewrite{s.rewrites === 1 ? "" : "s"} · {Math.round(s.seconds)} s · {final.model}
      </p>
    </>
  );
}

type Run = { goal: string; events: CampaignEvent[]; busy: boolean; saved: boolean; secs: number; err: string | null };

/** The wide sheet over the globes: the agent's steps on the left, the plan on the right. The sidebar stays usable beside it. */
function Sheet({ run, onClose }: { run: Run; onClose: () => void }) {
  const { goal, events, busy, saved, secs, err } = run;
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";   // on a phone the sheet fills the screen, so the page behind must not scroll
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = was; };
  }, [onClose]);
  const final = events.find((e): e is Final => e.type === "final");
  const refused = events.find((e): e is Ev<"refused"> => e.type === "refused");
  const { working } = progress(events, busy);
  return createPortal(
    // z-15: above the two sidebars (z-10), below story mode (z-20) and the evidence and guide dialogs (z-30)
    <div className="fixed inset-0 z-[15] md:right-[380px]">
      <div className="absolute inset-0 bg-black/65" onClick={onClose} aria-hidden />
      <section role="dialog" aria-label="Field-test campaign: the agent's steps and its plan"
        className="surface absolute inset-0 flex flex-col overflow-hidden md:inset-y-4 md:left-auto md:right-4 md:w-[min(840px,calc(100%-2rem))] md:rounded-2xl md:border md:border-line md:shadow-[0_24px_80px_rgba(0,0,0,0.6)]">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-5 py-3.5">
          <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.02em]">Field-test campaign</h2>
          <span className="num inline-flex items-center gap-1.5 rounded-full border border-line bg-bg px-2 py-[3px] text-[10.5px] text-dim max-[430px]:hidden"><span className="text-accent"><SparkI /></span>AI agent · Gemini</span>
          <button ref={close} onClick={onClose} className="row ml-auto rounded-lg bg-white/[0.07] px-3 py-1.5 text-[13px] hover:bg-white/[0.12]">Close</button>
        </header>
        {/* below xl: one scrolling column (flex, so the plan can be ordered first); from xl: two columns that scroll on their own */}
        <div className="scroll flex min-h-0 flex-1 flex-col overflow-y-auto xl:grid xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:grid-rows-[minmax(0,1fr)] xl:overflow-hidden">
          <div className={`scroll min-h-0 px-5 py-4 max-xl:shrink-0 xl:overflow-y-auto xl:border-r xl:border-line ${final ? "max-xl:order-last" : ""}`} aria-live="polite">
            <Trace events={events} busy={busy} replay={saved}>
              <p className={`mt-2 text-[12.5px] leading-[1.45] text-dim ${Wrap}`}>{goal}</p>
              {saved ? <p className="mt-1 text-[11px] text-caution">Saved run, replayed. The live agent is not available right now</p>
                : busy && <p className="num mt-1 text-[11px] text-mute">Working for {secs} s. A run usually takes under a minute</p>}
            </Trace>
          </div>
          {/* one column below xl: the finished plan goes above the steps there, so it is the first thing read */}
          <div className={`scroll min-h-0 px-5 py-4 max-xl:shrink-0 xl:overflow-y-auto ${final ? "max-xl:border-b max-xl:border-line" : "max-xl:border-t max-xl:border-line"} ${busy && !final && !refused ? "max-xl:hidden" : ""}`}>
            {final ? <Plan goal={goal} final={final} onShow={onClose} />
              : refused ? <p className="text-[13px] leading-5 text-dim">{refused.text}</p>
              : busy ? (
                <div className="grid gap-2 rounded-[10px] border border-dashed border-line px-4 py-6 text-center">
                  <p className="text-[13px] font-medium leading-5">The plan appears here when the agent finishes</p>
                  <p className="text-[12px] leading-4 text-dim">{working ? `Now: ${working.toLowerCase()}` : "Starting"}<span className="dots" aria-hidden><i>.</i><i>.</i><i>.</i></span></p>
                </div>
              ) : <p className="text-[13px] leading-5 text-dim">The run stopped before a plan was written{err ? `. ${ERR[err] ?? "The model did not answer"}` : ""}</p>}
            {final && <Note>{saved ? "Saved run, replayed. " : ""}Planned by an AI agent (Gemini) from this app&apos;s data. Every number was checked against it</Note>}
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}

/** The sidebar's short card: where the run stands, the pick once there is one, and the button that opens the sheet. */
function Summary({ run, open, onToggle }: { run: Run; open: boolean; onToggle: () => void }) {
  const { events, busy, saved, secs } = run;
  const final = events.find((e): e is Final => e.type === "final");
  const refused = events.find((e): e is Ev<"refused"> => e.type === "refused");
  const changed = events.find((e): e is Ev<"revision"> => e.type === "revision" && e.changed);
  const { complete, working } = progress(events, busy);
  const p = final?.plan;
  const tone = final ? "border-go-border" : busy ? "border-accent-border" : "border-line";
  const status = final ? `Plan ready · ${complete} / ${PHASES.length} steps` : busy ? `${saved ? "Replaying" : "Working"} · ${complete} / ${PHASES.length} steps` : refused ? "No plan" : "Stopped";
  return (
    <div className={`mt-4 grid gap-2.5 rounded-[10px] border bg-surface p-3 ${tone}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`${mono} inline-flex items-center gap-1.5 text-[10px] ${final ? "text-go" : busy ? "text-accent" : "text-mute"}`}>
          {busy && <span className="camp-pulse h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />}{status}
        </span>
        <span className="num text-[10.5px] text-mute">{final ? `${Math.round(final.stats.seconds)} s` : busy ? `${secs} s` : ""}</span>
      </div>
      <div className="grid gap-1" aria-live="polite">
        {p ? (
          <>
            <p className={`text-[14px] font-semibold leading-[1.3] ${Wrap}`}>{place(p.pick)}</p>
            <p className="num text-[12px] leading-[1.45] text-accent-hover">{p.months.join(", ")}</p>
            <p className={`text-[12px] leading-[1.45] text-dim ${Wrap}`}>{p.backup ? `Backup: ${place(p.backup)} · ` : ""}Confidence: {p.confidence}</p>
            {changed && <p className={`text-[12px] leading-[1.45] text-accent-hover ${Wrap}`}>Changed its pick: {changed.from.place} → {changed.to.place}</p>}
          </>
        ) : refused ? <p className="text-[12.5px] leading-[1.45] text-dim">{refused.text}</p>
          : busy ? <p className="text-[12.5px] leading-[1.45] text-dim">{working ?? "Starting"}<span className="dots" aria-hidden><i>.</i><i>.</i><i>.</i></span></p>
          : <p className="text-[12.5px] leading-[1.45] text-dim">The run stopped before a plan was written</p>}
        {saved && <p className="text-[11px] leading-4 text-caution">Saved run, replayed</p>}
      </div>
      <button onClick={onToggle} aria-expanded={open} className="row flex h-9 w-full items-center justify-center rounded-lg border border-line bg-bg px-3.5 text-[13px] font-medium hover:border-ink/25 hover:bg-white/[0.04]">
        {open ? "Close the wide view" : final ? "Open the plan" : busy ? "Watch the agent work" : "Open the run"}
      </button>
    </div>
  );
}

export function Campaign({ onAction }: { onAction: (a: Final["action"]) => void }) {
  const [goal, setGoal] = useState("");
  const [ran, setRan] = useState("");
  const [events, setEvents] = useState<CampaignEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [secs, setSecs] = useState(0);
  const [open, setOpen] = useState(false);
  const [examples, setExamples] = useState(true);
  const shut = useCallback(() => setOpen(false), []);
  const token = useRef(0);
  useEffect(() => () => { token.current++; }, []);
  useEffect(() => {
    if (!busy) return;
    setSecs(0);
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  const text = goal.trim();
  const ok = text.length >= 10 && text.length <= 400;
  const push = (e: CampaignEvent) => { setEvents((l) => [...l, e]); if (e.type === "final") onAction(e.action); };

  const replay = async (id: number): Promise<boolean> => {
    const f = await fetch("/data/campaign_example.json").then((r) => (r.ok ? r.json() : null)).catch(() => null) as { goal: string; events: CampaignEvent[] } | null;
    if (!f || !Array.isArray(f.events) || id !== token.current) return false;
    setSaved(true); setRan(f.goal ?? "");
    for (const e of f.events) {
      await new Promise((r) => setTimeout(r, 400));
      if (id !== token.current) return true;
      push(e);
    }
    return true;
  };

  const run = async () => {
    if (!ok || busy) return;
    const id = ++token.current;
    setBusy(true); setErr(null); setEvents([]); setSaved(false); setRan(text); setOpen(true); setExamples(false);
    const error = await campaignStream(text, push);
    if (id === token.current && error) {
      setErr(error);
      if (RETRY.includes(error)) { setEvents([]); await replay(id); }
    }
    if (id === token.current) setBusy(false);
  };

  const state: Run = { goal: ran, events, busy, saved, secs, err };
  const started = busy || events.length > 0;

  return (
    <div>
      <header className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={`${mono} inline-flex items-center gap-1.5 text-[10.5px] text-mute`}><span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />Campaign planner</span>
          <span className="num inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2 py-[3px] text-[10.5px] text-dim"><span className="text-accent"><SparkI /></span>AI agent · Gemini</span>
        </div>
        <h3 className="text-[18px] font-semibold leading-tight tracking-[-0.02em]">Plan a field-test campaign</h3>
      </header>

      <div className="mt-[18px] grid gap-2.5">
        <label htmlFor="campaign-goal" className="text-[11px] font-medium uppercase tracking-[0.06em] text-mute">Campaign goal</label>
        <p id="campaign-goal-hint" className="text-[12px] leading-[1.45] text-dim">Describe your test goal. An AI agent plans the research, argues against its own pick, and checks its numbers</p>
        <div className="rounded-lg border border-line bg-surface focus-within:border-accent-border">
          <textarea id="campaign-goal" aria-describedby="campaign-goal-hint" rows={4} value={goal} disabled={busy} maxLength={400} onChange={(e) => setGoal(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); run(); } }}
            placeholder="Who you are, what you are testing, which mission, and what limits you (time, travel, months)"
            className="block w-full resize-none bg-transparent px-3 pt-2.5 text-[13px] leading-[1.48] outline-none placeholder:text-mute disabled:opacity-60" />
          <div className="flex min-h-6 items-center px-3 pb-2">
            <span className={`text-[11px] ${goal.length > 340 ? "text-caution" : "text-mute"}`}>{goal.length > 340 ? `${400 - goal.length} characters left` : text.length < 10 ? "10 to 400 characters" : ""}</span>
          </div>
        </div>
        <div>
          <button onClick={() => setExamples((x) => !x)} aria-expanded={examples} className="row -my-1 flex w-full items-center justify-between gap-2 py-1 text-left text-[11px] font-medium uppercase tracking-[0.06em] text-mute hover:text-ink">
            Or try an example
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={examples ? "rotate-180" : ""}><path d="m4 6 4 4 4-4" /></svg>
          </button>
          {examples && <ul className="mt-1.5 grid gap-1.5">
            {EXAMPLES.map((x, i) => {
              const on = goal === x;
              return (
                <li key={i}>
                  <button onClick={() => setGoal(x)} disabled={busy} aria-pressed={on}
                    className={`row flex w-full items-start gap-2 rounded-md border px-2.5 py-1.5 text-left text-[11.5px] leading-[1.35] ${on ? "border-accent-border bg-accent-soft text-ink" : "border-line bg-surface text-dim hover:border-ink/20 hover:text-ink"}`}>
                    <span className="min-w-0 flex-1">{x}</span>
                    {on && <span className="mt-px text-accent"><CheckI s={12} /></span>}
                  </button>
                </li>
              );
            })}
          </ul>}
        </div>
        <button onClick={run} disabled={!ok || busy} className="row mt-0.5 flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-accent text-[13px] font-semibold tracking-[-0.01em] text-bg hover:bg-accent-hover active:translate-y-px disabled:hover:bg-accent">
          {busy ? (saved ? "Replaying…" : "Planning…") : <>Plan the campaign<ArrowI /></>}
        </button>
      </div>

      {started && <Summary run={state} open={open} onToggle={() => setOpen((o) => !o)} />}
      {err && <OwnKey error={err} onSaved={run} />}
      {started && open && <Sheet run={state} onClose={shut} />}
    </div>
  );
}
