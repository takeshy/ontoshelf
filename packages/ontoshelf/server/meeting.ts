import { createWriteStream } from "node:fs";
import { chmod, mkdir, mkdtemp, readdir, rm, rmdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Config } from "./config.ts";
import { LONGEST_EVENT_MS, type Events } from "./events.ts";
import type { Named, Plan, Writer } from "./openai.ts";
import type { Words } from "../../../shared/lang.ts";
import { HttpError } from "../../../shared/server/http.ts";
import type { EventRecord, Group, Minutes, Recording, User } from "../../../shared/server/records.ts";
import type { Service } from "./service.ts";

/** People already inside may finish a sentence. Then the room closes, which ends the recording. */
export const OVERRUN_MS = 10 * 60_000;
/** How long before the start the meeting server is checked. */
export const CHECK_MS = 3 * 60_000;
const DAY = 86400_000;

/** The meeting server. LiveKit in use, a stand-in in tests and without LiveKit. */
export interface Rooms {
  readonly demo: boolean;
  ready(): Promise<boolean>;
  /** Opens the room, with an audio-only recording that starts by itself. */
  open(event: EventRecord): Promise<void>;
  token(event: EventRecord, user: User): Promise<{ url: string; token: string }>;
  close(event: EventRecord): Promise<void>;
  recordings(event: EventRecord): Promise<Recording[]>;
  /** Copies a recording to a file and passes its path. */
  withRecording<T>(recording: Recording, use: (file: string) => Promise<T>): Promise<T>;
  /** Removes recordings that were kept long enough, where nothing else does. */
  clean?(now: number): Promise<void>;
}

/** Where the recorder sees the shared folder (livekit/compose.yaml). */
export const RECORDER_FOLDER = "/out/";
/** The file of a recording in the shared folder. The path comes from the recorder, so it must stay inside. */
export function recordingFile(folder: string, recorded: string) {
  const root = path.resolve(folder), file = path.resolve(root, recorded.startsWith(RECORDER_FOLDER) ? recorded.slice(RECORDER_FOLDER.length) : recorded);
  if (!file.startsWith(root + path.sep)) throw new Error("The recording is outside the recordings folder.");
  return file;
}
/** Makes the folder of a room before the recorder does. The recorder runs as another user, and only the
 * owner of a folder can delete what others put in it, so the site must own it to delete recordings later. */
export async function openRecordings(folder: string, room: string) {
  const at = recordingFile(folder, path.join("recordings", room));
  if (await mkdir(at, { recursive: true })) await chmod(at, 0o777);
}
/** Deletes what the recorder wrote more than `days` ago from recordings/ in the shared folder. */
export async function cleanRecordings(folder: string, days: number, now: number) {
  const root = path.join(path.resolve(folder), "recordings");
  for (const room of await readdir(root, { withFileTypes: true }).catch(() => [])) {
    if (!room.isDirectory()) continue;
    const at = path.join(root, room.name), old = async (file: string) => (await stat(file)).mtimeMs < now - days * DAY;
    // A new empty folder may belong to a meeting that is running: the recording arrives when it ends.
    let done = await old(at);
    for (const name of await readdir(at)) if (/\.ogg$|^EG_.*\.json$/.test(name) && await old(path.join(at, name))) { await rm(path.join(at, name)); done = true; }
    if (done && !(await readdir(at)).length) await rmdir(at);
  }
}

export const demoRooms: Rooms = {
  demo: true,
  ready: async () => true, open: async () => {}, close: async () => {}, recordings: async () => [],
  token: async () => ({ url: "", token: "" }),
  withRecording: async () => { throw new Error("There is no recording without a meeting server."); },
};

export async function liveKitRooms(settings: NonNullable<Config["livekit"]>): Promise<Rooms> {
  const sdk = await import("livekit-server-sdk");
  const http = settings.url.replace(/^ws/, "http");
  const rooms = new sdk.RoomServiceClient(http, settings.apiKey, settings.apiSecret);
  const egress = new sdk.EgressClient(http, settings.apiKey, settings.apiSecret);
  const { recordings: kept } = settings;
  return {
    demo: false,
    async ready() {
      try { return (await fetch(http, { signal: AbortSignal.timeout(4000) })).ok; } catch { return false; }
    },
    async open(event) {
      if ("folder" in kept) await openRecordings(kept.folder, event.id);
      // The bucket and its key, if any, are in the recorder's own settings (livekit/start.sh).
      await rooms.createRoom({
        name: event.id, emptyTimeout: 600, departureTimeout: 120,
        egress: new sdk.RoomEgress({
          room: new sdk.RoomCompositeEgressRequest({
            audioOnly: true,
            fileOutputs: [new sdk.EncodedFileOutput({ fileType: sdk.EncodedFileType.OGG, filepath: `${"folder" in kept ? RECORDER_FOLDER : ""}recordings/{room_name}/{time}.ogg` })],
          }),
        }),
      });
    },
    async token(event, user) {
      const until = event.ends_ms + OVERRUN_MS;
      const token = new sdk.AccessToken(settings.apiKey, settings.apiSecret, { identity: user.id, name: user.name, ttl: Math.max(60, Math.ceil((until - Date.now()) / 1000)) });
      token.addGrant({ roomJoin: true, room: event.id, canPublish: true, canSubscribe: true, canPublishData: true });
      return { url: settings.url, token: await token.toJwt() };
    },
    async close(event) {
      if ((await rooms.listRooms([event.id])).length) await rooms.deleteRoom(event.id);
    },
    async recordings(event) {
      const { EGRESS_COMPLETE, EGRESS_FAILED, EGRESS_ABORTED, EGRESS_LIMIT_REACHED } = sdk.EgressStatus;
      return (await egress.listEgress({ roomName: event.id })).map((info) => ({
        egressId: info.egressId, path: info.fileResults[0]?.filename || "",
        state: info.status === EGRESS_COMPLETE || (info.status === EGRESS_LIMIT_REACHED && !!info.fileResults[0]) ? "saved"
          : info.status === EGRESS_FAILED || info.status === EGRESS_ABORTED || info.status === EGRESS_LIMIT_REACHED ? "failed" : "active",
      }));
    },
    async withRecording(recording, use) {
      if ("folder" in kept) return use(recordingFile(kept.folder, recording.path));
      const { GoogleAuth } = await import("google-auth-library");
      const token = await new GoogleAuth({ scopes: "https://www.googleapis.com/auth/devstorage.read_only" }).getAccessToken();
      const answer = await fetch(`https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(kept.bucket)}/o/${encodeURIComponent(recording.path)}?alt=media`, { headers: { Authorization: `Bearer ${token}` } });
      if (!answer.ok || !answer.body) throw new Error(`Cloud Storage answered ${answer.status} for the recording.`);
      const folder = await mkdtemp(path.join(tmpdir(), "ontoshelf-"));
      try {
        const file = path.join(folder, "meeting.ogg");
        await pipeline(Readable.fromWeb(answer.body as never), createWriteStream(file));
        return await use(file);
      } finally { await rm(folder, { recursive: true, force: true }); }
    },
    // A bucket deletes old recordings by its own rule.
    ...("folder" in kept ? { clean: (now: number) => cleanRecordings(kept.folder, kept.days, now) } : {}),
  };
}

export class Meetings {
  private readonly service: Service;
  private readonly events: Events;
  readonly rooms: Rooms;
  private readonly writer: Writer | undefined;
  private readonly busy = new Set<string>();
  private cleaned = -Infinity;
  constructor(service: Service, events: Events, rooms: Rooms, writer?: Writer) {
    this.service = service; this.events = events; this.rooms = rooms; this.writer = writer;
  }

  /** Only people who applied get in, and only during the session. The organizer applies to nothing. */
  async enter(group: Group, id: string, user: User | undefined) {
    if (!user) throw new HttpError(401, "Sign in to join the meeting.", "会議に入るには、ログインしてください。", "sign_in");
    const event = await this.events.get(group, id), now = this.service.now();
    if (!this.service.isOrganizer(group, user)) {
      const application = await this.service.application(id, user);
      if (!application) throw new HttpError(403, "Only people who applied to this session can join.", "この回に申し込んだ人だけが入れます。", "not_applied");
      if (application.waiting) throw new HttpError(403, "You are on the waiting list, and no seat is free yet.", "キャンセル待ちです。まだ席が空いていません。", "waiting");
    }
    if (now < event.starts_ms) throw new HttpError(403, "The meeting has not started yet. You can join from the start time.", "会議はまだ始まっていません。開始時刻から入れます。", "too_early");
    if (now >= event.ends_ms) throw new HttpError(403, "This meeting is over.", "この会議は終わりました。", "over");
    if (group.meetingUrl && (this.rooms.demo || group.basic)) return { state: "elsewhere" as const, url: group.meetingUrl };
    if (group.basic || !this.offers.rooms) throw new HttpError(503, "The organizer has not said where this meeting is held.", "会議の場所を、主催がまだ登録していません。", "no_meeting");
    if (!(await this.rooms.ready())) return { state: "preparing" as const };
    await this.rooms.open(event);
    return { state: "open" as const, demo: this.rooms.demo, ends_at: event.ends_at, ...(await this.rooms.token(event, user)) };
  }

  /** Whether a meeting of this group is recorded, so pages can say so before anyone applies. */
  recorded(group: Group) { return !group.basic && (!this.rooms.demo || (!group.meetingUrl && this.service.config.devLogin)); }

  /** What this server has for a group that is not `basic`. */
  get offers() { return { ai: !!this.writer, rooms: !this.rooms.demo || this.service.config.devLogin }; }

  /** Ends the meetings of a group that are running now. */
  async closeAll(events: EventRecord[]) {
    const now = this.service.now();
    for (const event of events) if (event.starts_ms <= now && now < event.ends_ms + OVERRUN_MS) await this.rooms.close(event).catch((error) => console.error(`Closing ${event.id}:`, error instanceof Error ? error.message : error));
  }

  private async tell(event: EventRecord, kind: string, text: Words) {
    const id = `${event.id}_${kind}`;
    if (await this.service.store.get("notice", id)) return;
    await this.service.store.put("notice", id, { id, group: event.group, event: event.id, text, at: new Date(this.service.now()).toISOString() });
  }

  /** Runs once a minute: warns when the meeting server is down, closes rooms, starts the minutes. */
  async tick() {
    if (this.rooms.demo) return;
    const now = this.service.now();
    if (now - this.cleaned > DAY) {
      this.cleaned = now;
      await this.rooms.clean?.(now).catch((error) => console.error("Old recordings:", error instanceof Error ? error.message : error));
    }
    const near = (await this.service.store.between("event", "starts_ms", now - DAY - LONGEST_EVENT_MS, now + CHECK_MS)).filter((e) => e.ends_ms > now - DAY);
    for (const event of near) {
      try {
        const group = await this.service.group(event.group);
        // A basic group meets elsewhere, so there is no room to watch and nothing to write.
        if (!group || group.basic) continue;
        if (now < event.ends_ms) {
          if (!(await this.rooms.ready())) await this.tell(event, "server", { en: "The meeting server does not answer, so nobody can join yet.", ja: "会議サーバーが応答しないので、まだ誰も入れません。" });
        } else if (now >= event.ends_ms + OVERRUN_MS) await this.wrapUp(group, event);
      } catch (error) { console.error(`Meeting ${event.id}:`, error instanceof Error ? error.message : error); }
    }
  }

  private async wrapUp(group: Group, event: EventRecord) {
    if (this.busy.has(event.id) || event.minutesError) return;
    const typed = await this.service.store.get("minutes", event.id);
    // What the organizer typed before the recording was ready stays, and the recording is added to it.
    if (typed && (typed.origin === "recording" || typed.status === "confirmed")) return;
    this.busy.add(event.id);
    try {
      await this.rooms.close(event);
      const recordings = await this.rooms.recordings(event);
      if (!recordings.length || recordings.some((r) => r.state === "active")) return;
      if (JSON.stringify(recordings) !== JSON.stringify(event.recordings)) await this.events.change(group, event.id, (e) => ({ ...e, recordings }));
      const saved = recordings.filter((r) => r.state === "saved" && r.path);
      const fail = async (text: Words) => {
        await this.events.change(group, event.id, (e) => ({ ...e, minutesError: text }));
        await this.tell(event, "minutes", { en: `${text.en} You can type the minutes instead.`, ja: `${text.ja}議事録は手で入力できます。` });
      };
      if (!saved.length) return await fail({ en: "The recording was not saved.", ja: "録音が保存されていませんでした。" });
      const writer = this.writer;
      if (!writer) return await fail({ en: "There is no key for writing minutes from a recording.", ja: "録音から議事録を作るためのキーがありません。" });
      try {
        const drafts = [];
        for (const recording of saved) drafts.push(await this.rooms.withRecording(recording, (file) => writer.fromAudio(file)));
        await this.save(group, event, {
          summary: drafts.map((d) => d.summary).join("\n\n"), transcript: drafts.flatMap((d) => d.transcript),
          topics: drafts.flatMap((d) => d.topics).filter((t, i, all) => !t.subject || all.findIndex((o) => o.subject === t.subject) === i),
        });
      } catch (error) {
        console.error(`Minutes ${event.id}:`, error instanceof Error ? error.message : error);
        await fail({ en: "The minutes could not be written from the recording.", ja: "録音から議事録を作れませんでした。" });
      }
    } finally { this.busy.delete(event.id); }
  }

  private async save(group: Group, event: EventRecord, draft: Pick<Minutes, "summary" | "transcript" | "topics">) {
    // Writing them takes a while. The group may be deleted by now, or the organizer may have typed something.
    await this.events.get(group, event.id);
    const typed = await this.service.store.get("minutes", event.id);
    if (typed?.status === "confirmed") return;
    const minutes: Minutes = {
      ...typed, event: event.id, group: group.id, status: "draft", origin: "recording", summary: [typed?.summary, draft.summary].filter(Boolean).join("\n\n"),
      transcript: [...(typed?.transcript || []), ...draft.transcript], topics: [...(typed?.topics || []), ...draft.topics],
    };
    await this.service.store.put("minutes", event.id, minutes);
    await this.tell(event, "draft", { en: "A draft of the minutes is ready for you to check.", ja: "議事録の下書きができました。確認してください。" });
  }

  canSummarize(group: Group) { return !!this.writer && !group.basic; }
  /** Drafts of the AI for a form. Nothing is saved. */
  async plan(text: string): Promise<Plan> { return this.drafted((writer) => writer.plan(text)); }
  async nameSubject(words: string, note: string): Promise<Named> { return this.drafted((writer) => writer.nameSubject(words, note)); }
  private async drafted<T>(make: (writer: Writer) => Promise<T>): Promise<T> {
    if (!this.writer) throw new HttpError(404, "This site has no AI for this. Please type it yourself.", "このサイトには、下書きを作るAIがありません。手で入力してください。");
    try { return await make(this.writer); }
    catch (error) {
      console.error("Draft:", error instanceof Error ? error.message : error);
      throw new HttpError(502, "The AI could not write a draft. Try again, or type it yourself.", "AIが下書きを作れませんでした。もう一度試すか、手で入力してください。");
    }
  }
  /** A summary and topics to look over. Nothing is saved. */
  async summarize(text: string): Promise<Pick<Minutes, "summary" | "topics">> {
    if (!this.writer) throw new HttpError(404, "This site has no AI for summaries.", "このサイトには、要約を作るAIがありません。");
    if (!text) throw new HttpError(400, "Write the minutes first.", "先に、議事録を書いてください。");
    try { const { summary, topics } = await this.writer.fromText(text); return { summary, topics }; }
    catch (error) {
      console.error("Summary:", error instanceof Error ? error.message : error);
      throw new HttpError(502, "The summary could not be written. Try again, or write it yourself.", "要約を作れませんでした。もう一度試すか、手で書いてください。");
    }
  }

  /** Subjects for a description, from the vocabulary only. */
  async suggest(text: string, ai = true): Promise<string[]> {
    const found = this.service.subjects.mentionedIn(text);
    if (ai && this.writer && text) {
      try { for (const words of await this.writer.suggest(text)) { const { id } = this.service.subjects.lookup(words); if (id && !found.includes(id)) found.push(id); } }
      catch (error) { console.error("Subject suggestions:", error instanceof Error ? error.message : error); }
    }
    return found.slice(0, 8);
  }
}
