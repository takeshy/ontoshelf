import { el, say } from "../../../shared/web/common.ts";
import type { Stage } from "./stage.ts";

interface DocumentPictureInPicture { window: Window | null; requestWindow(options?: { width?: number; height?: number }): Promise<Window> }
const documents = () => (window as unknown as { documentPictureInPicture?: DocumentPictureInPicture }).documentPictureInPicture;
export const canFloat = () => !!documents() || !!document.pictureInPictureEnabled;

/**
 * A little window with the meeting that stays over other tabs and apps. Chrome and Edge show the
 * people and the buttons in it, and open it by themselves when the visitor goes to another tab.
 * Other browsers show one picture, and only at a press of the button.
 */
export class Floating {
  private readonly stage: Stage;
  private readonly tools: () => HTMLElement;
  private readonly changed: (open: boolean) => void;
  private view?: Window;
  private video?: HTMLVideoElement;
  private openedAt = 0;
  private readonly place = el("div", { className: "elsewhere" }, el("p", {}, say("The meeting is in the little window.", "会議は小さな窓に表示しています。")), el("button", { type: "button", onclick: () => this.close() }, say("Bring it back here", "ここに戻す")));
  private readonly back = () => { if (document.visibilityState === "visible" && Date.now() - this.openedAt > 700) this.close(); };

  constructor(stage: Stage, tools: () => HTMLElement, changed: (open: boolean) => void) {
    this.stage = stage; this.tools = tools; this.changed = changed;
    // Coming back to this page ends the little window, however it was opened.
    document.addEventListener("visibilitychange", this.back); window.addEventListener("focus", this.back);
    if (documents()) try { navigator.mediaSession.setActionHandler("enterpictureinpicture" as MediaSessionAction, () => void this.open().catch(() => {})); } catch { /* this browser does not open it by itself */ }
  }
  get isOpen() { return !!this.view || !!this.video; }

  async open() {
    if (this.isOpen) return;
    const api = documents();
    if (!api) {
      const video = this.stage.main();
      if (!video) throw new Error(say("Nobody shows a picture right now, so there is nothing to put in the little window.", "いま映像を出している人がいないので、小窓に表示できません。"));
      await video.requestPictureInPicture();
      this.video = video; this.openedAt = Date.now(); this.changed(true);
      video.addEventListener("leavepictureinpicture", () => { this.video = undefined; void video.play().catch(() => {}); this.changed(false); }, { once: true });
      return;
    }
    const view = await api.requestWindow({ width: 400, height: 320 }), { head, body, documentElement } = view.document;
    this.view = view; this.openedAt = Date.now();
    documentElement.lang = document.documentElement.lang; view.document.title = document.title;
    // The rules this page already has are copied, so the window is dressed at once, whatever the network does.
    const style = view.document.createElement("style");
    style.textContent = [...document.styleSheets].map((sheet) => [...sheet.cssRules].map((rule) => rule.cssText).join("\n").replace(/url\("(?!data:)([^"]+)"\)/g, (_, address) => `url("${new URL(address, sheet.href || document.baseURI).href}")`)).join("\n");
    head.append(style);
    body.className = `${document.body.className} floating-window`; body.style.cssText = document.body.style.cssText;
    this.stage.box.replaceWith(this.place);
    body.append(this.stage.box, this.tools());
    this.stage.moved(view, true); this.changed(true);
    view.addEventListener("pagehide", () => {
      this.view = undefined;
      this.place.replaceWith(this.stage.box);
      this.stage.moved(window, false); this.changed(false);
    }, { once: true });
  }
  close() { this.view?.close(); if (this.video && document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => {}); }
  end() {
    this.close();
    document.removeEventListener("visibilitychange", this.back); window.removeEventListener("focus", this.back);
    if (documents()) try { navigator.mediaSession.setActionHandler("enterpictureinpicture" as MediaSessionAction, null); } catch { /* was never set */ }
  }
}
