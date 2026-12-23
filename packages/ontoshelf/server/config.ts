import { siteOrigin } from "../../../shared/feed.ts";
import { dataConfig, type DataConfig } from "../../../shared/server/store.ts";
import type { MailConfig } from "./mail.ts";
import { listOf, webConfig } from "../../../shared/server/web.ts";

/** Settings from the environment. Nothing here is sent to a browser. */
export interface Config {
  /** The study group's site. With many groups, the site where they are created and people sign in. */
  origin: string;
  secure: boolean;
  devLogin: boolean;
  port: number;
  host: string;
  google?: { clientId: string; clientSecret: string };
  /** One server for many groups, each on a subdomain of `origin`. */
  many: boolean;
  /** Fixed addresses for some groups, by id. Used on one machine, where each site needs its own host. */
  groupOrigins: Map<string, string>;
  /** Who may set up the site when it holds one group. */
  organizer?: string;
  /** The board that lists groups, if any. */
  board?: string;
  demo: boolean;
  /** The secret part of the link that signs people in as a demo visitor. Without it there is no such link. */
  demoKey?: string;
  data: DataConfig;
  livekit?: { url: string; apiKey: string; apiSecret: string; recordings: Recordings };
  openai?: { apiKey: string; model: string };
  /** Sends letters about applications. Without it none are sent, and the pages say so. */
  mail?: MailConfig;
}
/** Where the recorder saves: a folder both can reach, or a Cloud Storage bucket. */
export type Recordings = { folder: string; days: number } | { bucket: string };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const web = webConfig(env, 3000), many = env.MANY_GROUPS === "true", organizer = env.ORGANIZER_EMAIL?.trim().toLowerCase();
  if (web.secure && !many && !organizer) throw new Error("ORGANIZER_EMAIL is required: only this person can set up the site.");
  const board = env.BOARD ? siteOrigin(env.BOARD, !web.secure) : undefined;
  if (env.BOARD && !board) throw new Error("BOARD must be an https address.");
  if (env.OPENAI_API_KEY && !env.OPENAI_MODEL) throw new Error("OPENAI_MODEL is required with OPENAI_API_KEY.");
  if (env.LIVEKIT_URL && !(env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET)) throw new Error("LIVEKIT_API_KEY and LIVEKIT_API_SECRET are required with LIVEKIT_URL.");
  if (env.LIVEKIT_URL && !env.RECORDING_BUCKET && !env.RECORDINGS_DIR) throw new Error("RECORDINGS_DIR or RECORDING_BUCKET is required with LIVEKIT_URL.");
  const demoKey = env.DEMO_LOGIN_KEY?.trim();
  if (demoKey && !/^[\w-]{24,}$/.test(demoKey)) throw new Error("DEMO_LOGIN_KEY must be 24 or more letters, digits, - and _.");
  const perDay = Number(env.MAIL_PER_DAY || 100);
  if (env.RESEND_API_KEY && !env.MAIL_FROM) throw new Error("MAIL_FROM is required with RESEND_API_KEY.");
  if (!(Number.isSafeInteger(perDay) && perDay > 0)) throw new Error("MAIL_PER_DAY must be a whole number from 1.");
  const days = Number(env.RECORDING_DAYS || 30);
  if (!(days > 0)) throw new Error("RECORDING_DAYS must be a number of days.");
  return {
    ...web, many, demo: env.DEMO_DATA === "true", data: dataConfig(env, "ontoshelf.db"),
    groupOrigins: new Map(listOf(env.GROUP_ORIGINS).map((pair) => {
      const at = pair.indexOf("=");
      return [pair.slice(0, at), new URL(pair.slice(at + 1)).origin];
    })),
    ...(demoKey && many ? { demoKey } : {}), ...(organizer ? { organizer } : {}), ...(board ? { board } : {}),
    ...(env.LIVEKIT_URL ? { livekit: {
      url: env.LIVEKIT_URL, apiKey: env.LIVEKIT_API_KEY!, apiSecret: env.LIVEKIT_API_SECRET!,
      recordings: env.RECORDING_BUCKET ? { bucket: env.RECORDING_BUCKET } : { folder: env.RECORDINGS_DIR!, days },
    } } : {}),
    ...(env.OPENAI_API_KEY ? { openai: { apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL! } } : {}),
    ...(env.RESEND_API_KEY ? { mail: { key: env.RESEND_API_KEY.trim(), from: env.MAIL_FROM!, perDay } } : {}),
  };
}
