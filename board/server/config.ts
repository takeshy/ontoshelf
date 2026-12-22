import { siteOrigin } from "../../shared/feed.ts";
import { dataConfig } from "../../shared/server/store.ts";
import { listOf, webConfig } from "../../shared/server/web.ts";

/** Settings from the environment. Nothing here is sent to a browser. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const web = webConfig(env, 3000), hosted = env.HOSTED ? siteOrigin(env.HOSTED, !web.secure) : undefined;
  if (env.HOSTED && !hosted) throw new Error("HOSTED must be an https address.");
  return {
    ...web, data: dataConfig(env, "board.db"), adminEmails: listOf(env.ADMIN_EMAILS).map((email) => email.toLowerCase()),
    /** A server where people can have their group's site hosted, if the operator runs one. */
    hosted,
    /** Two or three sites the start page links to as an example comparison. */
    example: listOf(env.EXAMPLE),
  };
}
export type Config = ReturnType<typeof loadConfig>;
