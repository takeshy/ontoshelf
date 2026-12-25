import { el, say } from "./common.ts";
import { DEV_URL, endpoint, localServer, type LocalModel, type LocalServer } from "./local-llm.ts";
import { choose, development, localModel } from "./on-device.ts";

/** The model list is optional for servers that only implement chat completions. */
export function localSettings(connect: (next: LocalModel) => void) {
  const dev = development();
  let current = localModel();
  const url = el("input", { id: "ai-local-url", type: "url", required: true, autocomplete: "off", spellcheck: false,
    value: current?.server.url || (dev ? DEV_URL : ""), placeholder: "https://llm.example.com/v1" });
  const key = el("input", { id: "ai-local-key", type: "password", autocomplete: "off", spellcheck: false });
  const model = el("input", { id: "ai-local-model", list: "ai-local-models", value: current?.model || "", autocomplete: "off",
    placeholder: say("Enter a model ID or fetch the list", "モデルIDを入力するか、一覧を取得") });
  const options = el("datalist", { id: "ai-local-models" });
  const ontology = el("input", { id: "ai-local-ontology", type: "checkbox", checked: current?.ontology ?? true });
  const help = el("p", { className: "ns-hint" }), note = el("p", { id: "ai-local-status", className: "ns-hint", role: "status" });
  const button = (id: string, text: string) => el("button", { id, type: "button" }, text);
  const test = button("ai-local-test", say("Test and list models", "接続テスト・モデル一覧を取得"));
  const use = button("ai-local-use", say("Use this model", "このモデルを使う"));
  const stop = button("ai-local-stop", say("Disconnect", "接続を解除"));
  const explain = () => {
    help.textContent = ontology.checked
      ? say("The model reads your question. Rules choose tools and the page formats answers. This can reduce errors but limits open-ended answers.", "モデルが質問を読み取り、規則がツールと手順を選びます。誤りを抑えやすい一方、自由な相談には答えられない場合があります。")
      : say("The model receives the conversation and tool results, chooses tools and writes its own answers. It must support tool calls.", "会話とツールの結果をモデルに送り、ツール選択と回答を任せます。ツール呼び出し対応のモデルが必要です。");
  };
  ontology.addEventListener("change", explain);
  explain();
  function refresh() {
    const reuse = current?.server.authenticated && current.server.url === url.value;
    key.required = !dev && !reuse;
    key.placeholder = reuse ? say("Using the current key", "接続中のキーを使用") : "";
    stop.hidden = !current;
    use.textContent = current ? say("Apply changes", "変更を適用") : say("Use this model", "このモデルを使う");
  }
  refresh();
  url.addEventListener("input", () => {
    key.value = model.value = note.textContent = "";
    options.replaceChildren();
    refresh();
  });
  key.addEventListener("input", () => { options.replaceChildren(); note.textContent = ""; });
  stop.addEventListener("click", () => { choose(); location.reload(); });
  function selected(): LocalServer | undefined {
    if (!url.reportValidity()) return;
    let base: string;
    try { base = endpoint(url.value, dev); } catch {
      note.textContent = dev ? say("Enter an HTTP or HTTPS base URL without credentials, query or fragment.", "認証情報、クエリ、フラグメントを含まないHTTPまたはHTTPSのURLを入力してください。")
        : say("Enter an HTTPS base URL without credentials, query or fragment.", "認証情報、クエリ、フラグメントを含まないHTTPSのURLを入力してください。");
      return;
    }
    if (!key.value.trim() && current?.server.url === base) return current.server;
    try { return localServer(base, key.value, dev); } catch {
      note.textContent = say("Enter a valid API key.", "有効なAPIキーを入力してください。");
      key.focus();
    }
  }
  async function run(apply: boolean) {
    const server = selected();
    if (!server) return;
    const fields = [test, use, stop, url, key, model, ontology];
    for (const field of fields) field.disabled = true;
    try {
      if (!apply || !model.value.trim()) {
        note.textContent = say("Checking the connection…", "接続を確認しています…");
        const names = await server.models();
        options.replaceChildren(...names.map((name) => el("option", { value: name })));
        if (!model.value.trim() && names.length === 1) model.value = names[0];
        note.textContent = say(`Found ${names.length} models. Choose one or enter its ID.`, `${names.length}件のモデルを取得しました。モデルを選ぶかIDを入力してください。`);
      }
      if (!apply || !model.value.trim()) return;
      const next = server.use(model.value, ontology.checked);
      connect(next);
      current = next;
      key.value = "";
      url.value = server.url;
      refresh();
      note.textContent = say(`Using ${next.model} at ${server.url}.`, `${server.url} の ${next.model} を使用中です。`);
    } catch (error) {
      note.textContent = (error instanceof Error && error.message === "busy")
        ? say("Wait for the current answer before switching.", "回答が終わってから切り替えてください。")
        : say("Cannot fetch models. Check the URL, API key and CORS, or enter the model ID manually.", "モデルを取得できません。URL、APIキー、CORSの設定を確認するか、モデルIDを直接入力してください。");
    } finally { for (const field of fields) field.disabled = false; }
  }
  test.addEventListener("click", () => void run(false));
  use.addEventListener("click", () => void run(true));
  return el("section", { className: "ai-way ai-local" },
    el("h3", {}, say("Local LLM (OpenAI-compatible API)", "ローカルLLM（OpenAI互換API）")),
    el("p", { className: "ns-hint" }, dev
      ? say("Development mode allows HTTP and an empty key. Use HTTPS to protect your key.", "開発環境ではHTTPとキーなしでも接続できます。キーを送るときはHTTPSをお使いください。")
      : say("An HTTPS URL and an API key are required.", "HTTPSの接続先URLとAPIキーが必要です。")),
    el("label", {}, say("Base URL", "接続先URL"), url),
    el("label", {}, dev ? say("API key (optional)", "APIキー（任意）") : say("API key", "APIキー"), key),
    el("p", { className: "ns-hint" }, say("The key goes directly to this URL. Re-enter it after loading a new page.", "キーは指定した接続先に直接送ります。ページを読み込み直すと再入力が必要です。")),
    test, el("label", {}, say("Model", "モデル"), model), options,
    el("label", { className: "ai-priority" }, ontology, say("Prefer ontology rules (recommended)", "オントロジーを優先する（推奨）")), help,
    el("div", { className: "ai-row" }, use, stop), note);
}
