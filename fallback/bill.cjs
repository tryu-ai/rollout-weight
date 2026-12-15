#!/usr/bin/env node
/* Apache-2.0. Prints only aggregate values, unless --todo is requested explicitly. */
"use strict";
const fs = require("node:fs"),
  B = require("./src/core.js"),
  S = require("./src/share.js");
function main(args) {
  const opt = { price: null, penalty: null, card: false, todo: false, zh: false },
    files = [];
  for (let i = 0; i < args.length; i++) {
    const x = args[i];
    if (x === "--rate") {
      const q = args[++i];
      if (!q || !/^\d+$/.test(q) || Number(q) > 200 || opt.price !== null) throw Error();
      opt.price = Number(q);
    } else if (x === "--penalty") {
      if (opt.penalty !== null || i + 1 === args.length) throw Error();
      opt.penalty = B.cost(args[++i], 0, "penalty");
    } else if (x === "--svg") opt.card = true;
    else if (x === "--zh") opt.zh = true;
    else if (x === "--todo") opt.todo = true;
    else if (x === "--help") return usage(0);
    else if (x.startsWith("-")) throw Error();
    else files.push(x);
  }
  if (
    files.length < 1 ||
    files.length > 2 ||
    (opt.todo && opt.card) ||
    ((opt.todo || opt.card) && opt.penalty !== null)
  )
    throw Error();
  const input = files.map((f) => {
    const stat = fs.statSync(f);
    if (!stat.isFile() || stat.size > B.LENGTH) throw new B.Problem("size");
    return new TextDecoder("utf-8", { fatal: true }).decode(fs.readFileSync(f));
  });
  let t,
    tags = null,
    p = opt.price ?? 100;
  if (/\.svg$/i.test(files[0])) {
    if (files.length !== 1 || opt.todo) throw Error();
    const saved = S.readCard(input[0]);
    t = saved.t;
    p = opt.price ?? saved.price;
    // A file from someone else cannot prove which run it describes.
    // Preserve its scale, never its claimed demonstration identity.
  } else {
    const rows = B.read(...input);
    if (opt.todo) {
      console.log(
        JSON.stringify(
          rows
            .filter((x) => x.bCost === null || x.bOK === 2 || (!x.mode && x.aOK === 2))
            .map((x) => ({
              id: x.id,
              missing: [
                ...(x.bCost === null ? ["base_cost"] : []),
                ...(x.bOK === 2 ? ["base_ok"] : []),
                ...(!x.mode && x.aOK === 2 ? ["first_ok"] : []),
              ],
            })),
          null,
          2,
        ),
      );
      return;
    }
    t = B.sum(rows);
  }
  if (opt.card) {
    process.stdout.write(S.card(t, p, opt.zh, tags));
    return;
  }
  const z = B.price(t, p),
    money = (v) => (v === null ? null : B.scaledMoney(v));
  const result = {
    tasks: z.n,
    kept: z.kept,
    retried: z.retry,
    direct: z.direct,
    first_rate_percent: p,
    first_total: money(z.first),
    checks_total: money(z.check),
    retry_total: money(z.rerun),
    routed_total: money(z.paid),
    base_known: money(z.known),
    base_total: money(z.base),
    missing_base_prices: t.missing,
    missing_sum_for_tie: z.complete || z.delta < 0n ? null : money(z.delta),
    routed_minus_baseline: z.complete ? money(z.delta) : null,
    cost_change_pct: z.billDelta,
    cost_per_correct_change_pct: z.perDelta,
    break_even_rate_pct: z.breakEven,
    rate_for_equal_cost_per_correct_pct: z.unitTie,
    error_penalty_for_equal_adjusted_bills: z.errorTie,
    base_correct: z.q.baseline,
    routed_correct: z.q.actual,
    net_correct: z.q.delta,
    newly_correct: z.q.won,
    lost_correct: z.q.lost,
    remaining_tasks_with_unknown_pair: z.q.unclear,
    using_full_mean_total: z.complete ? B.scaledMoney(z.avgEstimate, BigInt(z.n)) : null,
    mean_changes_savings: z.complete ? z.meanFlip : null,
  };
  if (opt.penalty !== null) {
    const d = B.impact(z, opt.penalty);
    result.error_penalty = money(opt.penalty * 100n);
    result.savings_after_penalties = { min: money(d.min), max: money(d.max) };
  }
  console.log(JSON.stringify(result, null, 2));
}
function usage(code) {
  console.error(
    "node bill.cjs first.csv [second.csv] [--rate 0..200] [--penalty COST | --svg [--zh] | --todo]\nnode bill.cjs card.svg [--rate 0..200] [--penalty COST | --svg [--zh]]",
  );
  process.exitCode = code;
}
try {
  main(process.argv.slice(2));
} catch (err) {
  if (err instanceof B.Problem) {
    console.error(err.message);
    process.exitCode = 2;
  } else usage(2);
}
