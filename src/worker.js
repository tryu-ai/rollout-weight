"use strict";
const { Reader } = RolloutWeight;

function fixture(mode) {
  // Each of the first two demos uses the same record shapes and field lengths.
  // Data URLs are test strings, not decodable media.
  let seq = 0;
  const images = (count) =>
    Array.from({ length: count }, (_, index) => {
      const tag = mode === "fresh" || mode === "audio" ? seq++ : index;
      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
      const token = alphabet[(tag >> 6) % 64] + alphabet[tag % 64];
      return { type: "input_image", image_url: "data:image/png;base64," + token.repeat(8192) };
    });
  const clips = (count) =>
    Array.from({ length: count }, () => ({
      type: "input_audio",
      audio_url: "data:audio/wav;base64," + "AB".repeat(8192),
    }));
  const rows = [{ type: "session_meta", payload: {} }];
  const add = (type, payload) => rows.push({ type, payload });
  for (let i = 0; i < 8; i++) {
    add("turn_context", {});
    add("response_item", {
      type: "message",
      role: "user",
      content: mode === "tools" ? [] : images(1),
    });
    add("response_item", {
      type: "function_call_output",
      output: "x".repeat(mode === "tools" ? 24576 + (i % 3) * 32768 : 1200),
    });
    add("event_msg", { type: "token_count" });
    add("compacted", {
      message: "",
      replacement_history: [
        {
          type: "message",
          role: "user",
          content: mode === "tools" ? [] : mode === "audio" ? clips(2 + i) : images(2 + i),
        },
      ],
    });
  }
  return new TextEncoder().encode(rows.map((r) => JSON.stringify(r) + "\n").join(""));
}

// One request at a time. File names, paths and File objects stay in the page.
// A cancelled worker cannot send a result into the next scan.
function pull(start, end) {
  return new Promise((resolve) => {
    self.onmessage = (event) => {
      self.onmessage = null;
      resolve(new Uint8Array(event.data));
    };
    postMessage({ kind: "pull", start, end });
  });
}

async function inspect({ mode, size, expectsCompression }) {
  const sample = mode === "file" ? null : fixture(mode);
  if (sample) size = sample.length;
  const read = (start, end) => (sample ? sample.subarray(start, end) : pull(start, end));
  async function* chunks(step) {
    for (let pos = 0; pos < size; pos += step) {
      yield await read(pos, Math.min(pos + step, size));
    }
  }
  const head = await read(0, Math.min(4, size));
  let codec =
    head[0] === 31 && head[1] === 139
      ? "gzip"
      : head[0] === 40 && head[1] === 181 && head[2] === 47 && head[3] === 253
        ? "zstd"
        : "plain";
  if (codec === "plain" && expectsCompression) RolloutWeightError("compressed");
  const r = new Reader();
  let last = -1,
    amount = 0;
  function progress(value) {
    const now = performance.now();
    if (last === -1 || now - last >= 140) {
      postMessage({ kind: "progress", amount: value, total: size });
      last = now;
    }
  }
  progress(0);
  if (codec === "plain") {
    for await (const slice of chunks(RolloutWeight.SLICE)) {
      await r.write(slice);
      amount += slice.length;
      progress(amount);
    }
  } else if (codec === "zstd") {
    try {
      const bytes = Uint8Array.from(atob(ZSTD_MODULE), (c) => c.charCodeAt(0));
      await readZstdChunks(chunks(256 * 1024), r, progress, bytes);
    } catch (e) {
      if (e.kind) throw e;
      RolloutWeightError("zstd");
    }
  } else {
    let decoder;
    try {
      decoder = new DecompressionStream(codec);
    } catch {
      RolloutWeightError(codec);
    }
    const input = chunks(64 * 1024);
    const stream = new ReadableStream({
      async pull(controller) {
        const { value, done } = await input.next();
        if (done) return controller.close();
        amount += value.length;
        controller.enqueue(value);
      },
    });
    const reader = stream.pipeThrough(decoder).getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      await r.write(value);
      progress(amount);
    }
  }
  const data = await r.finish();
  if (!data.known) RolloutWeightError("unknown");
  postMessage({ kind: "ok", data, codec, size });
}
function RolloutWeightError(kind) {
  const e = Error(kind);
  e.kind = kind;
  throw e;
}
self.onmessage = async (e) => {
  try {
    self.onmessage = null;
    await inspect(e.data);
  } catch (error) {
    const codes = ["crypto", "limit", "compressed", "changed", "unknown", "zstd", "gzip", "count"];
    postMessage({ kind: "fail", code: codes.includes(error.kind) ? error.kind : "read" });
  }
};
