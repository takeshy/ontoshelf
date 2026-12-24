import type { Lang } from "../../../shared/lang.ts";
import { userId } from "../../../shared/server/auth.ts";
import { newId } from "../../../shared/server/ids.ts";
import type { EventRecord, Group, Mail } from "../../../shared/server/records.ts";
import type { Service } from "./service.ts";

export interface MailConfig { key: string; from: string; perDay: number }
export type Occasion = "applied" | "presenting" | "moved_up" | "cancelled" | "invited" | "changed" | "deleted";
const WORDS: Record<Occasion, Record<Lang, [subject: string, text: string]>> = {
  applied: { en: ["You have applied", "Your application is confirmed. Open the page below when the session starts, and join the meeting from there."], ja: ["申し込みを受け付けました", "申し込みが確定しました。時間になったら、下のページから会議に入ってください。"] },
  presenting: { en: ["You are a presenter", "Your place as a presenter is confirmed. Open the page below when the session starts, and join the meeting from there."], ja: ["発表者として受け付けました", "発表者としての参加が確定しました。時間になったら、下のページから会議に入ってください。"] },
  moved_up: { en: ["You have a seat now", "A seat became free, so you moved up from the waiting list and your application is confirmed. If you cannot come, please cancel on the page below."], ja: ["席が空き、参加が確定しました", "席が空いたので、キャンセル待ちから繰り上がり、参加が確定しました。来られないときは、下のページで取り消してください。"] },
  cancelled: { en: ["Your application was cancelled", "The organizer cancelled your application."], ja: ["申し込みが取り消されました", "主催が、あなたの申し込みを取り消しました。"] },
  invited: { en: ["You are named as a presenter", "The organizer would like you to present at this session. To accept, sign in on the page below with this address and write what you will talk about. If you do not know this gathering, ignore this mail."], ja: ["発表者に指定されました", "主催が、あなたをこの回の発表者に指定しました。引き受ける場合は、下のページでこのアドレスのGoogleアカウントでログインし、発表の内容を書いてください。心当たりがなければ、このメールは無視してください。"] },
  changed: { en: ["The time has changed", "The organizer changed the time of this session. The new time is below. If you cannot come, please cancel on the page."], ja: ["日時が変わりました", "主催が、この回の日時を変更しました。新しい日時は下のとおりです。来られないときは、ページで取り消してください。"] },
  deleted: { en: ["The session was called off", "The organizer deleted this session, so it does not take place."], ja: ["回が中止になりました", "主催がこの回を削除したので、開かれません。"] },
};

/** A letter in fixed words. The organizer's own text is never in it, only the names of the group and the session. */
export function letter(service: Service, occasion: Occasion, group: Group, event: EventRecord, to: { email: string; lang?: Lang }): Mail {
  const lang = to.lang || "en", [subject, text] = WORDS[occasion][lang], now = service.now(), day = new Intl.DateTimeFormat(lang, { timeZone: group.timeZone, weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  return {
    id: newId("m"), to: to.email, group: group.id, at: now, next: now, tries: 0, until: Math.min(event.ends_ms, now + 3 * DAY), ...(occasion === "invited" ? { invite: true } : {}),
    subject: `[${group.name}] ${subject}: ${event.title}`,
    text: [text, `${event.title}\n${day.format(event.starts_ms)}${occasion === "deleted" ? "" : `\n${service.eventUrl(group, event.id)}`}`, lang === "ja" ? `${group.name}\nこのメールは送信専用です。返信は届きません。` : `${group.name}\nReplies to this address are not read.`].join("\n\n"),
  };
}

const DAY = 24 * 3600_000, MINUTE = 60_000, MOST_A_DAY = 20, AT_ONCE = 20, MOST_TRIES = 8;

/** Sends the letters that wait in the store, through Resend. A letter goes in the store with the change it tells of, so neither is lost without the other. */
export class Mailer {
  private readonly service: Service;
  private readonly settings: MailConfig;
  private readonly reach: typeof fetch;
  private busy = false;
  private pause = 0;
  constructor(service: Service, settings: MailConfig, reach: typeof fetch = fetch) { this.service = service; this.settings = settings; this.reach = reach; }

  async tick() {
    if (this.busy || this.service.now() < this.pause) return;
    this.busy = true;
    try { await this.send(); } finally { this.busy = false; }
  }

  private async send() {
    const { store } = this.service, now = this.service.now(), today = new Date(now).toISOString().slice(0, 10);
    const waiting = (await store.list("mail")).sort((a, b) => a.at - b.at);
    if (!waiting.length) return;
    const count = await store.get("mailDay", today) || { id: today, total: 0, by: {} };
    let sent = 0;
    if (!count.total) for (const old of await store.list("mailDay")) if (old.id !== today) await store.delete("mailDay", old.id);
    for (const mail of waiting.filter((m) => m.until <= now || m.next <= now)) {
      if (mail.until <= now) { await store.delete("mail", mail.id); continue; }
      if (count.total >= this.settings.perDay || sent >= AT_ONCE) return;
      // One person who applies again and again, or a group that names strangers, must not use up everyone's letters.
      const keys = [userId(mail.to), ...(mail.invite ? [`gathering:${mail.group}`] : [])];
      if (keys.some((key) => (count.by[key] || 0) >= MOST_A_DAY)) continue;
      sent += 1;
      const failed = await this.post(mail);
      if (failed === "wait") return;
      if (failed === "again" && mail.tries + 1 < MOST_TRIES) { await store.put("mail", mail.id, { ...mail, tries: mail.tries + 1, next: now + 2 ** mail.tries * MINUTE }); continue; }
      if (!failed) {
        count.total += 1;
        for (const key of keys) count.by[key] = (count.by[key] || 0) + 1;
        await store.put("mailDay", today, count);
      }
      await store.delete("mail", mail.id);
    }
  }

  /** Nothing when it went out, or what to do with it. Logs never hold an address. */
  private async post(mail: Mail): Promise<undefined | "wait" | "again" | "drop"> {
    let answer: Response;
    try {
      answer = await this.reach("https://api.resend.com/emails", {
        // The same key again within a day sends nothing twice.
        method: "POST", headers: { Authorization: `Bearer ${this.settings.key}`, "Content-Type": "application/json", "Idempotency-Key": mail.id }, signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({ from: this.settings.from, to: [mail.to], subject: mail.subject, text: mail.text }),
      });
    } catch { return "again"; }
    if (answer.ok) return undefined;
    const name = String((await answer.json().catch(() => ({})) as { name?: unknown }).name || "").replace(/[^\w-]/g, "").slice(0, 60);
    console.error(`Mail was not sent: ${answer.status} ${name}`);
    if (answer.status >= 500 || name === "concurrent_idempotent_requests") return "again";
    // Over a limit, or the key or the sender is not accepted: every other letter would fail as well.
    if ([401, 403, 429].includes(answer.status)) { this.pause = this.service.now() + (answer.status === 429 && !name.includes("quota") ? MINUTE : 30 * MINUTE); return "wait"; }
    return "drop";
  }
}
