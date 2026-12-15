#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Single explicitly selected file. No home-directory lookup, auth or URLs.
"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const api = require("./src/core.js");
const { inspect } = require("../last/src/source.js");
const { readZstdChunks } = require("../src/zstd.js");
function summarize(data) {
  const { records, stats, kind } = data;
  const all = api.overview(records);
  function arrow(item) {
    if (!item) return null;
    const { a, b } = item;
    const r = api.compare(records, a.index, a.slot, b.index, b.slot);
    return {
      slot: a.slot === 0 ? "primary" : "secondary",
      before: { used: a.used, minutes: a.minutes },
      after: { used: b.used, minutes: b.minutes },
      sameID: !a.id || !b.id ? null : a.id === b.id,
      sameReset: a.reset && b.reset ? a.reset === b.reset : null,
      status: r.code,
      deltaPoints: r.change,
    };
  }
  return {
    schema: "two-meters/1",
    encoding: kind,
    observations: stats.readings,
    events: stats.events,
    withoutReadings: stats.noMeter,
    noTime: stats.missingTime,
    noID: stats.missingID,
    malformedLines: stats.bad,
    invalidEvents: stats.invalid,
    skippedLargeLines: stats.large,
    distinctKnownIDs: all.ids,
    minutes: all.minutes.sort((a, b) => a - b),
    adjacentByStatus: all.counts,
    largestRise: all.best?.change > 0 ? arrow(all.best) : null,
    exampleBreak: arrow(all.split),
    caution:
      "One local file. Missing telemetry is not zero usage. Changes are observed percentage points, not charges. Account identity is not verified.",
  };
}
async function report(filename) {
  const f = await fs.open(filename, "r");
  try {
    const identity = await f.stat({ bigint: true });
    if (!identity.isFile()) api.fail("file");
    const size = Number(identity.size);
    if (size > api.limits.decoded) api.fail("limit");
    const read = async (a, b) => {
      const buf = Buffer.alloc(b - a);
      let n = 0;
      while (n < buf.length) {
        const { bytesRead } = await f.read(buf, n, buf.length - n, a + n);
        if (!bytesRead) api.fail("read");
        n += bytesRead;
      }
      return buf;
    };
    const zstd = async (chunks, reader, tick) => {
      const bytes = Buffer.from(
        await fs.readFile(path.join(__dirname, "../codec/decode.b64"), "utf8"),
        "base64",
      );
      await readZstdChunks(chunks, reader, tick, bytes);
    };
    const data = await inspect(
      { size, compression: /\.(?:gz|gzip|zstd|zst)$/i.test(filename), all: true },
      read,
      () => {},
      zstd,
      api,
    );
    const after = await f.stat({ bigint: true });
    if (
      after.size !== identity.size ||
      after.mtimeNs !== identity.mtimeNs ||
      after.ctimeNs !== identity.ctimeNs
    )
      api.fail("changed");
    return summarize(data);
  } finally {
    await f.close();
  }
}
module.exports = { report, summarize };
if (require.main === module) {
  const [dash, f, ...rest] = process.argv.slice(2);
  if (dash !== "--" || !f || rest.length) {
    process.stderr.write(
      "Usage: node meters/report.cjs -- FILE\nUse one closed local JSONL file (.gz or .zst also accepted).\n",
    );
    process.exitCode = 2;
  } else {
    report(f)
      .then((x) => process.stdout.write(JSON.stringify(x, null, 2) + "\n"))
      .catch((e) => {
        const codes = [
          "empty",
          "file",
          "noEvents",
          "limit",
          "events",
          "names",
          "changed",
          "header",
          "gzip",
          "zstd",
        ];
        process.stderr.write(
          "Unable to check the selected file (" + (codes.includes(e?.kind) ? e.kind : "read") + ").\n",
        );
        process.exitCode = 1;
      });
  }
}
