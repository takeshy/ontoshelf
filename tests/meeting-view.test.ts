import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, perPage, spotlight, takePlace } from "../packages/ontogather/web/arrange.ts";

const SCREENS = { computer: [1256, 640], laptop: [1000, 520], phone: [378, 620], sideways: [820, 270] } as const;

test("tiles fill the space without leaving it, and nobody becomes a narrow strip", () => {
  for (const [name, [width, height]] of Object.entries(SCREENS)) for (let count = 1; count <= perPage(width, height); count++) {
    const spots = arrange(width, height, count);
    assert.equal(spots.length, count);
    for (const s of spots) {
      assert.ok(s.x > -0.01 && s.y > -0.01 && s.x + s.width < width + 0.01 && s.y + s.height < height + 0.01, `${name} ${count}`);
      assert.ok(s.width / s.height > (count === 1 ? 0.69 : 0.94) && s.width / s.height < 1.78, `${name} ${count}: ${s.width} x ${s.height}`);
      assert.ok(s.width > 100 && s.height > 80, `${name} ${count}: ${s.width} x ${s.height}`);
    }
    for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, "no overlap");
  }
});
test("a computer shows thirty people at once, and a phone in pages", () => {
  assert.equal(perPage(...SCREENS.computer), 30);
  assert.equal(perPage(...SCREENS.phone), 10);
});
test("a shared screen gets most of the space, with others beside or below it", () => {
  const wide = spotlight(...SCREENS.computer, 29), tall = spotlight(...SCREENS.phone, 29);
  assert.ok(wide.large.width > 1000 && wide.strip.length >= 4 && wide.strip[0].x > wide.large.width);
  assert.ok(tall.large.width === 378 && tall.large.height > 450 && tall.strip[0].y > tall.large.height);
  assert.equal(spotlight(800, 600, 0).strip.length, 0);
});
test("a speaker out of sight takes the place of the quietest in sight", () => {
  const spoke = (id: string) => ({ b: 5, c: 1 })[id] || 0;
  assert.deepEqual(takePlace(["me", "b", "c", "d", "e"], "e", ["b", "c"], spoke), ["me", "b", "e", "d", "c"]);
  const same = ["me", "b"]; assert.equal(takePlace(same, "b", ["b"], spoke), same); assert.equal(takePlace(same, "gone", ["b"], spoke), same);
});
test("chat links only web addresses, and draws only plain pictures", async () => {
  (globalThis as any).document ||= { getElementById: () => null };
  const { addresses, drawable } = await import("../packages/ontogather/web/chat.ts");
  assert.deepEqual(addresses("見て https://example.com/a?b=1。次も").filter((p) => p.link).map((p) => p.text), ["https://example.com/a?b=1"]);
  assert.ok(addresses("javascript:alert(1) <a href=x>").every((p) => !p.link));
  assert.ok(drawable("image/png") && !drawable("image/svg+xml") && !drawable("text/html"));
});
