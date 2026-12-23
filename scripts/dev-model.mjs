// A stand-in for an AI provider, for local work without a key. It is no language model: it
// calls the tools in the order the agents' instructions give. Run it, then set in AI model
// settings: Custom router http://localhost:3999/v1, any key, any model name.
import { createServer } from "node:http";

const PORT = Number(process.env.PORT || 3999);
const call = (name, args = {}) => ({ name, args });
const LANGUAGES = [["en", /english|英語/i], ["ja", /japanese|日本語/i], ["de", /german|ドイツ語/i]];
const SUBJECTS = ["type guards", "型ガード", "TypeScript", "programming", "プログラミング", "jazz piano", "ジャズピアノ", "rust", "python", "generics"];

function next(messages, tools) {
  const names = tools.map((t) => t.function.name), has = (n) => names.includes(n);
  const from = messages.findLastIndex((m) => m.role === "user");
  const said = String(messages[from]?.content || ""), results = messages.slice(from + 1).filter((m) => m.role === "tool");
  const called = messages.slice(from + 1).flatMap((m) => m.tool_calls || []).map((c) => c.function.name);
  const result = (name) => { const i = called.indexOf(name); try { return JSON.parse(results[i].content).result; } catch { return undefined; } };
  const event = /[a-z][a-z-]*-(?:\d+|now)\b/.exec(said)?.[0];
  const subject = SUBJECTS.find((s) => said.toLowerCase().includes(s.toLowerCase()));

  if (has("website_search_groups")) {
    if (!called.length) return [call("website_search_groups", { ...(subject ? { subject } : {}), ...(/covered|扱った/.test(said) ? { covered: true } : {}), ...(LANGUAGES.find(([, r]) => r.test(said)) ? { language: LANGUAGES.find(([, r]) => r.test(said))[0] } : {}), ...(/beginner|初級|初心者/.test(said) ? { level: "beginner" } : {}) })];
    const found = result("website_search_groups");
    if (called.length === 1 && found?.groups?.length) return [call("website_open_groups", { groups: found.groups.map((g) => g.id) })];
    return found?.groups?.length ? `${found.status}: ${found.groups.map((g) => `${g.name} (${g.session.when})`).join("; ")}` : `Nothing to open: ${found?.status || "no result"}.`;
  }
  if (has("website_get_comparison")) {
    if (/apply|申し込/i.test(said)) {
      if (!called.length) return [call("website_prepare_application", { place: 1, ...(event ? { session: event } : {}) })];
      const plan = result("website_prepare_application");
      return called.length === 1 && plan?.ok ? [call(plan.ask, { request: plan.request })] : String(results.at(-1).content).slice(0, 300);
    }
    if (!called.length) return [call("website_get_comparison")];
    const plan = result("website_get_comparison");
    if (called.length === 1 && plan?.groups) return plan.groups.map((g) => call(g.ask, { request: g.request }));
    if (!called.includes("website_judge_candidates")) return [call("website_judge_candidates")];
    return (result("website_judge_candidates")?.results || []).map((r) => `- ${r.name}: ${r.status}${r.not_met?.length ? ` (${r.not_met.join(", ")})` : ""}`).join("\n");
  }
  const partner = names.find((n) => !/^(website_|ask_|render_cruse$)/.test(n));
  if (partner && !has("website_get_event_facts")) return called.length ? (/^the facts were handed over/i.test(String(results[0]?.content).replace(/^[{"\s]+/, "")) || /handed over/i.test(String(results[0]?.content)) ? "Handed over." : String(results[0]?.content).slice(0, 400)) : [call(partner, { request: said.replace(/^.*?"request":\s*"|"\s*}\s*$/g, "") })];
  if (has("website_get_event_facts")) {
    if (/\bcancel\b/i.test(said) && event && has("website_cancel_application")) { if (!called.length) return [call("website_cancel_application", { event_id: event })]; return `Cancelling: ${String(results[0].content).slice(0, 600)}`; }
    if (/\bapply\b/i.test(said) && event) { if (!called.length) return [call("website_apply_to_event", { event_id: event })]; return `Applying: ${String(results[0].content).slice(0, 600)}`; }
    if (/minutes|議事録/i.test(said) && event && has("website_get_minutes")) { if (!called.length) return [call("website_get_minutes", { event_id: event })]; return String(results[0].content).slice(0, 900); }
    if (!called.length) return [call("website_get_event_facts", event ? { event_id: event } : subject ? { topic: subject } : {})];
    const facts = result("website_get_event_facts");
    if (facts?.note) return "The facts were handed over.";
    return (facts?.sessions || []).map((s) => `- [${s.title}](${s.source}) ${s.when}`).join("\n") || facts?.reason || "Nothing registered.";
  }
  return "This stand-in has nothing to do here.";
}

createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*"); res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  if (!req.url.endsWith("/chat/completions")) return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ data: [{ id: "stand-in" }] }));
  let body = ""; for await (const part of req) body += part;
  const { messages, tools = [] } = JSON.parse(body), answer = next(messages, tools);
  if (process.env.LOG) console.log(JSON.stringify({ tools: tools.map((t) => t.function.name), last: messages.at(-1), answer }));
  const delta = typeof answer === "string" ? { content: answer } : { tool_calls: answer.map((c, index) => ({ index, id: `call_${Date.now()}_${index}`, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } })) };
  const chunk = (d, finish_reason = null) => `data: ${JSON.stringify({ model: "stand-in", choices: [{ index: 0, delta: d, finish_reason }] })}\n\n`;
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  res.end(chunk({ role: "assistant", ...delta }) + chunk({}, typeof answer === "string" ? "stop" : "tool_calls") + "data: [DONE]\n\n");
}).listen(PORT, "localhost", () => console.log(`Stand-in model: http://localhost:${PORT}/v1`));
