import { el, say } from "../../../shared/web/common.ts";
import { arrange, GAP, perPage, spotlight, takePlace, type Spot } from "./arrange.ts";
import { icon } from "./icons.ts";

interface Tile { box: HTMLElement; name: string; person: string; screen: boolean; muted: boolean }
const SMALL = "ontoshelf.meeting.small";

/** The people in the meeting, on screen. It knows nothing of the meeting server. */
export class Stage {
  readonly people = el("div", { className: "people" });
  private readonly pager = el("div", { className: "pager", hidden: true });
  readonly box = el("div", { className: "stage" }, this.people, this.pager);
  private readonly tiles = new Map<string, Tile>();
  private readonly spoke = new Map<string, number>();
  private readonly names = new Map<string, string>();
  private order: string[] = [];
  private inSight: string[] = [];
  private mine = "";
  private page = 0;
  private large?: string;
  private corner = { right: true, bottom: true };
  /** The visitor's own picture stands small in a corner, over the others. */
  small = (() => { try { return localStorage.getItem(SMALL) === "yes"; } catch { return false; } })();
  /** In the little window over other apps there is no space for the visitor's own picture. */
  private compact = false;
  private watch = new ResizeObserver(() => this.draw());

  constructor() { this.watch.observe(this.people); }
  close() { this.watch.disconnect(); }
  get count() { return this.order.length; }
  list() { return this.order.map((id) => this.tiles.get(id)!).map(({ name, muted }) => ({ name, muted })); }
  name(id: string) { return this.names.get(id) || id; }
  shrink(small: boolean) { this.small = small; if (small && this.large === this.mine) this.large = undefined; try { localStorage.setItem(SMALL, small ? "yes" : "no"); } catch { /* only for this meeting */ } this.draw(); }
  /** After a move to another window. That window's own observer sees its size. */
  moved(view: Window, compact: boolean) {
    this.compact = compact; this.page = 0;
    this.watch.disconnect(); this.watch = new (view as Window & typeof globalThis).ResizeObserver(() => this.draw()); this.watch.observe(this.people);
    this.draw();
    for (const video of this.people.querySelectorAll("video")) void video.play().catch(() => {});
  }
  /** The picture that says most: a shared screen, someone chosen, or the last to speak. */
  main(): HTMLVideoElement | undefined {
    const ids = [this.large, ...[...this.order].filter((id) => id !== this.mine).sort((a, b) => (this.spoke.get(b) || 0) - (this.spoke.get(a) || 0)), this.mine];
    for (const id of ids) { const video = id && this.tiles.get(id)?.box.querySelector("video"); if (video && video.isConnected) return video; }
    return undefined;
  }

  person(id: string, name: string, me = false) {
    if (this.tiles.has(id)) return;
    this.names.set(id, name);
    this.add(id, name, id, false, me);
    if (me) { this.mine = id; this.order.unshift(id); } else this.order.push(id);
    this.draw();
  }
  private add(id: string, name: string, person: string, screen: boolean, me: boolean) {
    const shown = me && !screen ? say(`${name} (you)`, `${name}（あなた）`) : screen ? say(`${name}'s screen`, `${name}さんの画面`) : name;
    const enlarge = el("button", { type: "button", className: "enlarge", onclick: () => { this.large = this.large === id ? undefined : id; if (me && this.large === id) this.small = false; this.draw(); } });
    const box = el("div", { className: `person${screen ? " screen" : ""}${me && !screen ? " mine" : ""}` }, screen ? null : el("span", { className: "initial", "aria-hidden": "true" }, [...name][0]?.toUpperCase() || "?"), el("div", { className: "media" }), el("p", {}, el("span", { className: "muted", title: say("Muted", "マイクは切れています") }, icon("mic-off")), el("span", {}, shown)),
      el("div", { className: "on-tile" }, me && !screen ? el("button", { type: "button", className: "shrink", onclick: () => this.shrink(!this.small) }) : null, enlarge));
    box.classList.toggle("silent", !screen);
    if (me && !screen) this.movable(box);
    this.tiles.set(id, { box, name: shown, person, screen, muted: !screen });
  }
  /** The small own picture can be dragged to another corner. */
  private movable(box: HTMLElement) {
    let from: { x: number; y: number } | undefined;
    box.addEventListener("pointerdown", (e) => { if (!box.classList.contains("floating") || (e.target as Element).closest("button")) return; from = { x: e.clientX, y: e.clientY }; box.setPointerCapture(e.pointerId); });
    box.addEventListener("pointermove", (e) => { if (from) box.style.translate = `${e.clientX - from.x}px ${e.clientY - from.y}px`; });
    const drop = () => {
      if (!from) return;
      const mine = box.getBoundingClientRect(), all = this.people.getBoundingClientRect();
      this.corner = { right: mine.left + mine.width / 2 > all.left + all.width / 2, bottom: mine.top + mine.height / 2 > all.top + all.height / 2 };
      from = undefined; box.style.translate = ""; this.draw();
    };
    box.addEventListener("pointerup", drop); box.addEventListener("pointercancel", drop);
  }
  leave(id: string) {
    for (const [key, tile] of this.tiles) if (tile.person === id) this.drop(key, tile);
    this.order = this.order.filter((o) => o !== id);
    this.draw();
  }
  private drop(key: string, tile: Tile) { tile.box.remove(); this.tiles.delete(key); if (this.large === key) this.large = undefined; }
  /** Shows a camera or a shared screen, or takes it away. A shared screen is large at once. */
  video(person: string, element: HTMLMediaElement | undefined, screen = false) {
    const id = screen ? `${person} screen` : person;
    if (screen && element && !this.tiles.has(id)) { this.add(id, this.name(person), person, true, person === this.mine); this.large = id; }
    const tile = this.tiles.get(id);
    if (!tile) return;
    if (screen && !element) this.drop(id, tile);
    else tile.box.querySelector(".media")!.replaceChildren(...(element ? [element] : []));
    this.draw();
  }
  muted(id: string, muted: boolean) { const tile = this.tiles.get(id); if (tile) { tile.muted = muted; tile.box.classList.toggle("silent", muted); } }
  speaking(ids: string[]) {
    for (const [id, tile] of this.tiles) if (!tile.screen) tile.box.classList.toggle("speaking", ids.includes(id));
    const before = this.order;
    for (const id of ids) {
      this.spoke.set(id, Date.now());
      if (this.page === 0 && id !== this.mine && id !== this.large) this.order = takePlace(this.order, id, this.inSight, (o) => this.spoke.get(o) || 0);
    }
    if (before !== this.order) this.draw();
  }

  private draw() {
    const { clientWidth: width, clientHeight: height } = this.people;
    if (!width || !height) return;
    const large = this.large, alone = this.order.length < 2 && !large, floating = this.small && !alone && !this.compact, away = floating || (this.compact && !alone);
    const rest = [...[...this.tiles].filter(([, t]) => t.screen).map(([id]) => id), ...this.order].filter((id) => id !== large && !(away && id === this.mine));
    const layout = large ? spotlight(width, height, rest.length) : undefined, most = layout ? Math.max(1, layout.strip.length) : perPage(width, height);
    const pages = Math.max(1, Math.ceil(rest.length / most));
    this.page = Math.min(this.page, pages - 1);
    const visible = rest.slice(this.page * most, (this.page + 1) * most);
    this.inSight = visible.filter((id) => id !== this.mine && !this.tiles.get(id)!.screen);
    // On every page the tiles keep the size of a full page.
    const spots = layout ? layout.strip : arrange(width, height, pages > 1 ? most : visible.length);
    const at = new Map<string, Spot>(visible.map((id, i) => [id, spots[i]]));
    if (large) at.set(large, layout!.large);
    if (floating) {
      const w = Math.min(230, Math.max(110, width * 0.22)), h = w * (width > height ? 9 / 16 : 4 / 3);
      // It stays on the large picture, off the strip of the others.
      const over = layout?.large || { width, height };
      at.set(this.mine, { x: this.corner.right ? over.width - w - GAP : GAP, y: this.corner.bottom ? over.height - h - GAP : GAP, width: w, height: h });
    }
    for (const [id, { box }] of this.tiles) {
      const spot = at.get(id), enlarge = box.querySelector<HTMLButtonElement>(".enlarge")!, shrink = box.querySelector<HTMLButtonElement>(".shrink");
      // A picture that is off the page costs nothing: the meeting server stops sending it.
      if (!spot) { box.remove(); continue; }
      if (box.parentNode !== this.people) { this.people.append(box); void box.querySelector("video")?.play().catch(() => {}); }
      box.classList.toggle("large", id === large);
      box.classList.toggle("floating", floating && id === this.mine);
      const label = id === large ? say("Back to everyone", "全員の表示に戻す") : say("Show large", "大きく表示");
      enlarge.setAttribute("aria-label", label); enlarge.title = label; enlarge.replaceChildren(icon(id === large ? "smaller" : "larger"));
      if (shrink) { const words = floating ? say("Put me among the others", "自分もみんなと並べる") : say("Make my picture small", "自分だけ小さくする"); shrink.hidden = alone; shrink.setAttribute("aria-label", words); shrink.title = words; shrink.replaceChildren(icon(floating ? "people" : "window")); }
      Object.assign(box.style, { left: `${spot.x}px`, top: `${spot.y}px`, width: `${spot.width}px`, height: `${spot.height}px` });
    }
    const turn = (by: number, name: string, label: string) => el("button", { type: "button", "aria-label": label, title: label, disabled: this.page + by < 0 || this.page + by >= pages, onclick: () => { this.page += by; this.draw(); } }, icon(name));
    this.pager.replaceChildren(turn(-1, "previous", say("Previous people", "前の人たち")), el("span", {}, `${this.page + 1} / ${pages}`), turn(1, "next", say("Next people", "次の人たち")));
    // This changes the height, and the observer then draws once more.
    this.pager.hidden = pages < 2;
  }
}
