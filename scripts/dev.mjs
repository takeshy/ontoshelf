// npm run dev [-- 3200]: the board and the demo groups. Settings for meetings and minutes come from .env.
import { existsSync } from "node:fs";
import { runDemo } from "./demo.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");
const port = Number(process.argv[2] ?? 3000);
if (!Number.isInteger(port) || port < 1 || port + 10 > 65535) throw new Error("Choose a board port from 1 to 65525.");
const { stop } = runDemo(port);
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, stop);
