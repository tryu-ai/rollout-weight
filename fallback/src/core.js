/* Apache-2.0. A row is a request, and an escalation replaces the first answer. */
const Bill = (() => {
  "use strict";
  const NANO = 1000000000n,
    SCALE = 100n * NANO,
    MAX = 100000,
    LENGTH = 8 * 1024 * 1024;
  const limit = 10n ** 21n;
  class Problem extends Error {
    constructor(code, line = 0, key = "") {
      super([code, line || "", key].filter(Boolean).join(" "));
      Object.assign(this, { code, line, key });
    }
  }
  const insist = (ok, code, line, key) => {
    if (!ok) throw new Problem(code, line, key);
  };
  const cost = (text, i, k) => {
    insist(/^(?:\d{1,12}(?:\.\d{1,9})?|\.\d{1,9})$/.test(text), "amount", i, k);
    const [left, right = ""] = text.split(".");
    return BigInt(left || 0) * NANO + BigInt(right.padEnd(9, "0"));
  };
  function mark(text, i, k) {
    if (text === "") return 2;
    if (/^(1|true)$/i.test(text)) return 1;
    if (/^(0|false)$/i.test(text)) return 0;
    throw new Problem("mark", i, k);
  }
  function tokens(text) {
    insist(
      typeof text === "string" &&
        text.length <= LENGTH &&
        new TextEncoder().encode(text).length <= LENGTH,
      "size",
    );
    text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    insist(
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffd\u202a-\u202e\u2066-\u2069\ufeff]/.test(text),
      "encoding",
    );
    const top = text.split("\n", 1)[0] || text.match(/[^\n]+/)?.[0] || "";
    const sep = top.includes("\t") ? "\t" : ",";
    const rows = [];
    let field = "",
      fields = [],
      state = 0,
      line = 1;
    const fieldDone = () => {
      insist(field.length <= 512 && fields.length < 10, "field", line);
      fields.push(field.trim());
      field = "";
      state = 0;
    };
    for (let j = 0; j <= text.length; j++) {
      insist(field.length <= 512, "field", line);
      const ch = j === text.length ? "\n" : text[j];
      if (state === 1) {
        if (ch === '"') {
          if (text[j + 1] === '"') {
            field += '"';
            j++;
          } else state = 2;
        } else {
          insist(ch !== "\n", "quote", line);
          field += ch;
        }
      } else if (ch === sep || ch === "\n") {
        fieldDone();
        if (ch === "\n") {
          if (fields.length !== 1 || fields[0] !== "") rows.push([line, fields]);
          fields = [];
          line++;
          insist(rows.length <= MAX + 1, "length");
        }
      } else if (ch === '"') {
        insist(!field.length && state === 0, "quote", line);
        state = 1;
      } else {
        insist(state === 0, "quote", line);
        field += ch;
      }
    }
    insist(state !== 1 && rows.length >= 2, "empty");
    return rows;
  }
  const primary = [
    "id",
    "first_cost",
    "retry",
    "first_ok",
    "base_cost",
    "base_ok",
    "check_cost",
    "group",
  ];
  const extra = ["id", "base_cost", "base_ok"];
  function parse(text, kind = "first") {
    const cells = tokens(text);
    const isFirst = kind === "first";
    const cols = isFirst ? primary : extra;
    const [top, header] = cells.shift();
    const keys = header.map((t) => t.toLowerCase());
    insist(new Set(keys).size === keys.length && keys.every((k) => cols.includes(k)), "header", top);
    for (const k of isFirst ? primary.slice(0, 3) : extra.slice(0, 2))
      insist(keys.includes(k), "required", top, k);
    const seen = new Set(),
      groups = new Set();
    const out = [];
    for (const [i, parts] of cells) {
      insist(parts.length === keys.length, "width", i);
      const read = (k) => parts[keys.indexOf(k)] ?? "";
      const id = read("id"),
        group = read("group");
      insist(id.length > 0 && id.length <= 160, "id", i);
      insist(group.length <= 96, "group", i);
      groups.add(group);
      insist(groups.size <= 128, "groups", i);
      insist(!seen.has(id), "duplicate", i);
      seen.add(id);
      const raw = read("base_cost");
      const row = {
        id,
        group,
        i,
        bCost: raw === "" ? null : cost(raw, i, "base_cost"),
        bOK: mark(read("base_ok"), i, "base_ok"),
      };
      if (isFirst) {
        row.mode = mark(read("retry"), i, "retry");
        insist(row.mode !== 2, "gate", i);
        row.aCost = cost(read("first_cost"), i, "first_cost");
        row.aOK = mark(read("first_ok"), i, "first_ok");
        row.fee = keys.includes("check_cost") ? cost(read("check_cost"), i, "check_cost") : 0n;
      } else insist(row.bCost !== null, "amount", i, "base_cost");
      out.push(row);
    }
    return out;
  }
  function read(first, second = null) {
    const items = parse(first),
      ids = new Map(items.map((x) => [x.id, x]));
    if (second !== null) {
      let rest;
      try {
        rest = parse(second, "base");
      } catch (e) {
        e.source = 2;
        throw e;
      }
      for (const row of rest) {
        const q = ids.get(row.id);
        if (!q) throw Object.assign(new Problem("extra", row.i), { source: 2 });
        if (q.bCost !== null && q.bCost !== row.bCost)
          throw Object.assign(new Problem("conflict", row.i, "base_cost"), { source: 2 });
        if (row.bOK !== 2) {
          if (q.bOK !== 2 && q.bOK !== row.bOK)
            throw Object.assign(new Problem("conflict", row.i, "base_ok"), { source: 2 });
          q.bOK = row.bOK;
        }
        q.bCost = row.bCost;
      }
    }
    for (const row of items) insist(!row.mode || row.bCost !== null, "retry", row.i);
    return items;
  }
  const blank = () => ({
    count: Array(27).fill(0),
    first: 0n,
    checks: 0n,
    base: [0n, 0n, 0n],
    missing: 0,
  });
  const label = (x) => Number.isInteger(x) && x >= 0 && x <= 2;
  const amount = (x) => typeof x === "bigint" && x >= 0n && x < limit;
  function sum(rows) {
    insist(rows.length > 0 && rows.length <= MAX, "length");
    const t = blank();
    for (const r of rows) {
      insist(label(r.mode) && label(r.aOK) && label(r.bOK) && amount(r.aCost) && amount(r.fee), "row");
      insist(r.mode !== 2 || (r.aOK === 2 && r.aCost === 0n && r.fee === 0n), "row");
      t.count[r.mode * 9 + r.aOK * 3 + r.bOK]++;
      t.first += r.aCost;
      t.checks += r.fee;
      if (r.bCost === null) {
        insist(!r.mode, "row");
        t.missing++;
      } else {
        insist(amount(r.bCost), "row");
        t.base[r.mode] += r.bCost;
      }
    }
    return t;
  }
  const range = () => [0, 0];
  function quality(t) {
    const q = {
      baseline: range(),
      actual: range(),
      won: range(),
      lost: range(),
      delta: range(),
      both: 0,
      neither: 0,
      unclear: 0,
      counts: [0, 0, 0],
    };
    for (let c = 0; c < 27; c++) {
      const n = t.count[c];
      if (!n) continue;
      const mode = Math.floor(c / 9),
        a = Math.floor(c / 3) % 3,
        b = c % 3,
        x = mode ? b : a;
      q.counts[mode] += n;
      const add = (arr, lo, hi) => {
        arr[0] += lo ? n : 0;
        arr[1] += hi ? n : 0;
      };
      add(q.baseline, b === 1, b !== 0);
      add(q.actual, x === 1, x !== 0);
      if (b === 2 || x === 2) q.unclear += n;
      else if (b === 1 && x === 1) q.both += n;
      else if (b === 0 && x === 0) q.neither += n;
      if (!mode) {
        add(q.won, x === 1 && b === 0, x !== 0 && b !== 1);
        add(q.lost, x === 0 && b === 1, x !== 1 && b !== 0);
      }
    }
    q.delta = [q.won[0] - q.lost[1], q.won[1] - q.lost[0]];
    return q;
  }
  function price(t, percent = 100) {
    insist(Number.isInteger(percent) && percent >= 0 && percent <= 200, "price");
    const q = quality(t);
    const [kept, retry, direct] = q.counts,
      n = kept + retry + direct;
    const first = t.first * BigInt(percent),
      check = t.checks * 100n,
      rerun = t.base[1] * 100n;
    const before = t.base[0] * 100n + rerun + t.base[2] * 100n;
    const paid = first + check + rerun + t.base[2] * 100n;
    const complete = t.missing === 0;
    const delta = paid - before;
    const bn = BigInt(n),
      rn = BigInt(retry + direct);
    const same = q.baseline[0] === q.baseline[1] && q.actual[0] === q.actual[1];
    const unitsKnown = complete && same && q.baseline[0] > 0 && q.actual[0] > 0;
    const pct = (p, b) => (b === 0n ? null : (Number(p - b) / Number(b)) * 100);
    const billDelta = complete ? pct(paid, before) : null;
    const perDelta = unitsKnown ? pct(paid * BigInt(q.baseline[0]), before * BigInt(q.actual[0])) : null;
    const avgEstimate = complete ? (first + check) * bn + before * rn : null;
    const raw = BigInt(q.baseline[0]),
      routed = BigInt(q.actual[0]);
    const unitTie =
      unitsKnown && t.first
        ? Number(before * routed - (paid - first) * raw) / Number(t.first * raw)
        : null;
    const net = q.delta[0];
    const errorTie =
      complete && q.delta[1] === net && net && delta * BigInt(net) >= 0n
        ? scaledMoney(delta * (net < 0 ? -1n : 1n), BigInt(Math.abs(net)))
        : null;
    return {
      t,
      q,
      n,
      kept,
      retry,
      direct,
      first,
      check,
      rerun,
      known: before,
      paid,
      delta,
      complete,
      unitTie,
      errorTie,
      base: complete ? before : null,
      billDelta,
      perDelta,
      unitsKnown,
      avgEstimate,
      actualCalls: retry + direct,
      weighted: paid * bn,
      meanFlip: complete && avgEstimate < before * bn !== paid < before,
      breakEven: complete && t.first ? (Number(t.base[0] - t.checks) / Number(t.first)) * 100 : null,
      relCost:
        complete && before && rn
          ? Number((t.base[1] + t.base[2]) * 100n * bn) / Number(before * rn)
          : null,
    };
  }
  function impact(m, penalty) {
    insist(amount(penalty), "amount");
    const margin = (k) => -m.delta + BigInt(k) * penalty * 100n;
    return { min: margin(m.q.delta[0]), max: m.complete ? margin(m.q.delta[1]) : null };
  }
  function scaledMoney(v, den = 1n, decimals = 11) {
    if (v === null) return "—";
    insist(den > 0n && Number.isInteger(decimals) && decimals >= 0 && decimals <= 13, "precision");
    const mult = 10n ** BigInt(decimals);
    const abs = v < 0n ? -v : v;
    const k = (abs * mult * 2n + den * SCALE) / (2n * den * SCALE);
    const sign = v < 0n ? "-" : "";
    const l = String(k / mult);
    const r = String(k % mult)
      .padStart(decimals, "0")
      .replace(/0+$/, "");
    return sign + l + (r ? "." + r : "");
  }
  function pack(t) {
    return [t.count, String(t.first), String(t.checks), t.base.map((x) => String(x)), t.missing];
  }
  function unpack(z) {
    const nat = (x) => Number.isSafeInteger(x) && x >= 0 && x <= MAX;
    const val = (x) => typeof x === "string" && /^(?:0|[1-9][0-9]{0,25})$/.test(x);
    const vec = (arr, len, cond) => Array.isArray(arr) && arr.length === len && arr.every(cond);
    insist(
      Array.isArray(z) &&
        z.length === 5 &&
        vec(z[0], 27, nat) &&
        val(z[1]) &&
        val(z[2]) &&
        vec(z[3], 3, val) &&
        nat(z[4]),
      "card",
    );
    const t = {
      count: z[0],
      first: BigInt(z[1]),
      checks: BigInt(z[2]),
      base: z[3].map((x) => BigInt(x)),
      missing: z[4],
    };
    const [k, r, b] = quality(t).counts;
    const legal = (amt, n) => (n === 0 ? amt === 0n : amt < BigInt(n) * limit);
    insist(
      k + r + b >= 1 && k + r + b <= MAX && k >= t.missing && z[0].slice(18, 24).every((q) => q === 0),
      "card",
    );
    insist(
      legal(t.first, k + r) &&
        legal(t.checks, k + r) &&
        legal(t.base[0], k - t.missing) &&
        legal(t.base[1], r) &&
        legal(t.base[2], b),
      "card",
    );
    return t;
  }
  return {
    NANO,
    SCALE,
    MAX,
    LENGTH,
    Problem,
    impact,
    read,
    sum,
    price,
    quality,
    pack,
    unpack,
    cost,
    scaledMoney,
  };
})();
if (typeof module !== "undefined" && module.exports) module.exports = Bill;
