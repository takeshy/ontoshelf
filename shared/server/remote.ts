import { lookup as resolve, type LookupAddress } from "node:dns";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { SaidError } from "./http.ts";

/** Reads JSON from another site, or sends it some. Throws when the site gives no good answer. */
export type Remote = (url: string, send?: unknown) => Promise<unknown>;

// Anyone can give this server an address to read, so it must not reach the server's own network.
const inside = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]] as const) inside.addSubnet(net, bits, "ipv4");
const outside6 = new BlockList();
outside6.addSubnet("2000::", 3, "ipv6");
// These carry an IPv4 address inside, or are for documentation.
for (const [net, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16]] as const) inside.addSubnet(net, bits, "ipv6");
export const isPublicAddress = (address: string) =>
  isIP(address) === 4 ? !inside.check(address, "ipv4") : isIP(address) === 6 && outside6.check(address, "ipv6") && !inside.check(address, "ipv6");

const LIMIT = 2 * 1024 * 1024;

/** `local` is for work on one machine, where every site is on this computer. */
export function remote({ local = false } = {}): Remote {
  // The connection uses exactly the addresses checked here, so a name cannot change in between.
  const lookup: LookupFunction = (host, options, done) => {
    const answer = (error: NodeJS.ErrnoException | null, found: LookupAddress[]) => {
      const all = local ? found : found.filter((a) => isPublicAddress(a.address));
      if (error || !all.length) return done(error || new SaidError("This address is not on the public internet.", "公開されたインターネット上のアドレスではありません。"), "", 4);
      if (options.all) done(null, all); else done(null, all[0].address, all[0].family);
    };
    // Resolved the way a server that listens on "localhost" does, so both mean the same address.
    resolve(local && host.endsWith(".localhost") ? "localhost" : host, { all: true }, answer);
  };
  return (address, send) => new Promise((done, fail) => {
    const url = new URL(address), secure = url.protocol === "https:", host = url.hostname.replace(/^\[|\]$/g, "");
    if (!local && (!secure || url.port || isIP(host))) throw new SaidError("Only https addresses with a name can be read.", "読めるのは、ドメイン名を使った https のアドレスだけです。");
    const body = send === undefined ? undefined : JSON.stringify(send);
    const req = (secure ? httpsRequest : httpRequest)(url, {
      method: body === undefined ? "GET" : "POST", lookup, signal: AbortSignal.timeout(10_000),
      headers: { Accept: "application/json", "User-Agent": "ontoshelf", ...(body === undefined ? {} : { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) }) },
    }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => { size += chunk.length; if (size > LIMIT) req.destroy(new SaidError("The answer is too large.", "返ってきた内容が大きすぎます。")); else chunks.push(chunk); });
      res.on("end", () => {
        let value: unknown;
        try { value = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { /* not JSON */ }
        // A redirect is not followed: it could lead anywhere.
        if (res.statusCode === 200 && value !== undefined) done(value);
        else {
          const { error, ja } = (value && typeof value === "object" ? value : {}) as { error?: unknown; ja?: unknown };
          fail(typeof error === "string" ? new SaidError(error.slice(0, 300), (typeof ja === "string" ? ja : error).slice(0, 300)) : new SaidError(`The site answered ${res.statusCode}.`, `サイトの応答は ${res.statusCode} でした。`));
        }
      });
      res.on("error", fail);
    });
    req.on("error", fail);
    req.end(body);
  });
}
