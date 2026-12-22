import type { Firestore, Transaction } from "@google-cloud/firestore";
import type { EventRecord, Kind, Kinds } from "./records.ts";

export interface Tx {
  get<K extends Kind>(kind: K, id: string): Promise<Kinds[K] | undefined>;
  put<K extends Kind>(kind: K, id: string, value: Kinds[K]): Promise<void> | void;
  delete(kind: Kind, id: string): Promise<void> | void;
}
export interface EventQuery {
  /** At most 30, Firestore's limit for one array-contains-any. */
  keys: string[];
  from: number;
  to?: number;
  limit: number;
}
export interface Store extends Tx {
  /** Reads first, then writes. Runs again when something it read has changed. */
  transaction<T>(run: (tx: Tx) => Promise<T>): Promise<T>;
  list<K extends Kind>(kind: K, field?: keyof Kinds[K] & string, value?: string): Promise<Kinds[K][]>;
  /** Sessions with one of the keys that end after `from` and start before `to`, soonest first. */
  findEvents(query: EventQuery): Promise<EventRecord[]>;
  /** Reads and removes in one step, so a ticket works once. */
  take<K extends Kind>(kind: K, id: string): Promise<Kinds[K] | undefined>;
}

export const MAX_KEYS = 30;
/** A session can have started up to this long ago and still be running. */
export const LONGEST_EVENT_MS = 24 * 3600_000;

function checkQuery({ keys }: EventQuery) {
  if (!keys.length || keys.length > MAX_KEYS) throw new Error(`A search needs 1 to ${MAX_KEYS} keys.`);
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
  private write(key: string, value: unknown) {
    this.versions.set(key, (this.versions.get(key) || 0) + 1);
    if (value === undefined) this.values.delete(key);
    else this.values.set(key, JSON.parse(JSON.stringify(value)));
  }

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
      for (const [key, value] of writes) this.write(key, value);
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

  async findEvents(query: EventQuery) {
    checkQuery(query);
    return (await this.list("event"))
      .filter((e) => e.ends_ms > query.from && (query.to === undefined || e.starts_ms <= query.to) && e.search_keys.some((k) => query.keys.includes(k)))
      .sort((a, b) => a.starts_ms - b.starts_ms || a.id.localeCompare(b.id)).slice(0, query.limit);
  }
}

export class FirestoreStore implements Store {
  private readonly db: Firestore;
  constructor(db: Firestore) { this.db = db; }

  static async open({ projectId, databaseId }: { projectId: string; databaseId: string }) {
    const { Firestore } = await import("@google-cloud/firestore");
    return new FirestoreStore(new Firestore({ projectId, databaseId, ignoreUndefinedProperties: true }));
  }

  private ref(kind: Kind, id: string) { return this.db.collection(`om_${kind}`).doc(id); }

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
    const all = this.db.collection(`om_${kind}`);
    const found = await (field ? all.where(field, "==", value) : all).get();
    return found.docs.map((doc) => doc.data() as Kinds[K]);
  }

  /** Needs the composite index in infra/firestore.indexes.json. */
  async findEvents(query: EventQuery) {
    checkQuery(query);
    let search = this.db.collection("om_event").where("search_keys", "array-contains-any", query.keys)
      .where("starts_ms", ">=", query.from - LONGEST_EVENT_MS);
    if (query.to !== undefined) search = search.where("starts_ms", "<=", query.to);
    const found = await search.orderBy("starts_ms").limit(query.limit).get();
    return found.docs.map((doc) => doc.data() as EventRecord).filter((e) => e.ends_ms > query.from);
  }
}
