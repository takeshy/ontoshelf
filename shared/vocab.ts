import { define, type Schema, type SchemaBuilder, type Term, type Vocabulary } from "onto-ts-core";
import { fold } from "./facts.ts";

/** One subject as vocab/subjects.json and the store keep it. */
export interface SubjectData {
  id: string;
  broader: string[];
  related: string[];
  names: Record<string, string>;
  alt?: Record<string, string[]>;
  wikidata?: string;
  /** Set when a subject was merged or renamed: searches use the subject named here. */
  replacedBy?: string;
}

export const VOCABULARY = "subjects";
export const PREFIX = "https://ontoshelf.example/ns#";

/** Adds the subjects to a schema as a SKOS vocabulary. */
export function addVocabulary(s: SchemaBuilder, subjects: readonly SubjectData[]) {
  s.vocabulary(VOCABULARY, (v) => {
    for (const subject of subjects) {
      v.term(subject.id, subject.replacedBy ? { deprecated: true, replacedBy: subject.replacedBy } : {}, (t) => {
        for (const [lang, name] of Object.entries(subject.names)) t.prefLabel(name, { lang });
        for (const [lang, names] of Object.entries(subject.alt || {})) for (const name of names) t.altLabel(name, { lang });
        for (const id of subject.broader) t.broader(id);
        for (const id of subject.related) t.related(id);
      });
    }
  });
}

export interface SubjectView { id: string; name: string; broader: string[]; narrower: string[] }
export interface Lookup {
  /** Set when the words name exactly one subject. */
  id?: string;
  /** What to choose from when they do not. Never contains an id outside the vocabulary. */
  candidates: SubjectView[];
}

/** The subject vocabulary with lookups by name in any language. */
export class Subjects {
  readonly data: readonly SubjectData[];
  readonly schema: Schema;
  readonly vocabulary: Vocabulary;
  private readonly names = new Map<string, Set<string>>();

  constructor(data: readonly SubjectData[]) {
    this.data = data;
    this.schema = define({ prefix: PREFIX }, (s) => addVocabulary(s, data));
    this.vocabulary = this.schema.vocabulary(VOCABULARY);
    // onto-ts matches labels with their exact case, so the index folds both sides.
    for (const subject of data) {
      const id = this.current(subject.id)!;
      const labels = [subject.id, ...Object.values(subject.names), ...Object.values(subject.alt || {}).flat()];
      for (const label of labels) {
        const key = fold(label);
        if (!this.names.has(key)) this.names.set(key, new Set());
        this.names.get(key)!.add(id);
      }
    }
  }

  has(id: string) { return this.vocabulary.has(id); }

  /** The subject to use today: follows "see" links from merged or renamed subjects. */
  current(id: string): string | undefined {
    if (!this.has(id)) return undefined;
    return (this.vocabulary.get(id).replacement ?? this.vocabulary.get(id)).name;
  }

  label(id: string, lang = "en"): string {
    if (!this.has(id)) return id;
    const term = this.vocabulary.get(id);
    return term.label(lang) ?? term.label(lang.split("-")[0]) ?? term.label("en") ?? id;
  }

  private ids(terms: readonly Term[]) { return terms.filter((t) => !t.deprecated).map((t) => t.name); }
  broader(id: string) { return this.ids(this.vocabulary.get(id).broader); }
  narrower(id: string) { return this.ids(this.vocabulary.get(id).narrower); }
  related(id: string) { return this.ids(this.vocabulary.get(id).related); }
  ancestors(id: string) { return this.ids(this.vocabulary.get(id).ancestors()); }
  get roots() { return this.data.filter((s) => !s.replacedBy && !s.broader.length).map((s) => s.id); }

  /** The subject itself and every broader one, without repeats. */
  withAncestors(ids: readonly string[]): string[] {
    const out = new Set<string>();
    for (const raw of ids) {
      const id = this.current(raw);
      if (!id) continue;
      out.add(id);
      for (const up of this.ancestors(id)) out.add(up);
    }
    return [...out];
  }

  covers(wide: string, narrow: string) { return this.withAncestors([narrow]).includes(wide); }

  view(id: string, lang = "en"): SubjectView {
    return { id, name: this.label(id, lang), broader: this.broader(id), narrower: this.narrower(id) };
  }

  /** Finds the subject a visitor's words name. When no single one fits, gives subjects from
   * the vocabulary to choose from, close ones first, then the two top levels. */
  lookup(words: string, lang = "en"): Lookup {
    const key = fold(words);
    if (!key) return { candidates: this.roots.map((id) => this.view(id, lang)) };
    const exact = [...(this.names.get(key) || [])];
    if (exact.length === 1) return { id: exact[0], candidates: [] };
    let close = exact;
    if (!close.length) {
      const found = new Set<string>();
      for (const [name, ids] of this.names) {
        // Two letters or fewer match too much inside other words.
        const inside = (name.length > 2 && key.includes(name)) || (key.length > 2 && name.includes(key));
        if (inside) for (const id of ids) found.add(id);
      }
      close = [...found];
    }
    if (close.length) return { candidates: close.slice(0, 12).map((id) => this.view(id, lang)) };
    return { candidates: this.roots.map((id) => this.view(id, lang)) };
  }

  /** Subjects whose names appear in a longer text, such as a group's description. */
  mentionedIn(text: string): string[] {
    const folded = ` ${fold(text)} `;
    const found = new Set<string>();
    for (const [name, ids] of this.names) {
      if (ids.size !== 1 || name.length < 3) continue;
      const latin = /^[\p{ASCII}]+$/u.test(name);
      const at = folded.indexOf(name);
      if (at < 0) continue;
      if (latin && !new RegExp(`(?<![a-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`).test(folded)) continue;
      for (const id of ids) found.add(id);
    }
    // A narrow subject already says its broader ones.
    return [...found].filter((id) => ![...found].some((other) => other !== id && this.covers(id, other)));
  }
}
