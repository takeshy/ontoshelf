import { Room, RoomEvent, Track, type LocalTrackPublication, type Participant, type RemoteTrackPublication } from "livekit-client";
import { ApiError, api, el, page, say, showAccount, signInUrl, when } from "../../../shared/web/common.ts";
import { Chat } from "./chat.ts";
import { Devices, reason } from "./devices.ts";
import { canFloat, Floating } from "./float.ts";
import { icon } from "./icons.ts";
import { Stage } from "./stage.ts";

const app = document.getElementById("app")!, event = page.event as { id: string; title: string; starts_at: string; ends_at: string };
const status = el("p", { role: "status" });
let redraw = () => {};
const devices = new Devices(() => redraw());

/** A round button that turns something on and off. It shows what it is now, and says what a press does. */
function toggle(name: string, words: () => { on: boolean; does: string }, run: () => Promise<unknown>) {
  const button = el("button", { type: "button", className: "round", onclick: async () => {
    button.disabled = true;
    try { status.textContent = ""; await run(); } catch (error) { status.textContent = reason(error); }
    button.disabled = false; draw();
  } });
  const draw = () => { const { on, does } = words(); button.replaceChildren(icon(on || name === "screen" ? name : `${name}-off`)); button.setAttribute("aria-label", does); button.title = does; button.classList.toggle("off", !on && name !== "screen"); button.classList.toggle("on", on && name === "screen"); };
  draw();
  return { button, draw };
}
const microphone = () => toggle("mic", () => ({ on: devices.micOn, does: devices.micOn ? say("Mute", "マイクを切る") : say("Unmute", "マイクを入れる") }), () => devices.setMic(!devices.micOn));
const camera = () => toggle("camera", () => ({ on: devices.cameraOn, does: devices.cameraOn ? say("Turn the camera off", "カメラを切る") : say("Turn the camera on", "カメラを入れる") }), () => devices.setCamera(!devices.cameraOn));

function lobby(note = "") {
  status.textContent = note;
  const mic = microphone(), cam = camera();
  redraw = () => { mic.draw(); cam.draw(); };
  app.replaceChildren(el("section", { className: "lobby" },
    el("div", { className: "booth" }, devices.picture, el("div", { className: "rounds" }, mic.button, cam.button)),
    el("div", {}, el("h1", {}, event.title), el("p", {}, when(event.starts_at, event.ends_at)),
      el("p", {}, page.recorded ? say("This meeting is recorded, sound only. The recording becomes the minutes, which members of this gathering can read. The organizer may show its summary to everyone. Video and chat are not recorded.", "この会議は録音され、議事録になります。議事録はこのコミュニティの会員が読めます。要約は、主催が一般に公開することがあります。映像とチャットは記録しません。") : say("People who applied can join during the session.", "申し込んだ人が、開催時間のあいだ入れます。")),
      el("p", {}, say("Your microphone and camera start off. Turn them on with the buttons on the picture, now or in the meeting. If the browser asks, choose Allow.", "マイクとカメラは、最初は切れています。映像の上のボタンで、いまでも会議中でも入れられます。ブラウザに聞かれたら「許可」を選びます。")),
      el("button", { type: "button", id: "join", onclick: join }, page.recorded ? say("I agree. Join", "同意して入る") : say("Join", "入る")), status)), devices.panel);
}

async function join() {
  status.textContent = say("Opening the meeting…", "会議を開いています…");
  try {
    const answer = await api(`/api/events/${event.id}/meeting`, {});
    if (answer.state === "preparing") {
      status.textContent = say("The meeting server is getting ready. We try again every 10 seconds.", "会議サーバーの準備中です。10秒ごとにやり直します。");
      setTimeout(join, 10_000);
    } else if (answer.state === "elsewhere") {
      app.replaceChildren(el("h1", {}, event.title), el("section", { className: "panel" }, el("h2", {}, say("The meeting is on another service", "会議は別のサービスで開かれます")),
        el("p", {}, say("The organizer chose this address: ", "主催が指定したアドレスです："), el("a", { href: answer.url, rel: "noreferrer" }, answer.url)), el("p", {}, say("This site does not record it. The other service may.", "このサイトは録音しません。相手のサービスの設定は別に確かめてください。"))));
    } else if (answer.demo) {
      app.replaceChildren(el("h1", {}, event.title), el("section", { className: "panel" }, el("h2", {}, say("You are in", "入室できました")),
        el("p", {}, say("This is a stand-in room, because no meeting server is connected here. The check of who may enter, and when, is the real one.", "会議サーバーにつないでいないため、代わりの部屋を表示しています。入室できる人と時間の確認は本物です。"))));
    } else await room(answer.url, answer.token);
  } catch (error) {
    const known = error instanceof ApiError ? {
      sign_in: say("Sign in first.", "先にログインしてください。"), not_applied: say("Only people who applied to this session can join.", "この回に申し込んだ人だけが入れます。"), waiting: say("You are on the waiting list, and no seat is free yet.", "キャンセル待ちです。まだ席が空いていません。"),
      too_early: say(`You can join from ${when(event.starts_at)}.`, `${when(event.starts_at)}から入れます。`), over: say("This meeting is over.", "この会議は終わりました。"), no_meeting: say("The organizer has not said where this meeting is held.", "会議の場所を、主催がまだ登録していません。"),
    }[error.code || ""] : undefined;
    status.textContent = known || (error as Error).message;
    if (error instanceof ApiError && error.code === "sign_in") status.append(" ", el("a", { href: signInUrl() }, say("Sign in", "ログイン")));
  }
}

async function room(url: string, token: string) {
  const call = new Room({ adaptiveStream: true, dynacast: true }), stage = new Stage(), sounds = el("div", { hidden: true }), me = call.localParticipant;
  const names = el("ul", { className: "names" }), count = el("span", { className: "badge" }), unread = el("span", { className: "badge new", hidden: true }), toast = el("button", { type: "button", className: "toast", hidden: true, onclick: () => open("chat") });
  const counted = () => { count.textContent = String(stage.count); names.replaceChildren(...stage.list().map(({ name, muted }) => el("li", {}, el("span", { className: "initial", "aria-hidden": "true" }, [...name][0]?.toUpperCase()), el("span", {}, name), icon(muted ? "mic-off" : "mic")))); };
  let waiting = 0, fading: ReturnType<typeof setTimeout> | undefined;
  const chat = new Chat({ text: (text) => me.sendText(text, { topic: "chat" }), file: (file, onProgress) => me.sendFile(file, { topic: "chat-file", mimeType: file.type || "application/octet-stream", onProgress }) }, (from, text) => {
    if (side.dataset.shows === "chat") return;
    unread.textContent = String(++waiting); unread.hidden = false;
    toast.replaceChildren(el("b", {}, from), " ", text.slice(0, 120)); toast.hidden = false;
    clearTimeout(fading); fading = setTimeout(() => { toast.hidden = true; }, 6000);
  });
  call.registerTextStreamHandler("chat", (reader, { identity }) => { if ((reader.info.size || 0) < 20_000) void reader.readAll().then((text) => { if (text.trim()) chat.text(stage.name(identity), text); }).catch(() => {}); });
  call.registerByteStreamHandler("chat-file", (reader, { identity }) => void chat.incoming(stage.name(identity), reader.info.name, reader.info.mimeType, reader.info.size, { [Symbol.asyncIterator]: () => reader[Symbol.asyncIterator]() } as AsyncIterable<Uint8Array>));
  // One panel at the side, for the chat or for the names. On a phone it covers the meeting.
  const sideTitle = el("h2", {}), side = el("aside", { className: "side", hidden: true }, el("header", {}, sideTitle, el("button", { type: "button", className: "round plain", "aria-label": say("Close", "閉じる"), onclick: () => open() }, icon("close"))), chat.box, names);
  const open = (what?: "chat" | "people") => {
    const shows = side.dataset.shows === what ? undefined : what;
    side.hidden = !shows; side.dataset.shows = shows || ""; chat.box.hidden = shows !== "chat"; names.hidden = shows !== "people";
    sideTitle.textContent = shows === "chat" ? say("Chat", "チャット") : say("People here", "参加者");
    chatButton.setAttribute("aria-expanded", String(shows === "chat")); peopleButton.setAttribute("aria-expanded", String(shows === "people"));
    if (shows === "chat") { waiting = 0; unread.hidden = toast.hidden = true; if (matchMedia("(hover: hover)").matches) chat.focus(); }
  };
  const round = (name: string, label: string, onclick: () => void, kind = "", ...more: Node[]) => el("button", { type: "button", className: `round${kind}`, "aria-label": label, title: label, onclick }, icon(name), ...more);
  const chatButton = round("chat", say("Chat", "チャット"), () => open("chat"), " plain", unread), peopleButton = round("people", say("People here", "参加者"), () => open("people"), " plain", count);
  const isScreen = (source: Track.Source) => source === Track.Source.ScreenShare;
  const arrive = (p: Participant) => { stage.person(p.identity, p.name || p.identity, p === me); stage.muted(p.identity, !p.isMicrophoneEnabled); counted(); };
  const see = (p: Participant, publication: RemoteTrackPublication | LocalTrackPublication) => {
    const { track, source } = publication;
    if (!track) return;
    // A picture can come before the news that its owner is here, who then has no name yet.
    arrive(p);
    if (track.kind === Track.Kind.Audio) { if (p !== me) sounds.append(track.attach()); return; }
    stage.video(p.identity, publication.isMuted ? undefined : track.attach(), isScreen(source));
  };
  const hide = (p: Participant, { track, source, kind }: RemoteTrackPublication | LocalTrackPublication) => { track?.detach().forEach((e) => e.remove()); if (kind === Track.Kind.Video) stage.video(p.identity, undefined, isScreen(source)); };
  const sound = (p: Participant) => { stage.muted(p.identity, !p.isMicrophoneEnabled); counted(); };
  // Turning a camera off mutes its track. The name then stands where the picture was.
  const muted = (publication: { kind: Track.Kind; source: Track.Source; track?: Track; isMuted: boolean }, p: Participant) => {
    if (publication.kind === Track.Kind.Audio) return sound(p);
    if (!publication.isMuted) see(p, publication as RemoteTrackPublication);
    else stage.video(p.identity, undefined, isScreen(publication.source));
  };
  let inWindow: { draw: () => void }[] = [];
  const mic = microphone(), cam = camera(), share = toggle("screen", () => ({ on: me.isScreenShareEnabled, does: me.isScreenShareEnabled ? say("Stop sharing", "共有をやめる") : say("Share your screen", "画面を共有") }),
    // Closing the browser's own window of screens is no error.
    () => me.setScreenShareEnabled(!me.isScreenShareEnabled).catch((error) => { if (error?.name !== "NotAllowedError") throw error; }));
  redraw = () => { for (const part of [mic, cam, share, ...inWindow]) part.draw(); };
  const warn = (event: BeforeUnloadEvent) => event.preventDefault();
  call.on(RoomEvent.TrackSubscribed, (_track, publication, p) => see(p, publication))
    .on(RoomEvent.TrackUnsubscribed, (track, publication, p) => { track.detach().forEach((e) => e.remove()); if (publication.kind === Track.Kind.Video) stage.video(p.identity, undefined, isScreen(publication.source)); })
    .on(RoomEvent.LocalTrackPublished, (publication, p) => { see(p, publication); sound(p); redraw(); })
    .on(RoomEvent.LocalTrackUnpublished, (publication, p) => { hide(p, publication); redraw(); })
    .on(RoomEvent.TrackMuted, muted).on(RoomEvent.TrackUnmuted, muted).on(RoomEvent.TrackPublished, (_publication, p) => sound(p)).on(RoomEvent.TrackUnpublished, (_publication, p) => sound(p))
    .on(RoomEvent.ParticipantConnected, arrive)
    .on(RoomEvent.ParticipantDisconnected, (p) => { stage.leave(p.identity); counted(); })
    .on(RoomEvent.ActiveSpeakersChanged, (speakers) => stage.speaking(speakers.map((s) => s.identity)))
    .on(RoomEvent.Reconnecting, () => { status.textContent = say("Connecting again…", "つなぎ直しています…"); })
    .on(RoomEvent.Reconnected, () => { status.textContent = ""; })
    .on(RoomEvent.Disconnected, () => { window.removeEventListener("beforeunload", warn); floating.end(); clearInterval(ticking); clearTimeout(fading); document.body.classList.remove("in-call"); stage.close(); chat.close(); devices.left(); lobby(say("You left, or the meeting ended.", "退出したか、会議が終わりました。")); });
  const settings = el("dialog", {}, el("h2", { tabIndex: -1 }, say("Microphone, camera, background", "マイク・カメラ・背景")), el("div", { className: "actions" }, el("button", { type: "button", onclick: () => settings.close() }, say("Close", "閉じる"))));
  const attempt = (run: () => Promise<unknown>) => { status.textContent = ""; run().catch((error) => { status.textContent = reason(error); }); };
  const floating = new Floating(stage, () => {
    const mic = microphone(), cam = camera();
    inWindow = [mic, cam];
    return el("div", { className: "rounds" }, mic.button, cam.button, round("larger", say("Back to the meeting page", "会議のページに戻す"), () => { floating.close(); window.focus(); }));
  }, (isOpen) => { if (!isOpen) inWindow = []; windowButton?.classList.toggle("on", isOpen); });
  const inOrOut = () => (floating.isOpen ? floating.close() : attempt(() => floating.open()));
  const windowButton = canFloat() ? round("window", say("Keep in a little window over other apps", "小さな窓で、ほかのアプリの上に表示"), inOrOut, " wide-only") : null;
  // The rest, in words.
  const item = (name: string, label: string, run: () => void) => el("button", { type: "button", onclick: () => { menu.hidePopover(); run(); } }, icon(name), label);
  const menu = el("div", { className: "menu", popover: "auto" }), moreButton = round("more", say("More", "その他"), () => {
    menu.replaceChildren(...(windowButton ? [item("window", floating.isOpen ? say("Close the little window", "小窓をやめる") : say("Little window over other apps", "小さな窓で表示"), inOrOut)] : []),
      item(stage.small ? "people" : "smaller", stage.small ? say("Put me among the others", "自分もみんなと並べる") : say("Make my picture small", "自分だけ小さくする"), () => stage.shrink(!stage.small)),
      item("settings", say("Microphone, camera, background", "マイク・カメラ・背景"), () => settings.showModal()));
    menu.showPopover();
  });
  const clock = el("b", {}), tick = () => { clock.textContent = new Intl.DateTimeFormat(page.lang, { hour: "numeric", minute: "2-digit" }).format(new Date()); }, ticking = setInterval(tick, 10_000);
  await call.connect(url, token).catch((error) => { clearInterval(ticking); floating.end(); throw error; });
  window.addEventListener("beforeunload", warn);
  document.body.classList.add("in-call");
  settings.querySelector("h2")!.after(devices.picture, devices.panel);
  const canShare = "getDisplayMedia" in (navigator.mediaDevices || {});
  app.replaceChildren(el("div", { className: "call" },
    el("header", {}, el("h1", {}, event.title), page.recorded ? el("p", { className: "recording" }, say("● Recording sound", "● 録音中")) : null),
    el("div", { className: "floor" }, stage.box, side, toast), status,
    el("footer", {}, el("p", {}, clock, el("span", {}, event.title)),
      el("div", { className: "rounds" }, mic.button, cam.button, canShare ? share.button : null, windowButton, moreButton, round("leave", say("Leave", "退出"), () => void call.disconnect(), " leave")),
      el("div", { className: "rounds" }, peopleButton, chatButton)),
    menu, settings, sounds));
  tick();
  status.textContent = "";
  arrive(me); for (const p of call.remoteParticipants.values()) { arrive(p); for (const publication of p.trackPublications.values()) see(p, publication as RemoteTrackPublication); }
  await devices.enter(call).catch((error) => { status.textContent = reason(error); });
  await call.startAudio().catch(() => {});
}

void showAccount();
lobby();
