import { spawn } from "node:child_process";

const LOCAL = { DEV_LOGIN: "true", DATA_FILE: ":memory:", GOOGLE_CLOUD_PROJECT: "", HOST: "", NODE_ENV: "" };
/** Runs the board and a server with the demo groups on this machine, from `port` on. Data stays in memory. */
export function runDemo(port, extra = {}, stdio = "inherit") {
  const board = `http://localhost:${port}`, home = `http://localhost:${port + 10}`;
  // Two groups get an address of their own, because each site needs its own host.
  const groups = { "ts-circle": `http://127.0.0.1:${port + 1}`, "type-night": `http://127.0.0.1:${port + 2}` };
  const run = (file, env) => spawn(process.execPath, [file], { env: { ...process.env, ...LOCAL, ...env }, stdio });
  const servers = [
    run("board/server/index.ts", { ORIGIN: board, PORT: String(port), HOSTED: home, EXAMPLE: "ts-circle,type-night" }),
    run("packages/ontogather/server/cli.ts", { ...extra, ORIGIN: home, PORT: String(port + 10), MANY_GROUPS: "true", DEMO_DATA: "true", BOARD: board, GROUP_ORIGINS: Object.entries(groups).map((g) => g.join("=")).join(",") }),
  ];
  const stop = () => { for (const server of servers) server.kill(); };
  for (const server of servers) server.on("exit", stop);
  return { board, home, groups, stop };
}
