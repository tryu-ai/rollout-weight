// Artificial bytes only. No image data or transcript is needed.
// Pipe to the CLI, or redirect to a NEW test file in an empty scratch directory.
// Default ~6.5 MiB, --large ~2.70 GiB. The repeated strings are not real images.
"use strict";
const { once } = require("node:events");
const { createHash } = require("node:crypto");
const large = process.argv.includes("--large");
const count = 3324;
const unit = large ? Math.floor((2.57 * 2 ** 30) / count / 4) * 4 : 2048;
function fake(n) {
  const p = createHash("sha256")
    .update("fixture:" + n)
    .digest("base64")
    .replace(/=/g, "");
  return "data:image/png;base64," + p.repeat(Math.ceil(unit / p.length)).slice(0, unit);
}
const items = Array.from({ length: 66 }, (_, i) =>
  JSON.stringify({ type: "input_image", image_url: fake(i) }),
);
async function write(text) {
  if (!process.stdout.write(text)) await once(process.stdout, "drain");
}
(async () => {
  await write('{"type":"session_meta","payload":{}}\n');
  await write('{"type":"response_item","payload":{"type":"function_call_output","output":"');
  if (large) {
    const block = ".".repeat(1024 * 1024);
    for (let i = 0; i < 133; i++) await write(block);
  } else await write("example");
  await write('"}}\n');
  for (let i = 0; i <= 133; i++) {
    const fields = items.slice(0, i < 40 ? 66 : i === 40 ? 33 : 7);
    const content = '{"type":"message","role":"user","content":[' + fields.join(",") + "]}";
    if (!i) await write('{"type":"response_item","payload":' + content + "}\n");
    else
      await write(
        '{"type":"compacted","payload":{"message":"","replacement_history":[' + content + "]}}\n",
      );
  }
  process.stderr.write(
    JSON.stringify({
      bytes: count * unit,
      count,
      unique: 66,
      repeats: 3258,
      repeatBytes: 3258 * unit,
      most: 134,
      histories: 133,
      unit,
    }) + "\n",
  );
})().catch(() => {
  process.exitCode = 1;
});
