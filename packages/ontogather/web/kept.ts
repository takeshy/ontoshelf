import type { EventFacts } from "../../../shared/types.ts";
import type { Notes, Question } from "../../../shared/web/details.ts";

/** `covers`: each covered subject with all its wider ones, so that this page needs no vocabulary. `plans` is the same for what the session is about. */
export interface Kept { facts: EventFacts; covers: string[]; plans: string[]; notes?: Notes }

export function answer(all: Kept[], input: Question, now: number): Kept[] {
  const over = (k: Kept) => Date.parse(k.facts.ends_at || "") <= now, order = all.toSorted((a, b) => Date.parse(a.facts.starts_at || "") - Date.parse(b.facts.starts_at || ""));
  if (input.event_id) return order.filter((k) => k.facts.event_id === input.event_id);
  if (input.topic) {
    const covered = order.filter((k) => over(k) && k.covers.includes(input.topic!));
    return covered.length ? covered.reverse() : order.filter((k) => !over(k) && k.plans.includes(input.topic!));
  }
  return input.past ? order.filter(over).reverse() : order.filter((k) => !over(k));
}
