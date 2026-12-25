// Small models only fill in forms. The search and the ontology decide everything else.
import { localServer, type LocalModel } from "./local-llm.ts";

type State = "unavailable" | "downloadable" | "downloading" | "available";
interface Session { prompt(text: string, options: object): Promise<string>; clone(options?: object): Promise<Session>; destroy(): void }
interface Model { availability(options: object): Promise<State>; create(options: object): Promise<Session> }
const model = () => (globalThis as { LanguageModel?: Model }).LanguageModel;

const LANGUAGES = ["en", "ja"];
// Chrome asks for the same options when it is asked about the model and when it opens one.
const OPTIONS = { expectedInputs: [{ type: "text", languages: LANGUAGES }], expectedOutputs: [{ type: "text", languages: LANGUAGES }] };

const CHOICE = "ontoshelf:on-device", PROFILE = "ontoshelf:local-llm";
export type ComputerModel = "chrome" | "local";
export const development = () => globalThis.document?.getElementById("page-data")?.dataset?.development === "true";
let active: LocalModel | undefined;

/** Only a keyless development connection can be resumed without re-entering a key. */
export function localModel(): LocalModel | undefined {
  if (window.parent !== window) return;
  if (active) return active;
  try {
    if (!development() || localStorage.getItem(CHOICE) !== "local") return;
    const saved = JSON.parse(localStorage.getItem(PROFILE) || "null");
    if (saved?.keyless === true) return active = localServer(saved.url, "", true).use(saved.model, saved.ontology !== false);
  } catch { /* Invalid or inaccessible storage leaves the model disconnected. */ }
}
export function useLocal(next: LocalModel) {
  active = next;
  try {
    localStorage.removeItem(CHOICE);
    localStorage.removeItem(PROFILE);
    if (!next.server.authenticated && development()) {
      localStorage.setItem(PROFILE, JSON.stringify({ url: next.server.url, model: next.model, ontology: next.ontology, keyless: true }));
      localStorage.setItem(CHOICE, "local");
    }
  } catch { /* The connection still works on the current page. */ }
}
export function chosen(): ComputerModel | undefined {
  if (localModel()) return "local";
  try {
    const saved = localStorage.getItem(CHOICE);
    if (saved === "yes") return "chrome";
  } catch { /* storage is off */ }
}
export function choose(next?: "chrome") {
  active = undefined;
  try {
    localStorage.removeItem(PROFILE);
    if (next) localStorage.setItem(CHOICE, "yes");
    else localStorage.removeItem(CHOICE);
  } catch { /* storage is off */ }
}

export async function state(): Promise<State> {
  try { return (await model()?.availability(OPTIONS)) || "unavailable"; } catch { return "unavailable"; }
}

/** Downloads the model when it is not there yet. Chrome allows that only right after a click. */
export async function prepare(progress: (part: number) => void) {
  const session = await model()!.create({ ...OPTIONS, monitor: (m: EventTarget) => m.addEventListener("downloadprogress", (e) => progress((e as ProgressEvent).loaded)) });
  session.destroy();
}

export interface Example { from: string; to: object }
/** Has the model fill in one form, given as a JSON Schema. */
export type Fill = (form: { system: string; examples?: Example[]; text: string; schema: object; signal?: AbortSignal }) => Promise<unknown>;

const LONGEST_MS = 45_000;
export function filler(): Fill {
  // Reading the same instructions again takes seconds, so each form keeps a session and works on copies of it.
  const ready = new Map<string, Promise<Session>>();
  return async ({ system, examples = [], text, schema, signal }) => {
    const limit = AbortSignal.timeout(LONGEST_MS), stop = signal ? AbortSignal.any([signal, limit]) : limit;
    let base = ready.get(system);
    if (!base) {
      base = model()!.create({ ...OPTIONS, initialPrompts: [{ role: "system", content: system }, ...examples.flatMap((e) => [{ role: "user", content: e.from }, { role: "assistant", content: JSON.stringify(e.to) }])] });
      ready.set(system, base);
      base.catch(() => ready.delete(system));
    }
    const session = await (await base).clone({ signal: stop });
    try { return JSON.parse(await session.prompt(text, { responseConstraint: schema, signal: stop })); } finally { session.destroy(); }
  };
}
