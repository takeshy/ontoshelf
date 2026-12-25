import { el, say } from "./common.ts";
import { choose, development, prepare, type ComputerModel, type state } from "./on-device.ts";
import { localSettings } from "./local-settings.ts";
import { endpoint, type LocalModel } from "./local-llm.ts";

interface Provider { name: string; router: string; model: string }
export interface Computer { state: Awaited<ReturnType<typeof state>>; inUse?: ComputerModel | "board"; can: string }

/**
 * Puts the runtime's AI settings in the order a visitor decides: how to connect first, then whose
 * key it is, then the key. The fields and buttons stay the runtime's own. A key whose provider
 * nobody named is held back, because the runtime would send it to the site's default provider.
 */
export function arrangeSettings(root: HTMLElement, providerOf: (key: string) => Provider | undefined, computer?: Computer, connect?: (next: LocalModel) => void) {
  const get = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector);
  const body = get(".ns-settings-body"), key = get<HTMLInputElement>("#ns-key"), router = get<HTMLInputElement>("#ns-router"), apply = get<HTMLButtonElement>("#ns-apply"), hint = get("#ns-profile-hint"), advanced = get<HTMLDetailsElement>(".ns-settings-advanced"), help = get(".ns-key-help"), actions = get(".ns-start-actions");
  if (!body || !key || !router || !apply || !hint || !advanced || !help || !actions) return;
  // The form starts empty: a key saved earlier must not stay next to the address that stands for this computer.
  if (computer?.inUse) {
    // A key it cannot place makes the runtime forget the saved key's provider, so the same key fills the address in again.
    for (const text of ["?", ""]) { key.value = text; key.dispatchEvent(new Event("input")); }
    router.value = hint.textContent = "";
    advanced.open = false;
  }
  const links = [...help.querySelectorAll<HTMLAnchorElement>("[data-ns-provider]")], otari = [get("#ns-connect-otari"), get("#ns-connect-otari-eu")].filter((b) => !!b), openRouter = get("#ns-connect-openrouter");
  const way = (title: string, ...parts: (Node | string)[]) => el("section", { className: "ai-way" }, el("h3", {}, title), ...parts);
  const ways: HTMLElement[] = [];
  // Another AI takes over once the page leaves with it.
  const leaveComputer = () => addEventListener("pagehide", () => choose(), { once: true });

  if (computer && connect) ways.push(localSettings(connect));

  if (computer && computer.state !== "unavailable") {
    const note = el("p", { className: "ns-hint", role: "status" });
    const button = el("button", { type: "button", id: "ai-computer" }, computer.inUse === "chrome" ? say("Stop using it", "使うのをやめる") : computer.state === "available" ? say("Use this computer's AI", "このパソコンのAIを使う") : say("Download and use it", "ダウンロードして使う"));
    button.addEventListener("click", async () => {
      if (computer.inUse === "chrome") { choose(); return location.reload(); }
      button.disabled = true;
      note.textContent = say("Preparing…", "準備しています…");
      try {
        await prepare((part) => { note.textContent = say(`Downloading: ${Math.floor(part * 100)}%`, `ダウンロード中: ${Math.floor(part * 100)}%`); });
        choose("chrome"); location.reload();
      } catch (error) {
        button.disabled = false;
        note.textContent = say("It did not start. Check the free disk space, or use another way below.", "始められませんでした。空き容量を確かめるか、下のほかの方法を使ってください。");
        console.warn("On-device AI", error);
      }
    });
    ways.push(way(say("Try this computer's AI", "このパソコンのAIで試す"),
      el("p", {}, say("Free, with no key and no account. What you write stays on this computer.", "無料で、キーもアカウントも要りません。書いた内容はこのパソコンの外に出ません。"), say(" ", ""), computer.can, say(" Hard questions need another AI below.", "難しい質問には、下の別のAIが必要です。"), computer.state === "available" ? "" : say(" Chrome first downloads a model of several GB.", " 最初に、Chromeが数GBのモデルをダウンロードします。")), button, note));
  }
  if (otari.length || openRouter) ways.push(way(say("Connect without making a key", "キーを作らずにつなぐ"),
    ...(otari.length ? [el("details", { className: "ai-region" }, el("summary", {}, say("Connect with Otari", "Otariで接続")), el("p", {}, say("Which region is your account in?", "アカウントの地域はどちらですか？")), el("div", { className: "ai-row" }, ...otari)),
      el("p", { className: "ns-hint" }, say("Sign in and approve. You set the spending limit yourself. Billing may be required.", "ログインして承認するだけです。利用額の上限を自分で決められます。支払いの設定が必要な場合があります。"))] : []),
    ...(openRouter ? [openRouter, el("p", { className: "ns-hint" }, say("Sign in and approve. Free to start, with a daily limit.", "ログインして承認するだけです。無料で始められ、1日の上限があります。"))] : [])));

  // Each choice uses the runtime's own link, which fills in the address and the model. Only the new tab is left out.
  let choosing = false, own = !!key.value.trim();
  for (const link of links) link.addEventListener("click", (event) => { if (choosing) event.preventDefault(); });
  const fillIn = (link: HTMLAnchorElement) => { choosing = true; try { link.click(); } finally { choosing = false; } };
  const radios = links.map((link) => el("input", { type: "radio", name: "ai-provider", value: link.dataset.nsProvider }));
  const make = el("a", { target: "_blank", rel: "noopener noreferrer" }), sendTo = el("p", { id: "ai-destination", className: "ns-hint", role: "status" });
  const picked = () => links[radios.findIndex((r) => r.checked)] as HTMLAnchorElement | undefined;
  const unknown = () => !!key.value.trim() && !providerOf(key.value.trim()) && !picked() && !own;
  /** An empty address means the site's default provider to the runtime, whoever made the key. */
  const address = () => router.value.trim() || providerOf(key.value.trim())?.router || "";
  const host = () => { try { return new URL(address()).host; } catch { return address(); } };
  const refresh = () => {
    const link = picked();
    make.hidden = !link;
    if (link) { make.href = link.href; make.textContent = say(`Open the page where ${link.dataset.nsProvider} makes keys ↗`, `${link.dataset.nsProvider}のキーを作るページを開く ↗`); }
    sendTo.classList.toggle("warn", unknown());
    sendTo.textContent = unknown() ? say("Choose above whose key this is. Until then it is not sent anywhere.", "どこのキーか分かりません。上から選んでください。選ぶまで、どこにも送りません。")
      : key.value.trim() || link ? say(`Your key goes from this browser straight to ${host()}.`, `キーの送り先: ${host()}（このブラウザから直接送ります）`) : "";
  };
  /** Marks the provider that the address in the form belongs to. */
  const follow = () => { radios.forEach((r, i) => { r.checked = links[i].dataset.router === router.value.trim(); }); refresh(); };
  radios.forEach((radio, i) => radio.addEventListener("change", () => { own = false; fillIn(links[i]); hint.textContent = ""; refresh(); }));
  key.addEventListener("input", () => {
    const text = key.value.trim(), before = picked();
    if (!text || providerOf(text)) { own = false; hint.textContent = ""; return text ? follow() : refresh(); }
    // The runtime takes its provider's settings back for a key it does not know. The visitor's choice counts.
    if (before) fillIn(before);
    if (!own) advanced.open = false;
    hint.textContent = "";
    refresh();
  });
  router.addEventListener("input", () => { own = !!router.value.trim(); follow(); });
  get("#ns-profile")?.addEventListener("change", () => { own = !!key.value.trim(); follow(); });
  root.addEventListener("click", (event) => {
    const button = (event.target as Element).closest?.("button");
    if (button === apply && unknown()) { event.preventDefault(); event.stopImmediatePropagation(); refresh(); radios[0]?.focus(); return; }
    if (button === apply && router.value.trim() && !development()) {
      try { endpoint(router.value); } catch {
        event.preventDefault(); event.stopImmediatePropagation();
        advanced.open = true;
        sendTo.textContent = say("Enter an HTTPS URL.", "HTTPSのURLを入力してください。");
        router.focus();
        return;
      }
    }
    if (button === apply && key.value.trim()) router.value = address();
    if (button && (button === apply || button === openRouter || otari.includes(button))) leaveComputer();
  }, true);

  const about = help.querySelector<HTMLAnchorElement>(":scope > a");
  help.classList.add("ai-replaced");
  ways.push(way(say("Use your own key", "自分のキーを使う"),
    el("fieldset", {}, el("legend", {}, say("1. Whose key?", "1. どこのキーですか？")), el("div", { className: "ai-row" }, ...radios.map((radio, i) => el("label", {}, radio, el("span", {}, links[i].dataset.nsProvider!, links[i].querySelector("small")?.cloneNode(true) as Node | undefined))))), make,
    el("p", { className: "ai-step" }, say("2. Paste the key", "2. キーを貼り付ける")), key.closest("label")!, sendTo, ...[get(".ns-openrouter-key"), get(".ns-otari-key")].filter((n) => !!n), apply, hint, ...(about ? [about] : [])));
  advanced.querySelector("summary")!.textContent = say("Another model, or your own server", "ほかのモデルや、自分のサーバーを使う");
  // What is left of the runtime's row and its long hints is said above.
  actions.remove();
  for (const old of body.querySelectorAll(":scope > .ns-hint")) old.remove();
  for (const section of ways) advanced.before(section);
  if (key.value.trim()) follow(); else refresh();
}
