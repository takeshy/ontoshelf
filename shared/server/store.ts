import type { Firestore, Transaction } from "@google-cloud/firestore";
import type { DatabaseSync } from "node:sqlite";
import type { Kind, Kinds } from "./records.ts";

export interface Tx {
  get<K extends Kind>(kind: K, id: string): Promise<Kinds[K] | undefined>;
  put<K extends Kind>(kind: K, id: string, value: Kinds[K]): Promise<void> | void;
  delete(kind: Kind, id: string): Promise<void> | void;
}
export interface Store extends Tx {
  /** Reads first, then writes. Runs again when something it read has changed. */
  transaction<T>(run: (tx: Tx) => Promise<T>): Promise<T>;
  list<K extends Kind>(kind: K, field?: keyof Kinds[K] & string, value?: string): Promise<Kinds[K][]>;
  /** Items whose number `field` lies between two values. */
  between<K extends Kind>(kind: K, field: keyof Kinds[K] & string, from: number, to: number): Promise<Kinds[K][]>;
  /** Reads and removes in one step, so a ticket works once. */
  take<K extends Kind>(kind: K, id: string): Promise<Kinds[K] | undefined>;
}

/** Keeps everything in memory. For local work and tests. */
export class MemoryStore implements Store {
  private readonly values = new Map<string, unknown>();
  private readonly versions = new Map<string, number>();
  private readonly key = (kind: Kind, id: string) => `${kind}/${id}`;

  private read<K extends Kind>(kind: K, id: string) {
    const value = this.values.get(this.key(kind, id));
    return value === undefined ? undefined : (structuredClone(value) as Kinds[K]);
  }
  private set(writes: Iterable<[string, unknown]>) {
    const all = [...writes].map(([key, value]): [string, string | undefined] => [key, value === undefined ? undefined : JSON.stringify(value)]);
    // Saved first: what this server answers from is never ahead of what is kept.
    this.keep(all);
    for (const [key, text] of all) {
      this.versions.set(key, (this.versions.get(key) || 0) + 1);
      if (text === undefined) this.values.delete(key); else this.values.set(key, JSON.parse(text));
    }
  }
  private write(key: string, value: unknown) { this.set([[key, value]]); }
  /** For a store that also keeps the values elsewhere. */
  protected keep(_writes: [string, string | undefined][]) {}
  protected load(key: string, text: string) { this.values.set(key, JSON.parse(text)); }

  async get<K extends Kind>(kind: K, id: string) { return this.read(kind, id); }
  async put<K extends Kind>(kind: K, id: string, value: Kinds[K]) { this.write(this.key(kind, id), value); }
  async delete(kind: Kind, id: string) { this.write(this.key(kind, id), undefined); }
  async take<K extends Kind>(kind: K, id: string) {
    const value = this.read(kind, id);
    this.write(this.key(kind, id), undefined);
    return value;
  }

  /** Like Firestore: writes land together, only if nothing read has changed since. */
  async transaction<T>(run: (tx: Tx) => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const seen = new Map<string, number>();
      const writes = new Map<string, unknown>();
      const result = await run({
        get: async (kind, id) => {
          const key = this.key(kind, id);
          if (writes.size) throw new Error("Read before you write in a transaction.");
          seen.set(key, this.versions.get(key) || 0);
          await null;
          return this.read(kind, id);
        },
        put: (kind, id, value) => { writes.set(this.key(kind, id), value); },
        delete: (kind, id) => { writes.set(this.key(kind, id), undefined); },
      });
      if ([...seen].some(([key, version]) => (this.versions.get(key) || 0) !== version)) continue;
      if (writes.size) this.set(writes);
      return result;
    }
    throw new Error("The transaction kept colliding.");
  }

  async list<K extends Kind>(kind: K, field?: keyof Kinds[K] & string, value?: string) {
    const out: Kinds[K][] = [];
    for (const [key, item] of this.values) {
      if (!key.startsWith(`${kind}/`)) continue;
      if (field && (item as Record<string, unknown>)[field] !== value) continue;
      out.push(structuredClone(item) as Kinds[K]);
    }
    return out;
  }

  async between<K extends Kind>(kind: K, field: keyof Kinds[K] & string, from: number, to: number) {
    return (await this.list(kind)).filter((item) => { const n = item[field] as number; return n >= from && n <= to; });
  }
}

/**
 * One SQLite file, for a server on one machine. Everything is also in memory, and each change
 * is on disk before it counts. Only one server can have the file open.
 */
export class FileStore extends MemoryStore {
  private readonly db: DatabaseSync;
  private constructor(db: DatabaseSync) { super(); this.db = db; }

  static async open(file: string) {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(file);
    try {
      db.exec("PRAGMA locking_mode = EXCLUSIVE; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; CREATE TABLE IF NOT EXISTS items (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID; BEGIN IMMEDIATE; COMMIT;");
    } catch (error) {
      db.close();
      throw new Error(/lock|busy/i.test(String(error)) ? `Another server is using ${file}.` : `${file} cannot be opened: ${error instanceof Error ? error.message : error}`);
    }
    const store = new FileStore(db);
    for (const row of db.prepare("SELECT key, value FROM items").iterate()) store.load(String(row.key), String(row.value));
    return store;
  }
  protected override keep(writes: [string, string | undefined][]) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const put = this.db.prepare("INSERT INTO items (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value"), remove = this.db.prepare("DELETE FROM items WHERE key = ?");
      for (const [key, text] of writes) { if (text === undefined) remove.run(key); else put.run(key, text); }
      this.db.exec("COMMIT");
    } catch (error) { this.db.exec("ROLLBACK"); throw error; }
  }
  close() { this.db.close(); }
}

/** For a server on Google Cloud. A board and a study group server can share one database. */
export class FirestoreStore implements Store {
  private readonly db: Firestore;
  private readonly prefix: string;
  constructor(db: Firestore, prefix: string) { this.db = db; this.prefix = prefix; }
  private name(kind: Kind) { return `${this.prefix}_${kind}`; }

  static async open({ projectId, databaseId }: { projectId: string; databaseId: string }, prefix: string) {
    const { Firestore } = await import("@google-cloud/firestore");
    return new FirestoreStore(new Firestore({ projectId, databaseId, ignoreUndefinedProperties: true }), prefix);
  }

  private ref(kind: Kind, id: string) { return this.db.collection(this.name(kind)).doc(id); }

  async get<K extends Kind>(kind: K, id: string) { return (await this.ref(kind, id).get()).data() as Kinds[K] | undefined; }
  async put<K extends Kind>(kind: K, id: string, value: Kinds[K]) { await this.ref(kind, id).set(value as object); }
  async delete(kind: Kind, id: string) { await this.ref(kind, id).delete(); }
  async take<K extends Kind>(kind: K, id: string) {
    return this.transaction(async (tx) => {
      const value = await tx.get(kind, id);
      if (value) tx.delete(kind, id);
      return value;
    });
  }

  transaction<T>(run: (tx: Tx) => Promise<T>) {
    return this.db.runTransaction((tx: Transaction) => run({
      get: async (kind, id) => (await tx.get(this.ref(kind, id))).data() as never,
      put: (kind, id, value) => { tx.set(this.ref(kind, id), value as object); },
      delete: (kind, id) => { tx.delete(this.ref(kind, id)); },
    }));
  }

  async list<K extends Kind>(kind: K, field?: keyof Kinds[K] & string, value?: string) {
    const all = this.db.collection(this.name(kind));
    const found = await (field ? all.where(field, "==", value) : all).get();
    return found.docs.map((doc) => doc.data() as Kinds[K]);
  }

  async between<K extends Kind>(kind: K, field: keyof Kinds[K] & string, from: number, to: number) {
    const found = await this.db.collection(this.name(kind)).where(field, ">=", from).where(field, "<=", to).get();
    return found.docs.map((doc) => doc.data() as Kinds[K]);
  }
}

export type DataConfig = { file: string } | { projectId: string; databaseId: string };
export function dataConfig(env: NodeJS.ProcessEnv, file: string): DataConfig {
  return env.GOOGLE_CLOUD_PROJECT ? { projectId: env.GOOGLE_CLOUD_PROJECT, databaseId: env.FIRESTORE_DATABASE_ID || "ontoshelf" } : { file: env.DATA_FILE || file };
}
/** ":memory:" keeps nothing after the server stops. */
export async function openStore(data: DataConfig, prefix: string): Promise<Store & { close?: () => void }> {
  if ("projectId" in data) return FirestoreStore.open(data, prefix);
  return data.file === ":memory:" ? new MemoryStore() : FileStore.open(data.file);
}
