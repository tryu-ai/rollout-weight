// SPDX-License-Identifier: Apache-2.0
"use strict";
const LastSource = (() => {
  function format(h) {
    if (h[0] === 31 && h[1] === 139) return "gzip";
    if (h[0] === 40 && h[1] === 181 && h[2] === 47 && h[3] === 253)
      return "zstd";
    return "plain";
  }
  async function inspect(
    { size, compression, all, query },
    read,
    progress,
    decodeZstd,
    api,
  ) {
    const { Collector, limits, fail } = api;
    if (!Number.isSafeInteger(size) || size <= 0) fail("empty");
    async function take(a, b) {
      const v = await read(a, b);
      if (!(v instanceof Uint8Array) || v.length !== b - a) fail("read");
      return v;
    }
    const kind = format(await take(0, Math.min(size, 4)));
    if (kind === "plain" && compression) fail("header");
    const base = kind === "plain" && !all ? Math.max(0, size - limits.tail) : 0;
    const skip = base > 0 && (await take(base - 1, base))[0] !== 10;
    const scan = new Collector(query, skip, base);
    const amount = size - base;
    if (kind === "plain" && amount > limits.decoded) fail("limit");
    let at = 0;
    function tick(n) {
      progress({ kind, done: n, total: amount, logical: scan.count.bytes });
    }
    tick(0);
    async function* slices(step) {
      for (let i = base; i < size; i += step) {
        const buf = await take(i, Math.min(i + step, size));
        at += buf.length;
        yield buf;
      }
    }
    if (kind === "plain") {
      for await (const buf of slices(limits.chunk)) {
        scan.write(buf);
        tick(at);
      }
    } else if (kind === "zstd") {
      try {
        await decodeZstd(slices(256 * 1024), scan, tick);
      } catch (e) {
        fail(e?.kind || "zstd");
      }
    } else {
      if (typeof DecompressionStream === "undefined") fail("gzip");
      const input = slices(64 * 1024);
      try {
        const output = new ReadableStream({
          async pull(c) {
            const x = await input.next();
            if (x.done) c.close();
            else c.enqueue(x.value);
          },
        })
          .pipeThrough(new DecompressionStream("gzip"))
          .getReader();
        for (;;) {
          const x = await output.read();
          if (x.done) break;
          scan.write(x.value);
          tick(at);
        }
      } catch (e) {
        fail(e?.kind || "gzip");
      }
    }
    // Never return tentative text before successful end of the compressed stream.
    return { kind, base, size, filtered: !!scan.query, ...scan.finish() };
  }
  return { inspect, format };
})();
if (typeof module !== "undefined" && module.exports)
  module.exports = LastSource;
