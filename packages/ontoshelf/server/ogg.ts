// A long recording is more than the transcription service takes at once. An Ogg file is a row of
// pages, so it can be cut between two of them without decoding the sound.

const TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
  let r = i << 24;
  for (let bit = 0; bit < 8; bit += 1) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
  return r >>> 0;
});
function sign(page: Buffer) {
  page.writeUInt32LE(0, 22);
  let crc = 0;
  for (const byte of page) crc = ((crc << 8) ^ TABLE[((crc >>> 24) ^ byte) & 255]) >>> 0;
  page.writeUInt32LE(crc, 22);
}

/** Opus always counts 48,000 samples a second. */
const RATE = 48_000n;
const NONE = 0xffffffffffffffffn;

/** Cuts an Ogg Opus file into files of about `seconds`, each with the second it starts at. */
export function splitOgg(file: Buffer, seconds: number): { at: number; data: Buffer }[] {
  const pages: { data: Buffer; end: bigint; continued: boolean }[] = [];
  for (let at = 0; at + 27 <= file.length;) {
    if (file.toString("latin1", at, at + 4) !== "OggS") throw new Error("The recording is not an Ogg file.");
    const segments = file[at + 26], body = at + 27 + segments;
    const end = body + file.subarray(at + 27, body).reduce((sum, n) => sum + n, 0);
    if (body > file.length || end > file.length) break; // Cut short while it was written.
    pages.push({ data: file.subarray(at, end), end: file.readBigUInt64LE(at + 6), continued: (file[at + 5] & 1) === 1 });
    at = end;
  }
  // The first pages describe the sound (OpusHead, OpusTags). Every part needs them.
  const first = pages.findIndex((p, i) => i > 0 && p.end !== 0n && p.end !== NONE);
  if (first < 0) return [];
  const head = pages.slice(0, first), parts: { at: number; data: Buffer }[] = [];
  let part: typeof pages = [], start = 0n, last = 0n;
  const close = () => {
    if (!part.length) return;
    const from = start;
    const data = [...head, ...part].map((page, i, all) => {
      const copy = Buffer.from(page.data);
      copy[5] = (copy[5] & 1) | (i === 0 ? 2 : 0) | (i === all.length - 1 ? 4 : 0);
      if (i >= head.length && page.end !== NONE) copy.writeBigUInt64LE(page.end > from ? page.end - from : 0n, 6);
      copy.writeUInt32LE(i, 18);
      sign(copy);
      return copy;
    });
    parts.push({ at: Number(from / RATE), data: Buffer.concat(data) });
    part = []; start = last;
  };
  for (const page of pages.slice(first)) {
    if (last - start >= BigInt(seconds) * RATE && !page.continued) close();
    part.push(page);
    if (page.end !== NONE) last = page.end;
  }
  close();
  return parts;
}
