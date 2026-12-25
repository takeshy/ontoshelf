// Local models fill a form. The assistant ontology selects actions from the current turn.
import type { Lang } from "../lang.ts";
import type { EventFacts } from "../types.ts";
import type { Subjects } from "../vocab.ts";
import type { ChatReply, ChatRequest } from "./assistant.ts";
import type { Fill } from "./on-device.ts";

/** Languages a session may be held in, as the form offers them. */
export const SPOKEN = ["en", "ja", "de", "es", "fr", "it", "ko", "pt", "zh"] as const;
export const or = (first: string, values: readonly string[]) => ({ type: "string", enum: [first, ...values] });
export const one = <T extends string>(value: unknown, of: readonly T[]) => (of.includes(value as T) ? value as T : undefined);
/** A name someone else wrote, so that it stays a name in the chat's Markdown. */
export const plain = (text: string) => text.replace(/\s+/g, " ").replace(/[\\`*_[\]<>#|!]/g, "\\$&");

const PICK = `A visitor of a board of study groups named a subject. Choose the listed subject that means the same, or the closest one that contains it. Answer "none" when no listed subject is about it.`;
/** The vocabulary decides when it knows the words. The model only chooses among subjects that exist. */
export async function subjectOf(words: string, subjects: Subjects, fill: Fill, lang: Lang, signal?: AbortSignal): Promise<string> {
  // Never the whole message: "in Japanese" is a condition, and Japanese is a subject too.
  const named = subjects.mentionedIn(words), found = subjects.lookup(words, lang);
  if (found.id) return found.id;
  if (named.length === 1) return named[0];
  // Nothing close gives back only the top of the vocabulary. Then the model may choose from all of it.
  const close = found.candidates.filter((c) => c.broader.length), from = close.length ? close.map((c) => c.id) : subjects.data.map((s) => s.id);
  const list = from.map((id) => `${id}: ${subjects.label(id, lang)}`).join("\n");
  const chosen = await fill({ system: PICK, text: `Subjects:\n${list}\n\nThe visitor said: ${words}`, signal, schema: { type: "object", additionalProperties: false, required: ["subject"], properties: { subject: { type: "string", enum: [...from, "none"] } } } }) as { subject?: string };
  return one(chosen?.subject, from) ?? words;
}

const reply = (content: string, toolCalls: ChatReply["toolCalls"] = []): ChatReply => ({ content, toolCalls, finishReason: toolCalls.length ? "tool_calls" : "stop", usage: null, model: "Gemini Nano" });
/** The answer the visitor reads. */
export const answered = (content: string): ChatReply => ({ ...reply(content), toVisitor: true });
/** What one agent tells another. */
export const told = (content: string) => reply(content);
let calls = 0;
export const call = (...list: [name: string, args?: object][]) => reply("", list.map(([name, args = {}]) => ({ id: `call_${++calls}`, type: "function", function: { name, arguments: JSON.stringify(args) } })));

/** The visitor's last message, and what was called and came back since. */
export function turn({ messages, tools }: ChatRequest) {
  const from = messages.findLastIndex((m) => m.role === "user"), back = messages.slice(from + 1).filter((m) => m.role === "tool");
  const text = (name: string) => String(back.findLast((m) => m.name === name)?.content ?? "");
  return {
    message: String(messages[from]?.content || ""), offers: (name: string) => !!tools?.some((t) => t.function.name === name), names: (tools || []).map((t) => t.function.name), called: back.map((m) => m.name || ""), text,
    /** What an action of the page returned. */
    result: (name: string): any => {
      try {
        const reply = JSON.parse(text(name));
        return reply.status === undefined || reply.status === "succeeded" ? reply.result : undefined;
      } catch { return undefined; }
    },
  };
}

/** The session a number names: by its title or address, or else by its place in time. */
export function numbered(sessions: EventFacts[], number: number): EventFacts | undefined {
  const inTitle = (f: EventFacts) => Number(/第\s*(\d+)\s*[回章夜]|^\D{0,20}?(\d+)(?!\d)/.exec(f.title || "")?.slice(1).find(Boolean));
  const inOrder = [...sessions].sort((a, b) => (a.starts_at || "").localeCompare(b.starts_at || ""));
  return inOrder.find((f) => inTitle(f) === number) || inOrder.find((f) => f.event_id.endsWith(`-${number}`)) || (inOrder.some((f) => inTitle(f)) ? undefined : inOrder[number - 1]);
}
