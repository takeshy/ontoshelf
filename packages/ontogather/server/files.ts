import { HttpError } from "../../../shared/server/http.ts";
import { newId } from "../../../shared/server/ids.ts";
import type { Group, StoredFile } from "../../../shared/server/records.ts";
import type { Service } from "./service.ts";

export const FILE_MAX = 5 * 1024 * 1024;
const MOST_FILES = 60, DAY = 24 * 3600_000, PART = 700_000;
/** Only these are shown in the page. The bytes decide, not the name or what the browser said. */
const IMAGES: [string, (b: Buffer) => boolean][] = [
  ["image/png", (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))], ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/gif", (b) => /^GIF8[79]a/.test(b.toString("latin1", 0, 6))], ["image/webp", (b) => b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP"],
];

/** Images and files the organizer puts in a description. They live in the same store as the rest, in parts, because a document there holds 1 MB at most. */
export class Files {
  private readonly service: Service;
  constructor(service: Service) { this.service = service; }

  async add(group: Group, given: string, body: Buffer): Promise<{ url: string; name: string; image: boolean }> {
    if (!body.length) throw new HttpError(400, "The file is empty.", "ファイルが空です。");
    const { store } = this.service, all = await store.list("file", "group", group.id), most = group.byVisitor ? 10 : 50;
    if (all.length >= MOST_FILES || all.reduce((sum, f) => sum + f.size, body.length) > most * 1024 * 1024) throw new HttpError(409, `A gathering can keep ${MOST_FILES} files and ${most} MB at most. Files no description uses any more are deleted after a day.`, `1つのコミュニティで置けるファイルは、${MOST_FILES}個、合計${most}MBまでです。どの説明でも使わなくなったファイルは、1日たつと消えます。`);
    const name = given.normalize("NFC").replace(/[\p{Cc}\p{Cf}/\\?#%()[\]<>"'`*|]/gu, "").replace(/\s+/g, "-").replace(/^[.-]+/, "").slice(-80) || "file";
    const type = IMAGES.find(([, is]) => is(body))?.[0] || "application/octet-stream", id = newId("f"), text = body.toString("base64"), parts = Math.ceil(text.length / PART);
    // The parts first: a file that is listed is whole.
    for (let n = 0; n < parts; n += 1) await store.put("filePart", `${id}_${n}`, { id: `${id}_${n}`, file: id, data: text.slice(n * PART, (n + 1) * PART) });
    await store.put("file", id, { id, group: group.id, name, type, size: body.length, parts, at: new Date(this.service.now()).toISOString() });
    return { url: `/files/${id}/${encodeURIComponent(name)}`, name, image: type !== "application/octet-stream" };
  }

  async read(group: Group, id: string): Promise<{ file: StoredFile; body: Buffer }> {
    const { store } = this.service, file = await store.get("file", id), missing = () => new HttpError(404, "There is no such file.", "ファイルが見つかりません。");
    if (file?.group !== group.id) throw missing();
    const parts = await Promise.all(Array.from({ length: file.parts }, (_, n) => store.get("filePart", `${id}_${n}`)));
    if (parts.some((p) => !p)) throw missing();
    return { file, body: Buffer.from(parts.map((p) => p!.data).join(""), "base64") };
  }

  private async delete(file: StoredFile) {
    await this.service.store.delete("file", file.id);
    for (let n = 0; n < file.parts; n += 1) await this.service.store.delete("filePart", `${file.id}_${n}`);
  }
  async clear(group: string) { for (const file of await this.service.store.list("file", "group", group)) await this.delete(file); }
  /** Deletes what no description uses. A day's grace, because a file is there before the text is saved. */
  async tidy(group: Group) {
    const { store } = this.service, old = (await store.list("file", "group", group.id)).filter((f) => Date.parse(f.at) < this.service.now() - DAY);
    if (!old.length) return;
    const text = [(await store.get("group", group.id))?.description, ...(await store.list("event", "group", group.id)).map((e) => e.description)].join("\n");
    for (const file of old) if (!text.includes(`/files/${file.id}/`)) await this.delete(file);
  }
}
