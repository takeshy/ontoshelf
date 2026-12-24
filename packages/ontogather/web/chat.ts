import { el, lang, say } from "../../../shared/web/common.ts";
import { icon } from "./icons.ts";

export const MOST_BYTES = 10 * 1024 * 1024, MOST_LETTERS = 2000;
/** Pictures a browser only draws. Every other file, SVG and HTML too, can only be saved. */
export const drawable = (type: string) => /^image\/(png|jpeg|gif|webp|avif)$/.test(type);
export const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
/** Splits a message at its web addresses. */
export function addresses(text: string): { text: string; link: boolean }[] {
  return text.split(/(https?:\/\/[^\s<>"'、。）」』]+)/g).filter(Boolean).map((part) => ({ text: part, link: /^https?:\/\//.test(part) && URL.canParse(part) }));
}

interface Sender { text(text: string): Promise<unknown>; file(file: File, progress: (part: number) => void): Promise<unknown> }

/** The messages of one meeting. They go from browser to browser through the meeting server, and nothing keeps them. */
export class Chat {
  private readonly list = el("ol", { className: "messages", "aria-live": "polite" });
  private readonly problem = el("p", { role: "alert" });
  private readonly input = el("textarea", { rows: 1, maxLength: MOST_LETTERS, placeholder: say("Send a message", "メッセージを送る"), "aria-label": say("Message", "メッセージ") });
  readonly box: HTMLElement;
  private readonly urls: string[] = [];
  private readonly send: Sender;
  private readonly arrived: (from: string, text: string) => void;

  constructor(send: Sender, arrived: (from: string, text: string) => void) {
    this.send = send; this.arrived = arrived;
    const pick = el("input", { type: "file", multiple: true, hidden: true, onchange: () => { this.files(pick.files); pick.value = ""; } });
    const form = el("form", { onsubmit: (e: Event) => { e.preventDefault(); void this.say(); } }, el("button", { type: "button", className: "round", "aria-label": say("Attach a file", "ファイルを添付"), title: say("Attach a file (up to 10 MB)", "ファイルを添付（10 MBまで）"), onclick: () => pick.click() }, icon("clip")), this.input, el("button", { className: "round", "aria-label": say("Send", "送信"), title: say("Send", "送信") }, icon("send")), pick);
    this.input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); void this.say(); } });
    this.input.addEventListener("input", () => this.fit());
    this.input.addEventListener("paste", (e) => { if (e.clipboardData?.files.length) { e.preventDefault(); this.files(e.clipboardData.files); } });
    this.box = el("div", { className: "chat" }, el("p", { className: "note" }, say("Everyone here now can read this. It is gone when you leave, and does not go into the minutes.", "いま会議にいる全員に届きます。退出すると消え、議事録にも入りません。")), this.list, this.problem, form);
    this.box.addEventListener("dragover", (e) => { e.preventDefault(); this.box.classList.add("over"); });
    this.box.addEventListener("dragleave", () => this.box.classList.remove("over"));
    this.box.addEventListener("drop", (e) => { e.preventDefault(); this.box.classList.remove("over"); this.files(e.dataTransfer?.files); });
  }
  focus() { this.input.focus(); }
  close() { for (const url of this.urls) URL.revokeObjectURL(url); }
  private fit() { this.input.style.height = "auto"; this.input.style.height = `${Math.min(140, this.input.scrollHeight + 2)}px`; }

  private add(from: string | undefined, ...content: (Node | string)[]) {
    const low = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 80, body = el("div", { className: "said" }, ...content);
    this.list.append(el("li", from === undefined ? { className: "own" } : {}, el("p", {}, el("b", {}, from ?? say("You", "あなた")), " ", el("span", {}, new Intl.DateTimeFormat(lang, { hour: "numeric", minute: "2-digit" }).format(new Date()))), body));
    if (low || from === undefined) this.list.scrollTop = this.list.scrollHeight;
    return body;
  }
  private words(text: string) { return addresses(text).map((part) => (part.link ? el("a", { href: part.text, target: "_blank", rel: "noopener noreferrer" }, part.text) : part.text)); }
  private show(name: string, blob: Blob): Node[] {
    const url = URL.createObjectURL(drawable(blob.type) ? blob : new Blob([blob], { type: "application/octet-stream" }));
    this.urls.push(url);
    return [drawable(blob.type) ? el("img", { src: url, alt: name, onload: () => { this.list.scrollTop = this.list.scrollHeight; } }) : null, el("a", { className: "file", href: url, download: name }, icon("file"), el("span", {}, name), el("small", {}, size(blob.size)))].filter((n) => n !== null);
  }

  private async say() {
    const text = this.input.value.trim();
    if (!text) return;
    this.problem.textContent = "";
    // Emptied before it goes out: pressing Enter again while it is on its way must not send it twice.
    this.input.value = ""; this.fit();
    try { await this.send.text(text); this.add(undefined, ...this.words(text)); }
    catch { this.input.value = [text, this.input.value].filter(Boolean).join("\n"); this.fit(); this.problem.textContent = say("The message was not sent. Try again.", "送れませんでした。もう一度試してください。"); }
  }
  private files(files: FileList | null | undefined) { for (const file of [...(files || [])]) void this.file(file); }
  private async file(file: File) {
    this.problem.textContent = "";
    if (file.size > MOST_BYTES) { this.problem.textContent = say(`${file.name} is larger than 10 MB. Share a link to it instead.`, `「${file.name}」は10 MBを超えています。リンクで共有してください。`); return; }
    const state = el("span", {}, say("Sending…", "送信中…")), body = this.add(undefined, `${file.name} `, state);
    try { await this.send.file(file, (part) => { state.textContent = say(`Sending… ${Math.round(part * 100)}%`, `送信中… ${Math.round(part * 100)}%`); }); body.replaceChildren(...this.show(file.name, file)); this.list.scrollTop = this.list.scrollHeight; }
    catch { state.textContent = say("Not sent", "送れませんでした"); }
  }
  /** What someone else wrote. */
  text(from: string, text: string) { const short = text.slice(0, MOST_LETTERS); this.add(from, ...this.words(short)); this.arrived(from, short); }
  async incoming(from: string, name: string, type: string, total: number | undefined, parts: AsyncIterable<Uint8Array>) {
    if (total === undefined || total > MOST_BYTES) return;
    const plain = name.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069/\\]/g, "").slice(0, 120) || "file", body = this.add(from, `${plain} `, say("Receiving…", "受信中…")), got: BlobPart[] = [];
    let bytes = 0;
    try {
      for await (const part of parts) { bytes += part.length; if (bytes > MOST_BYTES) throw new Error("too large"); got.push(part as Uint8Array<ArrayBuffer>); }
      body.replaceChildren(...this.show(plain, new Blob(got, { type }))); this.arrived(from, plain);
    } catch { body.textContent = `${plain}: ${say("Not received", "受け取れませんでした")}`; }
  }
}
