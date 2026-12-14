// SPDX-License-Identifier: Apache-2.0
"use strict";

// Only display-message events are eligible. Do not fall back to model input,
// response_item, task_complete, tool results, or nested checkpoint histories.
const LastMessages = (() => {
  const M = 1024 * 1024;
  const limits = Object.freeze({
    tail: 8 * M,
    chunk: M,
    line: M,
    message: 96 * 1024,
    keep: 80,
    text: M,
    decoded: 64 * 1024 * M,
    query: 120,
  });
  const object = (x) =>
    x !== null && typeof x === "object" && !Array.isArray(x);
  const is = (o, key) => Object.prototype.hasOwnProperty.call(o, key);
  const fail = (kind) => {
    const e = new Error(kind);
    e.kind = kind;
    throw e;
  };

  // JSON.parse uses last-key-wins. Reject ambiguous keys in a candidate event,
  // including different escapes for the same name. Input is already valid JSON.
  function unambiguous(s) {
    const stack = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === "{") {
        stack.push(new Set());
        if (stack.length > 128) return false;
      } else if (c === "}") stack.pop();
      else if (c === '"') {
        const start = i;
        while (++i < s.length && s[i] !== '"') if (s[i] === "\\") i++;
        let j = i + 1;
        while (j < s.length && " \r\n\t".includes(s[j])) j++;
        if (s[j] === ":") {
          const key = JSON.parse(s.slice(start, i + 1)),
            keys = stack[stack.length - 1];
          if (!keys || keys.has(key) || keys.size >= 4096) return false;
          keys.add(key);
        }
      }
    }
    return true;
  }
  function renderText(t) {
    // Keep text inert. Make terminal and bidirectional overrides visible.
    return t
      .replace(/\r\n?/g, "\n")
      .replace(
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu,
        (c) =>
          "[U+" +
          c.charCodeAt(0).toString(16).padStart(4, "0").toUpperCase() +
          "]",
      );
  }
  function extract(p) {
    const kind = p.type;
    let author,
      sub,
      body,
      omitted = false,
      style;
    if (kind === "item_completed") {
      const item = p.item;
      if (!object(item) || !["UserMessage", "AgentMessage"].includes(item.type))
        return;
      if (!Array.isArray(item.content) || item.content.length > 4096)
        return false;
      sub = item;
      style = "item";
      author = item.type === "UserMessage" ? "user" : "agent";
      const target = author === "user" ? "text" : "Text";
      const parts = [];
      for (const part of item.content) {
        if (!object(part) || typeof part.type !== "string") return false;
        if (part.type === target) {
          if (typeof part.text !== "string") return false;
          parts.push(part.text);
        } else omitted = true;
      }
      body = parts.join("\n");
    } else if (kind === "user_message" || kind === "agent_message") {
      author = kind === "user_message" ? "user" : "agent";
      sub = p;
      body = p.message;
      style = "legacy";
      omitted = [
        "images",
        "local_images",
        "file_ids",
        "audio",
        "local_audio",
        "audio_file_ids",
      ].some((k) => Array.isArray(p[k]) && p[k].length);
    } else return;
    if (
      typeof body !== "string" ||
      !body.trim() ||
      body.length > limits.message ||
      sub.moderation != null ||
      p.moderation != null ||
      sub.moderated === true ||
      p.moderated === true
    )
      return false;
    if (typeof body.isWellFormed === "function" && !body.isWellFormed())
      return false;
    const phase = sub.phase;
    if (
      author === "agent" &&
      phase != null &&
      !["commentary", "final_answer", "partial_answer"].includes(phase)
    )
      return false;
    if (phase === "commentary") author = "progress";
    else if (phase === "partial_answer") author = "partial";
    else if (phase === "final_answer") author = "final";
    const text = renderText(body);
    if (text.length > limits.message) return false;
    return { author, style, omitted, text };
  }

  class Collector {
    constructor(query = "", skip = false, base = 0) {
      if (typeof query !== "string" || query.length > limits.query)
        fail("query");
      this.query = query.trim().toLowerCase();
      this.buffer = new Uint8Array(limits.line);
      this.v = 0;
      this.large = false;
      this.skip = skip;
      this.offset = base;
      this.start = base;
      this.characters = 0;
      this.items = [];
      this.decode = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
      this.count = {
        lines: 0,
        bad: 0,
        large: 0,
        skipped: 0,
        reset: 0,
        removed: 0,
        events: 0,
        found: 0,
        hits: 0,
        dropped: 0,
        lastTurn: "unknown",
        edge: skip,
        bytes: 0,
        unterminated: false,
      };
    }
    fence() {
      this.count.reset++;
      this.count.removed += this.count.found;
      this.count.found =
        this.count.hits =
        this.count.dropped =
        this.characters =
          0;
      this.items.length = 0;
      this.count.lastTurn = "unknown";
    }
    record(raw) {
      const c = this.count;
      let row, s;
      try {
        s = this.decode.decode(raw);
        if (!this.start && s.charCodeAt(0) === 0xfeff) s = s.slice(1);
        row = JSON.parse(s);
      } catch {
        c.bad++;
        return;
      }
      if (
        !object(row) ||
        !object(row.payload) ||
        typeof row.type !== "string"
      ) {
        c.bad++;
        return;
      }
      if (row.type === "session_meta") {
        if (this.items.length || c.found) this.fence();
        return;
      }
      if (row.type !== "event_msg") return;
      const p = row.payload;
      c.events++;
      if (
        p.type === "thread_rolled_back" ||
        p.type === "turn_moderation_metadata" ||
        p.type === "safety_buffering"
      ) {
        this.fence();
        return;
      }
      if (p.type === "task_started" || p.type === "turn_started")
        c.lastTurn = "started";
      if (p.type === "task_complete" || p.type === "turn_complete")
        c.lastTurn = "done";
      if (p.type === "turn_aborted") c.lastTurn = "stopped";
      const v = extract(p);
      if (v === undefined) return;
      if (!v || row.moderation != null || !unambiguous(s)) {
        c.skipped++;
        return;
      }
      c.found++;
      if (this.query && !v.text.toLowerCase().includes(this.query)) return;
      c.hits++;
      // Copy only the chosen text. Avoid retaining the original record via a substring.
      v.text = JSON.parse(JSON.stringify(v.text));
      this.items.push({ ...v, offset: this.start });
      this.characters += v.text.length;
      while (this.items.length > limits.keep || this.characters > limits.text) {
        this.characters -= this.items.shift().text.length;
        c.dropped++;
      }
    }
    endLine() {
      if (this.skip) this.skip = false;
      else {
        this.count.lines++;
        if (this.large) this.count.large++;
        else this.record(this.buffer.subarray(0, this.v));
      }
      this.v = 0;
      this.large = false;
      this.start = this.offset;
    }
    write(buf) {
      if (!(buf instanceof Uint8Array)) fail("read");
      if (this.count.bytes + buf.length > limits.decoded) fail("limit");
      this.count.bytes += buf.length;
      let i = 0;
      while (i < buf.length) {
        const stop = buf.indexOf(10, i);
        const end = stop === -1 ? buf.length : stop;
        if (!this.skip && !this.large) {
          if (this.v + end - i > limits.line) this.large = true;
          else {
            this.buffer.set(buf.subarray(i, end), this.v);
            this.v += end - i;
          }
        }
        this.offset += end - i;
        if (stop < 0) break;
        this.offset++;
        this.endLine();
        i = stop + 1;
      }
    }
    finish() {
      if (this.v || this.large || this.skip) {
        this.count.unterminated = true;
        this.endLine();
      }
      return { stats: this.count, items: this.items };
    }
  }
  return { Collector, limits, fail };
})();
if (typeof module !== "undefined" && module.exports)
  module.exports = LastMessages;
