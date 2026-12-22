/** Settings from the environment. Nothing here is sent to a browser. */
export interface Config {
  production: boolean;
  /** The service's own origin: the top page, the comparison pages and sign-in. */
  appOrigin: string;
  /** Fixed addresses for some groups, by id. Used on one machine, where each site needs its own host. */
  groupOrigins: Map<string, string>;
  port: number;
  host: string;
  devLogin: boolean;
  demo: boolean;
  google?: { clientId: string; clientSecret: string };
  adminEmails: string[];
  firestore?: { projectId: string; databaseId: string };
  livekit?: { url: string; apiKey: string; apiSecret: string; bucket: string };
  gemini?: { apiKey: string; model: string };
}

const list = (value: string | undefined) => (value || "").split(",").map((v) => v.trim()).filter(Boolean);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === "production";
  const appOrigin = new URL(env.APP_ORIGIN || "http://localhost:3000").origin;
  if (production && !appOrigin.startsWith("https:")) throw new Error("APP_ORIGIN must use https in production.");
  const devLogin = env.DEV_LOGIN === "true";
  if (production && devLogin) throw new Error("DEV_LOGIN is for local work only.");
  const all = (...names: string[]) => names.every((name) => env[name]);
  if (production && !env.GOOGLE_CLOUD_PROJECT) throw new Error("GOOGLE_CLOUD_PROJECT is required in production.");
  if (all("GEMINI_API_KEY") && !env.GEMINI_MODEL) throw new Error("GEMINI_MODEL is required with GEMINI_API_KEY.");
  return {
    production, appOrigin, devLogin,
    groupOrigins: new Map(list(env.GROUP_ORIGINS).map((pair) => {
      const at = pair.indexOf("=");
      return [pair.slice(0, at), new URL(pair.slice(at + 1)).origin];
    })),
    port: Number(env.PORT || new URL(appOrigin).port || 3000),
    host: env.HOST || (production ? "0.0.0.0" : "localhost"),
    demo: env.DEMO_DATA === "true",
    ...(all("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET") ? { google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET! } } : {}),
    adminEmails: list(env.ADMIN_EMAILS).map((email) => email.toLowerCase()),
    ...(env.GOOGLE_CLOUD_PROJECT ? { firestore: { projectId: env.GOOGLE_CLOUD_PROJECT, databaseId: env.FIRESTORE_DATABASE_ID || "ontomeet" } } : {}),
    ...(all("LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET", "RECORDING_BUCKET") ? {
      livekit: {
        url: env.LIVEKIT_URL!, apiKey: env.LIVEKIT_API_KEY!, apiSecret: env.LIVEKIT_API_SECRET!, bucket: env.RECORDING_BUCKET!,
      },
    } : {}),
    ...(env.GEMINI_API_KEY ? { gemini: { apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL! } } : {}),
  };
}
