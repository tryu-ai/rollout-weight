// SPDX-License-Identifier: Apache-2.0
// Only compare observations. Nothing here converts tokens to allowance or currency.
"use strict";
const Meters = (() => {
  const limits = Object.freeze({
    line: 8 * 1024 ** 2,
    decoded: 2 * 1024 ** 3,
    chunk: 256 * 1024,
    events: 60000,
    names: 256,
  });
  function fail(kind) {
    throw Object.assign(new Error(kind), { kind });
  }
  const finite = (v) => typeof v === "number" && Number.isFinite(v);
  const valid = (v) => finite(v) && v >= 0 && v <= 1000000;
  const int = (n) => Number.isSafeInteger(n) && n >= 0;
  const obj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const diff = (x, y) => Number((y - x).toFixed(9));
  // Millisecond resolution. Retain explicit offsets only, reject normalized dates.
  function clock(s) {
    if (typeof s !== "string" || s.length > 40) return null;
    let r =
      /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.\d{1,9})?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.exec(
        s,
      );
    if (!r || ((r[7].startsWith("+14:") || r[7].startsWith("-14:")) && r[7].slice(-2) !== "00"))
      return null;
    const d = +r[3],
      m = +r[2],
      y = +r[1];
    if (y < 1970 || y > 9998 || m < 1 || m > 12 || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate())
      return null;
    const x = Date.parse(s.replace(/(\.\d{3})\d+/, "$1"));
    return finite(x) ? x : null;
  }
  function tokens(info) {
    const v = info?.total_token_usage;
    if (!obj(v)) return null;
    const a = [
      v.input_tokens,
      v.cached_input_tokens,
      v.output_tokens,
      v.reasoning_output_tokens,
      v.total_tokens,
    ];
    if (!a.every(int) || a[1] > a[0] || a[3] > a[2] || a[0] + a[2] !== a[4]) return null;
    return a;
  }
  function scope(m) {
    if (!obj(m) || !valid(m.used_percent)) return null;
    // The percent is not capped at 100 in the protocol.
    const span = m.window_minutes,
      reset = m.resets_at;
    return {
      used: m.used_percent,
      minutes: int(span) && span > 0 && span <= 5259600 ? span : null,
      reset: int(reset) && reset >= 1000000000 && reset < 10000000000 ? reset : null,
    };
  }
  function ids(v, keys) {
    if (v == null || v === "") return 0;
    if (typeof v !== "string" || v.length > 160 || /[\u0000-\u001F\u007F]/u.test(v) || v.trim() !== v)
      return 0;
    if (!keys.has(v)) {
      if (keys.size >= limits.names) fail("names");
      keys.set(v, keys.size + 1);
    }
    return keys.get(v);
  }
  class Collector {
    constructor() {
      this.buffer = new Uint8Array(limits.line);
      this.end = 0;
      this.long = false;
      this.decoder = new TextDecoder("utf-8", { fatal: true });
      this.count = {
        bytes: 0,
        lines: 0,
        bad: 0,
        large: 0,
        other: 0,
        events: 0,
        blank: 0,
        noMeter: 0,
        invalid: 0,
        readings: 0,
        missingTime: 0,
        missingID: 0,
      };
      this.keys = new Map([["codex", 1]]);
      this.plans = new Map();
      this.labels = new Map();
      this.runs = 0;
      this.list = [];
    }
    write(chunk) {
      if (!(chunk instanceof Uint8Array)) fail("read");
      this.count.bytes += chunk.length;
      if (this.count.bytes > limits.decoded) fail("limit");
      let i = 0;
      while (i < chunk.length) {
        let at = chunk.indexOf(10, i);
        const end = at < 0 ? chunk.length : at;
        if (!this.long) {
          if (this.end + end - i > limits.line) this.long = true;
          else {
            this.buffer.set(chunk.subarray(i, end), this.end);
            this.end += end - i;
          }
        }
        if (at < 0) break;
        this.line();
        i = at + 1;
      }
    }
    line() {
      const c = this.count;
      c.lines++;
      const n = this.end;
      this.end = 0;
      if (this.long) {
        c.large++;
        this.long = false;
        this.runs++;
        return;
      }
      let v;
      try {
        const raw = this.decoder.decode(this.buffer.subarray(0, n));
        if (raw.trim().length === 0) {
          c.blank++;
          return;
        }
        v = JSON.parse(raw);
        if (!obj(v) || typeof v.type !== "string") throw Error();
      } catch {
        c.bad++;
        this.runs++;
        return;
      }
      if (v.type === "session_meta") {
        this.runs++;
        c.other++;
        return;
      }
      if (v.type !== "event_msg" || v.payload?.type !== "token_count") {
        c.other++;
        return;
      }
      if (++c.events > limits.events) fail("events");
      const p = v.payload,
        r = obj(p.rate_limits) ? p.rate_limits : {};
      const id = ids(r.limit_id, this.keys),
        plan = ids(r.plan_type, this.plans),
        label = ids(r.limit_name, this.labels);
      const t = clock(v.timestamp);
      const slots = [scope(r.primary), scope(r.secondary)];
      if (
        (p.rate_limits != null && !obj(p.rate_limits)) ||
        (r.primary != null && !slots[0]) ||
        (r.secondary != null && !slots[1])
      )
        c.invalid++;
      const hits = Number(!!slots[0]) + Number(!!slots[1]);
      c.readings += hits;
      if (!hits) c.noMeter++;
      if (t === null) c.missingTime++;
      if (!id && hits) c.missingID++;
      this.list.push({
        line: c.lines,
        t,
        id,
        plan,
        label,
        run: this.runs,
        slots,
        usage: tokens(p.info),
      });
    }
    finish() {
      if (this.end || this.long) this.line();
      this.buffer.fill(0);
      this.keys.clear();
      this.plans.clear();
      this.labels.clear();
      if (!this.count.events) fail("noEvents");
      return { stats: this.count, records: this.list };
    }
  }
  const status = Object.freeze([
    "same",
    "changed",
    "span",
    "slot",
    "meter",
    "unknown",
    "noReset",
    "expired",
    "time",
    "gap",
    "plan",
    "label",
    "reversal",
    "noReading",
  ]);
  function testPoint(a) {
    if (!a || !valid(a.used)) return "noReading";
    if (a.t == null || !finite(a.t)) return "time";
    if (!a.id) return "unknown";
    if (!a.minutes) return "span";
    if (!a.reset) return "noReset";
    if (a.t >= a.reset * 1000) return "expired";
    return "";
  }
  function step(a, b) {
    if (!a || !b) return "gap";
    if (a.run !== b.run) return "gap";
    if (!a.id || !b.id) return "unknown";
    if (a.id !== b.id) return "meter";
    if (a.slot !== b.slot) return "slot";
    if (a.plan !== b.plan) return "plan";
    if (a.label !== b.label) return "label";
    if (!a.minutes || a.minutes !== b.minutes) return "span";
    if (!a.reset || !b.reset) return "noReset";
    if (a.reset !== b.reset) return "changed";
    const e = testPoint(a) || testPoint(b);
    if (e) return e;
    if (b.t <= a.t) return "time";
    return "same";
  }
  function at(records, index, slot) {
    const r = records[index],
      v = r?.slots[slot];
    if (!v) return null;
    return {
      index,
      slot,
      line: r.line,
      t: r.t,
      id: r.id,
      plan: r.plan,
      label: r.label,
      run: r.run,
      ...v,
    };
  }
  function compare(records, i, first, j, last) {
    const a = at(records, i, first),
      b = at(records, j, last);
    if (!a || !b) return { code: "noReading", change: null, tokens: null };
    const checks = new Set();
    const check = (x) => {
      if (x && x !== "same") checks.add(x);
    };
    const initial = step(a, b);
    check(initial);
    check(testPoint(a));
    check(testPoint(b));
    if (i >= j) check("time");
    let counters = true,
      back = false;
    let prev = a;
    for (let n = i + 1; n <= j; n++) {
      const p = at(records, n, first);
      check(step(prev, p));
      if (prev && p && p.used < prev.used) back = true;
      prev = p;
      let x = records[n - 1].usage,
        y = records[n].usage;
      if (
        !x ||
        !y ||
        y.some((v, k) => v < x[k]) ||
        y[1] - x[1] > y[0] - x[0] ||
        y[3] - x[3] > y[2] - x[2]
      )
        counters = false;
    }
    const code = checks.size ? [...checks][0] : back ? "reversal" : "same";
    const change = checks.size ? null : diff(a.used, b.used);
    const tokens =
      counters && !checks.size ? records[j].usage.map((v, n) => v - records[i].usage[n]) : null;
    return { code, all: [...checks], change, tokens };
  }
  // Maxima are between consecutive observations in the *same file*.
  // Never skip a switch, gap, or unknown epoch to obtain a larger difference.
  function overview(records) {
    const ids = new Set(),
      minutes = new Set(),
      groups = new Map();
    let best = null,
      split = null,
      first = null,
      previous = null,
      second = null;
    const counts = {};
    for (let i = 0; i < records.length; i++)
      for (let s = 0; s < 2; s++) {
        let b = at(records, i, s);
        if (!b) continue;
        if (first && !second && first.index !== i) second = b;
        first ??= b;
        if (b.id) ids.add(b.id);
        if (b.minutes) minutes.add(b.minutes);
        const key = [b.id, b.slot, b.minutes].join("-");
        if (!groups.has(key)) groups.set(key, { start: b, last: b, number: 0 });
        let g = groups.get(key);
        g.number++;
        g.last = b;
        const a = at(records, i - 1, s);
        if (!a) continue;
        const code = step(a, b);
        counts[code] = (counts[code] || 0) + 1;
        if (code === "same") {
          const change = diff(a.used, b.used);
          if (!best || change > best.change) best = { a, b, change };
        } else if (!split || (code === "meter" && split.code !== "meter")) split = { a, b, code };
        previous = { a, b };
      }
    return {
      ids: ids.size,
      minutes: [...minutes],
      groups: [...groups.values()],
      best,
      split,
      focus:
        split ||
        best ||
        previous ||
        (second ? { a: first, b: second } : first ? { a: first, b: null } : null),
      counts,
    };
  }
  function byHand(left, right, match, reset) {
    const read = (x) => {
      let t = String(x.raw).trim();
      if (!/^(?:\d{1,7}(?:\.\d{1,6})?|\.\d{1,6})$/.test(t)) return null;
      let v = Number(t);
      if (!valid(v) || (x.left && v > 100)) return null;
      return x.left ? diff(v, 100) : v;
    };
    const a = read(left),
      b = read(right);
    const code =
      a == null || b == null
        ? "noReading"
        : match !== "yes"
          ? match === "no"
            ? "meter"
            : "unknown"
          : reset !== "yes"
            ? reset === "no"
              ? "changed"
              : "noReset"
            : b < a
              ? "reversal"
              : "same";
    return { a, b, code, change: code === "same" || code === "reversal" ? diff(a, b) : null };
  }
  return { Collector, limits, fail, clock, at, step, testPoint, compare, overview, byHand, status };
})();
if (typeof module !== "undefined" && module.exports) module.exports = Meters;
