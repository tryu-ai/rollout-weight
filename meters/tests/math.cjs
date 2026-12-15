// SPDX-License-Identifier: Apache-2.0
// Run from the repository with node meters/tests/math.cjs.
"use strict";
const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs");
const m = require("../src/core.js");
const secret = "private-file-ZK9";
const start = Date.UTC(2026, 10, 14, 10);
function stamp(i) {
  return new Date(start + i * 60000).toISOString();
}
function win(x, minutes = 300, reset = 3600) {
  return {
    used_percent: x,
    window_minutes: minutes,
    resets_at: reset == null ? null : reset + start / 1000,
  };
}
function ev(i, x, opts = {}) {
  const tokens = (z) => ({
    input_tokens: z * 80,
    cached_input_tokens: z * 60,
    output_tokens: z * 20,
    reasoning_output_tokens: z * 10,
    total_tokens: z * 100,
  });
  return {
    type: "event_msg",
    timestamp: stamp(i),
    payload: {
      type: "token_count",
      info: { total_token_usage: tokens(i + 1), last_token_usage: tokens(1) },
      rate_limits: { limit_id: "codex", primary: x == null ? null : win(x), secondary: null, ...opts },
    },
  };
}
function collect(entries, n = 524288, reader = new m.Collector()) {
  const buf = Buffer.from(
    entries.map((r) => (typeof r === "string" ? r : JSON.stringify(r))).join("\r\n"),
  );
  for (let i = 0; i < buf.length; i += n) reader.write(buf.subarray(i, i + n));
  return reader.finish();
}
function inspect(list, code, delta = null, a = 0, b = 0) {
  const r = collect(list).records;
  const c = m.compare(r, 0, a, r.length - 1, b);
  assert.equal(c.code, code);
  assert.equal(c.change, delta);
  return c;
}
for (const [raw, want] of [
  ["2026-12-14T21:47:01Z", 1797284821000],
  ["2026-12-14T21:47:01+08:00", 1797256021000],
  ["2026-12-14T21:47:01.123456789Z", 1797284821123],
  ["2024-02-29T10:02:10Z", Date.UTC(2024, 1, 29, 10, 2, 10)],
]) {
  assert.equal(m.clock(raw), want);
}
for (const v of [
  "2026-02-29T21:41:01Z",
  "2026-01-00T13:00:00Z",
  "2026-07-11T21:47:01",
  "2026-07-11T24:00:00Z",
  "2026-07-11T23:59:61Z",
  "2026-12-14T21:47:01+14:07",
  null,
  1234,
])
  assert.equal(m.clock(v), null);
const first = ev(0, 1),
  second = ev(1, 10),
  last = ev(2, 25);
const pair = inspect([first, second, last], "same", 24);
assert.deepEqual(pair.tokens, [160, 120, 40, 20, 200]);
assert.equal(
  inspect([first, { ...second, payload: { ...second.payload, info: null } }, last], "same", 24).tokens,
  null,
);
assert.equal(
  inspect(
    [first, { ...second, payload: { ...second.payload, info: first.payload.info } }, last],
    "same",
    24,
  ).tokens.at(-1),
  200,
);
inspect([first, ev(1, 102.5)], "same", 101.5);
inspect([ev(0, 0.1), ev(1, 0.3)], "same", 0.2);
inspect([ev(0, 0), ev(1, 0)], "same", 0);
inspect([first, ev(1, null), last], "gap");
inspect([first, '{"oops":', last], "gap");
inspect([first, { type: "session_meta" }, last], "gap");
inspect([first, ev(1, 0), last], "reversal", 24);
inspect([last, second], "time");
inspect([first, ev(60, 40)], "expired");
inspect([first, { ...second, timestamp: first.timestamp }], "time");
inspect([first, { ...second, timestamp: "2026-12-11" }], "time");
inspect([first, ev(1, 32, { primary: win(32, 300, 2700) }), last], "changed");
inspect([first, ev(1, 20, { primary: win(20, null) })], "span");
inspect([first, ev(1, 20, { primary: win(20, 1440) })], "span");
inspect([first, ev(1, 20, { primary: win(20, 300, null) })], "noReset");
inspect([first, ev(1, 20, { primary: { ...win(20), resets_at: start } })], "noReset");
inspect([first, ev(1, 20, { primary: win(-1) })], "noReading");
inspect([first, ev(1, 20, { limit_name: "x" })], "label");
inspect([first, ev(1, 20, { plan_type: "y" })], "plan");
inspect([first, ev(1, 20, { limit_id: "" })], "unknown");
inspect([first, ev(1, 20, { limit_id: "another" })], "meter");
inspect([first, ev(1, 20, { limit_id: "another" }), last], "meter");
inspect([first, ev(1, 20, { secondary: win(47) })], "slot", null, 0, 1);
assert.equal(m.overview(collect([ev(1, null)]).records).focus, null);
assert.throws(
  () => collect([{ type: "session_meta" }]),
  (e) => e.kind === "noEvents",
);
const lines = [
  { type: "session_meta", payload: { id: secret } },
  first,
  { type: "response_item", payload: { type: "message", content: [{ text: secret + "界🐱" }] } },
  ev(1, 20, { plan_type: secret, limit_id: secret, limit_name: secret }),
  last,
  "[{invalid",
];
for (let n of [1, 2, 7, 11, 30, 123, 251, 257, 1024]) {
  const result = collect(lines, n);
  assert.equal(result.stats.bad, 1);
  assert.equal(result.stats.events, 3);
  assert(!JSON.stringify(result).includes(secret));
  assert(!JSON.stringify(m.overview(result.records)).includes(secret));
}
const huge = " ".repeat(m.limits.line + 1);
let r = collect([first, huge, second]);
assert.equal(r.stats.large, 1);
assert.equal(m.compare(r.records, 0, 0, 1, 0).code, "gap");
let collector = new m.Collector();
collector.write(Buffer.from(JSON.stringify(first) + "\n"));
collector.write(Uint8Array.from([199, 0, 10]));
collector.write(Buffer.from(JSON.stringify(last)));
r = collector.finish();
assert.equal(r.stats.bad, 1);
assert.equal(m.compare(r.records, 0, 0, 1, 0).code, "gap");
for (const v of [
  "",
  " ",
  "-1",
  "-0",
  "0xF",
  "1e2",
  "NaN",
  "Inf",
  "0.0000001",
  "99,1",
  "1,000",
  "1`",
  "12345678",
  "100.25",
]) {
  const c = m.byHand({ raw: v, left: true }, { raw: "60", left: false }, "yes", "yes");
  assert.equal(c.code, "noReading");
}
let cells = 0;
for (let i = 0; i <= 100; i++)
  for (let j = 0; j <= 100; j++)
    for (let a of [true, false])
      for (let b of [true, false]) {
        let x = { raw: String(a ? 100 - i : i), left: a },
          y = { raw: String(b ? 100 - j : j), left: b };
        assert.equal(m.byHand(x, y, "yes", "yes").change, j - i);
        for (let [l, h] of [
          ["?", "yes"],
          ["yes", "no"],
          ["yes", "?"],
          ["no", "yes"],
        ])
          assert.equal(m.byHand(x, y, l, h).change, null);
        cells += 5;
      }
let arms = 0,
  slots = 0;
for (const tag of ["0.159.2", "0.177.4"]) {
  const study = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "../study/observed-" + tag + ".json")),
  );
  for (let [key, series] of Object.entries(study.saved)) {
    const convert = (s) => s && win(...s);
    let list = series.map(([n, id, p, s], i) => {
      const v = ev(i, null, { limit_id: id, primary: convert(p), secondary: convert(s) });
      delete v.payload.info;
      return v;
    });
    const records = collect(list, 19).records;
    for (let i = 0; i < 3; i++)
      for (let k = 0; k <= 1; k++) {
        let a = m.at(records, i, k),
          actual = series[i][2 + k];
        assert.equal(a?.used ?? null, actual?.[0] ?? null);
        assert.equal(a?.minutes ?? null, actual?.[1] ?? null);
        assert.equal(a?.reset ?? null, actual?.[2] != null ? start / 1000 + actual[2] : null);
        slots++;
      }
    const c = m.compare(records, 0, 0, 2, 0);
    if (["a+s", "b+s", "s+a", "s+b"].includes(key)) assert.equal(c.change, 6);
    if (key === "a") assert.equal(c.change, 0);
    if (key === "b") assert.equal(c.change, 41);
    if (key === "switch") assert.equal(c.code, "meter");
    if (key === "gap") assert.equal(c.code, "gap");
    if (key === "reset") assert.equal(c.code, "changed");
    arms++;
  }
}
assert.equal(arms, 36);
assert.equal(slots, 216);
console.log({ manualChecks: cells, arms, slots, guards: "OK" });
