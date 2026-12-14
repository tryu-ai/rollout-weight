// SPDX-License-Identifier: Apache-2.0
// All fingerprint keys live in the worker or CLI. Only numeric summaries leave it.
"use strict";
const FileOverlap = (() => {
  const R =
    typeof module !== "undefined" && module.exports ? require("../../src/scan.js") : RolloutWeight;
  const MAX_FILES = 512;
  const MAX_KEYS = 200000;
  const MAX_CHARACTERS = 48 * 1024 * 1024;
  const MAX_TOTAL = 512 * 1024 ** 3;
  function fail(kind) {
    throw Object.assign(new Error(kind), { kind });
  }
  const blank = () => ({
    count: 0,
    bytes: 0,
    distinct: 0,
    distinctBytes: 0,
    within: 0,
    withinBytes: 0,
    across: 0,
    acrossBytes: 0,
    shared: 0,
    sharedCount: 0,
    sharedBytes: 0,
    inEveryFile: 0,
    maxFiles: 0,
    most: 0,
  });
  function inspectSize(sizes) {
    if (!Array.isArray(sizes) || sizes.length < 2 || sizes.length > MAX_FILES) fail("selection");
    let total = 0;
    for (const n of sizes) {
      if (!Number.isSafeInteger(n) || n < 1) fail("empty");
      if (n > R.MAX_BYTES || (total += n) > MAX_TOTAL) fail("limit");
    }
    return total;
  }
  function totals() {
    return {
      format: "rollout-overlap/1",
      files: 0,
      stored: 0,
      bytes: 0,
      lines: 0,
      known: 0,
      imageReferences: 0,
      invalid: 0,
      other: 0,
      blank: 0,
      excluded: 0,
      unclassified: 0,
      noMatches: 0,
      images: blank(),
      audio: blank(),
      media: blank(),
    };
  }
  class Batch {
    #entries = new Map();
    #characters = 0;
    #busy = false;
    #done = false;
    #out = totals();
    #sizes;
    constructor(sizes) {
      this.#out.stored = inspectSize(sizes);
      this.#sizes = sizes.slice();
    }
    next() {
      const out = this.#out;
      if (this.#busy || this.#done || out.files >= this.#sizes.length) fail("sequence");
      this.#busy = true;
      const index = out.files;
      const accept = (keys, report) => {
        if (!this.#busy || out.files !== index || this.#done) fail("sequence");
        if (!report.known) fail("unknown");
        if (out.bytes + report.bytes > MAX_TOTAL) fail("limit");
        for (const [key, v] of keys) {
          let e = this.#entries.get(key);
          if (!e) {
            this.#characters += key.length;
            if (this.#characters > MAX_CHARACTERS || this.#entries.size >= MAX_KEYS) fail("limit");
            e = { files: 0, count: 0, length: v.size, audio: v.audio };
            this.#entries.set(key, e);
          }
          if (e.length !== v.size || e.audio !== v.audio) fail("count");
          e.count += v.n;
          e.files++;
        }
        out.files++;
        out.bytes += report.bytes;
        out.lines += report.lines;
        out.known += report.known;
        out.imageReferences += report.imageReferences;
        out.invalid += report.groups.invalid.count;
        out.other += report.groups.other.count;
        out.blank += report.groups.empty.count;
        out.excluded += report.media.excluded;
        out.unclassified += report.unclassified;
        if (!report.media.count) out.noMatches++;
        for (const kind of ["images", "audio", "media"]) {
          const src = report[kind],
            dst = out[kind];
          dst.count += src.count;
          dst.bytes += src.bytes;
          dst.within += src.repeats;
          dst.withinBytes += src.repeatBytes;
        }
        this.#busy = false;
      };
      const file = new R.Reader(accept);
      let ended = false;
      return {
        write: async (b) => {
          if (ended) fail("sequence");
          if (out.bytes + file.offset + b.length > MAX_TOTAL) fail("limit");
          try {
            await file.write(b);
          } catch (e) {
            ended = true;
            throw e;
          }
        },
        finish: async () => {
          if (ended) fail("sequence");
          ended = true;
          await file.finish();
        },
      };
    }
    finish() {
      const out = this.#out;
      if (this.#busy || this.#done || out.files !== this.#sizes.length) fail("sequence");
      this.#done = true;
      // For one payload there are n occurrences in f files. Keep one copy,
      // count n-f repeats within files and f-1 additional first appearances.
      for (const x of this.#entries.values()) {
        for (const m of [out.media, x.audio ? out.audio : out.images]) {
          m.distinct++;
          m.distinctBytes += x.length;
          m.across += x.files - 1;
          m.acrossBytes += x.length * (x.files - 1);
          if (x.files > 1) {
            m.shared++;
            m.sharedCount += x.count;
            m.sharedBytes += x.count * x.length;
          }
          if (x.files === out.files) m.inEveryFile++;
          m.maxFiles = Math.max(m.maxFiles, x.files);
          m.most = Math.max(m.most, x.count);
        }
      }
      this.#entries.clear();
      for (const k of Object.keys(out.media).filter((k) => !["most", "maxFiles"].includes(k)))
        if (out.media[k] !== out.images[k] + out.audio[k]) fail("count");
      for (const m of [out.media, out.audio, out.images]) {
        if (
          m.distinct + m.within + m.across !== m.count ||
          m.distinctBytes + m.withinBytes + m.acrossBytes !== m.bytes ||
          m.sharedBytes > m.bytes ||
          m.sharedCount > m.count ||
          m.shared > m.distinct ||
          m.inEveryFile > m.shared
        )
          fail("count");
      }
      if (out.known + out.other + out.blank + out.invalid !== out.lines || out.bytes < out.media.bytes)
        fail("count");
      return out;
    }
  }
  function identify(bytes, expected) {
    const match = (...a) => a.every((x, i) => x === bytes[i]);
    const kind = match(31, 139) ? "gzip" : match(40, 181, 47, 253) ? "zstd" : "plain";
    if (expected && kind !== expected) fail("compressed");
    return kind;
  }
  function suffix(name) {
    return /\.gz$/i.test(name) ? "gzip" : /\.zst(d)?$/i.test(name) ? "zstd" : null;
  }
  return Object.freeze({ Batch, fail, identify, inspectSize, suffix, MAX_FILES, MAX_TOTAL });
})();
if (typeof module !== "undefined" && module.exports) module.exports = FileOverlap;
