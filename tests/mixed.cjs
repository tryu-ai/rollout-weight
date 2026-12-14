// SPDX-License-Identifier: Apache-2.0
// A streaming arithmetic fixture. Test strings only. No playable or real media.
// Pipe to the CLI. --large produces more than 14 GB of uncompressed output.
"use strict";
const { once } = require("node:events");
const large = process.argv.includes("--large");
const unit = large ? 4 * 1024 * 1024 : 2048;
const targets = large
  ? [
      ["audio", 11696323112, 599040000],
      ["image", 2945343420, 150647284],
    ]
  : [
      ["audio", 87168, 8280],
      ["image", 37888, 7492],
    ];
async function write(x) {
  if (!process.stdout.write(x)) await once(process.stdout, "drain");
}
const buffers = ["A", "B", "C"].map((v) => Buffer.alloc(1048576, v));
async function row(kind, n, i, first) {
  const start = first
    ? '{"type":"response_item","payload":{"content":['
    : '{"type":"compacted","payload":{"replacement_history":[{"content":[';
  const mime = kind === "image" ? "image/png" : "audio/wav";
  await write(start + '{"type":"input_' + kind + '","' + kind + '_url":"data:' + mime + ";base64,");
  for (let pos = 0; pos < n; pos += buffers[i].length)
    await write(buffers[i].subarray(0, Math.min(buffers[i].length, n - pos)));
  await write(first ? '"}]}}\n' : '"}]}]}}\n');
}
(async () => {
  const proof = { bytes: 0, repeatBytes: 0 };
  for (const [kind, total, distinctBytes] of targets) {
    const extra = total - distinctBytes;
    const tail = extra % unit,
      remaining = distinctBytes - unit - tail;
    if (tail <= 0 || remaining <= 0 || tail % 4 || remaining % 4) throw Error("invalid constants");
    // Each family gets three distinct strings. Repeat a full unit as often as
    // possible, one remainder once, and use the last string for unshared bytes.
    const times = Math.floor(extra / unit);
    await row(kind, unit, 0, true);
    await row(kind, tail, 1, true);
    await row(kind, remaining, 2, true);
    for (let i = 0; i < times; i++) await row(kind, unit, 0, false);
    await row(kind, tail, 1, false);
    proof[kind] = { bytes: total, repeatBytes: extra, count: 4 + times, unique: 3 };
    proof.bytes += total;
    proof.repeatBytes += extra;
  }
  process.stderr.write(JSON.stringify(proof) + "\n");
})().catch(() => {
  process.exitCode = 1;
});
