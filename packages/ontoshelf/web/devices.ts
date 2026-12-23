import type { BackgroundProcessorWrapper, SwitchBackgroundProcessorOptions } from "@livekit/track-processors";
import { createAudioAnalyser, createLocalAudioTrack, createLocalVideoTrack, Room, VideoPresets, type LocalAudioTrack, type LocalParticipant, type LocalVideoTrack } from "livekit-client";
import { el, say } from "../../../shared/web/common.ts";
import { field } from "../../../shared/web/form.ts";

/** What the visitor chose, kept in this browser only. */
interface Choice { mic: string; camera: string; speaker: string; background: string }
const KEPT = "ontoshelf.meeting", PICTURE = "ontoshelf.meeting.picture", VISION = "/assets/vision/0.10.14";
const BACKGROUNDS = [
  { id: "", name: say("None", "なし") }, { id: "blur:6", name: say("Light blur", "弱くぼかす") }, { id: "blur:18", name: say("Strong blur", "強くぼかす") },
  { id: "shelf", name: say("Bookshelf", "本棚") }, { id: "room", name: say("Bright room", "明るい部屋") }, { id: "evening", name: say("Evening", "夕暮れ") },
];
const kept = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); return true; } catch { return false; } };

/** Why a camera or a microphone did not start, and what to do. */
export function reason(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError") return say("The browser does not allow it. Allow the camera and microphone for this site in the browser's address bar or settings, then try again.", "ブラウザが許可していません。アドレス欄の横かブラウザの設定で、このサイトのカメラとマイクを許可してから、もう一度押してください。");
  if (name === "NotFoundError") return say("No such device was found. Check that it is plugged in.", "機器が見つかりません。つながっているか確かめてください。");
  if (name === "NotReadableError") return say("Another app may be using it. Close that app and try again.", "ほかのアプリが使っているようです。そのアプリを閉じて、もう一度押してください。");
  return error instanceof Error ? error.message : String(error);
}

/** The visitor's own camera and microphone, before and during the meeting. */
export class Devices {
  private choice: Choice = { mic: "", camera: "", speaker: "", background: "" };
  private mic?: LocalAudioTrack;
  private camera?: LocalVideoTrack;
  private room?: Room;
  private processor?: BackgroundProcessorWrapper;
  private last: Promise<unknown> = Promise.resolve();
  private stopMeter?: () => void;
  private readonly changed: () => void;
  /** The visitor as the others see them. */
  readonly picture = el("div", { className: "preview" });
  private readonly level = el("span", {});
  private readonly status = el("p", { role: "status" });
  private readonly menus = { audioinput: el("select"), videoinput: el("select"), audiooutput: el("select") };
  private readonly backgrounds = el("div", { className: "backgrounds", role: "group", "aria-label": say("Background", "背景") });
  /** One panel for the page before the meeting and for the settings in it. */
  readonly panel: HTMLElement;

  constructor(changed: () => void) {
    this.changed = changed;
    try { Object.assign(this.choice, JSON.parse(kept(KEPT) || "{}")); } catch { /* start with the defaults */ }
    const { audioinput, videoinput, audiooutput } = this.menus;
    audioinput.onchange = () => this.choose("mic", audioinput.value, () => this.mic?.setDeviceId(audioinput.value || "default").then(() => this.meter()));
    videoinput.onchange = () => this.choose("camera", videoinput.value, () => this.camera?.setDeviceId(videoinput.value));
    audiooutput.onchange = () => this.choose("speaker", audiooutput.value, () => this.room?.switchActiveDevice("audiooutput", audiooutput.value || "default"));
    this.panel = el("div", { className: "devices" },
      el("div", { className: "menus" }, el("div", {}, field(say("Microphone", "マイク"), audioinput), el("div", { className: "level", "aria-hidden": "true" }, this.level)), field(say("Camera", "カメラ"), videoinput),
        "setSinkId" in HTMLMediaElement.prototype ? field(say("Speaker", "スピーカー"), audiooutput) : null),
      el("div", {}, el("h3", {}, say("Background", "背景")), this.backgrounds, el("p", { className: "note" }, say("Your picture is changed in this browser before it is sent. Your own image is kept only in this browser.", "背景は、このブラウザの中で加工してから送ります。自分の画像も、このブラウザにだけ保存します。")), this.status));
    navigator.mediaDevices?.addEventListener?.("devicechange", () => void this.refresh());
    this.drawBackgrounds(); this.show(); void this.refresh();
  }
  get micOn() { return !!this.mic && !this.mic.isMuted; }
  get cameraOn() { return !!this.camera && !this.camera.isMuted; }

  /** One change at a time, so quick presses do not cross. */
  private queue<T>(run: () => Promise<T>): Promise<T> { const next = this.last.then(run, run); this.last = next.catch(() => {}); return next; }
  private choose(name: keyof Choice, value: string, apply: () => Promise<unknown> | undefined) {
    void this.queue(async () => {
      this.status.textContent = "";
      try { await apply(); this.choice[name] = value; this.save(); } catch (error) { this.status.textContent = reason(error); }
      await this.refresh(); this.show();
    });
  }
  private save() { keep(KEPT, JSON.stringify(this.choice)); }

  setMic(on: boolean) {
    return this.queue(async () => {
      if (on && this.mic) await this.mic.unmute();
      else if (on) {
        const track = await createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(this.choice.mic ? { deviceId: { ideal: this.choice.mic } } : {}) });
        try { await this.room?.localParticipant.publishTrack(track); } catch (error) { track.stop(); throw error; }
        this.mic = track;
      } else if (this.room) await this.mic?.mute();
      else { this.mic?.stop(); this.mic = undefined; }
      this.meter(); await this.refresh(); this.changed();
    });
  }
  setCamera(on: boolean) {
    return this.queue(async () => {
      if (on && this.camera) await this.camera.unmute();
      else if (on) {
        const track = await createLocalVideoTrack({ resolution: VideoPresets.h540.resolution, ...(this.choice.camera ? { deviceId: { ideal: this.choice.camera } } : { facingMode: "user" }) });
        // The background comes first: nobody sees the real room, not even for a moment.
        try { await this.paint(track, this.choice.background); await this.room?.localParticipant.publishTrack(track); } catch (error) { this.processor = undefined; await track.stopProcessor().catch(() => {}); track.stop(); throw error; }
        this.camera = track;
      } else if (this.room) await this.camera?.mute();
      else { await this.camera?.stopProcessor().catch(() => {}); this.processor = undefined; this.camera?.stop(); this.camera = undefined; }
      await this.refresh(); this.show(); this.changed();
    });
  }
  private async paint(track: LocalVideoTrack, background: string) {
    if (!background) { if (this.processor) { await track.stopProcessor(); this.processor = undefined; } return; }
    const own = background === "own" ? kept(PICTURE) : undefined;
    if (background === "own" && !own) return;
    const look: SwitchBackgroundProcessorOptions = background.startsWith("blur:") ? { mode: "background-blur", blurRadius: Number(background.slice(5)) } : { mode: "virtual-background", imagePath: own || `/assets/backgrounds/${background}.jpg` };
    if (this.processor) return this.processor.switchTo(look);
    const { BackgroundProcessor, supportsBackgroundProcessors } = await import("@livekit/track-processors");
    if (!supportsBackgroundProcessors()) throw new Error(say("This browser cannot change the background. Choose None, or use a recent Chrome, Edge or Safari.", "このブラウザでは背景を変えられません。「なし」にするか、新しいChrome、Edge、Safariを使ってください。"));
    // Both files come from this site. The library would fetch them from other companies.
    const processor = BackgroundProcessor({ ...look, assetPaths: { tasksVisionFileSet: VISION, modelAssetPath: `${VISION}/selfie_segmenter.tflite` } });
    await track.setProcessor(processor);
    this.processor = processor;
  }
  private setBackground(id: string) {
    void this.queue(async () => {
      this.status.textContent = this.camera && id && !this.processor ? say("Getting the background ready…", "背景を準備しています…") : "";
      try {
        if (this.camera) await this.paint(this.camera, id);
        this.choice.background = id; this.save(); this.status.textContent = "";
      } catch (error) { this.status.textContent = reason(error); }
      this.drawBackgrounds(); this.show(); this.changed();
    });
  }
  private async ownPicture(file: File | undefined) {
    if (!file) return;
    try {
      const image = await createImageBitmap(file), canvas = el("canvas", { width: 1280, height: 720 }), scale = Math.max(1280 / image.width, 720 / image.height);
      canvas.getContext("2d")!.drawImage(image, (1280 - image.width * scale) / 2, (720 - image.height * scale) / 2, image.width * scale, image.height * scale);
      if (!keep(PICTURE, canvas.toDataURL("image/jpeg", 0.85))) throw new Error();
    } catch { this.status.textContent = say("This image could not be used. Try a JPEG or PNG.", "この画像は使えませんでした。JPEGかPNGで試してください。"); return; }
    this.setBackground("own");
  }
  private drawBackgrounds() {
    const own = kept(PICTURE), file = el("input", { type: "file", accept: "image/*", hidden: true, onchange: () => { void this.ownPicture(file.files?.[0]); file.value = ""; } });
    const button = (id: string, name: string, image?: string) => el("button", { type: "button", className: "secondary", "aria-pressed": String(this.choice.background === id), onclick: () => this.setBackground(id) }, el("span", { className: `swatch${id.startsWith("blur") ? ` blur${id === "blur:18" ? " strong" : ""}` : ""}`, style: image ? `background-image:url("${image}")` : "" }), name);
    this.backgrounds.replaceChildren(...BACKGROUNDS.map(({ id, name }) => button(id, name, !id ? undefined : `/assets/backgrounds/${id.startsWith("blur") ? "room" : id}.jpg`)),
      ...(own ? [button("own", say("Your image", "自分の画像"), own)] : []),
      el("button", { type: "button", className: "secondary", onclick: () => file.click() }, el("span", { className: "swatch add" }, "+"), own ? say("Change your image", "画像を変える") : say("Use your image", "自分の画像を使う")), file);
  }

  private view?: HTMLMediaElement;
  private show() {
    if (this.view) this.camera?.detach(this.view);
    this.view = undefined;
    if (this.cameraOn) { this.view = this.camera!.attach(); this.picture.replaceChildren(this.view); }
    else this.picture.replaceChildren(el("p", {}, say("Your camera is off", "カメラは切れています")));
  }
  private meter() {
    this.stopMeter?.(); this.stopMeter = undefined; this.level.style.width = "0";
    if (!this.micOn) return;
    const { calculateVolume, cleanup } = createAudioAnalyser(this.mic!), timer = setInterval(() => { if (this.panel.isConnected) this.level.style.width = `${Math.min(100, Math.round(calculateVolume() * 160))}%`; }, 100);
    this.stopMeter = () => { clearInterval(timer); void cleanup(); };
  }
  /** The names are known only after the browser allowed a camera or a microphone. */
  private async refresh() {
    const found = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []) || [];
    for (const [kind, menu] of Object.entries(this.menus)) {
      const own = found.filter((d) => d.kind === kind && d.deviceId && d.deviceId !== "default" && d.deviceId !== "communications" && d.label);
      const chosen = { audioinput: this.choice.mic, videoinput: this.choice.camera, audiooutput: this.choice.speaker }[kind] || "";
      const running = kind === "videoinput" ? await this.camera?.getDeviceId() : undefined;
      menu.replaceChildren(...(kind === "videoinput" && own.length ? [] : [el("option", { value: "" }, own.length ? say("The computer's setting", "この端末の設定どおり") : say("Turn it on to choose", "入れると選べます"))]), ...own.map((d) => el("option", { value: d.deviceId }, d.label)));
      if (kind === "audiooutput" && !own.length) menu.options[0].textContent = say("The computer's setting", "この端末の設定どおり");
      menu.value = own.some((d) => d.deviceId === (running || chosen)) ? running || chosen : kind === "videoinput" && own.length ? own[0].deviceId : "";
      menu.disabled = !own.length;
    }
  }

  /** Takes what is on into the meeting. */
  enter(room: Room) {
    return this.queue(async () => {
      this.room = room;
      const me: LocalParticipant = room.localParticipant;
      if (this.choice.speaker) await room.switchActiveDevice("audiooutput", this.choice.speaker).catch(() => {});
      for (const track of [this.mic, this.camera]) if (track) await me.publishTrack(track);
      this.changed();
    });
  }
  left() {
    this.stopMeter?.(); this.stopMeter = undefined; this.level.style.width = "0";
    this.mic?.stop(); this.camera?.stop();
    this.room = this.mic = this.camera = this.processor = undefined;
    this.show();
  }
}
