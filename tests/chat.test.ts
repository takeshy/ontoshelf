import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { inJapanese, WORDS } from "../shared/web/chat-ja.ts";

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
