#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Explicit regular files only. Never look for a session directory or open references.
"use strict";
const fs = require("node:fs"),
  fsp = fs.promises;
const { createHash } = require("node:crypto"),
  { join } = require("node:path");
const { createGunzip } = require("node:zlib"),
  { pipeline } = require("node:stream/promises");
const { readZstdChunks } = require("../src/zstd.js");
const { Batch, fail, identify, suffix, MAX_FILES } = require("./src/group.js");
const help = `Compare inline images and audio in 2–512 explicit Codex files. Read only.
node together/compare.cjs [--json] [--zh] -- a.jsonl b.jsonl.zst [c.jsonl.gz ...]
No directory scan. Use trusted, closed files. Paths may be visible to the shell.
A repeated encoding does not establish recoverable disk space or cost.`;

let wasm;
function getDecoder() {
  if (!wasm) {
    const bytes = Buffer.from(
      fs.readFileSync(join(__dirname, "../codec/decode.b64"), "utf8"),
      "base64",
    );
    if (
      createHash("sha256").update(bytes).digest("hex") !==
      "03806c1c18e88208e3d7b65982e381bddff43666f7e3fc2d25a3fb43a9a6ee83"
    )
      fail("decoder");
    wasm = bytes;
  }
  return wasm;
}
function unchanged(a, b) {
  if (!b.isFile() || ["dev", "ino", "size", "mtimeNs", "ctimeNs"].some((k) => a[k] !== b[k]))
    fail("changed");
}
async function compare(files, progress) {
  if (files.length < 2 || files.length > MAX_FILES) fail("selection");
  const meta = [],
    used = new Set();
  for (const path of files) {
    const m = await fsp.lstat(path, { bigint: true });
    if (!m.isFile()) fail("input");
    const key = m.dev + "." + m.ino;
    if (used.has(key)) fail("same");
    used.add(key);
    meta.push(m);
  }
  const batch = new Batch(meta.map((s) => Number(s.size)));
  for (const [i, path] of files.entries()) {
    const size = Number(meta[i].size);
    const f = await fsp.open(path, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    try {
      unchanged(meta[i], await f.stat({ bigint: true }));
      const head = Buffer.alloc(Math.min(size, 4));
      if ((await f.read(head, 0, head.length, 0)).bytesRead !== head.length) fail("changed");
      const kind = identify(head, suffix(path));
      const work = batch.next();
      let actual = 0;
      async function* chunks() {
        const buf = Buffer.allocUnsafe(1024 * 1024);
        while (actual < size) {
          const n = Math.min(buf.length, size - actual);
          // A gzip pipeline can request the next chunk before consuming this one.
          const dst = kind === "gzip" ? Buffer.allocUnsafe(n) : buf;
          const { bytesRead } = await f.read(dst, 0, n, actual);
          if (!bytesRead) fail("changed");
          actual += bytesRead;
          yield dst.subarray(0, bytesRead);
        }
      }
      if (kind === "zstd") await readZstdChunks(chunks(), work, () => {}, getDecoder());
      else if (kind === "gzip") {
        await pipeline(chunks(), createGunzip({ chunkSize: 256 * 1024 }), async (iter) => {
          for await (const b of iter) await work.write(b);
        });
      } else for await (const b of chunks()) await work.write(b);
      if (actual !== size) fail("changed");
      unchanged(meta[i], await f.stat({ bigint: true }));
      await work.finish();
      if (progress) progress(i + 1, files.length);
    } finally {
      await f.close();
    }
  }
  for (const [i, path] of files.entries()) unchanged(meta[i], await fsp.lstat(path, { bigint: true }));
  return batch.finish();
}

function format(r, z) {
  const t = (a, b) => (z ? a : b);
  const lines = [
    t("文件数", "Files") + "  " + r.files,
    t("文件字节 / 解压后字节", "File bytes / decompressed bytes") + "  " + r.stored + " / " + r.bytes,
    t("记录行 / 识别 / 未知 / 格式错误 / 空白", "Lines / recognized / unknown / invalid / blank") +
      "  " +
      [r.lines, r.known, r.other, r.invalid, r.blank].join(" / "),
    t(
      "无效内嵌编码 / 其他候选字符串 / 未匹配到内嵌媒体的文件",
      "Excluded data URLs / unclassified strings / files without a match",
    ) +
      "  " +
      [r.excluded, r.unclassified, r.noMatches].join(" / "),
    t(
      "总量 = 全局各留一次 + 文件内重复 + 各文件先去重后仍有的跨文件重复",
      "Total = one per distinct payload + within-file repeats + extra first copies across files",
    ),
  ];
  for (const [k, label] of [
    ["images", t("图片", "Images")],
    ["audio", t("音频", "Audio")],
    ["media", t("合计", "Combined")],
  ]) {
    const a = r[k];
    lines.push(
      label,
      t("  次数", "  Occurrences") +
        "  " +
        a.count +
        " = " +
        a.distinct +
        " + " +
        a.within +
        " + " +
        a.across,
      t("  编码字符", "  Encoded characters") +
        "  " +
        a.bytes +
        " = " +
        a.distinctBytes +
        " + " +
        a.withinBytes +
        " + " +
        a.acrossBytes,
      t("  在多份文件出现的种类 / 在所有文件出现的种类", "  Kinds in multiple files / all files") +
        "  " +
        a.shared +
        " / " +
        a.inEveryFile,
      t(
        "  有跨文件匹配的全部字符，包含首次",
        "  All characters with a match in another file, including first copies",
      ) +
        "  " +
        a.sharedBytes,
    );
  }
  if (r.imageReferences)
    lines.push(
      t(
        "另有 " + r.imageReferences + " 处图片文件引用。未打开引用或按编号查重。",
        "Image file references: " + r.imageReferences + ". No files fetched or IDs compared.",
      ),
    );
  if (r.invalid || r.other || r.excluded || r.unclassified || r.noMatches)
    lines.push(
      t("请复核覆盖范围。未识别的内容未计入。", "Check coverage. Unrecognized content is excluded."),
    );
  lines.push(
    t(
      "只统计支持的内嵌编码。不能据此判定来源、用量或可删除空间。",
      "Supported inline encodings only. These counts do not establish origin, usage or deletable space.",
    ),
  );
  return lines.join("\n");
}
const problems = {
  selection: ["选择 2 至 512 份文件。", "Choose 2 to 512 files."],
  input: ["只接受普通文件。", "Regular files only."],
  same: ["所选文件中有重复路径或硬链接。", "Duplicate file or hard link."],
  limit: ["本次读取超出限制。请缩小范围。", "Limit exceeded. Choose a smaller set."],
  empty: ["存在空文件或大小无效。", "Empty or invalid file size."],
  changed: ["文件有变化。请使用停止写入的副本。", "Input changed. Use closed files."],
  unknown: ["至少一份文件没有可识别的记录。", "At least one file has no recognized records."],
};
async function main() {
  const files = [];
  let options = true,
    json = false,
    zh = false;
  try {
    for (const a of process.argv.slice(2)) {
      if (options && a === "--help") {
        console.log(help);
        return;
      }
      if (options && a === "--") {
        options = false;
        continue;
      }
      if (options && a === "--zh") {
        zh = true;
        continue;
      }
      if (options && a === "--json") {
        json = true;
        continue;
      }
      if (options && a.startsWith("-")) fail("input");
      files.push(a);
    }
    const r = await compare(files);
    console.log(json ? JSON.stringify(r, null, 2) : format(r, zh));
    if (r.invalid) process.exitCode = 4;
  } catch (e) {
    const m = problems[e.kind] || [
      "读取失败。请检查格式、权限、可用内存和压缩文件。",
      "Read failed. Check input, permissions, memory and compression.",
    ];
    console.error(m[zh ? 0 : 1]);
    process.exitCode = 2;
  }
}
module.exports = { compare, format };
if (require.main === module) main();
