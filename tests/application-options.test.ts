import assert from "node:assert/strict";
import { test } from "node:test";
import { judgeApplication, onlyFull } from "../shared/judge.ts";

const now = Date.UTC(2027, 0, 5, 12);
const at = (ms: number) => new Date(now + ms).toISOString();
const facts = { event_id: "test", starts_at: at(2000), deadline: at(1000), capacity: 1, registered: 1 };
const presenter = { available: true, invited: false, presenting: false };

test("the waiting list and presenter slots are independent of regular seats", () => {
  const compare = (change = {}, places = {}, applied = false) => {
    const j = judgeApplication({ ...facts, ...change }, applied, { now, presenter: { ...presenter, ...places } });
    return [j.status, j.waiting, j.presenter];
  };
  const yes = "entailed", no = "refuted", unknown = "unknown";
  assert.deepEqual(compare(), [no, yes, yes]);
  assert.deepEqual(compare({ registered: 0 }), [yes, no, yes]);
  assert.deepEqual(compare({ no_waiting: true }), [no, no, yes]);
  assert.deepEqual(compare({ capacity: undefined }), [unknown, unknown, yes]);
  assert.deepEqual(compare({ deadline: undefined }), [no, unknown, unknown]);
  assert.deepEqual(compare({ deadline: at(-1) }), [no, no, no]);
  assert.deepEqual(compare({ deadline: at(-1) }, { invited: true, available: false }), [no, no, yes]);
  assert.deepEqual(compare({ deadline: at(-1), starts_at: at(0) }, { invited: true }), [no, no, no]);
  assert.deepEqual(compare({}, {}, true), [no, no, yes]);
  assert.deepEqual(compare({}, { presenting: true, invited: true }, true), [no, no, no]);
  const signedOut = judgeApplication(facts, undefined, { now, presenter: { available: true } });
  assert.equal(signedOut.waiting, unknown);
  assert.equal(signedOut.presenter, unknown);
  assert.equal(onlyFull(signedOut), true, "offer sign-in without promising a place");
  assert.equal(onlyFull(judgeApplication({ ...facts, deadline: undefined }, false, { now })), false);
});

test("keeping the seat count private does not change any application decision", () => {
  const { capacity, registered, ...session } = facts;
  for (const full of [true, false]) for (const no_waiting of [true, undefined] as const) {
    for (const applied of [undefined, false, true]) {
      const options = { now, presenter };
      const count = judgeApplication({ ...session, no_waiting, capacity, registered: full ? registered : 0 }, applied, options);
      const hidden = judgeApplication({ ...session, no_waiting, full }, applied, options);
      assert.equal(hidden.status, count.status);
      assert.equal(hidden.waiting, count.waiting);
      assert.equal(hidden.presenter, count.presenter);
      assert.equal(onlyFull(hidden), onlyFull(count));
    }
  }
});
