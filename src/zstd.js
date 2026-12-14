// SPDX-License-Identifier: Apache-2.0
// The static WebAssembly module links the BSD-licensed Zstandard decoder.
// The caller passes an already embedded local module. No import object, no URLs.
"use strict";
async function* fileChunks(file) {
  const cap = 256 * 1024;
  for (let start = 0; start < file.size; start += cap) {
    const chunk = new Uint8Array(await file.slice(start, start + cap).arrayBuffer());
    if (chunk.length !== Math.min(cap, file.size - start)) throw Error("read");
    yield chunk;
  }
}
async function readZstd(file, reader, progress, moduleBytes) {
  return readZstdChunks(fileChunks(file), reader, progress, moduleBytes);
}
async function readZstdChunks(chunks, reader, progress, moduleBytes) {
  const wasm = await WebAssembly.instantiate(moduleBytes, {});
  const core = wasm.instance.exports;
  const bad = () => {
    const e = Error("zstd");
    e.kind = "zstd";
    throw e;
  };
  if (!core.openDecoder()) bad();
  const cap = core.capacity();
  const input = new Uint8Array(core.memory.buffer, core.inputPtr(), cap);
  const output = new Uint8Array(core.memory.buffer, core.outputPtr(), cap);
  let status = 1,
    start = 0;
  for await (const buf of chunks) {
    if (!(buf instanceof Uint8Array)) bad();
    for (let i = 0; i < buf.length; i += cap) {
      const chunk = buf.subarray(i, i + cap);
      input.set(chunk);
      let pos = 0;
      for (;;) {
        status = core.step(pos, chunk.length);
        if (status < 0) bad();
        const end = core.used(),
          made = core.made();
        if (end < pos || end > chunk.length || made < 0 || made > cap) bad();
        if (made) await reader.write(output.subarray(0, made));
        progress(start + end);
        if (end === chunk.length && (!status || made < cap)) break;
        if (end === pos && !made) bad();
        pos = end;
      }
      start += chunk.length;
    }
  }
  if (status !== 0) bad();
}
if (typeof module !== "undefined" && module.exports) module.exports = { readZstd, readZstdChunks };
