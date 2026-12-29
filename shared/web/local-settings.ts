import { el, say } from "./common.ts";
import { DEV_URL, endpoint, type LocalModel } from "./local-llm.ts";
import { checkedServer, type Account, type Identify } from "./ai-profiles.ts";
import { development, localModel } from "./on-device.ts";

interface Preference { url: string; model: string; manual: boolean; ontology: boolean }
const storageKey = (id: string) => "ontoshelf:model-choice:" + id;
function read(id: string): Partial<Preference> {
  try {
    const p = JSON.parse(localStorage.getItem(storageKey(id)) || "null");
    if (id !== "local") return { manual: p?.manual === true };
    if (typeof p?.url === "string" && typeof p.model === "string") return p;
  } catch { /* Storage may be disabled. */ }
  return {};
}

/** Each panel owns its drafts. Only the selected panel can commit, never a catalog request. */
export function modelPanel(id: string, account: Account, providerOf: Identify) {
  const local = id === "local", custom = id === "custom";
  const dev = development() && (local || custom), saved = read(id);
  let current = local ? localModel() : undefined;
  const prefix = local ? "ai-local" : "ai-" + id.replace(/[^a-z0-9]/gi, "-");
  const initial = current?.model || account.model || (local ? saved.model : "") || "";
  const url = el("input", { type: "url", id: prefix + "-url", required: true, autocomplete: "off",
    value: current?.server.url || account.router || (local && saved.url) || (local && dev ? DEV_URL : ""), placeholder: "https://llm.example.com/v1" });
  const key = el("input", { type: "password", id: local ? "ai-local-key" : "ns-key", value: account.key, autocomplete: "off",
    placeholder: say("Paste your API key", "APIキーを貼り付け") });
  const keyField = el("div", { className: "ai-field" },
    el("label", { htmlFor: key.id }, local && dev ? say("API key (optional)", "APIキー（任意）") : say("API key", "APIキー")), key);
  const manual = el("input", { type: "radio", name: prefix + "-mode", checked: saved.manual === true });
  const list = el("input", { type: "radio", name: prefix + "-mode", checked: !manual.checked });
  const select = el("select", { id: prefix + "-models", required: true });
  const input = el("input", { type: "text", id: prefix + "-model", required: true, value: initial, autocomplete: "off" });
  const refreshLabel = local ? say("Test and list models", "接続テスト・モデル一覧を取得") : say("Refresh models", "一覧を更新");
  const refresh = el("button", { type: "button", className: "ghost", id: prefix + "-test", title: refreshLabel, "aria-label": refreshLabel },
    el("span", { ariaHidden: "true" }, "↻"), el("span", {}, refreshLabel));
  const note = el("p", { role: "status", className: "ns-hint", id: prefix + "-status" });
  const ontology = el("input", { type: "checkbox", id: prefix + "-ontology", checked: current?.ontology ?? saved.ontology !== false });
  const modelLabel = el("label", {}, say("Model", "モデル"));
  const mode = el("div", { className: "ai-mode", role: "radiogroup", "aria-label": say("Model input", "モデルの指定方法") },
    el("label", {}, list, say("From list", "一覧から選択")), el("label", {}, manual, say("Enter ID", "手動入力")));
  const model = el("div", { className: "ai-model" }, select, refresh);
  const direct = el("div", { className: "ai-model" }, input);
  const server = () => {
    const base = endpoint(url.value, dev);
    const token = key.value.trim();
    if (!token && current?.server.url === base) return current.server;
    return checkedServer(base, token, providerOf, dev, local);
  };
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
    const reuse = current?.server.authenticated && current.server.url === url.value;
    key.required = !(local && dev) && !reuse;
    key.placeholder = reuse ? say("Using the current key", "現在のキーを使用") : say("Paste your API key", "APIキーを貼り付け");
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
    key.value = input.value = "";
    options([], "");
    cancel();
    update();
  });
  key.addEventListener("input", () => {
    cancel();
    const value = (url.value === account.router || (local && url.value === saved.url)) ? initial : "";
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
  const panel = el("section", { className: local ? "ai-way ai-editor ai-local" : "ai-way ai-editor" },
    local && el("h3", {}, say("Local LLM (OpenAI-compatible API)", "ローカルLLM（OpenAI互換API）")),
    (custom || local) && el("p", { className: "ns-hint" }, dev
      ? say("Development mode allows HTTP. Use HTTPS to protect your key.", "開発環境ではHTTPも使えます。キーを送るときはHTTPSをお使いください。")
      : say("Enter an HTTPS URL and an API key.", "HTTPSの接続先URLとAPIキーを入力してください。")),
    (custom || local) && el("label", {}, say("Base URL", "接続先URL"), url),
    keyField,
    el("p", { className: "ns-hint ai-key-note" }, local ? say("Only the URL and preferences are saved. Re-enter the key after reload.", "URLと設定のみ保存します。再読み込み後はキーを再入力してください。")
      : (custom ? "" : say("Destination: ", "送信先 ") + new URL(account.router).host + " · ") + say("Save keeps the key in this browser", "保存時にこのブラウザに記録")),
    el("div", { className: "ai-field" }, modelLabel, mode, model, direct), note,
    local && el("label", { className: "ai-priority" }, ontology, say("Prefer ontology rules (recommended)", "オントロジーを優先する（推奨）")),
    local && el("p", { className: "ns-hint" }, say("Rules choose tools and format answers. If off, the model receives the conversation and tool results and must support tool calls.", "規則がツールを選び、回答を整えます。オフの場合は会話とツールの結果をモデルに送ります。ツール呼び出しへの対応が必要です。")));
  function draft() {
    cancel();
    const field = manual.checked ? input : select;
    if (!url.reportValidity() || !key.reportValidity() || !field.reportValidity() || !field.value.trim()) return;
    try {
      const source = server();
      const preference = { url: source.url, model: field.value.trim(), manual: manual.checked, ontology: ontology.checked };
      return { ...preference, key: key.value.trim(), source, remember() {
        try { localStorage.setItem(storageKey(id), JSON.stringify(local ? preference : { manual: preference.manual })); }
        catch { note.textContent = say("Browser storage unavailable.", "設定をブラウザに保存できません。"); }
      } };
    } catch (error) { note.textContent = errorText(error); }
  }
  return { panel, key, keyField, url, cancel, draft, connected(next: LocalModel) {
    current = next;
    url.value = next.server.url;
    key.value = "";
    update();
  } };
}
