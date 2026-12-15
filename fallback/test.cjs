/* Offline Node tests. Run with node test.cjs. */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const B = require("./src/core.js");
const S = require("./src/share.js");
const T = require("./src/trials.js");
const at = (p) => path.join(__dirname, p);
const read = (p) => fs.readFileSync(at(p), "utf8");
const bad = (fn, key) => assert.throws(fn, (e) => e.code === key);
const rational = (r, s) => assert(Math.abs(r - s) < 1e-6, JSON.stringify([r, s]));
const csv = read("examples/first.csv"),
  other = read("examples/second.csv");
const small = B.sum(B.read(csv)),
  complete = B.sum(B.read(csv, other));
const partial = B.price(small);
assert.equal(partial.t.missing, 6);
assert.equal(partial.base, null);
assert.equal(B.scaledMoney(partial.paid), "0.92");
assert.equal(B.scaledMoney(partial.known), "0.56");
assert.equal(B.scaledMoney(partial.delta), "0.36");
assert.deepEqual(partial.q.delta, [-1, 5]);
const m = B.price(complete);
assert.equal(B.scaledMoney(m.base), "0.87");
assert.equal(B.scaledMoney(m.avgEstimate, 8n), "0.5775");
assert.deepEqual(m.q.lost, [1, 1]);
assert.deepEqual(m.q.won, [1, 1]);
assert.deepEqual(m.q.actual, [6, 6]);
assert.deepEqual(m.q.baseline, [6, 6]);
assert.equal(m.meanFlip, true);
rational(m.unitTie, (23 / 28) * 100);
assert.deepEqual(B.impact(m, B.cost("99")), { min: -5000000000n, max: -5000000000n });
const tab =
  "\ufeffid\tfirst_cost\tretry\tbase_cost\tbase_ok\tfirst_ok\r\n001\t.000000001\t0\t0\t1\t0\r\n1\t0.12\t1\t.04\t1\t0\r\n";
const pair = B.read(tab);
assert.equal(pair[0].aCost, 1n);
assert.equal(pair[0].bCost, 0n);
const table = B.sum(pair);
assert.equal(B.scaledMoney(B.price(table, 1).paid), "0.04120000001");
assert.equal(B.price(table, 0).perDelta, 100);
assert.equal(B.price(table, 0).unitTie < 0, true);
assert.equal(B.price(table, 0).breakEven, 0);
const base = "id,first_cost,retry\n";
const joined = B.read(
  base + '"a,b",2,1\n"c""d",1,false',
  'id,base_cost,base_ok\n"c""d",.8,1\n"a,b",.4,0',
);
assert.deepEqual(
  joined.map((r) => r.id),
  ["a,b", 'c"d'],
);
assert.equal(B.price(B.sum(joined)).q.unclear, 1);
for (const [first, second, code] of [
  ["", null, "empty"],
  [base, null, "empty"],
  [base + "a,0,0\na,0,0", null, "duplicate"],
  [base + "a,1,1", null, "retry"],
  [base + "a,2,", null, "gate"],
  [base + "a,1.22,2", null, "mark"],
  [base + 'a,"3.7,,1', null, "quote"],
  [base + "a,.1,0,", null, "width"],
  [base + "a,-.1,1", null, "amount"],
  [base + "a,0.0000000001,0", null, "amount"],
  [base + "a,1e-3,0", null, "amount"],
  [base + "a,1234567890123,0", null, "amount"],
  [base + "a,Infinity,1", null, "amount"],
  [base + "a\u202e,.1,1", null, "encoding"],
  [base + 'a"b,3,0', null, "quote"],
  [base + '"b""d",0,true', "id,base_cost\nnone,0", "extra"],
  ["id,id,retry\na,b,1", null, "header"],
  ["id,first_cost,notes,retry\na,0,x,1", null, "header"],
  [base + ",1,0", null, "id"],
  ["id,retry\na,0", null, "required"],
  [base + "a,1,1", "id,base_cost\na,.2\na,.2", "duplicate"],
  ["id,first_cost,retry,base_cost\na,1,1,0", "id,base_cost\na,.2", "conflict"],
  ["id,first_cost,retry,base_ok\na,1,1,0", "id,base_cost,base_ok\na,.2,1", "conflict"],
  ["id,first_cost,retry,check_cost\na,1,0,", null, "amount"],
  ["id,first_cost,retry,group\na,1,0," + "z".repeat(97), null, "group"],
  [base + "a".repeat(513) + ",0,1", null, "field"],
])
  bad(() => B.read(first, second), code);
bad(() => B.price(table, 1.5), "price");
bad(() => B.price(table, 201), "price");
bad(() => B.price(table, -1), "price");
const zero = B.price(B.sum(B.read("id,first_cost,retry,base_cost,base_ok,first_ok\nx,0,0,0,0,0")));
assert.equal(zero.perDelta, null);
assert.equal(zero.billDelta, null);
assert.equal(zero.unitTie, null);
assert.equal(S.percent(0), "0%");
assert.equal(S.money(1n), "0.00000000001");
const max = "999999999999.999999999";
const huge = B.sum(
  B.read("id,first_cost,retry,base_cost,check_cost\nbig," + max + ",1," + max + "," + max),
);
assert.equal(B.scaledMoney(B.price(huge, 200).paid), "3999999999999.999999996");
assert.deepEqual(B.unpack(B.pack(huge)), huge);
for (const x of [small, complete, table, huge]) {
  for (const lang of [false, true]) {
    const raw = S.card(x, 75, lang);
    const got = S.readCard(raw);
    assert.deepEqual(got, { t: x, price: 75, tags: null });
    assert(!raw.includes("incoming") && !raw.includes("A01"));
    bad(() => S.readCard(raw + raw), "card");
    bad(() => S.readCard(raw.replace(",75,null", ",299,null")), "card");
    bad(() => S.readCard(raw.replace(",75,null", ",75,{}")), "card");
    bad(() => S.readCard(raw.replace(",75,null", ",75,[]")), "card");
  }
}
bad(() => B.unpack([[], 0, 0, 0, 0]), "card");
bad(() => B.unpack([[...Array(27).fill(0)], "0", "0", ["0", "0", "0"], 0]), "card");
bad(() => S.readCard("<svg/>"), "card");
for (const tags of [
  ["m", "net", "market", "all", 4],
  ["m", "once", "follow", "receive", 8],
  ["x", "protect", "first", "bid", 4],
  ["a", "net", "first", "all", 1],
])
  bad(() => S.card(table, 25, false, tags), "card");

// Enumerate all known/unknown grade combinations on three rows. Escalation
// shares the B outcome on both sides, including when its grade is unknown.
function rangeChecks() {
  const choices = [];
  for (let mode = 0; mode <= 2; mode++) {
    for (let a = 0; a < 3; a++)
      for (let b = 0; b < 3; b++) {
        if (mode === 2 && a !== 2) continue;
        choices.push({ mode, aOK: a, bOK: b, aCost: 0n, bCost: 0n, fee: 0n });
      }
  }
  const expand = (k) => (k === 2 ? [0, 1] : [k]);
  const solve = (r) => {
    const arr = [];
    for (const b of expand(r.bOK))
      for (const y of r.mode ? [b] : expand(r.aOK))
        arr.push([b, y, Number(y && !b), Number(b && !y), y - b]);
    return arr;
  };
  const measures = ["baseline", "actual", "won", "lost", "delta"];
  let tested = 0;
  for (const a of choices)
    for (const b of choices)
      for (const c of choices) {
        const q = B.quality(B.sum([a, b, c]));
        const lo = Array(5).fill(4),
          hi = Array(5).fill(-4);
        for (const u of solve(a))
          for (const v of solve(b))
            for (const w of solve(c)) {
              for (let j = 0; j < 5; j++) {
                const n = u[j] + v[j] + w[j];
                lo[j] = Math.min(lo[j], n);
                hi[j] = Math.max(hi[j], n);
              }
            }
        measures.forEach((k, j) => assert.deepEqual(q[k], [lo[j], hi[j]]));
        assert.equal(q.neither + q.both + q.unclear + lo[2] + lo[3], 3);
        tested++;
      }
  return tested;
}
console.log("Ambiguous grade triplets:", rangeChecks());
// Cross-check the shipped, executable examples against separately computed tables.
function inline(page) {
  const doc = read(page);
  const script = doc.split("<script>")[1].split("</script>")[0];
  const hash = crypto.createHash("sha256").update(script).digest("base64");
  assert(doc.includes("script-src 'sha256-" + hash + "'"));
  return JSON.parse(script.match(/^const STUDY=(.*);$/m)[1]);
}
const study = inline("index.html");
assert.deepEqual(study, inline("zh/index.html"));
const rows = (p) => {
  const [head, ...lines] = read(p).trim().split(/\r?\n/);
  const keys = head.split(",");
  return lines.map((line) => {
    const parts = line.split(",");
    assert.equal(parts.length, keys.length);
    return Object.fromEntries(keys.map((key, i) => [key, parts[i]]));
  });
};
let grid = 0;
function reference(a, x) {
  assert.equal(a.n, Number(x.n));
  assert.equal(a.retry, Number(x.retry ?? x.b_calls));
  assert.equal(a.paid, B.cost(x.all_cost ?? x.total) * 100n);
  assert.equal(a.base, BigInt(x.base) * B.SCALE);
  assert.equal(a.q.actual[0], Number(x.final_correct ?? x.hits));
  assert.equal(a.q.baseline[0], Number(x.direct_correct ?? x.base_hits));
  assert.equal(a.q.won[0], Number(x.won ?? x.gained));
  assert.equal(a.q.lost[0], Number(x.lost));
  rational(a.billDelta, (Number(x.total_ratio) - 1) * 100);
  const ratio = x.per_exact_ratio ?? x.per_hit_ratio;
  if (ratio) rational(a.perDelta, (Number(ratio) - 1) * 100);
  else assert.equal(a.perDelta, null);
  rational(
    Number(a.avgEstimate) / a.n / Number(B.SCALE),
    Number(x.expected_from_average ?? x.mean_estimate),
  );
  if (x.multiplier) rational(a.relCost, Number(x.multiplier));
  else assert.equal(a.relCost, null);
  grid++;
}
for (const x of rows("study/sensitivity.csv")) {
  if (!["all", "receive", "amend", "bid"].includes(x.slice)) continue;
  const r = T.run(study, x.batch, x.first, x.gate, x.slice, Number(x.weight));
  reference(B.price(B.sum(r), Number(x.rate)), x);
}
for (const k of ["market", "follow"]) {
  const p = k === "market" ? "store/" : "store/follow/";
  for (const x of rows(p + "grid.csv")) {
    const r = T.run(
      study,
      k,
      x.option[0],
      x.option[1] === "1" ? "once" : "twice",
      x.locale,
      Number(x.weight),
    );
    reference(B.price(B.sum(r), Number(x.rate)), x);
    const counts = T.classes(r, (y) => y.guess);
    rational(counts.macro, Number(x.macro_f1));
    assert.equal(counts.total, Number(x.hits));
    for (const c of counts.scores) assert.equal(c.truth, Number(x["support_" + c.k]));
  }
  for (const x of rows(p + "results.csv").filter((x) => ["b", "literal", "e"].includes(x.option))) {
    const r = T.run(study, k, "m", "twice", x.locale);
    const counts = T.classes(r, (y) =>
      x.option === "b" ? y.b[2] : x.option === "literal" && !y.literal ? y.b[2] : "E",
    );
    assert.equal(counts.total, Number(x.hits));
    rational(counts.macro, Number(x.macro_f1));
  }
}
let schedules = 0;
for (const x of rows("store/shortcuts.csv")) {
  const stage = x.cohort === "first" ? "market" : "follow";
  const who = x.first[0],
    j = Number(x.first[1]),
    w = Number(x.weight),
    p = Number(x.rate);
  const r = T.run(study, stage, who, "twice", x.locale, w);
  const a = T.shortcut(r, j, w, p),
    d = B.price(B.sum(r), p);
  assert.equal(a.skipped, Number(x.skipped));
  assert.equal(d.paid, B.cost(x.two) * 100n);
  assert.equal(d.paid - a.amount, B.cost(x.early) * 100n);
  assert.equal(d.q.actual[0], Number(x.hits));
  schedules++;
}
assert.equal(schedules, 384);
console.log("Ordered vote settings:", schedules);
console.log("Replayed offline settings:", grid);
assert.equal(grid, 1152);
const locked = JSON.parse(read("study/policy.json"));
for (const batch of ["first", "fresh"])
  for (const gate of ["net", "protect"]) {
    const p = B.price(B.sum(T.run(study, batch, "m", gate)), 25);
    const d = locked[batch][gate];
    assert.equal(p.paid, (BigInt(d.quarter_units) * B.SCALE) / 4n);
    assert.equal(p.retry, d.retry);
    assert.equal(p.q.actual[0], d.exact);
    assert.equal(p.q.won[0], d.won);
    assert.equal(p.q.lost[0], d.lost);
    assert.equal(p.n - p.direct, d.initial);
  }
const headline = B.price(B.sum(T.run(study)), 25);
rational(headline.breakEven, 46.47737674905);
rational(headline.unitTie, 5.63083846464);
assert.deepEqual(B.impact(headline, 130n * B.NANO), { min: 9n * B.SCALE, max: 9n * B.SCALE });
assert.deepEqual(B.impact(headline, 131n * B.NANO), { min: -92n * B.SCALE, max: -92n * B.SCALE });
assert.equal(headline.q.both, 125);
assert.equal(headline.q.neither, 54);
const demoTags = [
  ["m", "twice", "market", "all", 4],
  ["a", "once", "follow", "es", 8],
  ["a", "usable", "first", "bid", 1],
  ["m", "net", "fresh", "all", 4],
];
for (const tags of demoTags) {
  const [m, g, b, f, w] = tags,
    t = B.sum(T.run(study, b, m, g, f, w));
  const text = S.card(t, 25, true, tags);
  assert.deepEqual(S.readCard(text), { t, price: 25, tags });
}
const cli = (args, status = 0) => {
  const x = spawnSync(process.execPath, [at("bill.cjs"), ...args], { encoding: "utf8", cwd: __dirname });
  assert.equal(x.status, status, x.stderr);
  return x.stdout;
};
const files = ["examples/first.csv", "examples/second.csv"];
const report = JSON.parse(cli([...files, "--penalty", "0.45"]));
assert.equal(report.mean_changes_savings, true);
assert.deepEqual(report.savings_after_penalties, { min: "-0.05", max: "-0.05" });
assert.equal(JSON.parse(cli([files[0], "--todo"])).length, 6);
assert.equal(JSON.parse(cli([...files, "--todo"])).length, 0);
assert.equal(S.readCard(cli([...files, "--svg", "--zh"])).price, 100);
assert.equal(cli([...files, "--rate", "201"], 2), "");
assert.equal(cli([...files, "--svg", "--todo"], 2), "");
assert.equal(cli([...files, "--penalty", "1.1", "--svg"], 2), "");
console.log("Paired outcomes, precision, boundaries, input validation, cards, policies, CLI: OK");
