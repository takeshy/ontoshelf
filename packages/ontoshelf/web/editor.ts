import { ApiError, el, lang, say } from "../../../shared/web/common.ts";

export interface Editor { box: HTMLElement; get: () => string; set: (text: string) => void }

async function send(file: File): Promise<{ url: string; name: string; image: boolean }> {
  if (file.size > 5 * 1024 * 1024) throw new Error(say("A file can have 5 MB at most.", "ファイルは5MBまでです。"));
  const answer = await fetch(`/api/manage/files?${new URLSearchParams({ name: file.name })}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
  const value = await answer.json().catch(() => ({}));
  if (!answer.ok) throw new ApiError(answer.status, value);
  return value;
}

/** A Markdown field: as it will look, or as plain Markdown. Files need a group to belong to, so `files` is off before there is one. */
export function markdownEditor(value: string, { files, placeholder = "" }: { files: boolean; placeholder?: string }): Editor {
  // Until the editor has loaded, and if it cannot load, this plain field holds the text.
  const plain = el("textarea", { rows: 5, maxLength: 10_000, value, placeholder }), place = el("div", {}), problem = el("span", { role: "alert" });
  let editor: { getMarkdown(): string; setMarkdown(text: string): void } | undefined;
  const get = () => {
    if (!editor) return plain.value;
    // The editor hands over what was typed a moment later, or at once when it loses the focus.
    const typing = document.activeElement;
    if (typing instanceof HTMLElement && place.contains(typing)) typing.blur();
    return editor.getMarkdown();
  }, tell = (error: unknown) => { problem.textContent = (error as Error).message; };
  const upload = async (file: File) => { problem.textContent = ""; try { return await send(file); } catch (error) { tell(error); throw error; } };
  const picker = el("input", { type: "file", hidden: true, onchange: async () => {
    const file = picker.files?.[0];
    if (!file) return;
    attach.disabled = true;
    try {
      const { url, name, image } = await upload(file), text = `${get().trimEnd()}\n\n${image ? "!" : ""}[${name}](${url})\n`.trimStart();
      if (editor) editor.setMarkdown(text); else plain.value = text;
    } catch { /* told above */ } finally { attach.disabled = false; picker.value = ""; }
  } });
  const attach = el("button", { type: "button", className: "secondary", onclick: () => picker.click() }, say("Attach a file", "ファイルを添付"));
  const box = el("span", { className: "markdown" }, place, files ? el("span", { className: "attach" }, attach, picker, el("small", {}, say(" It is added at the end. Up to 5 MB, and anyone who opens the page can read it.", " 文の最後に入ります。5MBまで。ページを開いた人は誰でも見られます。"))) : "", problem);
  place.append(plain);
  void (async () => {
    // The editor takes its words from the browser's language. This page has its own.
    Object.defineProperty(navigator, "language", { value: lang, configurable: true });
    const { createWysimark } = await import("wysimark-lite"), holder = el("div", { className: "wysimark" });
    const made = createWysimark(holder, { initialMarkdown: plain.value, placeholder, disableRawMode: false, minHeight: 140, maxHeight: 480, onChange: () => {}, ...(files ? { onImageChange: async (file: File) => (await upload(file)).url } : {}) });
    // It draws itself a little later, and knows no text before that. What was typed here meanwhile goes along.
    const first = plain.value;
    for (let i = 0; !holder.querySelector("[contenteditable]"); i += 1) { if (i > 100) return; await new Promise((done) => setTimeout(done, 20)); }
    if (plain.value !== first) made.setMarkdown(plain.value);
    place.replaceChildren(holder);
    editor = made;
  })().catch(() => { /* the plain field stays */ });
  return { box, get, set: (text) => { if (editor) editor.setMarkdown(text); else plain.value = text; } };
}
