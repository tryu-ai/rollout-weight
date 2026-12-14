/* SPDX-License-Identifier: Apache-2.0
   The reader deliberately has no filesystem or network access.
   Input: Uint8Array chunks. Output: fixed labels, counters and bounded bins. */
"use strict";
const RolloutWeight = (() => {
  const BLOCK = 128 * 1024,
    SLICE = 1024 * 1024;
  const KEYS = new Set([
    "payload",
    "type",
    "images",
    "image_url",
    "audio_url",
    "file_id",
    "replacement_history",
  ]);
  const TYPES = new Set([
    "session_meta",
    "turn_context",
    "token_usage_record",
    "response_item",
    "event_msg",
    "compacted",
    "retained_context",
    "dynamic_tools_updated",
    "inter_agent_communication",
    "inter_agent_communication_metadata",
    "world_state",
    "security_risk_score",
    "realtime_item",
  ]);
  const OUTPUTS = new Set([
    "function_call_output",
    "custom_tool_call_output",
    "tool_search_output",
    "local_shell_call_output",
    "computer_call_output",
  ]);
  const MAX_MEDIA = 300000,
    MAX_LINE_MEDIA = 50000,
    MAX_DEPTH = 256,
    MAX_BYTES = 64 * 1024 ** 3;
  const isB64 = new Uint8Array(256);
  for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/")
    isB64[c.charCodeAt(0)] = 1;
  function failure(code) {
    const e = new Error(code);
    e.kind = code;
    throw e;
  }
  const blank = () => ({ count: 0, bytes: 0 });
  const bin = () => ({ lines: 0, bytes: 0, checkpoint: 0, first: 0, repeat: 0 });
  const counts = () => ({
    count: 0,
    unique: 0,
    bytes: 0,
    repeats: 0,
    repeatBytes: 0,
    history: 0,
    historyBytes: 0,
    repeatHistory: 0,
    repeatHistoryBytes: 0,
    most: 0,
    tiedForMost: 0,
    everyHistory: 0,
    historyRows: 0,
    repeatRows: 0,
    excluded: 0,
  });
  const createReport = () => ({
    format: "rollout-weight/2",
    bytes: 0,
    lines: 0,
    largest: 0,
    known: 0,
    imageReferences: 0,
    groups: {
      checkpoint: blank(),
      tools: blank(),
      responses: blank(),
      events: blank(),
      state: blank(),
      other: blank(),
      invalid: blank(),
      empty: blank(),
    },
    images: counts(),
    audio: counts(),
    media: counts(),
    bins: [],
    linesPerBin: 1,
  });
  function putBin(out, bytes, checkpoint, first, repeat) {
    const bins = out.bins;
    if (!bins.length || bins[bins.length - 1].lines === out.linesPerBin) {
      if (bins.length === 64) {
        for (let i = 0; i < 32; i++) {
          const a = bins[2 * i],
            b = bins[2 * i + 1];
          for (const k in a) a[k] += b[k];
          bins[i] = a;
        }
        out.linesPerBin *= 2;
        bins.length = 32;
      }
      bins.push(bin());
    }
    const v = bins[bins.length - 1];
    v.lines++;
    v.bytes += bytes;
    v.first += first;
    v.repeat += repeat;
    if (checkpoint) v.checkpoint++;
  }
  function category(line) {
    if (line.bad) return "invalid";
    if (!line.started) return "empty";
    if (!line.payload || !TYPES.has(line.type)) return "other";
    switch (line.type) {
      case "compacted":
        return "checkpoint";
      case "response_item":
        return OUTPUTS.has(line.subtype) ? "tools" : "responses";
      case "event_msg":
        return "events";
      default:
        return "state";
    }
  }
  function collect(out, line, seen, maxMedia) {
    const kind = category(line),
      c = out.groups[kind];
    c.bytes += line.bytes;
    c.count++;
    out.bytes += line.bytes;
    out.lines++;
    out.largest = Math.max(out.largest, line.bytes);
    let first = 0,
      repeat = 0;
    if (!["other", "invalid", "empty"].includes(kind)) {
      out.known++;
      out.imageReferences += line.imageReferences;
      out.images.excluded += line.excluded;
      out.audio.excluded += line.audioExcluded;
      out.media.excluded += line.excluded + line.audioExcluded;
      if (out.unclassified !== undefined) {
        // A candidate string can be neither inline media nor a malformed
        // media data URL. Its content and destination are never reported.
        const rest = line.fields - line.candidates.length - line.excluded - line.audioExcluded;
        if (rest < 0) failure("count");
        out.unclassified += rest;
      }
      let historyMask = 0,
        repeatMask = 0;
      for (const item of line.candidates) {
        if (out.media.count >= maxMedia) failure("limit");
        // Separate the two families even when the encoded text is identical.
        const bit = item.audio ? 2 : 1,
          detail = item.audio ? out.audio : out.images;
        const key = bit + "|" + item.n + "|" + item.parts.join("");
        let entry = seen.get(key);
        if (!entry) {
          entry = { n: 0, lastHistory: 0, rows: 0, audio: item.audio, size: item.n };
          seen.set(key, entry);
        }
        const copies = ++entry.n;
        const history = kind === "checkpoint" && item.inside;
        if (history && entry.lastHistory !== out.lines) {
          historyMask |= bit;
          entry.lastHistory = out.lines;
          entry.rows++;
        }
        if (copies > 1) {
          repeatMask |= bit;
          repeat += item.n;
        } else first += item.n;
        for (const m of [out.media, detail]) {
          m.count++;
          m.bytes += item.n;
          m.most = Math.max(copies, m.most);
          if (history) {
            m.history++;
            m.historyBytes += item.n;
          }
          if (copies > 1) {
            m.repeats++;
            m.repeatBytes += item.n;
            if (history) {
              m.repeatHistory++;
              m.repeatHistoryBytes += item.n;
            }
          } else m.unique++;
        }
      }
      if (historyMask) out.media.historyRows++;
      if (repeatMask) out.media.repeatRows++;
      if (historyMask & 1) out.images.historyRows++;
      if (historyMask & 2) out.audio.historyRows++;
      if (repeatMask & 1) out.images.repeatRows++;
      if (repeatMask & 2) out.audio.repeatRows++;
    }
    putBin(out, line.bytes, kind === "checkpoint", first, repeat);
  }

  // Whole-file identity isn't required. For a single payload, compare its length
  // and the ordered SHA-256 digests of fixed-size blocks, ignoring chunk splits.
  // Only bytes inside matching JSON strings reach Web Crypto. Never decode media.
  class Fingerprints {
    constructor() {
      this.scratch = new Uint8Array(BLOCK);
      this.pending = [];
      this.bytes = 0;
    }
    begin(inside, audio) {
      this.payload = { n: 0, inside, audio, parts: [] };
      this.pad = 0;
      this.at = 0;
      this.invalid = false;
    }
    push(c) {
      if (this.invalid) return;
      if (c === 61) {
        if (++this.pad > 2) this.invalid = true;
      } else if (!isB64[c] || this.pad) this.invalid = true;
      if (!this.invalid) {
        this.scratch[this.at++] = c;
        this.payload.n++;
        if (this.at === BLOCK) this.schedule();
      }
    }
    schedule() {
      const buf = this.scratch.subarray(0, this.at);
      const list = this.payload.parts,
        i = list.push("") - 1;
      if (!globalThis.crypto?.subtle) failure("crypto");
      // digest() takes a copy of the selected view before returning.
      const job = globalThis.crypto.subtle.digest("SHA-256", buf).then((d) => {
        const view = new DataView(d);
        let key = "";
        for (let n = 0; n < 32; n += 4) key += view.getUint32(n).toString(16).padStart(8, "0");
        list[i] = key;
      });
      this.pending.push(job);
      this.bytes += this.at;
      this.at = 0;
    }
    finish() {
      const n = this.payload.n;
      const valid = !this.invalid && n > 0 && n % 4 !== 1 && (!this.pad || n % 4 === 0);
      if (valid && this.at) this.schedule();
      const p = valid ? this.payload : null;
      this.payload = null;
      return p;
    }
    async settle() {
      const batch = this.pending;
      this.pending = [];
      this.bytes = 0;
      if (batch.length) await Promise.all(batch);
    }
    clear() {
      this.scratch.fill(0);
      this.payload = null;
    }
  }
  // Object states: first/key, colon, value, after. Array: first/value, after.
  // At most a short, bounded prefix of keys, type names and URI headers is examined.
  const newLine = () => ({
    bytes: 0,
    bad: false,
    started: false,
    done: false,
    type: "",
    subtype: "",
    payload: false,
    candidates: [],
    fields: 0,
    imageReferences: 0,
    audioExcluded: 0,
    excluded: 0,
  });
  const white = (c) => c === 32 || c === 9 || c === 13;
  const digit = (c) => c >= 48 && c <= 57;
  function numberStep(st, c) {
    if (digit(c)) {
      if (st === 0) return c === 48 ? 1 : 2;
      if (st === 2) return 2;
      if (st === 3 || st === 4) return 4;
      if (st === 5 || st === 6 || st === 7) return 7;
    }
    if ((st === 1 || st === 2) && c === 46) return 3;
    if ((st === 1 || st === 2 || st === 4) && (c === 101 || c === 69)) return 5;
    if (st === 5 && (c === 43 || c === 45)) return 6;
    return -1;
  }
  const numberOK = (s) => s === 1 || s === 2 || s === 4 || s === 7;
  const S = 34,
    U = 92;
  class Reader {
    constructor(mergeFile = null) {
      // A multi-file comparison consumes the in-memory key counts once,
      // immediately before clearing them. They never enter either report.
      this.mergeFile = mergeFile;
      this.maxMedia = mergeFile ? 1000000 : MAX_MEDIA;
      this.f = new Fingerprints();
      this.stack = [];
      this.mode = 0;
      this.row = newLine();
      this.report = createReport();
      if (mergeFile) this.report.unclassified = 0;
      this.seen = new Map();
      this.queue = [];
      this.offset = 0;
      this.bom = 0;
    }
    malformed() {
      this.row.bad = true;
    }
    startString(kind, inside) {
      if (kind === 4 || kind === 6) this.row.fields++;
      this.kind = kind;
      this.inside = inside;
      this.mode = 1;
      this.text = "";
      this.escape = 0;
      this.utf = 0;
      this.inMedia = false;
      this.unicode = 0;
    }
    capture(c) {
      if (this.inMedia) {
        this.f.push(c);
        return;
      }
      // Only presence matters. Never construct, fingerprint or compare a file ID.
      if (this.kind === 8) {
        this.stack[this.stack.length - 1].hasFileId = true;
        this.kind = 0;
        return;
      }
      if (!this.kind || this.kind === 5) return;
      if (c > 127 || this.text.length >= 96) {
        this.kind = this.kind === 1 ? 5 : 0;
        this.text = "";
        return;
      }
      this.text += String.fromCharCode(c);
      if (this.kind === 4 || this.kind === 6) {
        if (this.text.length === 5 && this.text.toLowerCase() !== "data:") {
          this.kind = 0;
          return;
        }
        if (c === 44) {
          const audio = this.kind === 6;
          const valid = audio
            ? /^data:audio\/[a-z0-9.+-]+;base64,$/i.test(this.text)
            : /^data:image\/[a-z0-9.+-]+;base64,$/i.test(this.text);
          if (valid) {
            this.f.begin(this.inside, audio);
            this.inMedia = true;
          } else {
            if (/^data:(?:image|audio)\//i.test(this.text)) this.exclude();
            this.kind = 0;
          }
        }
      }
    }
    exclude() {
      if (this.kind === 6) this.row.audioExcluded++;
      else this.row.excluded++;
    }
    endString() {
      const value = this.text;
      if (this.inMedia) {
        const p = this.f.finish();
        if (p) {
          if (this.row.candidates.length === MAX_LINE_MEDIA) failure("limit");
          this.row.candidates.push(p);
        } else this.exclude();
      } else if (this.kind === 1 || this.kind === 5) {
        const top = this.stack[this.stack.length - 1];
        top.key = KEYS.has(value) ? value : "";
        // Only duplicate tracked keys are rejected; user-defined keys are never retained.
        if (top.key) {
          if (top.keys.has(value)) return this.malformed();
          top.keys.add(value);
        }
        top.state = "colon";
      } else if (this.kind === 2) this.row.type = TYPES.has(value) ? value : "";
      else if (this.kind === 3 || this.kind === 7) {
        if (this.kind === 3) this.row.subtype = OUTPUTS.has(value) ? value : "";
        if (value === "input_image") this.stack[this.stack.length - 1].imageInput = true;
      } else if ((this.kind === 4 || this.kind === 6) && /^data:(?:audio|image)\//i.test(value))
        this.exclude();
      this.mode = 0;
      this.text = "";
    }
    stringByte(c) {
      if (this.utf) {
        if (c < this.lo || c > this.hi) return this.malformed();
        this.lo = 128;
        this.hi = 191;
        this.utf--;
        return;
      }
      if (this.escape === 1) {
        this.escape = 0;
        if (c === 117) {
          this.escape = 5;
          this.unicode = 0;
          return;
        }
        if (c === U || c === S || c === 47) return this.capture(c);
        if (c === 98 || c === 102 || c === 110 || c === 114 || c === 116) return this.capture(0);
        return this.malformed();
      }
      if (this.escape) {
        const v = digit(c) ? c - 48 : c >= 65 && c <= 70 ? c - 55 : c >= 97 && c <= 102 ? c - 87 : -1;
        if (v < 0) return this.malformed();
        this.unicode = 16 * this.unicode + v;
        if (--this.escape === 1) {
          this.escape = 0;
          this.capture(this.unicode);
        }
        return;
      }
      if (c === S) return this.endString();
      if (c === U) {
        this.escape = 1;
        return;
      }
      if (c < 32) return this.malformed();
      if (c >= 128) {
        if (c < 194 || c > 244) return this.malformed();
        this.utf = c < 224 ? 1 : c < 240 ? 2 : 3;
        this.lo = c === 224 ? 160 : c === 240 ? 144 : 128;
        this.hi = c === 237 ? 159 : c === 244 ? 143 : 191;
      }
      this.capture(c);
    }

    lex(c) {
      if (this.mode === 1) {
        this.stringByte(c);
        return;
      }
      if (this.mode === 2) {
        const n = numberStep(this.num, c);
        if (n >= 0) {
          this.num = n;
          return;
        }
        if (!numberOK(this.num)) return this.malformed();
        this.mode = 0;
      } else if (this.mode === 3) {
        if (c !== this.literal.charCodeAt(this.at++)) return this.malformed();
        if (this.at === this.literal.length) this.mode = 0;
        return;
      }
      if (white(c)) return;
      const arr = this.stack,
        depth = arr.length,
        p = arr[depth - 1],
        record = this.row;
      if (!p) {
        if (record.started) return this.malformed();
        record.started = true;
      } else {
        const end = p.array ? 93 : 125;
        if (p.state === "first" || p.state === "after") {
          if (c === end) {
            // Match only sibling fields in a single input_image object, in either order.
            if (p.imageInput && p.hasFileId) record.imageReferences++;
            arr.pop();
            return;
          }
          if (p.state === "after") {
            if (c !== 44) return this.malformed();
            p.state = p.array ? "value" : "key";
            return;
          }
          p.state = p.array ? "value" : "key";
        }
        if (p.state === "key") {
          if (c !== S) return this.malformed();
          this.startString(1, false);
          return;
        }
        if (p.state === "colon") {
          if (c !== 58) return this.malformed();
          p.state = "value";
          return;
        }
        p.state = "after";
      }
      const k = p && !p.array ? p.key : "";
      if (c === 123 || c === 91) {
        if (depth >= MAX_DEPTH) return this.malformed();
        const payload = depth === 1 && k === "payload" && c === 123;
        if (payload) record.payload = true;
        const inside = !!(p?.inside || (p?.payload && k === "replacement_history" && c === 91));
        arr.push({
          array: c === 91,
          slot: k,
          payload,
          inside,
          inPayload: !!(payload || p?.inPayload),
          imageInput: false,
          hasFileId: false,
          key: "",
          keys: c === 91 ? null : new Set(),
          state: "first",
        });
        return;
      }
      if (c === S) {
        const image = p?.inPayload && (k === "image_url" || (p.array && p.slot === "images"));
        let kind = 0;
        if (image) kind = 4;
        else if (p?.inPayload && k === "audio_url") kind = 6;
        else if (k === "type" && depth === 1) kind = 2;
        else if (k === "type" && p?.payload) kind = 3;
        else if (k === "type" && p?.inPayload) kind = 7;
        else if (k === "file_id" && p?.inPayload) kind = 8;
        return this.startString(kind, !!p?.inside);
      }
      if (c === 45 || digit(c)) {
        this.mode = 2;
        this.num = c === 45 ? 0 : c === 48 ? 1 : 2;
        return;
      }
      if (c === 116 || c === 102 || c === 110) {
        this.mode = 3;
        this.literal = c === 116 ? "true" : c === 102 ? "false" : "null";
        this.at = 1;
        return;
      }
      this.malformed();
    }
    newline() {
      const row = this.row;
      if (this.stack.length || !(this.mode === 0 || (this.mode === 2 && numberOK(this.num))))
        row.bad = true;
      if (row.candidates.length || this.queue.length) this.queue.push(row);
      else collect(this.report, row, this.seen, this.maxMedia);
      this.row = newLine();
      this.stack.length = 0;
      this.mode = 0;
      this.text = "";
      this.inMedia = false;
      this.f.payload = null;
    }
    async flush() {
      await this.f.settle();
      for (const r of this.queue) collect(this.report, r, this.seen, this.maxMedia);
      this.queue.length = 0;
    }
    async write(buf) {
      if (!(buf instanceof Uint8Array)) failure("input");
      if (this.offset + buf.byteLength > MAX_BYTES) failure("limit");
      for (let from = 0; from < buf.length; from += SLICE) {
        const until = Math.min(buf.length, from + SLICE);
        for (let i = from; i < until; i++) {
          const c = buf[i];
          this.row.bytes++;
          if (this.offset < 3 && this.bom === this.offset) {
            if (c === [239, 187, 191][this.offset]) {
              this.bom++;
              this.offset++;
              continue;
            }
            if (this.bom > 0) this.row.bad = true;
            this.bom = -1;
          }
          this.offset++;
          if (c === 10) {
            this.newline();
            if (this.queue.length >= 2048) await this.flush();
            continue;
          }
          if (this.row.bad) continue;
          if (this.mode === 1 && !this.escape && !this.utf) {
            // Skip long text and base64 runs without allocating a JS string for the line.
            let j = i;
            if (this.inMedia) {
              let at = this.f.at;
              const final = Math.min(until, i + BLOCK - at);
              while (j < final && isB64[buf[j]]) j++;
              if (j > i) {
                this.f.scratch.set(buf.subarray(i, j), at);
                this.f.at += j - i;
                this.f.payload.n += j - i;
                if (this.f.pad) this.f.invalid = true;
                if (this.f.at === BLOCK) this.f.schedule();
              }
            } else if (!this.kind) {
              while (j < until) {
                const v = buf[j];
                if (v < 32 || v === S || v === U || v >= 128) break;
                j++;
              }
            }
            if (j > i) {
              this.row.bytes += j - i - 1;
              this.offset += j - i - 1;
              i = j - 1;
              continue;
            }
          }
          this.lex(c);
          if (this.f.pending.length >= 256) await this.flush();
        }
        await this.flush();
      }
    }
    async finish() {
      if (this.bom > 0 && this.bom < 3) this.row.bad = true;
      if (this.row.bytes) this.newline();
      await this.flush();
      const out = this.report;
      const checkpoints = out.groups.checkpoint.count;
      for (const v of this.seen.values()) {
        for (const m of [out.media, v.audio ? out.audio : out.images]) {
          if (v.n === m.most) m.tiedForMost++;
          if (checkpoints && v.rows === checkpoints) m.everyHistory++;
        }
      }
      try {
        if (
          out.bytes !== this.offset ||
          out.media.bytes > out.bytes ||
          out.images.bytes + out.audio.bytes !== out.media.bytes
        )
          failure("count");
        if (this.mergeFile) this.mergeFile(this.seen, out);
        return out;
      } finally {
        this.seen.clear();
        this.f.clear();
      }
    }
  }
  return Object.freeze({ Reader, BLOCK, SLICE, MAX_BYTES });
})();
if (typeof module !== "undefined" && module.exports) module.exports = RolloutWeight;
