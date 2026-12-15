/* Apache-2.0. Compile simple decisions from a compact ledger. */
const Trials = (() => {
  "use strict";
  const B = typeof module !== "undefined" && module.exports ? require("./core.js") : Bill;
  const modes = ["accept", "usable", "exact", "loose", "net", "protect"];
  function catalog(study, batch, who, gate, family, output) {
    if (
      !["a", "m"].includes(who) ||
      !["once", "twice"].includes(gate) ||
      !["all", "us", "jp", "es"].includes(family) ||
      ![1, 4, 8].includes(output)
    )
      throw Error("unknown setting");
    const cases = [];
    for (const [id, truth, literal, a0, a1, m0, m1, b] of study[batch]) {
      const loc = id.slice(0, 2);
      if (family !== "all" && family !== loc) continue;
      const first = who === "a" ? a0 : m0,
        second = gate === "twice" ? (who === "a" ? a1 : m1) : null;
      const accepted = first[2] !== "?" && (!second || first[2] === second[2]);
      const amount = (x) => B.NANO * BigInt(x[0] + output * x[1]);
      cases.push({
        id,
        cell: loc,
        group: loc + "/" + truth,
        route: who,
        aCost: amount(first) + (second ? amount(second) : 0n),
        aOK: accepted ? Number(first[2] === truth) : 2,
        bCost: amount(b),
        bOK: Number(b[2] === truth),
        fee: 0n,
        mode: Number(!accepted),
        truth,
        literal,
        first,
        second,
        b,
        guess: accepted ? first[2] : b[2],
      });
    }
    return cases;
  }
  function shortcut(rows, index, weight, price) {
    if (index !== 0 && index !== 1) throw Error("unknown order");
    let skipped = 0,
      amount = 0n;
    for (const row of rows) {
      const [first, later] = index ? [row.second, row.first] : [row.first, row.second];
      if (first[2] === "?") {
        skipped++;
        amount += BigInt(later[0] + weight * later[1]) * B.NANO * BigInt(price);
      }
    }
    return { amount, skipped };
  }
  function classes(rows, predict) {
    const scores = [];
    for (const k of "ESCI") {
      let truth = 0,
        pred = 0,
        right = 0;
      for (const x of rows) {
        const y = predict(x);
        if (x.truth === k) truth++;
        if (y === k) pred++;
        if (x.truth === k && k === y) right++;
      }
      scores.push({ k, truth, pred, right, f: truth + pred ? (2 * right) / (truth + pred) : 0 });
    }
    return {
      scores,
      macro: scores.reduce((z, x) => z + x.f, 0) / 4,
      total: scores.reduce((z, x) => z + x.right, 0),
    };
  }
  function run(study, batch = "fresh", who = "a", gate = "usable", family = "all", output = 4) {
    if (batch === "market" || batch === "follow")
      return catalog(study, batch, who, gate, family, output);
    if (
      !["first", "fresh"].includes(batch) ||
      !["a", "m"].includes(who) ||
      !modes.includes(gate) ||
      !["all", "receive", "amend", "bid"].includes(family) ||
      ![1, 4, 8].includes(output)
    )
      throw Error("unknown setting");
    const fixed = gate === "protect" || gate === "net";
    const strict = gate === "accept" || gate === "exact";
    const oracle = gate === "exact" || gate === "loose";
    const cases = [];
    for (const [id, a, m, b] of study[batch]) {
      const cell = id.slice(0, id.lastIndexOf("-"));
      const label = cell.slice(0, cell.indexOf("-"));
      if (family !== "all" && label !== family) continue;
      const route = fixed ? study.frozen[cell][gate] : who;
      const use = route === "a" ? a : m;
      const skip = route === "b";
      const ok = (item) => Number(item[4] && !(strict && item[2]));
      const accepted = (item) => Number(item[3] && !(strict && item[2]));
      const reject = !(oracle ? ok(use) : accepted(use));
      const amount = (item) => BigInt(item[0] + output * item[1]) * B.NANO;
      cases.push({
        id,
        group: label,
        cell,
        route,
        aCost: skip ? 0n : amount(use),
        aOK: skip ? 2 : ok(use),
        mode: skip ? 2 : Number(reject),
        bCost: amount(b),
        bOK: ok(b),
        fee: 0n,
        aRecord: skip ? null : use,
        bRecord: b,
      });
    }
    return cases;
  }
  function color(r) {
    const y = r.mode ? r.bOK : r.aOK;
    return r.bOK === 2 || y === 2 ? "unknown" : y === r.bOK ? (y ? "same" : "miss") : y ? "won" : "lost";
  }
  return { run, color, modes, classes, shortcut };
})();
if (typeof module !== "undefined" && module.exports) module.exports = Trials;
