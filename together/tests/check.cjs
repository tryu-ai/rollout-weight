// SPDX-License-Identifier: Apache-2.0
"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { gzipSync } = require("node:zlib");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { spawnSync } = require("node:child_process");
const { Batch, inspectSize, MAX_TOTAL, identify } = require("../src/group.js");
const { Reader } = require("../../src/scan.js");
const { compare, format } = require("../compare.cjs");
const secret = "PRIVATE_TEST_LABEL";
const sample = (pictures = [], clips = []) =>
  Buffer.from(
    JSON.stringify({
      type: "event_msg",
      payload: {
        msg: secret,
        images: pictures.map((p) => "data:image/png;base64," + p),
        clips: clips.map((p) => ({ audio_url: "data:audio/wav;base64," + p })),
      },
    }),
  );
const group = async (rows, stride = 1048576) => {
  const b = new Batch(rows.map((v) => v.length));
  for (const v of rows) {
    const r = b.next();
    for (let i = 0; i < v.length; i += stride) await r.write(v.subarray(i, i + stride));
    await r.finish();
  }
  return b.finish();
};
function allCounts(t, v) {
  for (const [key, value] of Object.entries(v)) assert.equal(t[key], value, key);
}
test("Three disjoint parts and a non-additive sharing statistic, with unequal payload lengths", async () => {
  const p = [
    sample(["AQ==", "AQ==", "BBBBBBBB"], ["AQ=="]),
    sample(["BBBBBBBB", "AQ=="], ["AQ==", "AQ=="]),
    sample(["BBBBBBBB", "CCCCCCCCCCCC"]),
  ];
  const a = await group(p, 1);
  allCounts(a.images, {
    count: 7,
    bytes: 48,
    distinct: 3,
    within: 1,
    across: 3,
    distinctBytes: 24,
    withinBytes: 4,
    acrossBytes: 20,
    sharedCount: 6,
    sharedBytes: 36,
    inEveryFile: 1,
    most: 3,
    maxFiles: 3,
  });
  allCounts(a.audio, {
    count: 3,
    bytes: 12,
    distinct: 1,
    within: 1,
    across: 1,
    shared: 1,
    sharedCount: 3,
    sharedBytes: 12,
    inEveryFile: 0,
    most: 3,
    maxFiles: 2,
  });
  allCounts(a.media, {
    count: 10,
    bytes: 60,
    distinct: 4,
    within: 2,
    across: 4,
    distinctBytes: 28,
    withinBytes: 8,
    acrossBytes: 24,
    inEveryFile: 1,
    shared: 3,
    sharedBytes: 48,
  });
  assert.deepEqual(a, await group(p.reverse(), 7));
  for (const s of [JSON.stringify(a), format(a, true), format(a, false)]) {
    assert(!s.includes(secret) && !s.includes("BBBBBBBB") && !/[a-f0-9]{64}/.test(s));
  }
});
test("Order-free comparison with an independent plain-string reference", async () => {
  let seed = 8123;
  const roll = (n) => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) % n;
  for (let trial = 0; trial < 64; trial++) {
    const files = Array.from({ length: 2 + roll(7) }, () =>
      [0, 1].map(() =>
        Array.from({ length: roll(20) }, () => {
          const k = roll(14);
          return Buffer.from(String(k).repeat(k + 1)).toString("base64");
        }),
      ),
    );
    const rows = files.map(([a, b]) => sample(a, b));
    const actual = await group(rows, 1 + roll(93));
    for (const [i, k] of ["images", "audio"].entries()) {
      const byFile = files.map((f) => f[i]),
        all = byFile.flat(),
        keys = [...new Set(all)],
        first = byFile.flatMap((v) => [...new Set(v)]);
      const shared = keys.filter((s) => byFile.filter((file) => file.includes(s)).length > 1);
      const sharedAll = all.filter((s) => shared.includes(s));
      const sum = (b) => b.reduce((t, s) => t + s.length, 0);
      allCounts(actual[k], {
        count: all.length,
        distinct: keys.length,
        within: all.length - first.length,
        across: first.length - keys.length,
        bytes: sum(all),
        distinctBytes: sum(keys),
        withinBytes: sum(all) - sum(first),
        acrossBytes: sum(first) - sum(keys),
        inEveryFile: keys.filter((s) => byFile.every((v) => v.includes(s))).length,
        shared: shared.length,
        sharedCount: sharedAll.length,
        sharedBytes: sum(sharedAll),
        most: Math.max(0, ...keys.map((s) => all.filter((v) => v === s).length)),
        maxFiles: Math.max(0, ...keys.map((s) => byFile.filter((f) => f.includes(s)).length)),
      });
    }
  }
});
test("Chunking, final partial rows, JSON escapes, full and partial hash blocks", async () => {
  const key = "AQ//".repeat(32769);
  const base = sample([key]);
  const escaped = Buffer.from(
    base.toString().replace("AQ//", "\\u0041Q\\/\\/").replace("image/png", "image/jpeg") + "\r\n",
  );
  const v = await group([base, escaped], 8191);
  allCounts(v.images, { count: 2, distinct: 1, within: 0, across: 1, acrossBytes: key.length });
  assert.equal(v.lines, 2);
});
test("One image is repeated many times in two files", async () => {
  const r = await group([sample(Array(100).fill("AQ==")), sample(Array(100).fill("AQ=="))]);
  allCounts(r.media, {
    within: 198,
    across: 1,
    sharedCount: 200,
    sharedBytes: 800,
    most: 200,
    distinct: 1,
  });
});
test("Unknown categories, excluded candidates and invalid lines remain visible", async () => {
  const m = sample(["AAAA"]);
  const v = Buffer.from(
    m.toString() + "\n\n" + m.toString().slice(0, -1) + '\n{"type":"new_format","payload":{}}\n',
  );
  const q = Buffer.from(
    '{"type":"event_msg","payload":{"image_url":"external/path","images":["data:image/png;base64,!"]}}',
  );
  const o = await group([v, q], 5);
  allCounts(o, {
    lines: 5,
    invalid: 1,
    other: 1,
    blank: 1,
    known: 2,
    excluded: 1,
    unclassified: 1,
    noMatches: 1,
  });
  assert.equal(o.media.count, 1);
  await assert.rejects(group([v, Buffer.from("{}")]), /unknown/);
  const a = await group([sample(), sample()]);
  assert.equal(a.noMatches, 2);
  assert.equal(a.media.sharedBytes, 0);
});
test("No partial report and no silently omitted files", async () => {
  const f = sample(),
    b = new Batch([f.length, f.length]);
  assert.throws(() => b.finish(), /sequence/);
  const w = b.next();
  assert.throws(() => b.next(), /sequence/);
  await w.write(f);
  await w.finish();
  await assert.rejects(w.write(f), /sequence/);
  await assert.rejects(w.finish(), /sequence/);
  assert.throws(() => b.finish(), /sequence/);
  const x = b.next();
  await x.write(f);
  await x.finish();
  const result = b.finish();
  assert.equal(result.files, 2);
  assert.throws(() => b.finish(), /sequence/);
  assert.throws(() => b.next(), /sequence/);
});
test("File and total size boundaries", () => {
  for (const vv of [
    [100],
    [0, 1],
    [100, 64 * 1024 ** 3 + 1],
    [1, NaN],
    Array(513).fill(1),
    Array(9).fill(64 * 1024 ** 3),
  ])
    assert.throws(() => inspectSize(vv));
  assert.equal(inspectSize(Array(8).fill(64 * 1024 ** 3)), MAX_TOTAL);
  assert.equal(inspectSize(Array(512).fill(1)), 512);
  assert.throws(() => identify([1, 2, 3, 4], "gzip"), /compressed/);
  assert.equal(identify([31, 139]), "gzip");
  assert.equal(identify([40, 181, 47, 253]), "zstd");
});
test("Explicit CLI files, gzip, changed inputs and no identifiers in diagnostics", async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "overlap-test-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const put = (n, b) => {
    const p = path.join(temp, secret + n);
    fs.writeFileSync(p, b);
    return p;
  };
  const a = put(".jsonl", sample(["AAAA"])),
    b = put(".gz", gzipSync(sample(["AAAA", "BBBB"]))),
    c = put(".bad.gz", gzipSync(sample(["CCCC"])).subarray(0, -7));
  const link = path.join(temp, "link");
  fs.linkSync(a, link);
  await assert.rejects(compare([a, link]), /same/);
  const w = await compare([a, b]);
  allCounts(w.media, { count: 3, distinct: 2, across: 1 });
  const cli = (...files) =>
    spawnSync(process.execPath, [path.join(__dirname, "../compare.cjs"), "--json", "--", ...files], {
      encoding: "utf8",
    });
  const out = cli(a, b);
  assert.equal(out.status, 0);
  assert.deepEqual(JSON.parse(out.stdout), w);
  for (const inputs of [
    [a, a],
    [a, temp],
    [a, c],
    [a, link],
    [a, b + "no"],
    [a],
    [a, put(".zst", Buffer.from([40, 181, 47, 253, 5]))],
  ]) {
    const z = cli(...inputs);
    assert.equal(z.status, 2);
    assert(!z.stdout && !z.stderr.includes(secret) && !z.stderr.includes(temp));
  }
  const invalid = put("-invalid.jsonl", Buffer.from(sample().toString() + "\n{"));
  const partial = cli(invalid, a);
  assert.equal(partial.status, 4);
  assert.equal(JSON.parse(partial.stdout).invalid, 1);
  await assert.rejects(
    compare([a, b], (i) => {
      if (i === 1) fs.appendFileSync(a, " ");
    }),
    /changed/,
  );
});
test("Batch accepts a dense repeated fixture while single-file defaults remain unchanged", async () => {
  const data = sample(Array(500).fill("AAAA"));
  const last = sample(Array(17).fill("AAAA"));
  const r = new Reader(),
    b = new Batch([(data.length + 1) * 966 + last.length, data.length]);
  const w = b.next(),
    line = Buffer.concat([data, Buffer.from("\n")]);
  for (let i = 0; i < 600; i++) {
    await r.write(line);
    await w.write(line);
  }
  await assert.rejects(r.write(line), /limit/);
  for (let i = 600; i < 966; i++) await w.write(line);
  await w.write(last);
  await w.finish();
  const y = b.next();
  await y.write(data);
  await y.finish();
  const o = b.finish();
  allCounts(o.images, { count: 483517, distinct: 1, within: 483515, across: 1, most: 483517 });
});

test("A shared file ID cannot identify equal inline images", async () => {
  const encode = (v) =>
    Buffer.from(JSON.stringify({ type: "response_item", payload: { type: "message", content: v } }));
  const pic = (s) => ({ type: "input_image", image_url: "data:image/png;base64," + s });
  const a = { type: "input_image", file_id: secret };
  const b = { file_id: secret, type: "input_image" };
  for (const run of [
    [encode([a, pic("QQ==")]), encode([b, pic("Qg==")])],
    [encode([a]), encode([b])],
  ]) {
    const report = await group(run, 2);
    assert.equal(report.imageReferences, 2);
    assert.equal(report.media.within + report.media.across + report.media.sharedCount, 0);
    assert.equal(report.unclassified + report.excluded, 0);
    assert(!JSON.stringify(report).includes(secret));
    assert.match(format(report, false), /Image file references: 2/);
    assert.match(format(report, true), /2 处图片文件引用/);
  }
});
