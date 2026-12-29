import { endpoint, localServer, type LocalServer } from "./local-llm.ts";

export interface Connection { key: string; router: string; model: string }
export interface Account extends Connection { id: string; name: string }
export interface Provider { name: string; router: string; model: string; keyUrl: string; accessNote: string }
export type Identify = (key: string) => Provider | null;
export interface Profiles {
  loadByokStore(): { profiles: Account[]; selectedId: string };
  loadTabByokSetup(): Connection;
  upsertByokProfile(account: Account): { profile: Account | null };
  saveTabByokSetup(account: Connection): void;
  deleteByokProfile(id: string): void;
}
export interface Models {
  normalizeModelName(value: string): string;
  isPublishedModel(value: string, names: string[]): boolean;
  isPlaceholderModel(value: string): boolean;
}

/** The runtime treats port 8003 as a mock and substitutes the site's default router. */
export function checkedServer(url: string, key: string, identify: Identify, dev: boolean, custom: boolean) {
  const base = endpoint(url, dev), token = key.trim(), owner = identify(token);
  if (/:8003(\/|$)/.test(base)) throw new Error("mock");
  if (owner && owner.router !== base) throw new Error("provider");
  if ((!token && !(custom && dev)) || token === "demo") throw new Error("key");
  return localServer(base, token, dev);
}

/** A saved router may have been replaced by the runtime during boot. Never transfer its key. */
export function canResume(setup: Connection, actual: string, identify: Identify, dev: boolean) {
  const expected = setup.router || identify(setup.key)?.router;
  if (!expected) return false;
  try { return checkedServer(expected, setup.key, identify, dev, false).url === endpoint(actual, dev); }
  catch { return false; }
}

export function sameSetup(a: Connection, b: Connection) {
  return a.router === b.router && a.key === b.key && a.model === b.model;
}

export function activeProfile(store: ReturnType<Profiles["loadByokStore"]>, active: Connection) {
  return store.profiles.find(p => p.id === store.selectedId && sameSetup(p, active))
    ?? store.profiles.find(p => sameSetup(p, active));
}

// The reference profile store only keeps connection fields. Keep the mode separately, never a second key.
const modeKey = (id: string) => "ontoshelf:ontology:" + id;
export function prefersOntology(id: string) {
  try { return !!id && localStorage.getItem(modeKey(id)) === "yes"; } catch { return false; }
}
export function rememberOntology(id: string, enabled: boolean) {
  try {
    if (enabled) localStorage.setItem(modeKey(id), "yes");
    else localStorage.removeItem(modeKey(id));
  } catch { throw new Error("storage"); }
}

/** Normal keyed chats use the runtime. Form extraction and keyless development use the same saved connection. */
export function profileModel(profiles: Profiles, identify: Identify, dev: boolean) {
  const account = activeProfile(profiles.loadByokStore(), profiles.loadTabByokSetup());
  if (!account?.router || !account.model) return;
  const ontology = prefersOntology(account.id);
  if (!ontology && (account.key || !dev)) return;
  try { return checkedServer(account.router, account.key, identify, dev, true).use(account.model, ontology); }
  catch { return; }
}

/** A new URL is a new setup, even if the draft started from a saved one. */
export function saveSetup(store: Profiles, previous: Account, next: Connection, name: string) {
  const id = previous.router === next.router ? previous.id : "";
  const saved = store.upsertByokProfile({ ...next, name: name.trim() || new URL(next.router).host, id }).profile;
  if (!saved || !sameSetup(saved, next)) throw new Error("storage");
  store.saveTabByokSetup(saved);
  if (!sameSetup(store.loadTabByokSetup(), next)) throw new Error("storage");
  return saved;
}

/** Validate the draft independently. The chat still reads its original fields during and after a failed save. */
export async function checkModel(source: LocalServer, value: string, models: Models) {
  const model = models.normalizeModelName(value);
  if (models.isPlaceholderModel(model)) throw new Error("model");
  let names: string[];
  try { names = await source.models(); }
  catch (error) {
    // A chat-only API can omit the catalog. Do not treat a rejected key as a missing list.
    if (error instanceof Error && ["LLM HTTP 404", "LLM HTTP 405", "No models"].includes(error.message)) return model;
    throw error;
  }
  if (!models.isPublishedModel(model, names)) throw new Error("model");
  return model;
}
