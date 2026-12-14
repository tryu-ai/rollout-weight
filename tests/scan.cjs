// SPDX-License-Identifier: Apache-2.0
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { join } = require("node:path");
const z = require("node:zlib");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { Reader, BLOCK, SLICE } = require("../src/scan.js");
const { formatReport } = require("../src/report.js");
const { readZstd } = require("../src/zstd.js");
const code = Buffer.from(fs.readFileSync(join(__dirname, "../codec/decode.b64"), "utf8"), "base64");
const asImage = (s) => "data:image/png;base64," + s;
const picture = (text = "YWJj") => ({ type: "input_image", image_url: asImage(text) });
const item = (payload) => ({ type: "response_item", payload });
const history = (images) => ({
  type: "compacted",
  payload: { replacement_history: [{ content: images }] },
});
const toLine = (row) => JSON.stringify(row) + "\n";
const meta = { type: "session_meta", payload: {} };
async function scan(bytes, step = 0) {
  const r = new Reader(),
    data = Buffer.from(bytes);
  if (step > 0) for (let i = 0; i < data.length; i += step) await r.write(data.subarray(i, i + step));
  else await r.write(data);
  const out = await r.finish();
  assert.equal(out.bytes, data.length);
  const add = (a, f) => a.reduce((v, i) => v + i[f], 0);
  assert.equal(add(Object.values(out.groups), "bytes"), out.bytes);
  assert.equal(add(Object.values(out.groups), "count"), out.lines);
  assert.equal(add(out.bins, "bytes"), out.bytes);
  assert.equal(add(out.bins, "lines"), out.lines);
  assert.equal(add(out.bins, "repeat"), out.media.repeatBytes);
  assert.equal(add(out.bins, "first") + out.media.repeatBytes, out.media.bytes);
  for (const x of out.bins) assert(x.first + x.repeat <= x.bytes);
  assert(out.bins.length <= 64);
  assert.equal(out.images.repeats + out.images.unique, out.images.count);
  return out;
}
test("No echoed data, paths, type tags, hostnames, IDs or fingerprints", async () => {
  const sentinel = "SYNTHETIC_CANARY_69bd";
  const raw = Buffer.from(sentinel).toString("base64");
  const value =
    toLine(item({ [sentinel]: sentinel, content: [picture(raw)], type: sentinel })) +
    toLine(history([picture(raw)])) +
    sentinel;
  const out = await scan(value);
  const digest = createHash("sha256").update(raw).digest("hex");
  for (const result of [JSON.stringify(out), formatReport(out, "en"), formatReport(out, "zh")])
    for (const term of [sentinel, raw, digest, digest.slice(0, 20)]) assert(!result.includes(term));
  assert.equal(out.images.repeats, 1);
  assert.equal(out.groups.invalid.count, 1);
});
test("Line regrouping and checkpoints containing repeated fields", async () => {
  const a = picture(),
    b = picture("YWRk"),
    c = picture("YWFh");
  const source = [
    meta,
    item({ content: [a, b] }),
    history([a, a, b, c]),
    history([a, b]),
    history([a, c]),
  ]
    .map(toLine)
    .join("");
  const x = await scan(source, 1);
  assert.equal(x.images.most, 5);
  assert.equal(x.images.tiedForMost, 1);
  assert.equal(x.images.repeatBytes, 28);
  assert.equal(x.images.everyHistory, 1);
  assert.equal(x.images.repeatRows, 3);
  assert.equal(x.images.historyRows, 3);
  assert.equal(x.images.repeatHistory, 7);
  assert.equal(x.images.unique, 3);
  const y = await scan(source + toLine(history([])));
  assert.equal(y.images.everyHistory, 0);
  const rows = await scan(source.repeat(1800));
  assert.equal(rows.lines, 9000);
  assert.equal(rows.images.unique, 3);
  assert.equal(rows.bins.length, Math.ceil(9000 / rows.linesPerBin));
  for (const [i, bin] of rows.bins.entries()) {
    const first = i * rows.linesPerBin;
    assert.equal(
      bin.checkpoint,
      Array.from({ length: bin.lines }, (_, j) => ((first + j) % 5 >= 2 ? 1 : 0)).reduce(
        (a, b) => a + b,
        0,
      ),
    );
  }
});
test("Split at every byte, CRLF, missing newline, UTF-8, BOM and escaped keys", async () => {
  const a = toLine(
    item({
      图: "🍵",
      ["x".repeat(180)]: 0,
      images: [asImage("YWJj"), asImage("YWE=")],
      f: [false, true, null, -0.2e3],
    }),
  );
  const hist = toLine(history([picture("YWJj")]))
    .replace('"image_url"', '"image\\u005furl"')
    .replace("image/", "image\\/")
    .replace("YWJj", "\\u0059WJj");
  const b = Buffer.from("\ufeff" + (a + " \t\n" + hist).trimEnd().replaceAll("\n", "\r\n"));
  const truth = await scan(b);
  assert.equal(truth.lines, 3);
  assert.equal(truth.groups.empty.count, 1);
  assert.equal(truth.images.count, 3);
  assert.equal(truth.images.repeatBytes, 4);
  assert.equal(truth.images.repeatHistory, 1);
  assert.equal(truth.known, 2);
  for (let i = 1; i <= b.length; i++) {
    const r = new Reader();
    await r.write(b.subarray(0, i));
    await r.write(b.subarray(i));
    assert.deepEqual(await r.finish(), truth);
  }
  assert.deepEqual(await scan(b, 1), truth);
});
test("Count inline fields only inside known payloads, independent of key order", async () => {
  const t = asImage("aaaa");
  const sample = {
    payload: {
      image_url: t,
      output: [{ image_url: t }],
      images: [t],
      text: t,
      body: JSON.stringify({ image_url: t }),
      raw: [t],
    },
    type: "response_item",
    image_url: t,
  };
  const unknown = { type: "unrelated", payload: sample.payload };
  const incomplete = { type: "compacted", image_url: t };
  const raw = [
    sample,
    { ...sample, payload: { type: "function_call_output", output: t } },
    unknown,
    incomplete,
    { type: "event_msg", payload: { images: [{ image_url: t }] } },
  ]
    .map(toLine)
    .join("");
  const res = await scan(raw, 9);
  assert.equal(res.known, 3);
  assert.equal(res.groups.tools.count, 1);
  assert.equal(res.images.count, 4);
  assert.equal(res.images.repeats, 3);
  assert.equal(res.images.most, 4);
  assert.equal(res.groups.other.count, 2);
});
test("Broken lines roll back. Invalid UTF-8, keys, syntax and truncated data", async () => {
  const ok = toLine(item({ content: [picture()] }));
  const bad = [
    ok.trim() + "??",
    ok.trim().slice(0, -1),
    ok.trim().replace("{", '{ "type":"event_msg",'),
    "[1,]",
    "{]",
    '{"i":0,}',
    "1.",
    "0e",
    "]",
    "[[2,3]",
    "-",
    "true false",
    "01",
    "1+1",
    "-.1",
    '{"a":1,"b":tr}',
    '"\\x!"',
    '"\\u12f"',
    "[".repeat(257) + "]".repeat(257),
  ];
  const invalid = Buffer.concat([
    Buffer.from(bad.join("\n") + "\n"),
    Buffer.from([34, 240, 128, 128, 128, 34, 10]),
    Buffer.from(ok),
  ]);
  const read = await scan(invalid, 2);
  assert.equal(read.groups.invalid.count, bad.length + 1);
  assert.equal(read.images.count, 1);
  assert.equal(read.images.repeats, 0);
  assert.equal(read.known, 1);
});
test("Supported base64 shape, optional padding, escapes and multiple MIME types", async () => {
  const values = [
    "YQ==",
    "YQ",
    "YQ==",
    "YWE=",
    "YWE",
    "YQ=",
    "A",
    "===",
    "",
    "A=",
    "!@",
    "ABCD==",
    "A+B/",
    "A\nB",
    "AB==ABCD",
  ].map(asImage);
  values.push("media:external.png", "DATA:IMAGE/JPEG;BASE64,YQ==");
  const out = await scan(toLine(item({ images: values })), 7);
  assert.equal(out.images.count, 7);
  assert.equal(out.images.repeats, 2);
  assert.equal(out.images.most, 3);
  assert.equal(out.images.excluded, 9);
});
test("Multi-block payloads differ only at their last byte", async () => {
  const x = "A".repeat(BLOCK * 11 - 1);
  const row = toLine(item({ content: [picture(x + "A"), picture(x + "B"), picture(x + "A")] }));
  const d = await scan(row);
  assert.equal(d.images.unique, 2);
  assert.equal(d.images.repeatBytes, BLOCK * 11);
  for (const size of [2013, 65536, BLOCK - 1, BLOCK, BLOCK + 1, SLICE - 1])
    assert.deepEqual(await scan(row, size), d);
});

test("Seeded, independent totals for valid rows and randomized chunk boundaries", async () => {
  let seed = 930819;
  const choose = (n) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  const alphabet = Array.from({ length: 134 }, (_, i) => Buffer.from("🟧" + i).toString("base64"));
  let count = 0,
    repeats = 0,
    repeatBytes = 0,
    imgBytes = 0,
    historyN = 0,
    rh = 0;
  const seen = new Map(),
    a = [];
  for (let n = 0; n < 3412; n++) {
    const checkpoint = choose(7) < 2;
    const data = [];
    for (let i = choose(7); i > 0; i--) {
      const t = alphabet[choose(alphabet.length)];
      count++;
      imgBytes += t.length;
      data.push(picture(t));
      if (checkpoint) historyN++;
      if (seen.has(t)) {
        repeats++;
        repeatBytes += t.length;
        if (checkpoint) rh++;
      }
      seen.set(t, 1 + (seen.get(t) || 0));
    }
    const v = checkpoint
      ? history(data)
      : item({
          content: [{ type: "input_text", text: JSON.stringify(data) }, ...data],
          other: "🚀\\/\n✩",
        });
    a.push(
      JSON.stringify(v).replaceAll("/", () => (choose(2) ? "\\/" : "/")) + (choose(2) ? "\n" : "\r\n"),
    );
  }
  const data = Buffer.from(a.join("")),
    r = new Reader();
  for (let pos = 0; pos < data.length; ) {
    const next = pos + choose(9821) + 1;
    await r.write(data.subarray(pos, next));
    pos = next;
  }
  const out = await r.finish(),
    m = out.images;
  assert.equal(out.known, a.length);
  assert.equal(out.bytes, data.length);
  assert.equal(m.count, count);
  assert.equal(m.unique, seen.size);
  assert.equal(m.repeats, repeats);
  assert.equal(m.repeatBytes, repeatBytes);
  assert.equal(m.bytes, imgBytes);
  assert.equal(m.history, historyN);
  assert.equal(m.repeatHistory, rh);
  assert.equal(m.most, Math.max(...seen.values()));
  assert.deepEqual(out, await scan(data));
});
test("Built decoder has no host imports and matches the pinned digest", () => {
  assert.equal(
    createHash("sha256").update(code).digest("hex"),
    "03806c1c18e88208e3d7b65982e381bddff43666f7e3fc2d25a3fb43a9a6ee83",
  );
  assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(code)), []);
});
async function decode(blob) {
  const r = new Reader();
  let last = 0;
  await readZstd(
    blob,
    r,
    (n) => {
      assert(n >= last);
      last = n;
    },
    code,
  );
  assert.equal(last, blob.size);
  return r.finish();
}
test(
  "Wasm checks actual Zstd frames, handles multiple frames and data larger than both buffers",
  { skip: !z.zstdCompressSync },
  async () => {
    const data = Buffer.from(
      toLine(
        item({
          type: "function_call_output",
          output: Array.from({ length: 15000 }, (_, i) =>
            createHash("sha256")
              .update("mock" + i)
              .digest("base64"),
          ).join(""),
          images: [asImage("AA==")],
        }),
      ),
    );
    const raw = z.zstdCompressSync(data, { params: { [z.constants.ZSTD_c_checksumFlag]: 1 } });
    assert(raw.length > 262144);
    assert.deepEqual(await decode(new Blob([raw, raw])), await scan(Buffer.concat([data, data])));
    for (let n of [1, 2, 4, 5, 7, 123, raw.length - 1])
      await assert.rejects(decode(new Blob([raw.subarray(0, n)])));
    const corrupt = Buffer.from(raw);
    corrupt[corrupt.length - 1] ^= 1;
    await assert.rejects(decode(new Blob([corrupt])));
    await assert.rejects(decode(new Blob([raw, corrupt])));
  },
);
test("No partial output from a CLI decoding failure", () => {
  function run(input, args) {
    return spawnSync(process.execPath, [join(__dirname, "../weigh.cjs"), "--json", ...args, "-"], {
      input,
      encoding: "utf8",
    });
  }
  const data = Buffer.from(toLine(meta) + toLine(item({ images: [asImage("YQ==")] })));
  const plain = run(data, []);
  assert.equal(plain.status, 0);
  const wrong = run("hi\n", []);
  assert.equal(wrong.status, 3);
  assert.equal(wrong.stdout, "");
  assert.equal(run(Buffer.concat([data, Buffer.from("{")]), []).status, 4);
  for (const [mode, input] of [
    ["--gzip", z.gzipSync(data)],
    ["--zstd", z.zstdCompressSync?.(data)],
  ]) {
    if (!input) continue;
    const ok = run(input, [mode]);
    assert.equal(ok.status, 0);
    assert.equal(ok.stdout, plain.stdout);
    const truncated = run(input.subarray(0, input.length - 1), [mode]);
    assert.equal(truncated.status, 2);
    assert.equal(truncated.stdout, "");
    const tail = run(Buffer.concat([input, input.subarray(0, -1)]), [mode]);
    assert.equal(tail.status, 2);
    assert.equal(tail.stdout, "");
  }
});
test("Reproducible 3,324 occurrence synthetic stress case", async () => {
  const input = spawnSync(process.execPath, [join(__dirname, "scale.cjs")], {
    maxBuffer: 12 * 1024 * 1024,
  });
  assert.equal(input.status, 0);
  const o = await scan(input.stdout, 65537),
    truth = JSON.parse(input.stderr);
  for (const k of ["count", "unique", "repeats", "bytes", "repeatBytes", "most"])
    assert.equal(o.images[k], truth[k]);
  assert.equal(o.images.tiedForMost, 7);
  assert.equal(o.images.everyHistory, 7);
  assert.equal(o.groups.checkpoint.count, 133);
  assert.equal(o.lines, 136);
});

test("Inline audio is separate from images, even with identical encoded text", async () => {
  const clip = { type: "input_audio", audio_url: "data:audio/wav;base64,YWJj" };
  const im = picture("YWJj");
  const raw = [
    item({
      content: [
        clip,
        im,
        { audio_url: "data:image/png;base64,YWJj" },
        { audio_url: "data:audio/wav;base64,!" },
        { text: JSON.stringify(clip) },
      ],
    }),
    history([clip, im, clip]),
    history([clip]),
  ]
    .map(toLine)
    .join("");
  for (const split of [1, 3, 25, 3072]) {
    const o = await scan(raw, split);
    assert.equal(o.audio.count, 4);
    assert.equal(o.audio.repeats, 3);
    assert.equal(o.audio.unique, 1);
    assert.equal(o.audio.excluded, 2);
    assert.equal(o.images.count, 2);
    assert.equal(o.images.repeats, 1);
    assert.equal(o.media.count, 6);
    assert.equal(o.media.unique, 2);
    assert.equal(o.media.most, 4);
    assert.equal(o.media.everyHistory, 1);
    assert.equal(o.media.repeatRows, 2);
    assert.equal(o.media.historyRows, 2);
    assert.equal(o.media.repeatBytes, 16);
    assert.equal(o.audio.repeatHistoryBytes, 12);
  }
});
test("Mixed-media generator gives independently known totals", async () => {
  const f = spawnSync(process.execPath, [join(__dirname, "mixed.cjs")], { maxBuffer: 1024 * 1024 });
  assert.equal(f.status, 0);
  const o = await scan(f.stdout, 1023);
  assert.equal(o.images.bytes, 37888);
  assert.equal(o.audio.bytes, 87168);
  assert.equal(o.media.bytes, 125056);
  assert.equal(o.media.repeatBytes, 109284);
  assert.equal(o.media.repeats, 54);
  assert.equal(o.media.unique, 6);
  assert.equal(o.media.repeatBytes, o.images.repeatBytes + o.audio.repeatBytes);
});

test("Opaque input_image references are tallied per object, even without inline content", async () => {
  const label = "NOT_A_REAL_FILE_" + "x".repeat(1024);
  const ref = { type: "input_image", file_id: label };
  const data =
    toLine(item({ content: [ref, { file_id: label, type: "input_image" }, picture()] })) +
    toLine(history([ref, { type: "input_image", nested: { file_id: label } }])) +
    toLine(
      item({
        content: [
          { type: "file", file_id: label },
          { type: "input_image", file_id: null },
          { type: "input_image", file_id: "" },
          { type: "input_image", file_id: 7 },
        ],
      }),
    ) +
    toLine({ type: "unrecognized", payload: ref }) +
    toLine({ type: "event_msg", other: ref, payload: {} }) +
    '{"type":"event_msg","payload":{"ty\\u0070e":"input_imag\\u0065","file\\u005fid":"\\u0078"}}\n' +
    '{"type":"event_msg","payload":{"type":"input_image","file_id":"x","file_id":"x"}}\n' +
    '{"type":"event_msg","payload":{"type":"input_image","file_id":"x"}\n';
  for (const step of [0, 1, 31, 509]) {
    const v = await scan(data, step);
    assert.equal(v.imageReferences, 4);
    assert.equal(v.groups.invalid.count, 2);
    assert.equal(v.images.count, 1);
    assert.equal(v.images.unique, 1);
    assert.equal(v.images.repeats, 0);
    assert.equal(v.media.excluded, 0);
    assert(!JSON.stringify(v).includes("NOT_A_REAL_FILE_"));
    assert.match(formatReport(v, "en"), /Image file references: 4/);
    assert.match(formatReport(v, "zh"), /4 处图片文件引用/);
  }
});
