import type { EventFacts } from "../../../shared/types.ts";
import { api, lang } from "../../../shared/web/common.ts";

export interface FactsAnswer { ok: boolean; reason?: string; choices?: { id: string; name: string }[]; today: string; total?: number; topic?: { id: string; name: string; covered: boolean }; sessions?: EventFacts[] }
export interface FactsInput { event_id?: string; topic?: string; past?: boolean }
export const FACTS_INPUT = {
  type: "object", additionalProperties: false,
  properties: {
    event_id: { type: "string", maxLength: 64, description: "One session's id." },
    topic: { type: "string", maxLength: 80, description: "Find the sessions that covered this topic, or will. In the asker's own words." },
    past: { type: "boolean", description: "true for past sessions, the latest first. false for coming sessions. Omit for a specific session." },
  },
};
export function getFacts(input: FactsInput): Promise<FactsAnswer> {
  const params = new URLSearchParams({ lang });
  if (input.event_id) params.set("event_id", input.event_id);
  if (input.topic) params.set("topic", input.topic);
  if (input.past) params.set("past", "true");
  return api(`/api/facts?${params}`);
}
