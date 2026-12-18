const { test } = require("node:test");
const assert = require("node:assert/strict");
const feedback = import("../thumbnail-review/feedback.js");

test("group scores use votes only, break ties by volume, and keep notes with no vote", async () => {
  const { rank } = await feedback;
  const items = [1, 2, 3, 4, 5, 6].map(number => ({ number }));
  const results = [
    [1, "maybe"], [2, "yes"], [2, "no"], [3, "yes"], [3, "maybe"],
    [3, ""], [4, ""], [5, "no"]
  ].map(([optionNumber, rating]) => ({ optionNumber, rating, comment: "Feedback" }));
  const rows = rank(items, results);
  assert.deepEqual(rows.map(r => r.item.number), [3, 2, 1, 5, 4]);
  assert.deepEqual(rows.map(r => r.score), [0.75, 0.5, 0.5, 0, -1]);
  assert.equal(rows[0].responses.length, 3);
  assert.equal(rows[0].votes, 2);
});

test("a reviewer can never fetch organizer credentials through a guest session", async () => {
  const { sharingSession } = await feedback;
  const room = "a".repeat(48);
  const session = sharingSession({ batches: [] }, new URL("https://example.org/#room=" + room + "&slot=3"));
  assert.equal(session.guest, true);
  assert.equal(session.slot, 3);
  await assert.rejects(session.ready(), /unavailable/);
  for (const hash of ["room=", "owner=broken", "room=" + room + "&slot=-1"]) {
    const bad = sharingSession({ batches: [] }, new URL("https://example.org/#" + hash));
    assert.ok(bad.invalid);
    await assert.rejects(bad.ready());
  }
});

test("an in-flight save cannot erase a newer edit or resurrect an undone vote", async t => {
  const { syncVotes } = await feedback;
  const stored = new Map();
  const browser = {
    get length() { return stored.size; },
    key: i => [...stored.keys()][i],
    getItem: k => stored.get(k) ?? null,
    setItem: (k, v) => stored.set(k, v),
    removeItem: k => stored.delete(k)
  };
  const values = { localStorage: browser, window: new EventTarget(), document: new EventTarget() };
  for (const [key, value] of Object.entries(values)) {
    globalThis[key] = value;
  }
  const sent = [];
  const wait = [];
  t.mock.method(globalThis, "fetch", (_, options) => new Promise(resolve => {
    sent.push(JSON.parse(options.body).entries[0]);
    wait.push(() => resolve(Response.json({ saved: true })));
  }));
  const tick = () => new Promise(resolve => setTimeout(resolve, 12));
  const sync = syncVotes("room", "viewer", () => {});
  t.after(() => {
    sync.stop();
    for (const key of Object.keys(values)) delete globalThis[key];
  });
  sync.edit(2, 7, { rating: "yes", comment: "" });
  await tick();
  sync.edit(2, 7, { rating: "", comment: "Fix the shadows" });
  wait.shift()();
  await tick();
  assert.equal(sync.pending, 1);
  assert.equal(stored.size, 1);
  assert.ok(sent[1].revision > sent[0].revision);
  assert.equal(sent[1].rating, "");
  assert.equal(sent[1].comment, "Fix the shadows");
  wait.shift()();
  await tick();
  assert.equal(sync.pending, 0);
  assert.equal(stored.size, 0);
});
