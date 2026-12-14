#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
"use strict";
const fs = require("node:fs"),
  zlib = require("node:zlib");
const { readZstdChunks } = require("./src/zstd.js");
const { join } = require("node:path");
const { createHash } = require("node:crypto");
const { Reader } = require("./src/scan.js");
const { pipeline } = require("node:stream/promises");
const { formatReport } = require("./src/report.js");
const help = `Rollout Weight • read-only, one Codex JSONL file at a time
  node weigh.cjs [--json] [--zh] [--zstd] PATH
  node weigh.cjs --json -        read plain JSONL from stdin

.zst and .gz are decompressed in memory as streams. For compressed stdin use
--zstd or --gzip explicitly. Inspect trusted files only. Counts and
sizes can be sensitive. Review the report before sharing it. No file is changed.`;
async function main() {
  let target,
    mode,
    lang = "en",
    json = false,
    opts = true;
  for (const a of process.argv.slice(2)) {
    if (opts && a === "--") {
      opts = false;
      continue;
    }
    if (opts && a === "--help") {
      console.log(help);
      return;
    }
    if (opts && a === "--zh") {
      lang = "zh";
      continue;
    }
    if (opts && a === "--json") {
      json = true;
      continue;
    }
    if (opts && (a === "--zstd" || a === "--gzip")) {
      if (mode) throw Error();
      mode = a.slice(2);
      continue;
    }
    if (target !== undefined || (opts && a !== "-" && a.startsWith("-"))) throw Error();
    target = a;
  }
  if (!target) {
    console.log(help);
    process.exitCode = 2;
    return;
  }
  if (target !== "-" && !fs.statSync(target).isFile()) throw Error();
  if (!mode) mode = /\.zst$/i.test(target) ? "zstd" : /\.gz$/i.test(target) ? "gzip" : "plain";
  const r = new Reader();
  const input =
    target === "-" ? process.stdin : fs.createReadStream(target, { highWaterMark: 1024 * 1024 });
  if (mode === "zstd") {
    const decoder = Buffer.from(
      fs.readFileSync(join(__dirname, "codec/decode.b64"), "utf8"),
      "base64",
    );
    if (
      createHash("sha256").update(decoder).digest("hex") !==
      "03806c1c18e88208e3d7b65982e381bddff43666f7e3fc2d25a3fb43a9a6ee83"
    )
      throw Error();
    await readZstdChunks(input, r, () => {}, decoder);
  } else {
    const parts = [input];
    if (mode === "gzip") parts.push(zlib.createGunzip({ chunkSize: 256 * 1024 }));
    await pipeline(...parts, async (records) => {
      for await (const chunk of records) await r.write(chunk);
    });
  }
  const out = await r.finish();
  if (!out.known) {
    console.error(lang === "zh" ? "未找到可识别的记录。" : "No recognized records.");
    process.exitCode = 3;
    return;
  }
  console.log(json ? JSON.stringify(out, null, 2) : formatReport(out, lang));
  if (out.groups.invalid.count) process.exitCode = 4;
}
main().catch((e) => {
  process.stderr.write(
    (e.kind === "limit"
      ? "Scan limit reached."
      : e.kind === "crypto"
        ? "SHA-256 unavailable."
        : "Could not read this input. Check the format and file.") + "\n",
  );
  process.exitCode = 2;
});
