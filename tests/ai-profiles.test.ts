import assert from "node:assert/strict";
import { test } from "node:test";
import { canResume, checkedServer, checkModel, profileModel, rememberOntology, saveSetup, type Account, type Profiles } from "../shared/web/ai-profiles.ts";

const models = await import("../vendor/agentic/runtime/model.js" as string);
const { providerForApiKey: identify } = await import("../vendor/agentic/runtime/ui.js" as string);
const groq = "https://api.groq.com/openai/v1", other = "https://models.example/v1";
const setup: Account = { name: "First", id: "a", key: "example", router: other, model: "one" };

test("both built-in and custom settings reject a key for a different provider before any request", (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => assert.fail("unexpected request"));
  for (const local of [true, false]) {
    assert.throws(() => checkedServer(other, "gsk_example", identify, true, local), /provider/);
    assert.equal(checkedServer(groq + "/", "gsk_example", identify, false, local).url, groq);
  }
  assert.throws(() => checkedServer(other, "", identify, true, false), /key/);
  assert.equal(checkedServer(other, "", identify, true, true).authenticated, false);
  assert.equal(fetch.mock.callCount(), 0);
});

test("Other provider restores a saved model with its own mode and key, never a different profile's", async (t) => {
  const prefs = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: prefs.get.bind(prefs), setItem: prefs.set.bind(prefs), removeItem: prefs.delete.bind(prefs),
  } });
  t.after(() => { Reflect.deleteProperty(globalThis, "localStorage"); });
  const direct = { ...setup, id: "b", key: "another" };
  let active = setup;
  const profiles: Profiles = {
    loadByokStore: () => ({ profiles: [direct, setup], selectedId: direct.id }),
    loadTabByokSetup: () => active,
    upsertByokProfile: () => assert.fail(), saveTabByokSetup: () => assert.fail(), deleteByokProfile: () => assert.fail(),
  };
  rememberOntology(setup.id, true);
  const model = profileModel(profiles, identify, false)!;
  assert.equal(model.ontology, true);
  assert.doesNotMatch(JSON.stringify([...prefs]), /example/);
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    assert.equal(url.href, other + "/models");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer example");
    return Response.json({ data: [{ id: "one" }] });
  });
  assert.deepEqual(await model.server.models(), ["one"]);
  active = direct;
  assert.equal(profileModel(profiles, identify, false), undefined);
  active = setup;
  rememberOntology(setup.id, false);
  assert.equal(profileModel(profiles, identify, false), undefined);
  const keyless = { ...setup, router: "http://localhost:8082/v1", key: "" };
  profiles.loadTabByokSetup = () => keyless;
  profiles.loadByokStore = () => ({ profiles: [keyless], selectedId: keyless.id });
  assert.equal(profileModel(profiles, identify, false), undefined);
  assert.equal(profileModel(profiles, identify, true)?.server.authenticated, false);
});

test("cloud credentials cannot follow a runtime router change, a legacy default or a port 8003 substitution", () => {
  for (const address of ["https://models.example:8003", "https://models.example:08003/v1/", "http://localhost:8003/v1"]) {
    assert.throws(() => checkedServer(address, setup.key, identify, true, false), /mock/);
    assert.equal(canResume({ ...setup, router: address }, address, identify, true), false);
  }
  assert.equal(canResume(setup, other + "/", identify, false), true);
  assert.equal(canResume(setup, groq, identify, false), false);
  assert.equal(canResume({ ...setup, router: "" }, groq, identify, false), false);
  assert.equal(canResume({ ...setup, router: "", key: "gsk_example" }, groq, identify, false), true);
});

test("only the selected server receives the model check, with the runtime's model name rules", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    assert.equal(url.href, other + "/models");
    assert.equal(init.redirect, "error");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer example");
    return Response.json({ data: [{ id: "models/one" }] });
  });
  const source = checkedServer(other, setup.key, identify, false, false);
  assert.equal(await checkModel(source, '"one"', models), "one");
  await assert.rejects(checkModel(source, "two", models), /model/);
  await assert.rejects(checkModel(source, "mock-1", models), /model/);
  assert.equal(fetch.mock.callCount(), 2);
});

test("a missing catalog allows a manual model, a rejected credential or failed request does not", async (t) => {
  let status = 404;
  t.mock.method(globalThis, "fetch", async () => new Response("", { status }));
  const source = checkedServer(other, setup.key, identify, false, false);
  assert.equal(await checkModel(source, "one", models), "one");
  for (status of [401, 403, 500]) await assert.rejects(checkModel(source, "one", models), /HTTP/);
});

test("changing a custom URL creates a new profile, editing a model updates only its selected profile", () => {
  let active = setup;
  const saved = new Map([[setup.id, setup]]);
  const store: Profiles = {
    loadByokStore: () => ({ profiles: [...saved.values()], selectedId: active.id }),
    loadTabByokSetup: () => active,
    upsertByokProfile: profile => {
      const id = profile.id || "b";
      saved.set(id, { ...profile, id });
      return { profile: saved.get(id)! };
    },
    saveTabByokSetup: next => { active = next as Account; },
    deleteByokProfile: id => saved.delete(id),
  };
  saveSetup(store, setup, { router: "https://second.example/v1", key: "another", model: "two" }, "");
  assert.equal(active.id, "b");
  assert.equal(saved.get("a"), setup);
  saveSetup(store, setup, { ...setup, model: "updated" }, setup.name);
  assert.equal(saved.get("a")?.model, "updated");
  assert.equal(saved.get("b")?.model, "two");
  assert.equal(saved.size, 2);
});
