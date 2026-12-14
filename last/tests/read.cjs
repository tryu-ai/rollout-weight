// SPDX-License-Identifier: Apache-2.0
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { zstdCompressSync, gzipSync } = require("node:zlib");
const api = require("../src/read.js");
const { Collector, limits: L } = api;
const { inspect } = require("../src/source.js");
const { readZstdChunks } = require("../../src/zstd.js");
const moduleBytes = Buffer.from(
  readFileSync(path.join(__dirname, "../../codec/decode.b64"), "utf8"),
  "base64",
);
const decode = (chunks, scan, progress) =>
  readZstdChunks(chunks, scan, progress, moduleBytes);
const { last, header, fill } = require("./scale.cjs");
const json = (a) => JSON.stringify(a) + "\n";
const event = (p) => json({ type: "event_msg", payload: p });
const user = (message) => event({ type: "user_message", message });
const agent = (message, phase) =>
  event({ type: "agent_message", message, phase });
const current = (type, content, p = {}) =>
  event({ type: "item_completed", item: { type, content, ...p } });
const reply = (s) => current("AgentMessage", [{ type: "Text", text: s }]);
const example = header + last;
const words = (r) => r.items.map((x) => x.text);
const capture = (text, step = 4096, query = "") => {
  const s = new Collector(query),
    b = Buffer.from(text);
  for (let pos = 0; pos < b.length; pos += step)
    s.write(b.subarray(pos, pos + step));
  return s.finish();
};
async function run(bytes, opts = {}) {
  const progress = [];
  const r = await inspect(
    { size: bytes.length, ...opts },
    async (a, b) => bytes.subarray(a, b),
    (x) => progress.push(x),
    decode,
    api,
  );
  assert.equal(progress.at(-1).done, progress.at(-1).total);
  return r;
}
const expected = [
  "Look for an old copper umbrella.",
  "How many tiles are still needed?",
  "17 blue tiles.",
  "And the window?",
];
test("two storage formats, interrupted end and relative positions", () => {
  for (const step of [1, 2, 3, 7, 60, 16384]) {
    const r = capture(example, step);
    assert.deepEqual(words(r), expected);
    assert.equal(r.stats.bad, 1);
    assert.equal(r.stats.unterminated, true);
    assert.equal(r.stats.lastTurn, "started");
    assert.deepEqual(
      r.items.map((m) => m.style),
      ["legacy", "item", "item", "legacy"],
    );
    for (const it of r.items)
      assert.equal(
        JSON.parse(example.slice(it.offset).split("\n")[0]).type,
        "event_msg",
      );
  }
});
test("BOM, CRLF, emoji, multiple text parts and an intact line without LF", () => {
  const text =
    "\ufeff" +
    user("纸💡").trim() +
    "\r\n" +
    current("UserMessage", [
      { type: "text", text: "a" },
      { type: "local_image", path: "ignored" },
      { type: "text", text: "b" },
    ]).trim();
  const v = capture(text, 1);
  assert.deepEqual(words(v), ["纸💡", "a\nb"]);
  assert.equal(v.items[1].offset, Buffer.from(text).indexOf(10) + 1);
  assert.equal(v.items[1].omitted, true);
  assert.equal(v.stats.bad, 0);
  assert.equal(v.stats.unterminated, true);
});
test("only direct message events, no fallback or duplicate task summary", () => {
  let s = "";
  for (const role of ["system", "developer", "user", "assistant", "tool"]) {
    s += json({
      type: "response_item",
      payload: {
        type: "message",
        role,
        content: [{ type: "output_text", text: "hidden" }],
      },
    });
  }
  for (const type of [
    "compacted",
    "session_meta",
    "turn_context",
    "task_complete",
    "agent_reasoning",
    "agent_message_delta",
  ]) {
    s += event({
      type,
      last_agent_message: "hidden",
      message: "hidden",
      replacement_history: [{ type: "agent_message", message: "hidden" }],
    });
  }
  s +=
    current("Reasoning", [{ type: "Text", text: "hidden" }]) +
    current("CommandExecution", [{ type: "Text", text: "hidden" }]);
  s += current("AgentMessage", [{ type: "Text", text: "hidden" }], {
    moderation: { moderated: true },
  });
  s += current("UserMessage", [{ type: "image", url: "hidden" }]);
  s += agent("hidden", "unknown") + reply("ok") + reply("ok");
  const r = capture(s);
  assert.deepEqual(words(r), ["ok", "ok"]);
  assert.ok(!JSON.stringify(r).includes("hidden"));
  assert.equal(r.stats.skipped, 3);
});
test("separate role and phase, controls made visible", () => {
  const r = capture(
    agent("a", "commentary") +
      agent("b", "partial_answer") +
      agent("c", "final_answer") +
      agent("d") +
      user("e\u0000\u001b\u202E!\r\nmore"),
  );
  assert.deepEqual(
    r.items.map((x) => x.author),
    ["progress", "partial", "final", "agent", "user"],
  );
  assert.equal(r.items.at(-1).text, "e[U+0000][U+001B][U+202E]!\nmore");
});
test("duplicate keys and unsupported values never become text", () => {
  const a = user("unseen").replace(
    '"message"',
    '"mess\\u0061ge":"xxx","message"',
  );
  const b = reply("unseen").replace('"text":', '"text":"xxx","text":');
  const v = capture(
    a +
      b +
      user(14) +
      agent(null) +
      user("x".repeat(L.message + 1)) +
      agent("seen"),
  );
  assert.deepEqual(words(v), ["seen"]);
  assert.equal(v.stats.skipped, 5);
});
test("history fences conservatively discard earlier output", () => {
  for (const barrier of [
    event({ type: "thread_rolled_back", num_turns: 2 }),
    json({ type: "session_meta", payload: {} }),
    event({ type: "turn_moderation_metadata" }),
  ]) {
    const r = capture(
      user("earlier") +
        agent("older") +
        barrier +
        agent("newer") +
        event({ type: "turn_aborted" }),
    );
    assert.equal(r.stats.removed, 2);
    assert.equal(r.stats.lastTurn, "stopped");
    assert.deepEqual(words(r), ["newer"]);
  }
});
test("UTF-8 error, corrupt row and giant rows do not leak partial text", () => {
  const b = Buffer.concat([
    Buffer.from(user("abc")),
    Buffer.from([255, 10]),
    fill(6 * L.line),
    Buffer.from("{bad}\n" + user("xyz")),
  ]);
  const v = capture(b);
  assert.deepEqual(words(v), ["abc", "xyz"]);
  assert.equal(v.stats.large, 1);
  assert.equal(v.stats.bad, 2);
});
test("old exact substring retained with literal scan, no regex interpretation", () => {
  const s = user("One.* [x]") + agent("A").repeat(500);
  const a = capture(s);
  assert.equal(a.items.length, L.keep);
  assert.equal(a.stats.dropped, 501 - L.keep);
  const b = capture(s, 27, "ONE.* [");
  assert.deepEqual(words(b), ["One.* [x]"]);
  const c = capture(user("x".repeat(60000)).repeat(25));
  assert.ok(c.items.length * 60000 <= L.text);
  assert.throws(() => new Collector("x".repeat(L.query + 1)));
});
test("plain tail needs at most 8 MiB + 5 bytes of a virtual 37.8 GB file", async () => {
  const tail = Buffer.concat([
    fill(L.tail - Buffer.byteLength(last) + 133),
    Buffer.from(last),
  ]);
  const size = 37776204485;
  let range = 0;
  const skip = async (a, b) => {
    range += b - a;
    if (a === 0) return Buffer.from(header).subarray(0, b);
    assert.ok(a >= size - tail.length);
    return tail.subarray(a - size + tail.length, b - size + tail.length);
  };
  const r = await inspect({ size }, skip, () => {}, decode, api);
  assert.deepEqual(words(r), expected.slice(1));
  assert.equal(r.stats.edge, true);
  assert.equal(r.stats.bad, 1);
  assert.equal(r.stats.bytes, L.tail);
  assert.equal(range, L.tail + 5);
  assert.equal(r.base, size - L.tail);
  assert.equal(
    r.items[0].offset,
    size -
      Buffer.byteLength(last) +
      Buffer.byteLength(event({ type: "task_started" })),
  );
});
test("start exactly at newline, inside record or inside UTF-8", async () => {
  const first = Buffer.from(user("first")),
    end = Buffer.from(user("last"));
  const chunks = [first, fill(L.tail - first.length - end.length), end];
  const r = await run(Buffer.concat([Buffer.from(header), ...chunks]));
  assert.deepEqual(words(r), ["first", "last"]);
  assert.equal(r.stats.edge, false);
  const x = await run(Buffer.concat([Buffer.from(header + "🚲"), ...chunks]));
  assert.deepEqual(words(x), ["last"]);
  assert.equal(x.stats.edge, true);
  const y = await run(
    Buffer.concat([
      Buffer.from(header + "🚲"),
      first,
      fill(L.tail - first.length - end.length - 2),
      end,
    ]),
  );
  assert.deepEqual(words(y), ["last"]);
  assert.equal(y.stats.bad, 0);
});
test("Zstd / gzip / raw parity for a full scan including a huge line", async () => {
  const buf = Buffer.concat([
    Buffer.from(header),
    fill(11 * L.line),
    Buffer.from(last),
  ]);
  const z = await run(zstdCompressSync(buf)),
    gz = await run(gzipSync(buf)),
    p = await run(buf, { all: true });
  assert.deepEqual(words(p), expected);
  assert.deepEqual(z.items, p.items);
  assert.deepEqual(gz.items, p.items);
  assert.deepEqual(z.stats, p.stats);
  assert.deepEqual(gz.stats, p.stats);
  const multi = await run(
    Buffer.concat([
      zstdCompressSync(buf.subarray(0, 234)),
      zstdCompressSync(buf.subarray(234)),
    ]),
  );
  assert.deepEqual(multi.items, p.items);
});
test("compressed error fails the whole read, no plausible partial success", async () => {
  for (const input of [
    zstdCompressSync(Buffer.from(example)),
    gzipSync(Buffer.from(example)),
  ]) {
    await assert.rejects(run(input.subarray(0, input.length - 1)));
  }
  await assert.rejects(run(Buffer.from(example), { compression: true }), {
    kind: "header",
  });
  await assert.rejects(run(Buffer.alloc(0)), { kind: "empty" });
  await assert.rejects(
    inspect(
      { size: 42 },
      async () => Buffer.alloc(1),
      () => {},
      decode,
      api,
    ),
    { kind: "read" },
  );
  const c = new Collector();
  c.count.bytes = L.decoded;
  assert.throws(() => c.write(new Uint8Array([1])), { kind: "limit" });
});
