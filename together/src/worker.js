// SPDX-License-Identifier: Apache-2.0
"use strict";
const { Batch, identify, fail } = FileOverlap;
// Request one bounded slice. File names and File objects stay out of the worker.
function pull(index, from, to) {
  return new Promise((resolve, reject) => {
    self.onmessage = (event) => {
      self.onmessage = null;
      const b = event.data;
      if (!(b instanceof ArrayBuffer) || b.byteLength !== to - from) return reject(new Error("read"));
      resolve(new Uint8Array(b));
    };
    postMessage({ kind: "pull", index, from, to });
  });
}
let moduleBytes;
async function analyze(files) {
  const task = new Batch(files.map((f) => f.size));
  const total = files.reduce((n, o) => n + o.size, 0);
  let done = 0;
  for (const [index, { size, expects }] of files.entries()) {
    const step = task.next();
    const head = await pull(index, 0, Math.min(size, 4));
    const kind = identify(head, expects);
    let last = -1,
      read = 0;
    function progress(n) {
      const now = performance.now();
      if (last < 0 || now - last >= 180) {
        last = now;
        postMessage({ kind: "progress", index, total, amount: done + n });
      }
    }
    async function* chunks(length) {
      for (let pos = 0; pos < size; pos += length) {
        const buf = await pull(index, pos, Math.min(size, pos + length));
        read += buf.length;
        yield buf;
      }
    }
    progress(0);
    if (kind === "plain") {
      for await (const b of chunks(1024 * 1024)) {
        await step.write(b);
        progress(read);
      }
    } else if (kind === "zstd") {
      try {
        moduleBytes ??= Uint8Array.from(atob(ZSTD_MODULE), (s) => s.charCodeAt(0));
        await readZstdChunks(chunks(256 * 1024), step, progress, moduleBytes);
      } catch (e) {
        if (e.kind) throw e;
        fail("zstd");
      }
    } else {
      try {
        const input = chunks(65536);
        const stream = new ReadableStream({
          async pull(controller) {
            const r = await input.next();
            if (r.done) controller.close();
            else controller.enqueue(r.value);
          },
        });
        const reader = stream.pipeThrough(new DecompressionStream("gzip")).getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          await step.write(value);
          progress(read);
        }
      } catch (e) {
        if (e.kind) throw e;
        fail("gzip");
      }
    }
    if (read !== size) fail("changed");
    await step.finish();
    done += size;
  }
  return task.finish();
}
self.onmessage = async (e) => {
  self.onmessage = null;
  try {
    postMessage({ kind: "ok", data: await analyze(e.data) });
  } catch (err) {
    const accepted = [
      "limit",
      "selection",
      "empty",
      "crypto",
      "compressed",
      "gzip",
      "zstd",
      "changed",
      "unknown",
      "count",
    ];
    postMessage({ kind: "error", code: accepted.includes(err.kind) ? err.kind : "read" });
  }
};
