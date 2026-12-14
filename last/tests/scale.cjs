// SPDX-License-Identifier: Apache-2.0
// Synthetic only. Use a pipe. Even the default creates over 300 MiB.
// The long version is 37,776,204,485 bytes before compression.
"use strict";
const { once } = require("node:events");
const json = (o) => JSON.stringify(o) + "\n";
const event = (p) => json({ type: "event_msg", payload: p });
const header =
  json({ type: "session_meta", payload: {} }) +
  event({ type: "user_message", message: "Look for an old copper umbrella." });
const last =
  event({ type: "task_started" }) +
  event({
    type: "item_completed",
    item: {
      type: "UserMessage",
      content: [{ type: "text", text: "How many tiles are still needed?" }],
    },
  }) +
  json({
    type: "response_item",
    payload: { type: "function_call_output", output: "This is not a message." },
  }) +
  event({
    type: "item_completed",
    item: {
      type: "AgentMessage",
      phase: "final_answer",
      content: [{ type: "Text", text: "17 blue tiles." }],
    },
  }) +
  event({ type: "task_complete", last_agent_message: "17 blue tiles." }) +
  event({ type: "task_started" }) +
  event({ type: "user_message", message: "And the window?" }) +
  '{"type":"event_msg","payload":{"type":"agent_message","message":"incomplete';
const length = process.argv.includes("--large") ? 37776204485 : 384 * 1024 ** 2;
const start = Buffer.from(
  '{"type":"response_item","payload":{"type":"function_call_output","output":"',
);
const end = Buffer.from('"}}\n');
function fill(size) {
  const body = Buffer.alloc(size, 65);
  start.copy(body);
  end.copy(body, size - end.length);
  return body;
}
async function send(b) {
  if (!process.stdout.write(b)) await once(process.stdout, "drain");
}
async function go() {
  await send(header);
  let n = length - Buffer.byteLength(header + last);
  const block = fill(2 * 1024 ** 2);
  while (n > block.length * 2) {
    await send(block);
    n -= block.length;
  }
  await send(fill(n));
  await send(last);
}
if (require.main === module)
  go().catch(() => {
    process.exitCode = 1;
  });
module.exports = { header, last, fill };
