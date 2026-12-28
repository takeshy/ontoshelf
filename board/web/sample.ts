import { judgeMatch } from "../../shared/judge.ts";
import type { Lang } from "../../shared/lang.ts";
import type { SubjectData } from "../../shared/vocab.ts";

const subjects: SubjectData[] = [{ id: "typescript", broader: [], related: [], names: { en: "TypeScript" } }];

/** A made-up session and visitor for the start page, judged by the same rules as the real ones. */
export function judgeSample(lang: Lang) {
  const laptop = lang === "ja" ? "ノートPC" : "Laptop";
  return judgeMatch(
    { event_id: "sample", deadline: "2100-01-01T00:00:00Z", subjects: ["typescript"], languages: [lang], level: ["beginner"], requires: [laptop] },
    { subject: "typescript", language: lang, level: "beginner", has: [laptop] }, subjects, { now: 0, lang, onBoard: true, withDiagram: true });
}
