import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { askFiles, topFiles } from "../board/server/agentic.ts";
import { groupFiles } from "../packages/ontogather/server/agentic.ts";
import { inJapanese, WORDS } from "../shared/web/chat-ja.ts";
import { configureVisitor, forVisitor } from "../shared/web/reply-language.ts";
import type { ChatRequest } from "../shared/web/assistant.ts";

const folder = new URL("../vendor/agentic/runtime/", import.meta.url);
const runtime = readdirSync(folder).filter((f) => f.endsWith(".js")).map((f) => readFileSync(new URL(f, folder), "utf8")).join("\n").replaceAll("&amp;", "&").replaceAll("${AI_MODEL_SETTINGS_LABEL}", "AI model settings");

test("every text with a translation is still one of the runtime's", () => {
  const missing = Object.keys(WORDS).filter((words) => !runtime.includes(words));
  assert.deepEqual(missing, []);
});

test("texts with a name or a number in them", () => {
  assert.equal(inJapanese("2 website actions connected"), "使えるサイトの操作: 2件");
  assert.equal(inJapanese("Actions: check match, apply to event (asks you first)."), "操作: 希望に合うか調べる、申し込む（先に確認します）");
  assert.equal(inJapanese("In use: Groq · openai/gpt-oss-120b · key ending …abcd"), "使用中: Groq · openai/gpt-oss-120b · キーの末尾 …abcd");
  assert.match(inJapanese('⚠️ The AI provider at api.groq.com did not accept the key (HTTP 401). Check the key in ⚙ AI model settings. It said: "Invalid"')!, /^⚠️ AIの提供元（api\.groq\.com）がキーを受け付けませんでした（HTTP 401）。.*"Invalid"$/);
  assert.equal(inJapanese('Model "x" is not published by this upstream. Available: a, b, and 3 more.'), "モデル「x」は、この提供元にありません。使えるモデル: a, b ほか3件");
  assert.match(inJapanese("To start, connect an AI provider. In ⚙ AI model settings, select Connect with Otari (US or EU) or Connect with OpenRouter. Or choose a provider, create a key on its site, paste it into the API key field and select Save and start. Your key is saved in this browser.")!, /「Otariで接続」（米国かEU）か「OpenRouterで接続」/);
});

test("other people's words stay as they are", () => {
  for (const text of ["TypeScript Circle", "I found two groups. Send me the time that suits you.", "Session 5 has 3 seats left.", "constructor", ""]) assert.equal(inJapanese(text), undefined, text);
});

test("the guide, question page and group use the page language even when the question names another language", async () => {
  const { AgentNetwork, TraceBus } = await import("../vendor/agentic/runtime/index.js" as string);
  const { runAgent } = await import("../vendor/agentic/runtime/runner.js" as string);
  const peer = { name: "TypeScript Circle", origin: "https://ts.example" };
  const group = groupFiles({ ...peer, id: "ts", description: "", owner: "a", subjects: ["typescript"], languages: ["ja"], listed: true, timeZone: "Asia/Tokyo" }, false);
  for (const files of [topFiles("https://board.example"), askFiles([peer]), group]) {
    for (const [lang, question, language] of [["en", "日本語の回は？", "English"], ["ja", "Any sessions in English?", "Japanese"]] as const) {
      const network = new AgentNetwork(files.network.body, files.network.name), frontMan = network.findFrontMan();
      const context = files === group ? 'The visitor is viewing event_id "ts-9".' : undefined;
      configureVisitor(network, lang, context);
      const llm = { chat({ messages }: ChatRequest) {
        assert.equal(messages[0].role, "system");
        assert.equal(String(messages[0].content).includes('event_id "ts-9"'), !!context);
        assert.match(String(messages[0].content), new RegExp(`Reply in ${language}\\b`));
        assert.deepEqual(messages.at(-1), { role: "user", content: question });
        return { content: "OK", toolCalls: [] };
      } };
      const reply = await runAgent({ network, frontMan, isTop: true, trace: new TraceBus(), llm }, frontMan, question, null, []);
      assert.equal(reply.text, "OK");
      if (frontMan === "asker") assert.equal(network.getAgentSpec("ask_1").command, undefined, "handoff protocol stays unchanged");
    }
  }
});

test("the response preference follows the latest question through tool calls without changing history or handoffs", () => {
  const messages = [
    { role: "user", content: "Earlier question" }, { role: "assistant", content: "Earlier answer" },
    { role: "user", content: "初心者向けの回は？" }, { role: "tool", name: "website_search_groups", content: '{"languages":["ja"]}' },
  ];
  const request = { messages, onContentDelta() {} };
  for (const lang of ["en", "ja"] as const) {
    const sent = forVisitor(request, lang).messages;
    assert.equal(sent[2].content, messages[2].content + "\n\n" + (lang === "en" ? "Please answer in English." : "日本語で回答してください。"));
    assert.equal(sent[0], messages[0]);
    assert.equal(sent[3], messages[3]);
  }
  assert.equal(messages[2].content, "初心者向けの回は？");
  const handoff = { messages: [{ role: "user", content: "Details of the past sessions, please." }] };
  assert.equal(forVisitor(handoff, "ja"), handoff);
});
