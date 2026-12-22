// npm run dev: the board at http://localhost:3000 and the demo groups. Settings for meetings and minutes come from .env.
import { existsSync } from "node:fs";
import { runDemo } from "./demo.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");
const { stop } = runDemo(3000);
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, stop);
