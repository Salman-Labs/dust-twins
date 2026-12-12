"use client";
// The campaign planner: an AI agent takes a goal and returns a field-test plan. The screen shows each stage of its
// work as it happens (plan, research, draft, critique, revise, verify), then the plan itself. Events come from
// /api/agent (mode "campaign") as NDJSON; see lib/campaign-types.ts. A saved run replays through the same rendering.
import { useEffect, useRef, useState } from "react";
import type { CampaignEvent, CampaignPhase, CampaignPlan, DayOutlook, Pick } from "@/lib/campaign-types";
import { ERR, Note, OwnKey, Spinner, TOOL_WORDS, Tick, readKey } from "./Planner";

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
const SEVERITY = { blocking: ["Blocking", "text-mars"], serious: ["Serious", "text-warn"], minor: ["Minor", "text-mute"] } as const;
const VERDICT = { go: ["Go", "✓", "text-ok"], caution: ["Caution", "!", "text-warn"], "no-go": ["No-go", "✕", "text-mars"] } as const;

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

const Label = ({ children }: { children: React.ReactNode }) => <p className="text-[12px] text-mute">{children}</p>;
const H = ({ children }: { children: React.ReactNode }) => <h3 className="mt-5 text-[12px] text-mute">{children}</h3>;
const Dim = ({ children }: { children: React.ReactNode }) => <p className="mt-1 text-[13px] leading-5 text-dim">{children}</p>;

function PhaseRow({ label, state, last, text, children }: { label: string; state: "waiting" | "working" | "done"; last: boolean; text?: string; children?: React.ReactNode }) {
  return (
    <li className="relative grid grid-cols-[16px_1fr] gap-x-2.5 pb-4">
      {!last && <span className="absolute bottom-0 left-[7.5px] top-5 w-px bg-line" aria-hidden />}
      <span className="mt-[3px] grid h-4 w-4 place-items-center">
        {state === "done" ? <Tick /> : state === "working" ? <Spinner /> : <span className="h-2 w-2 rounded-full ring-1 ring-mute" aria-hidden />}
      </span>
      <div className="min-w-0">
        <p className={`text-[13px] leading-5 ${state === "waiting" ? "text-mute" : "font-medium"}`}>
          {label} <span className="text-[11px] font-normal text-mute">· {state === "waiting" ? "waiting" : state === "working" ? "working" : "done"}</span>
        </p>
        {state === "working" && text && <p className="text-[12px] leading-4 text-dim">{text}<span className="dots" aria-hidden><i>.</i><i>.</i><i>.</i></span></p>}
        {children}
      </div>
    </li>
  );
}

function Steps({ steps }: { steps: Ev<"step">[] }) {
  return (
    <>
      {steps.map((s, i) => (
        <p key={i} className="mt-1.5 text-[13px] leading-5">
          {TOOL_WORDS[s.tool] ?? s.tool.replace(/_/g, " ")}
          {s.found && <span className="block text-[12px] leading-4 text-dim">{s.found}</span>}
        </p>
      ))}
    </>
  );
}

function Trace({ events, busy, replay }: { events: CampaignEvent[]; busy: boolean; replay: boolean }) {
  const seen = new Set<CampaignPhase>();
  let cur: CampaignPhase | null = null, curText = "";
  for (const e of events) {
    const p = phaseOf(e);
    if (p) { seen.add(p); cur = p; }
    if (e.type === "phase") curText = e.text;
  }
  const finished = events.some((e) => e.type === "final");
  const of = <T extends CampaignEvent["type"]>(t: T) => events.filter((e): e is Ev<T> => e.type === t);
  const steps = (p: CampaignPhase) => of("step").filter((s) => s.phase === p);
  return (
    <ol className="mt-5" aria-label={replay ? "Saved run, step by step" : "What the AI agent is doing"}>
      {PHASES.map(({ id, label }, i) => {
        const state = !seen.has(id) ? "waiting" : (busy && cur === id) ? "working" : "done";
        const show = state !== "waiting";
        return (
          <PhaseRow key={id} label={label} state={finished && seen.has(id) ? "done" : state} last={i === PHASES.length - 1} text={curText}>
            {show && id === "plan" && of("plan").map((e, k) => (
              <div key={k} className="mt-1.5">
                <p className="text-[13px] leading-5">{e.understanding}</p>
                {e.constraints.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5">{e.constraints.map((c, j) => <li key={j} className="rounded-md bg-white/[0.07] px-2 py-0.5 text-[12px] leading-4 text-dim">{c}</li>)}</ul>}
                <ol className="mt-2 grid gap-1">{e.steps.map((s, j) => <li key={j} className="grid grid-cols-[18px_1fr] text-[12px] leading-4 text-dim"><span className="num text-mute">{j + 1}.</span><span>{s}</span></li>)}</ol>
              </div>
            ))}
            {show && id !== "plan" && <Steps steps={steps(id)} />}
            {show && id === "draft" && of("draft").map((e, k) => (
              <div key={k} className="mt-1.5">
                <p className="text-[13px] font-medium leading-5">{place(e.pick)} <span className="font-normal text-dim">· {e.months.join(", ")}</span></p>
                <Dim>{e.reason}</Dim>
              </div>
            ))}
            {show && id === "critique" && of("critique").map((e, k) => (
              <div key={k}>
                <ul className="mt-1.5 grid gap-3">
                  {e.objections.map((o, j) => (
                    <li key={j}>
                      <p className="text-[13px] leading-5"><span className={`mr-1.5 text-[11px] ${SEVERITY[o.severity][1]}`}>{SEVERITY[o.severity][0]}</span><span className="font-medium">{o.title}</span></p>
                      <Dim>{o.detail}</Dim>
                      {o.figures.length > 0 && <p className="num mt-1 text-[11px] leading-4 text-mute">{o.figures.join(" · ")}</p>}
                    </li>
                  ))}
                </ul>
                {e.removed > 0 && <p className="mt-2 text-[11px] leading-4 text-mute">{e.removed} objection{e.removed === 1 ? "" : "s"} dropped: {e.removed === 1 ? "it cited a figure" : "they cited figures"} not in the data</p>}
              </div>
            ))}
            {show && id === "revise" && of("revision").map((e, k) => (
              <div key={k} className={`mt-2 rounded-lg p-3 ${e.changed ? "bg-dust/[0.12] ring-1 ring-dust/50" : "bg-white/[0.06]"}`}>
                <p className="text-[14px] font-medium leading-5">
                  {e.changed ? <>Changed its pick: <span className="text-dust">{e.from.place} → {e.to.place}</span></> : <>Kept its pick: <span className="text-dust">{e.to.place}</span></>}
                </p>
                <p className="mt-1 text-[13px] leading-5 text-dim">{e.reason}</p>
              </div>
            ))}
            {show && id === "verify" && of("verify").map((e, k) => {
              const bad = e.unverified.length > 0 || e.problems.length > 0;
              return (
                <div key={k} className="mt-1.5">
                  <p className="flex items-center gap-1.5 text-[13px] leading-5">
                    {!bad && <Tick />}
                    <span>Checked {e.checked} figure{e.checked === 1 ? "" : "s"}{!bad && ", all traced to the data"}</span>
                  </p>
                  {bad && (
                    <div className="mt-1 text-[12px] leading-4 text-warn">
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
  );
}

function Plan({ goal, final }: { goal: string; final: Final }) {
  const p = final.plan;
  const [sel, setSel] = useState<number | null>(null);
  const [copied, setCopied] = useState<"" | "ok" | "fail">("");
  const copy = async () => {
    try { await navigator.clipboard.writeText(planText(goal, p, final.unverified)); setCopied("ok"); } catch { setCopied("fail"); }
    setTimeout(() => setCopied(""), 2000);
  };
  const sd = sel != null ? p.thisWeek?.days[sel] : null;
  const s = final.stats;
  return (
    <section className="mt-6 border-t border-line pt-5" aria-label="The campaign plan">
      <h3 className="text-[16px] font-semibold leading-6">{p.headline}</h3>
      <dl className="mt-3 grid gap-2 text-[13px] leading-5">
        <div className="grid grid-cols-[72px_1fr] gap-2"><dt className="text-mute">Pick</dt><dd className="font-medium">{place(p.pick)}</dd></div>
        {p.backup && <div className="grid grid-cols-[72px_1fr] gap-2"><dt className="text-mute">Backup</dt><dd>{place(p.backup)}</dd></div>}
        <div className="grid grid-cols-[72px_1fr] gap-2"><dt className="text-mute">Months</dt><dd className="num text-dust">{p.months.join(", ")}</dd></div>
      </dl>
      <H>Why</H>
      <p className="mt-1 text-[13px] leading-5">{p.why}</p>

      <H>This week</H>
      {p.thisWeek ? (
        <>
          <ul className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(60px,1fr))] gap-1.5">
            {p.thisWeek.days.map((d, i) => {
              const v = VERDICT[d.verdict], t = day(d);
              return (
                <li key={i}>
                  <button onClick={() => setSel(sel === i ? null : i)} title={d.reason} aria-pressed={sel === i} aria-label={`${t.wd} ${t.dm}: ${v[0]}. ${d.reason}`}
                    className={`row block w-full rounded-lg px-1.5 py-2 text-center ring-1 ${sel === i ? "bg-white/[0.12] ring-ink/50" : "bg-white/[0.05] ring-line hover:bg-white/[0.09]"}`}>
                    <span className="block text-[12px] leading-4">{t.wd}</span>
                    <span className="num block text-[11px] leading-4 text-mute">{t.dm}</span>
                    <span className={`mt-1 block text-[12px] font-medium leading-4 ${v[2]}`}><span aria-hidden>{v[1]} </span>{v[0]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 min-h-5 text-[12px] leading-4 text-dim" aria-live="polite">{sd ? `${day(sd).wd} ${day(sd).dm}: ${sd.reason}` : "Tap a day to see why"}</p>
          <p className="mt-1 text-[13px] leading-5">{p.thisWeek.summary}</p>
          <p className="mt-1 text-[11px] leading-4 text-mute">{p.thisWeek.source}</p>
        </>
      ) : <p className="mt-1 text-[13px] leading-5 text-dim">The live forecast could not be read, so there is no this-week check</p>}

      <H>Protocol</H>
      <ol className="mt-1 grid gap-1.5">{p.protocol.map((x, i) => <li key={i} className="grid grid-cols-[20px_1fr] text-[13px] leading-5"><span className="num text-mute">{i + 1}.</span><span>{x}</span></li>)}</ol>
      <H>Risks</H>
      <ul className="mt-1 grid gap-1.5">{p.risks.map((x, i) => <li key={i} className="grid grid-cols-[14px_1fr] text-[13px] leading-5 text-dim"><span aria-hidden>·</span><span>{x}</span></li>)}</ul>
      <H>Confidence</H>
      <p className="mt-1 text-[13px] leading-5"><span className="font-medium capitalize">{p.confidence}.</span> <span className="text-dim">{p.confidenceWhy}</span></p>
      <p className="mt-3 text-[13px] leading-5 text-dim"><span className="text-mute">Earth cannot copy: </span>{p.caveat}</p>

      {final.unverified.length > 0 && (
        <p className="mt-4 rounded-lg bg-warn/[0.1] px-3 py-2 text-[12px] leading-4 text-warn">
          {final.unverified.length} figure{final.unverified.length === 1 ? "" : "s"} could not be traced to the data: {final.unverified.join(", ")}
        </p>
      )}
      <p className="num mt-4 text-[11px] leading-4 text-mute">
        {s.modelCalls} model calls · {s.toolCalls} lookups · {s.figuresChecked} figures checked · {s.rewrites} rewrite{s.rewrites === 1 ? "" : "s"} · {Math.round(s.seconds)} s · {final.model}
      </p>
      <button onClick={copy} className="row mt-3 h-9 rounded-lg bg-white/[0.07] px-3.5 text-[13px] font-medium hover:bg-white/[0.12]">{copied === "ok" ? "Copied" : copied === "fail" ? "Could not copy" : "Copy plan"}</button>
      <span className="sr-only" aria-live="polite">{copied ? "Plan copied" : ""}</span>
    </section>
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
    setBusy(true); setErr(null); setEvents([]); setSaved(false); setRan(text);
    const error = await campaignStream(text, push);
    if (id === token.current && error) {
      setErr(error);
      if (RETRY.includes(error)) { setEvents([]); await replay(id); }
    }
    if (id === token.current) setBusy(false);
  };

  const final = events.find((e): e is Final => e.type === "final");
  const refused = events.find((e): e is Ev<"refused"> => e.type === "refused");

  return (
    <div>
      <label htmlFor="campaign-goal" className="block text-[13px] leading-5 text-dim">Describe your test goal. An AI agent plans the research, argues against its own pick, and checks its numbers</label>
      <div className="mt-2 rounded-xl bg-black/35 ring-1 ring-line focus-within:ring-ink/50">
        <textarea id="campaign-goal" rows={4} value={goal} disabled={busy} maxLength={400} onChange={(e) => setGoal(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); run(); } }}
          placeholder="Who you are, what you are testing, which mission, and what limits you (time, travel, months)"
          className="block w-full resize-none bg-transparent px-3.5 pt-3 text-[14px] leading-5 outline-none placeholder:text-mute disabled:opacity-60" />
        <div className="flex items-center justify-between gap-3 px-3.5 pb-2.5 pt-1">
          <span className={`text-[11px] ${goal.length > 340 ? "text-warn" : "text-mute"}`}>{goal.length > 340 ? `${400 - goal.length} characters left` : text.length < 10 ? "10 to 400 characters" : ""}</span>
          <button onClick={run} disabled={!ok || busy} className="row h-9 rounded-lg bg-ink px-3.5 text-[13px] font-medium text-bg hover:bg-white disabled:opacity-40 disabled:hover:bg-ink">{busy ? (saved ? "Replaying…" : "Planning…") : "Plan the campaign"}</button>
        </div>
      </div>
      <div className="mt-3">
        <Label>Or try an example</Label>
        <ul className="mt-1 grid gap-1.5">
          {EXAMPLES.map((x, i) => (
            <li key={i}><button onClick={() => setGoal(x)} disabled={busy} className="row w-full rounded-lg bg-white/[0.05] px-3 py-2 text-left text-[12px] leading-4 text-dim hover:bg-white/[0.09] hover:text-ink disabled:opacity-50">{x}</button></li>
          ))}
        </ul>
      </div>

      {(busy || events.length > 0) && (
        <div className="mt-5 border-t border-line pt-4" aria-live="polite">
          <p className="text-[13px] leading-5 text-dim">{ran}</p>
          {saved ? <p className="mt-1 text-[11px] text-warn">Saved run, replayed. The live agent is not available right now</p>
            : busy && <p className="num mt-1 text-[11px] text-mute">Working for {secs} s. A run usually takes under a minute</p>}
          <Trace events={events} busy={busy} replay={saved} />
          {refused && <p className="mt-1 text-[13px] leading-5 text-dim">{refused.text}</p>}
        </div>
      )}
      {final && <Plan goal={ran} final={final} />}
      {(final || saved) && <Note>{saved ? "Saved run, replayed. " : ""}Planned by an AI agent (Gemini) from this app&apos;s data. Every number was checked against it</Note>}
      {err && <OwnKey error={err} onSaved={run} />}
    </div>
  );
}
