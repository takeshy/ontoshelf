import type { IncomingMessage, ServerResponse } from "node:http";
import type { Words } from "../lang.ts";

/** An error whose message is meant for people, so it is written in both languages. */
export class SaidError extends Error {
  readonly ja: string;
  constructor(en: string, ja: string) { super(en); this.ja = ja; }
}
export class HttpError extends SaidError {
  readonly status: number;
  readonly code?: string;
  constructor(status: number, en: string, ja: string, code?: string) { super(en, ja); this.status = status; this.code = code; }
}
/** What went wrong, in both languages. An error from Node.js itself has only English. */
export const wordsOf = (error: unknown): Words => {
  const en = error instanceof Error ? error.message : String(error);
  return { en, ja: error instanceof SaidError ? error.ja : en };
};

export function send(res: ServerResponse, status: number, type: string, body: string | Uint8Array, headers: Record<string, string> = {}) {
  res.writeHead(status, { "Content-Type": type, "X-Content-Type-Options": "nosniff", ...headers });
  res.end(body);
}
export const json = (res: ServerResponse, value: unknown, status = 200, headers: Record<string, string> = {}) =>
  send(res, status, "application/json; charset=utf-8", JSON.stringify(value), { "Cache-Control": "no-store", ...headers });
/** A file other sites and agents may read. Holds no private data. */
export const PUBLIC = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-cache" };

export function redirect(res: ServerResponse, to: string) {
  res.writeHead(303, { Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  res.end();
}

export async function readBytes(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, "The request is too large.", "送られた内容が大きすぎます。");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}
export const readBody = async (req: IncomingMessage, limit = 256 * 1024) => (await readBytes(req, limit)).toString("utf8");
export async function readJson(req: IncomingMessage, limit?: number): Promise<Record<string, unknown>> {
  if (!String(req.headers["content-type"] || "").startsWith("application/json")) throw new HttpError(415, "Send JSON.", "JSONで送ってください。");
  let value: unknown;
  try { value = JSON.parse(await readBody(req, limit)); } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "The request is not valid JSON.", "送られた内容をJSONとして読めません。");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "Send a JSON object.", "JSONのオブジェクトを送ってください。");
  return value as Record<string, unknown>;
}

export function cookie(req: IncomingMessage, name: string) {
  return (req.headers.cookie || "").split(";").map((v) => v.trim()).find((v) => v.startsWith(`${name}=`))?.slice(name.length + 1);
}
export function setCookie(res: ServerResponse, name: string, value: string, seconds: number, secure: boolean) {
  const line = `${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${seconds}${secure ? "; Secure" : ""}`;
  const current = res.getHeader("Set-Cookie");
  res.setHeader("Set-Cookie", [...(Array.isArray(current) ? current : current ? [String(current)] : []), line]);
}
