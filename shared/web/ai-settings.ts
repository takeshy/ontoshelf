import { el, say } from "./common.ts";
import { choose, prepare, type ComputerModel, type state } from "./on-device.ts";
import { modelPanel } from "./local-settings.ts";
import { activeProfile, checkModel, prefersOntology, rememberOntology, saveSetup, type Account, type Identify, type Models, type Profiles, type Provider } from "./ai-profiles.ts";
import type { LocalModel } from "./local-llm.ts";

export interface Computer { state: Awaited<ReturnType<typeof state>>; inUse?: ComputerModel | "board"; can: string; local?: LocalModel }
interface Runtime {
  providers: Provider[]; identify: Identify; profiles: Profiles; models: Models; blocked: boolean;
  isPublishedMockRouter(url: string, send: typeof fetch): Promise<boolean>;
}
const empty: Account = { id: "", name: "", router: "", model: "", key: "" };
const button = (id: string, text: string) => el("button", { id, type: "button" }, text);
const note = () => el("p", { className: "ns-hint", role: "status" });

/** Each provider and each saved setup has a separate draft. The runtime's chat fields
 * keep their applied values until a successful save reloads this tab. */
export function arrangeSettings(root: HTMLElement, runtime: Runtime, computer?: Computer) {
  const { providers, identify, profiles, models } = runtime;
  const get = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector);
  const body = get(".ns-settings-body"), inUse = get("#ns-in-use"), hint = get("#ns-profile-hint");
  if (!body || !hint || !inUse) return;
  const applied = ["#ns-key", "#ns-router", "#ns-model"].map(id => get<HTMLInputElement>(id)!);
  const clearApplied = () => { for (const field of applied) field.value = ""; };
  if (computer?.inUse || runtime.blocked) clearApplied();
  const active = profiles.loadTabByokSetup();
  const store = profiles.loadByokStore();
  const current = activeProfile(store, active);
  const providerId = (account: Account) => prefersOntology(account.id) || !account.key ? "custom" : providers.find(p => p.router === account.router)?.name ?? "custom";
  const profile = el("select", { id: "ai-profile" }, el("option", { value: "" }, say("New setup", "新しい設定")),
    ...store.profiles.map(p => el("option", { value: p.id }, p.name + " · " + p.model)));
  const remove = button("ai-delete", say("Delete setup", "設定を削除"));
  remove.className = "ghost";
  const setups = el("div", { className: "ai-setups", hidden: !store.profiles.length },
    el("label", {}, say("Saved setup", "保存した設定"), profile), remove);
  const content = el("div", { className: "ai-provider-settings" });
  const save = button("ns-apply", say("Save and start", "保存して始める")), status = note();
  const logins = new Map([["Otari", get("#ns-connect-otari")], ["Otari EU", get("#ns-connect-otari-eu")], ["OpenRouter", get("#ns-connect-openrouter")]]);
  for (const login of logins.values()) login?.addEventListener("click", () => addEventListener("pagehide", () => choose(), { once: true }));
  const choices = el("select", { id: "ai-provider", name: "ai-provider" },
    el("option", { value: "" }, say("Choose a provider", "提供元を選択")));
  const signIn = el("optgroup", { label: say("Sign in or use a key", "ログインまたはAPIキー") });
  const byKey = el("optgroup", { label: say("Use an API key", "APIキーで接続") });
  for (const p of providers) {
    const group = logins.get(p.name) ? signIn : byKey;
    group.append(el("option", { value: p.name }, p.name === "Google AI Studio" ? "Google Gemini" : p.name));
  }
  if (signIn.childElementCount) choices.append(signIn);
  choices.append(byKey);
  if (computer && computer.state !== "unavailable") choices.append(el("option", { value: "chrome" }, say("This computer's AI", "このパソコンのAI")));
  choices.append(el("option", { value: "custom" }, say("Other provider", "その他の提供元")));
  choices.onchange = () => show(choices.value);
  const access = el("span", { className: "ai-access" });
  const providerField = el("div", { className: "ai-field" },
    el("label", { htmlFor: choices.id }, say("AI provider", "AIの提供元")), access, choices);
  const unassigned = el("input", { id: "ns-key", type: "password", autocomplete: "off", placeholder: say("Paste your API key", "APIキーを貼り付け") });
  const destination = note();
  const prompt = signIn.childElementCount ? say("No key? Choose OpenRouter or Otari to sign in.", "キーがない場合は、OpenRouterやOtariを選んでログインできます。")
    : say("Check the destination before saving your key.", "保存前にキーの送信先をご確認ください。");
  unassigned.oninput = () => {
    const provider = identify(unassigned.value);
    destination.textContent = !unassigned.value ? prompt : provider ? say("API destination: ", "キーの送信先: ") + provider.router
      : say("Choose a provider above. No key has been sent.", "提供元を選んでください。キーはまだ送信していません。");
  };
  const label = say("Setup name (optional)", "設定の名前（任意）");
  const name = el("input", { id: "ai-name", type: "text", maxLength: 80, autocomplete: "off", "aria-label": label });
  const nameLabel = el("details", { className: "ai-name" }, el("summary", {}, label), name);

  const drafts = new Map<string, { account: Account; editor: ReturnType<typeof modelPanel>; name: string }>();
  let selected = "", draft: ReturnType<typeof drafts.get>;
  function show(id: string, saved?: Account) {
    const pasted = !selected && !saved ? unassigned.value : "";
    unassigned.value = destination.textContent = "";
    if (draft) { draft.name = name.value; draft.editor.cancel(); }
    selected = id;
    choices.value = id;
    access.textContent = "";
    profile.value = saved?.id || "";
    remove.disabled = !profile.value;
    status.textContent = "";
    save.textContent = say("Save and start", "保存して始める");
    draft = undefined;
    content.replaceChildren();
    nameLabel.hidden = !id || id === "chrome";
    if (!id) {
      destination.textContent = prompt;
      content.append(el("label", {}, say("API key", "APIキー"), unassigned), destination);
      return;
    }
    if (id === "chrome") {
      const on = computer!.inUse === "chrome";
      access.textContent = say("Free, no key", "無料・キー不要");
      save.textContent = on ? say("Stop using it", "使うのをやめる") : computer!.state === "available"
        ? say("Use this computer's AI", "このパソコンのAIを使う") : say("Download and use it", "ダウンロードして使う");
      content.append(el("p", {}, computer!.can, computer!.state === "available" ? "" : say(" Chrome first downloads a model of several GB.", " 最初にChromeが数GBのモデルをダウンロードします。")));
      return;
    }
    const provider = providers.find(p => p.name === id);
    access.textContent = provider?.accessNote || "";
    const slot = saved?.id ? "saved:" + saved.id : id;
    draft = drafts.get(slot);
    if (!draft) {
      const account = saved || { ...empty, ...provider };
      const editor = modelPanel(id, account, identify);
      draft = { account, editor, name: account.name };
      drafts.set(slot, draft);
      if (saved?.id && id === "custom") editor.url.addEventListener("input", () => {
        // Editing an endpoint starts a fresh profile and clears the old key.
        drafts.delete(slot);
        draft = { account: empty, editor, name: "" };
        drafts.set(id, draft);
        name.value = profile.value = "";
        remove.disabled = true;
      }, { once: true });
    }
    name.value = draft.name;
    const login = logins.get(id);
    if (login) content.append(login, el("div", { className: "ai-or" }, say("or use an API key", "またはAPIキーで接続")));
    if (provider?.keyUrl && !draft.editor.keyField.querySelector("a")) draft.editor.keyField.append(el("a", { href: provider.keyUrl, target: "_blank", rel: "noopener noreferrer" },
      saved?.key ? say("Manage API keys ↗", "APIキーを管理 ↗") : say("Get an API key ↗", "APIキーを取得 ↗")));
    if (pasted && id !== "custom") {
      draft.editor.key.value = pasted;
      draft.editor.key.dispatchEvent(new Event("input"));
    }
    content.append(draft.editor.panel);
  }
  profile.onchange = () => {
    const saved = store.profiles.find(p => p.id === profile.value);
    show(saved ? providerId(saved) : "", saved);
  };
  remove.onclick = () => {
    const saved = draft?.account;
    if (!saved?.id || !confirm(say(`Delete “${saved.name}” from this browser?`, `このブラウザから「${saved.name}」を削除しますか？`))) return;
    profiles.deleteByokProfile(saved.id);
    try { rememberOntology(saved.id, false); } catch { /* The mode alone cannot reconnect a deleted profile. */ }
    if (current?.id === saved.id) {
      profiles.saveTabByokSetup(empty);
      if (computer?.inUse !== "chrome") return location.reload();
    }
    drafts.delete("saved:" + saved.id);
    profile.selectedOptions[0].remove();
    setups.hidden = profile.options.length === 1;
    show("");
  };
  const title = get(".ns-settings > summary");
  if (title) title.textContent = say("AI model settings", "AIモデル設定");
  body.replaceChildren(inUse, setups, providerField, content, nameLabel, status, hint, save);
  if (computer?.inUse === "chrome") show("chrome");
  else if (computer?.local) {
    const local = computer.local;
    const saved = current && current.router === local.server.url && current.model === local.model && !!current.key === local.server.authenticated;
    show("custom", saved ? current : { ...empty, router: local.server.url, model: local.model });
    get<HTMLInputElement>("#ai-custom-ontology")!.checked = local.ontology;
  } else if (!computer?.inUse && active.key && active.key !== "demo" && active.router) {
    const saved = current ?? { ...empty, ...active };
    show(providerId(saved), saved);
  } else show("");
  if (runtime.blocked) status.textContent = say("The saved API destination could not be verified. Check the URL and key before reconnecting.", "保存済みのキーの送信先を確認できませんでした。URLとキーを確認してから接続し直してください。");

  save.onclick = async () => {
    if (!selected) {
      const known = identify(unassigned.value);
      if (!known) {
        destination.textContent = say("Choose whose key this is first. Nothing was sent.", "先にキーの提供元を選んでください。キーは送信していません。");
        choices.focus();
        return;
      }
      show(known.name);
    }
    status.textContent = "";
    try {
      if (selected === "chrome") {
        body.inert = true;
        if (computer?.inUse === "chrome") choose();
        else {
          await prepare(part => { status.textContent = Math.floor(part * 100) + "%"; });
          choose("chrome");
        }
        return location.reload();
      }
      const next = draft!.editor.draft();
      if (!next) return;
      body.inert = true;
      status.textContent = say("Checking model…", "モデルを確認しています…");
      if (selected === "custom" && await runtime.isPublishedMockRouter(next.url, (url, init) =>
        fetch(url, { ...init, signal: AbortSignal.timeout(5000) }))) {
        status.textContent = say("This is a demo endpoint. Choose another URL. Your key was not sent.", "デモ用の接続先です。別のURLを指定してください。キーは送信していません。");
        return;
      }
      const model = await checkModel(next.source, next.model, models);
      const saved = saveSetup(profiles, draft!.account, { key: next.key, router: next.url, model }, name.value);
      rememberOntology(saved.id, next.ontology);
      next.remember();
      choose();
      location.reload();
    } catch (error) {
      const reason = error instanceof Error && error.message;
      status.textContent = selected === "chrome" ? say("Could not start this computer's AI.", "このパソコンのAIを起動できませんでした。")
        : reason === "model" ? say("Model unavailable. Refresh the list or check the model ID.", "このモデルは使えません。一覧を更新するかモデルIDを確認してください。")
        : reason === "storage" ? say("Could not save the setup in this browser.", "このブラウザに設定を保存できませんでした。")
        : say("Could not verify this model. Check the URL and API key.", "モデルを確認できませんでした。接続先URLとAPIキーを確認してください。");
    } finally { body.inert = false; }
  };
}
