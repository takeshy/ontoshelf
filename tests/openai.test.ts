import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { splitOgg } from "../packages/ontogather/server/ogg.ts";
import { clock, openAIWriter, placeProposal, sentences } from "../packages/ontogather/server/openai.ts";
import { Subjects } from "../shared/vocab.ts";

/** One Ogg page with one packet that ends `second` seconds into the sound. */
const page = (second: number, body: string) => {
  const head = Buffer.alloc(28);
  head.write("OggS", 0, "latin1"); head.writeBigUInt64LE(BigInt(second * 48_000), 6); head[26] = 1; head[27] = body.length;
  return Buffer.concat([head, Buffer.from(body)]);
};
const recording = (seconds: number) => Buffer.concat([page(0, "OpusHead"), page(0, "OpusTags"), ...Array.from({ length: seconds }, (_, i) => page(i + 1, `s${i}.`))]);
const subjects = new Subjects([{ id: "generics", broader: [], related: [], names: { en: "Generics", ja: "ジェネリクス" } }]);

test("a long recording is cut into parts that are complete Ogg files", () => {
  const parts = splitOgg(recording(700), 300);
  assert.deepEqual(parts.map((p) => p.at), [0, 300, 600]);
  for (const { data } of parts) {
    assert.match(data.toString("latin1"), /^OggS[^]*OpusHead[^]*OpusTags/);
    assert.equal(data[5], 2);
    assert.equal(data.readBigUInt64LE(data.lastIndexOf("OggS") + 6), BigInt((data === parts[2].data ? 100 : 300) * 48_000));
  }
  // Every second is in one part only.
  assert.equal(parts.map((p) => p.data.toString("latin1").match(/s\d+\./g)!.join("")).join(""), Array.from({ length: 700 }, (_, i) => `s${i}.`).join(""));
  assert.equal(splitOgg(recording(10).subarray(0, -3), 300).length, 1);
  assert.throws(() => splitOgg(Buffer.alloc(40), 300), /not an Ogg/);
});

test("a transcript keeps every word, in short lines", () => {
  const text = "One idea. Then another? ".repeat(80).trim();
  assert.equal(sentences(text).join(" "), text);
  assert.ok(sentences(text).every((line) => line.length <= 300));
  assert.deepEqual([clock(0), clock(300), clock(3905)], ["00:00", "05:00", "1:05:05"]);
});

test("a recording becomes a draft, and an error never shows the key", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "ontoshelf-test-")), file = path.join(folder, "a.ogg");
  try {
    await writeFile(file, recording(400));
    const asked: string[] = [];
    const writer = openAIWriter({ apiKey: "sk-secret", model: "m" }, () => subjects, async (url, init) => {
      asked.push(String(url).replace("https://api.openai.com/v1", ""));
      if (init!.body instanceof FormData) return Response.json({ text: `Part ${asked.length}.` });
      const sent = JSON.parse(String(init!.body));
      assert.equal(sent.store, false); assert.match(sent.input, /Part 1\.\nPart 2\./);
      return Response.json({ output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: JSON.stringify({ summary: "We met.", topics: [{ words: "Generics", quote: "Part 1." }] }) }] }] });
    });
    assert.deepEqual(await writer.fromAudio(file), { summary: "We met.", transcript: [{ at: "00:00", text: "Part 1." }, { at: "05:00", text: "Part 2." }], topics: [{ words: "Generics", subject: "generics", quote: "Part 1." }] });
    assert.deepEqual(asked, ["/audio/transcriptions", "/audio/transcriptions", "/responses"]);
    const noSummary = openAIWriter({ apiKey: "sk-secret", model: "m" }, () => subjects, async (_, init) => (init!.body instanceof FormData ? Response.json({ text: "Said." }) : Response.json({}, { status: 500 })));
    assert.deepEqual(await noSummary.fromAudio(file), { summary: "", transcript: [{ at: "00:00", text: "Said." }, { at: "05:00", text: "Said." }], topics: [] });
    const refused = openAIWriter({ apiKey: "sk-secret", model: "m" }, () => subjects, async () => Response.json({ error: { code: "invalid_api_key", message: "Incorrect key: sk-secret" } }, { status: 401 }));
    await assert.rejects(refused.fromText("x"), (error: Error) => error.message === "OpenAI answered 401 invalid_api_key");
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test("a draft of a gathering keeps only subjects that exist, and asks for the ones that do not", async () => {
  const known = new Subjects([{ id: "programming", broader: [], related: [], names: { en: "Programming" } }, { id: "generics", broader: ["programming"], related: [], names: { en: "Generics", ja: "ジェネリクス" } }]);
  const zig = { names: { en: "Zig", ja: "Zig言語" }, alt: { en: ["ziglang", "Zig", "generics"], ja: ["ジグ"] }, broader: ["programming", "made-up"], same_as: "" };
  const reply = { name: "Zig\u202e Club", address: "Zig Club!", description: "We read.", languages: ["en", "English"], subjects: ["made-up", "generics"], new_subjects: [zig, { ...zig, names: { en: "generics", ja: "" } }] };
  const writer = openAIWriter({ apiKey: "k", model: "m" }, () => known, async (_, init) => { const sent = JSON.parse(String(init!.body)); assert.match(sent.input, /generics: Generics \(under programming\)/); return Response.json({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(reply) }] }] }); });
  const placed = { names: zig.names, alt: { en: ["ziglang"], ja: ["ジグ"] }, broader: ["programming"] };
  assert.deepEqual(await writer.plan("Zig"), { name: "Zig Club", address: "zig-club", description: "We read.", languages: ["en"], subjects: ["generics", "programming"], proposals: [placed] });
  assert.deepEqual(placeProposal(known, { ...zig, same_as: "generics" }), { id: "generics" }, "the same subject under another name is not a new one");
  assert.deepEqual(placeProposal(known, "nonsense"), {});
});
