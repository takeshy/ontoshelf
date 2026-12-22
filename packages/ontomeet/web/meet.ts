import { Room, RoomEvent, Track, type Participant } from "livekit-client";
import { ApiError, api, el, page, say, showAccount, signInUrl, when } from "../../../shared/web/common.ts";

const app = document.getElementById("app")!, event = page.event as { id: string; title: string; starts_at: string; ends_at: string };
const status = el("p", { role: "status" });

function lobby(note = "") {
  status.textContent = note;
  app.replaceChildren(el("h1", {}, event.title), el("p", {}, when(event.starts_at, event.ends_at)),
    el("section", { className: "panel" }, el("h2", {}, say("Before you join", "入る前に")),
      el("p", {}, page.recorded ? say("This meeting is recorded, sound only. The recording becomes the minutes, which members of this group can read. Video is not recorded.", "この会議は録音され、議事録になります。議事録はこの勉強会の会員が読めます。映像は録画しません。") : say("People who applied can join during the session.", "申し込んだ人が、開催時間のあいだ入れます。")),
      el("button", { type: "button", onclick: join }, page.recorded ? say("I agree. Join", "同意して入る") : say("Join", "入る"))), status);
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
      sign_in: say("Sign in first.", "先にログインしてください。"), not_applied: say("Only people who applied to this session can join.", "この回に申し込んだ人だけが入れます。"),
      too_early: say(`You can join from ${when(event.starts_at)}.`, `${when(event.starts_at)}から入れます。`), over: say("This meeting is over.", "この会議は終わりました。"), no_meeting: say("The organizer has not said where this meeting is held.", "会議の場所を、主催がまだ登録していません。"),
    }[error.code || ""] : undefined;
    status.textContent = known || (error as Error).message;
    if (error instanceof ApiError && error.code === "sign_in") status.append(" ", el("a", { href: signInUrl() }, say("Sign in", "ログイン")));
  }
}

async function room(url: string, token: string) {
  const call = new Room({ adaptiveStream: true, dynacast: true }), people = el("div", { className: "people" });
  const tile = (p: Participant) => {
    let box = document.getElementById(`p-${p.identity}`);
    if (!box) { box = el("div", { id: `p-${p.identity}`, className: "person" }, el("div", { className: "media" }), el("p", {}, p.name || p.identity)); people.append(box); }
    return box.querySelector(".media")!;
  };
  const attach = (p: Participant, track: Track) => { if (track.kind === Track.Kind.Video || p !== call.localParticipant) tile(p).append(track.attach()); };
  call.on(RoomEvent.TrackSubscribed, (track, _publication, p) => attach(p, track))
    .on(RoomEvent.LocalTrackPublished, (publication, p) => { if (publication.track) attach(p, publication.track); })
    .on(RoomEvent.LocalTrackUnpublished, (publication) => { publication.track?.detach().forEach((e) => e.remove()); })
    .on(RoomEvent.TrackUnsubscribed, (track) => { track.detach().forEach((e) => e.remove()); })
    .on(RoomEvent.ParticipantConnected, (p) => { tile(p); })
    .on(RoomEvent.ParticipantDisconnected, (p) => { document.getElementById(`p-${p.identity}`)?.remove(); })
    .on(RoomEvent.ActiveSpeakersChanged, (speakers) => { for (const box of people.children) box.classList.toggle("speaking", speakers.some((s) => box.id === `p-${s.identity}`)); })
    .on(RoomEvent.Reconnecting, () => { status.textContent = say("Connecting again…", "つなぎ直しています…"); })
    .on(RoomEvent.Reconnected, () => { status.textContent = ""; })
    .on(RoomEvent.Disconnected, () => lobby(say("You left, or the meeting ended.", "退出したか、会議が終わりました。")));
  await call.connect(url, token);
  const toggle = (label: () => string, run: () => Promise<unknown>) => {
    const button = el("button", { type: "button", className: "secondary", onclick: async () => {
      button.disabled = true;
      try { await run(); status.textContent = ""; } catch { status.textContent = say("The browser did not allow it.", "ブラウザが許可しませんでした。"); }
      button.disabled = false; button.textContent = label();
    } }, label());
    return button;
  };
  const me = call.localParticipant;
  app.replaceChildren(el("h1", {}, event.title), el("p", { className: "recording" }, say("● Recording sound", "● 録音中")), people,
    el("div", { className: "actions" },
      toggle(() => (me.isMicrophoneEnabled ? say("Mute", "マイクを切る") : say("Unmute", "マイクを入れる")), () => me.setMicrophoneEnabled(!me.isMicrophoneEnabled)),
      toggle(() => (me.isCameraEnabled ? say("Camera off", "カメラを切る") : say("Camera on", "カメラを入れる")), () => me.setCameraEnabled(!me.isCameraEnabled)),
      toggle(() => (me.isScreenShareEnabled ? say("Stop sharing", "共有をやめる") : say("Share screen", "画面を共有")), () => me.setScreenShareEnabled(!me.isScreenShareEnabled)),
      el("button", { type: "button", onclick: () => call.disconnect() }, say("Leave", "退出"))), status);
  status.textContent = "";
  tile(me); for (const p of call.remoteParticipants.values()) tile(p);
  await call.startAudio().catch(() => {});
}

void showAccount();
lobby();
