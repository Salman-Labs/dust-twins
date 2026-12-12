// AI features (Gemini): "challenge this twin", "ask the planner" and the campaign planner. Written with AI assistance (Claude).
//
// Grounding: the model only ever sees figures from the pipeline's result files, and every number it
// writes is checked against those figures afterwards. Reasons that cite an untraceable number are dropped.
//
// Abuse guards: short inputs, capped tool steps and output, per-IP rate limit on the shared key,
// read-only tools, narrow system prompt. Visitors can send their own key in x-user-key; it is used
// for that one request and never stored or logged.
import { campaign } from "./campaign";
import { LIMITS, SCOPE, SITES, TOOLS, TWINS, allowedNumbers, checkFacts, found, gemini, modelUsed, runTool, siteFacts, twinFacts, untraceable } from "./core";

/* eslint-disable @typescript-eslint/no-explicit-any */

// ---------- guards ----------

const hits = new Map<string, number[]>();
// ponytail: in-memory limiter, so each Cloud Run instance counts on its own. The real backstops are the
// Vertex AI quota on the project and the cap on Cloud Run instances; move to a shared store if abuse shows up.
function limited(ip: string, max = 8, windowMs = 5 * 60_000) {
  const now = Date.now(), recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) return true;   // refused calls are not counted, so waiting actually clears the limit
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

const fail = (error: string, status: number) => Response.json({ error }, { status });

// ---------- mode: challenge ----------

async function challenge(key: string, siteId: string, rank: number) {
  const site = SITES.find((s) => s.id === siteId), twin = TWINS[siteId]?.[rank - 1];
  if (!site || !twin) return fail("bad_request", 400);
  const facts = { mars_site: siteFacts(site), earth_twin: twinFacts(twin, rank - 1), method_checks: checkFacts(siteId), what_earth_cannot_copy: LIMITS };
  const request = {
    systemInstruction: { parts: [{ text: SCOPE }] },
    contents: [{ role: "user", parts: [{ text:
      "FACTS:\n" + JSON.stringify(facts) + "\n\n" +
      "Act as a sceptical reviewer. Give the five strongest reasons this Earth site could fail as a rehearsal for dust at this Mars site, strongest first. " +
      "Each reason must rest on one or two specific figures from FACTS and must say what that means for someone planning a field test. " +
      "Copy figures exactly; you may write a share between 0 and 1 as a percentage, but do no other arithmetic and state no figure that is not in FACTS. " +
      "Write for a field engineer in plain words: never write a field name or anything with an underscore, describe what the figure measures instead. " +
      "Keep each title under 8 words and each detail under 45 words. " +
      "Prefer the weakest evidence: low agreement between odd and even years, a different dust regime or wind, the month that strays most often, the weakest part of the match (use the one FACTS names; do not work it out yourself), no expectations registered before the run. " +
      "Never say one figure is higher or lower than another unless FACTS says so. " +
      "In `figures`, list each figure you used as a short plain label and its value, for example 'Split-years agreement: 0.67'. " +
      "Then, in `settle`, one sentence under 30 words on what would have to be measured on site to settle the question." }] }],
    generationConfig: {
      temperature: 0.3, maxOutputTokens: 4000, thinkingConfig: { thinkingLevel: "low" }, responseMimeType: "application/json",
      responseSchema: { type: "OBJECT", required: ["reasons", "settle"], properties: {
        settle: { type: "STRING" },
        reasons: { type: "ARRAY", items: { type: "OBJECT", required: ["title", "detail", "figures"], properties: {
          title: { type: "STRING" }, detail: { type: "STRING" }, figures: { type: "ARRAY", items: { type: "STRING" } } } } } } },
    },
  };
  let parsed: any = null;
  for (let attempt = 0; attempt < 2 && !parsed; attempt++) {   // the model occasionally returns malformed JSON
    const out = await gemini(key, request);
    const text = out.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("") ?? "";
    try { parsed = JSON.parse(text); } catch { console.error("challenge: unparseable", out.candidates?.[0]?.finishReason, text.length); }
  }
  if (!parsed) return fail("upstream", 502);
  const ok = allowedNumbers(facts);
  const all: any[] = (parsed.reasons ?? []).slice(0, 5);
  const reasons = all.filter((r) => untraceable(`${r.title} ${r.detail} ${(r.figures ?? []).join(" ")}`, ok).length === 0).slice(0, 3);
  const settle = untraceable(parsed.settle ?? "", ok).length ? "" : parsed.settle ?? "";
  const kept = all.filter((r) => untraceable(`${r.title} ${r.detail} ${(r.figures ?? []).join(" ")}`, ok).length === 0).length;
  return Response.json({ mode: "challenge", site: siteId, rank, reasons, settle, written: all.length, removed: all.length - kept, model: modelUsed(key) });
}

// ---------- mode: ask (tool loop) ----------
/** Streams one JSON object per line: each lookup as it happens, then the checked answer. */
function ask(key: string, question: string, history: { role: string; text: string }[]) {
  const contents: any[] = [
    ...history.slice(-4).map((h) => ({ role: h.role === "assistant" ? "model" : "user", parts: [{ text: String(h.text).slice(0, 600) }] })),
    { role: "user", parts: [{ text: question }] },
  ];
  const seen: unknown[] = [LIMITS, question], steps: { tool: string; args: unknown; found: string }[] = [];
  let action: { site: string; rank?: number; month?: number } | null = null;
  const system = SCOPE + " Use the tools to look things up before answering. Call `show` once so the app points at your answer. " +
    "Answer in at most 90 words: the recommended place and months, one figure that supports it, and the single most important caveat from the method checks or the limits.";
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      const send = (o: unknown) => ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        for (let turn = 0; turn < 6; turn++) {
          send({ type: "thinking", text: turn === 0 ? "Working out what to look up" : "Deciding what else it needs" });
          const out = await gemini(key, { systemInstruction: { parts: [{ text: system }] }, contents, tools: TOOLS, generationConfig: { temperature: 0.3, maxOutputTokens: 3000, thinkingConfig: { thinkingLevel: "low" } } });
          const content = out.candidates?.[0]?.content;
          if (!content?.parts) throw new Error("upstream");
          const calls = content.parts.filter((p: any) => p.functionCall);
          if (!calls.length) {
            const text = content.parts.map((p: any) => p.text ?? "").join("").trim();
            const ok = allowedNumbers(seen), cited = text.match(/\d+(?:\.\d+)?/g) ?? [];
            send({ type: "checking", text: `Checking ${cited.length} figures against the data` });
            send({ type: "final", mode: "ask", text, steps, action, checked: cited.length, unverified: [...new Set(untraceable(text, ok))], model: modelUsed(key) });
            return ctrl.close();
          }
          contents.push(content);   // keep the model's turn verbatim so thought signatures survive
          contents.push({ role: "user", parts: calls.map((p: any) => {
            const { name, args } = p.functionCall, result = runTool(name, args);
            const step = { tool: name, args, found: found(name, args, result) };
            steps.push(step);
            send({ type: "step", ...step });
            seen.push(result);
            if (name === "show" && TWINS[args?.site]) action = { site: args.site, rank: args.rank, month: args.month };
            return { functionResponse: { name, response: { result } } };
          }) });
        }
        throw new Error("too_many_steps");
      } catch (e) {
        const m = e instanceof Error ? e.message : "";
        send({ type: "error", error: ["quota", "badkey", "too_many_steps"].includes(m) ? m : "upstream" });
        ctrl.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}

// ---------- handler ----------

export async function POST(req: Request) {
  let body: any;
  try { body = await req.json(); } catch { return fail("bad_request", 400); }
  const own = req.headers.get("x-user-key")?.trim();
  if (own && !/^[\w-]{20,100}$/.test(own)) return fail("badkey", 400);
  const key = own || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
  if (!key && !process.env.GOOGLE_CLOUD_PROJECT) return fail("nokey", 503);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (body?.mode === "campaign") {
    const goal = String(body.goal ?? "").trim();
    if (goal.length < 10 || goal.length > 400) return fail("bad_request", 400);
    // a campaign run is 10 to 20 model calls, so it gets its own, stricter bucket on the shared path
    if (!own && limited(`campaign:${ip}`, 3)) return fail("rate", 429);
    return campaign(key, goal);
  }
  if (!own && limited(ip)) return fail("rate", 429);
  try {
    if (body?.mode === "challenge") return await challenge(key, String(body.site), Number(body.rank) | 0);
    if (body?.mode === "ask") {
      const q = String(body.question ?? "").trim();
      if (q.length < 3 || q.length > 300) return fail("bad_request", 400);
      return ask(key, q, Array.isArray(body.history) ? body.history : []);
    }
    return fail("bad_request", 400);
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    return fail(m === "quota" ? "quota" : m === "badkey" ? "badkey" : "upstream", m === "quota" ? 429 : m === "badkey" ? 401 : 502);
  }
}
