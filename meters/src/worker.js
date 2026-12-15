// SPDX-License-Identifier: Apache-2.0
"use strict";
function take(start, end) {
  return new Promise((resolve) => {
    self.onmessage = (ev) => {
      self.onmessage = null;
      resolve(new Uint8Array(ev.data));
    };
    self.postMessage({ type: "pull", start, end });
  });
}
self.onmessage = async (ev) => {
  let last = -Infinity;
  const report = (info) => {
    let t = performance.now();
    if (t - last > 200) {
      self.postMessage({ type: "progress", ...info });
      last = t;
    }
  };
  const zstd = (chunks, reader, notify) =>
    readZstdChunks(
      chunks,
      reader,
      notify,
      Uint8Array.from(atob(ZSTD_MODULE), (c) => c.charCodeAt(0)),
    );
  try {
    const { stats, records, kind } = await LastSource.inspect(
      { size: ev.data.size, compression: !!ev.data.compression, all: true },
      take,
      report,
      zstd,
      Meters,
    );
    self.postMessage({ type: "ok", stats, records, kind });
  } catch (e) {
    const allowed = ["gzip", "zstd", "read", "limit", "empty", "events", "names", "noEvents", "header"];
    self.postMessage({ type: "error", kind: allowed.includes(e?.kind) ? e.kind : "read" });
  }
};
