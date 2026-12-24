import { HttpError } from "../../../shared/server/http.ts";

/** How often the server's own AI may draft something in one day, for one person and in all. Whoever runs the server pays for it.
 * It is kept in memory: a restart begins the day again. */
export class Allowance {
  private readonly each: number;
  private readonly all: number;
  private day = "";
  private total = 0;
  private readonly by = new Map<string, number>();
  constructor(each: number, all: number) { this.each = each; this.all = all; }
  use(person: string, now: number) {
    const day = new Date(now).toISOString().slice(0, 10);
    if (day !== this.day) { this.day = day; this.total = 0; this.by.clear(); }
    const mine = this.by.get(person) || 0;
    if (mine >= this.each || this.total >= this.all) throw new HttpError(429, "The AI has written enough drafts for today. Please type it yourself, or try again tomorrow.", "今日のAIの下書きは、上限に達しました。手で入力するか、明日また試してください。");
    this.by.set(person, mine + 1); this.total += 1;
  }
}
