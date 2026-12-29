import { el, say } from "./common.ts";
import { DEV_URL } from "./local-llm.ts";
import { checkedServer, prefersOntology, type Account, type Identify } from "./ai-profiles.ts";
import { development } from "./on-device.ts";

const storageKey = (id: string) => "ontoshelf:model-choice:" + id;
function manualEntry(id: string): boolean {
  try { return JSON.parse(localStorage.getItem(storageKey(id)) || "null")?.manual === true; }
  catch { return false; }
}

/** Each panel owns its drafts. Only the selected panel can commit, never a catalog request. */
export function modelPanel(id: string, account: Account, providerOf: Identify) {
  const custom = id === "custom", dev = development() && custom;
  const prefix = "ai-" + id.replace(/[^a-z0-9]/gi, "-");
  const initial = account.model;
  const url = el("input", { type: "url", id: prefix + "-url", required: true, autocomplete: "off",
    value: account.router || (dev ? DEV_URL : ""), placeholder: "https://llm.example.com/v1" });
  const key = el("input", { type: "password", id: "ns-key", required: !dev, value: account.key, autocomplete: "off",
    placeholder: say("Paste your API key", "APIキーを貼り付け") });
  const keyField = el("div", { className: "ai-field" },
    el("label", { htmlFor: key.id }, dev ? say("API key (optional)", "APIキー（任意）") : say("API key", "APIキー")), key);
  const manual = el("input", { type: "radio", name: prefix + "-mode", checked: manualEntry(id) });
  const list = el("input", { type: "radio", name: prefix + "-mode", checked: !manual.checked });
  const select = el("select", { id: prefix + "-models", required: true });
  const input = el("input", { type: "text", id: prefix + "-model", required: true, value: initial, autocomplete: "off" });
  const refreshLabel = say("Refresh models", "一覧を更新");
  const refresh = el("button", { type: "button", className: "ghost", id: prefix + "-test", title: refreshLabel, "aria-label": refreshLabel },
    el("span", { ariaHidden: "true" }, "↻"), el("span", {}, refreshLabel));
  const note = el("p", { role: "status", className: "ns-hint", id: prefix + "-status" });
  const ontology = el("input", { type: "checkbox", id: prefix + "-ontology", checked: custom && (account.id ? prefersOntology(account.id) : dev && url.value === DEV_URL) });
  const modelLabel = el("label", {}, say("Model", "モデル"));
  const mode = el("div", { className: "ai-mode", role: "radiogroup", "aria-label": say("Model input", "モデルの指定方法") },
    el("label", {}, list, say("From list", "一覧から選択")), el("label", {}, manual, say("Enter ID", "手動入力")));
  const model = el("div", { className: "ai-model" }, select, refresh);
  const direct = el("div", { className: "ai-model" }, input);
  const server = () => checkedServer(url.value, key.value, providerOf, dev, custom);
  function options(names: string[], value: string) {
    select.replaceChildren(el("option", { value: "" }, say("Select a model", "モデルを選択")),
      ...names.map(name => el("option", { value: name }, name)));
    select.value = names.includes(value) ? value : names.length === 1 ? names[0] : "";
  }
  options(initial ? [initial] : [], initial);
  let revision = 0, edited = false;
  input.addEventListener("input", () => { edited = true; });
  function cancel() {
    revision++;
    refresh.disabled = false;
    note.textContent = "";
  }
  function update() {
    modelLabel.htmlFor = manual.checked ? input.id : select.id;
    modelLabel.textContent = manual.checked ? say("Model ID", "モデルID") : say("Model", "モデル");
    model.hidden = manual.checked;
    direct.hidden = list.checked;
    input.disabled = list.checked;
    select.disabled = manual.checked;
  }
  function errorText(error: unknown) {
    if (error instanceof Error && error.message === "mock") return say("Port 8003 is reserved for the demo. Choose a different URL. Your key was not sent.", "ポート8003はデモ用です。別のURLを指定してください。キーは送信していません。");
    return error instanceof Error && error.message === "provider"
      ? say("This key belongs to another provider.", "キーと提供元が一致しません。")
      : say("Check the URL and API key.", "URLとAPIキーを確認してください。");
  }
  async function fetchModels() {
    cancel();
    if (!url.reportValidity() || !key.reportValidity()) return;
    const token = revision;
    let source;
    try { source = server(); } catch (error) { note.textContent = errorText(error); return; }
    refresh.disabled = true;
    note.textContent = say("Loading models…", "モデルを取得中…");
    try {
      const names = await source.models();
      if (token !== revision) return;
      options(names, select.value);
      note.textContent = say(`Found ${names.length} models.`, `${names.length}件のモデルを取得しました。`);
    } catch {
      if (token === revision) note.textContent = say("List unavailable. Check your connection or enter the model ID manually.", "一覧を取得できません。接続を確認するか、モデルIDを手動入力してください。");
    } finally { if (token === revision) refresh.disabled = false; }
  }
  url.addEventListener("input", () => {
    edited = false;
    ontology.checked = dev && url.value === DEV_URL;
    key.value = input.value = "";
    options([], "");
    cancel();
    update();
  });
  key.addEventListener("input", () => {
    cancel();
    const value = url.value === account.router ? initial : "";
    options(value ? [value] : [], value);
  });
  manual.addEventListener("change", () => {
    if (!edited) input.value = select.value || input.value;
    cancel();
    update();
  });
  list.addEventListener("change", () => { cancel(); update(); });
  refresh.addEventListener("click", fetchModels);
  update();
  const panel = el("section", { className: "ai-way ai-editor" },
    custom && el("p", { className: "ns-hint" }, dev
      ? say("OpenAI-compatible API or local LLM. Development mode allows HTTP without a key.", "OpenAI互換APIまたはローカルLLM。開発環境ではHTTP・キーなしで接続できます。")
      : say("Use an OpenAI-compatible API or local LLM over HTTPS.", "OpenAI互換APIまたはローカルLLMのHTTPS接続先を指定してください。")),
    custom && el("label", {}, say("Base URL", "接続先URL"), url),
    keyField,
    el("p", { className: "ns-hint ai-key-note" }, (custom ? "" : say("Destination: ", "送信先 ") + new URL(account.router).host + " · ") + say("Save keeps the key in this browser", "保存時にこのブラウザに記録")),
    el("div", { className: "ai-field" }, modelLabel, mode, model, direct), note,
    custom && el("label", { className: "ai-priority" }, ontology, say("Prefer ontology rules", "オントロジーを優先する")),
    custom && el("p", { className: "ns-hint" }, say("Use rules to choose tools and write answers. Otherwise the model needs tool calling.", "規則でツールを選び、回答を作ります。オフの場合はツール呼び出し対応のモデルが必要です。")));
  function draft() {
    cancel();
    const field = manual.checked ? input : select;
    if (!url.reportValidity() || !key.reportValidity() || !field.reportValidity() || !field.value.trim()) return;
    try {
      const source = server();
      const preference = { url: source.url, model: field.value.trim(), manual: manual.checked, ontology: ontology.checked };
      return { ...preference, key: key.value.trim(), source, remember() {
        try { localStorage.setItem(storageKey(id), JSON.stringify({ manual: preference.manual })); }
        catch { note.textContent = say("Browser storage unavailable.", "設定をブラウザに保存できません。"); }
      } };
    } catch (error) { note.textContent = errorText(error); }
  }
  return { panel, key, keyField, url, cancel, draft };
}
