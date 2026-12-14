// SPDX-License-Identifier: Apache-2.0
"use strict";
// Transfer slices on demand. This works for local files even in browsers
// where sending a file directly to a blob worker is unreliable.
function pull(start, end) {
  return new Promise((resolve) => {
    self.onmessage = (ev) => {
      self.onmessage = null;
      resolve(new Uint8Array(ev.data));
    };
    postMessage({ type: "pull", start, end });
  });
}
function zstd(chunks, reader, notify) {
  const bytes = Uint8Array.from(atob(ZSTD_MODULE), (c) => c.charCodeAt(0));
  return readZstdChunks(chunks, reader, notify, bytes);
}
self.onmessage = async (ev) => {
  let last = -Infinity;
  try {
    const res = await LastSource.inspect(
      ev.data,
      pull,
      (p) => {
        const now = performance.now();
        if (now - last > 170) {
          last = now;
          postMessage({ type: "progress", ...p });
        }
      },
      zstd,
      LastMessages,
    );
    // The browser tab initially receives only counts. Keep text in this worker
    // until the user explicitly asks to see it. Closing the worker cancels a read.
    const { items, ...stats } = res;
    self.onmessage = (msg) => {
      if (msg.data === "reveal") postMessage({ type: "items", items });
    };
    postMessage({ type: "ready", stats, count: items.length });
  } catch (e) {
    const allowed = [
      "zstd",
      "gzip",
      "limit",
      "read",
      "query",
      "header",
      "empty",
    ];
    postMessage({
      type: "error",
      key: allowed.includes(e?.kind) ? e.kind : "read",
    });
  }
};
