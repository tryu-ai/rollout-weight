# Cheap first? · Replay an LLM fallback bill

[Open the calculator](https://tryu-ai.github.io/rollout-weight/fallback/) · [Shopping search](https://tryu-ai.github.io/rollout-weight/fallback/#market) · [Use a CSV](https://tryu-ai.github.io/rollout-weight/fallback/#mine) · [中文](README.zh.md)

Try a smaller model first. When a check rejects its answer, get a fresh answer from a larger model. How cheap must the first model be? Use a local CSV to find the price that breaks even on the bill, the price that breaks even per correct result, and the mistakes hidden by a net gain.

[![One scenario on 288 generated forms. Spend fell 23 percent. Cost per correct result rose 37 percent.](cover-en.png)](https://tryu-ai.github.io/rollout-weight/fallback/)

## Three quick tests

1. **[Forms](https://tryu-ai.github.io/rollout-weight/fallback/).** At a hypothetical 25% small-model rate and 4× output weight, let a 0.6B model answer first. Check types and basic constraints, allowing one code fence. The fresh synthetic batch costs 23.1% less, with 129 correct instead of 230. The rate must fall below **5.63%** for a cheaper correct answer and **46.48%** for a cheaper bill. Switch to 1.7B at the same hypothetical price to see that conclusion change. A script written for these fixed forms got **576/576** with no model calls. Use a parser when the format allows it. [Original strict test, extra checks and two frozen policies](study/README.md)
2. **[Shopping](https://tryu-ai.github.io/rollout-weight/fallback/#market).** Two independent 1.7B calls, same question with query and product title in opposite order. Any invalid class or disagreement sends the case to 4B. Costs per correct label changed by **−1.1%** in the first group and **+5.5%** in the [next group](https://tryu-ai.github.io/rollout-weight/fallback/#follow). Always guessing “Exact” beats 4B on total hits in these two samples while missing every substitute. Check the class counts. [A three-callable Python example](store/agreement.py) skips the second vote once agreement is impossible. [Sampling limits, sources and raw scores](store/README.md)
3. **[Incomplete logs](https://tryu-ai.github.io/rollout-weight/fallback/#mine).** Try the eight-row example. Only two retries were logged. The other six independent baseline charges must exceed **0.36** in total to save money. Fill them. Using the overall mean would predict 0.5775 for routing. The actual routed sum is **0.92**, above 0.87 for B alone. Both methods get six right, with one win and one loss. Change the rate or look at one group.

Token counts and decisions come from local 4-bit Qwen3 runs. All study prices are scenarios. Datasets, assumptions, prompts and limits differ across experiments. Check the relevant results before reusing a rule.

## Bring a ledger

Start with [first.csv](examples/first.csv) and optionally join [second.csv](examples/second.csv) on `id`. Use only documented columns. Both files use the same unit. A cost may be a fee, a measured energy amount or another **additive** quantity. A second-stage fee must describe an independent B call on the same input. If B receives A’s draft, uses tools from the first attempt or has a different cache state, measure that path separately.

| First file | Meaning |
| --- | --- |
| `id` | Required. Unique string. Case and leading zeros matter. Outer spaces are trimmed. |
| `first_cost` | Required. All first-stage charges for this item, including multiple votes if any. |
| `retry` | Required. 1 means B replaced A. 0 means A was kept. |
| `base_cost` | Independent B cost. Required on retries after joining. Blank on kept items means unknown. 0 means free. |
| `first_ok`, `base_ok` | Correct = 1, wrong = 0, unknown = blank. Use the same rubric. A discarded first answer needs no grade. |
| `check_cost` | Per-row check fee. Omit the entire column to use zero. This cost stays fixed during repricing. |
| `group` | Optional group name. Filter by customer-independent categories such as task family. |

The second file takes `id,base_cost` and optional `base_ok`. One row per ID per file. Extra IDs and conflicting nonempty values stop the calculation. Save UTF-8 CSV or TSV. Quotes can enclose commas. Double quotes inside quoted cells. Each record must fit on a single line. Flag values can also be `true` or `false`. Limits per file include 8 MiB, 100,000 data rows, 128 groups, 160 characters per ID and 96 per group name. Amounts are nonnegative with up to 12 integer digits and 9 decimal places.

The demo CSV uses **the current price**. Load it at 100% to recreate those costs. The rate scales A only. A double attempt in a CSV is one combined first stage. Stage counts in that view cannot recover the number of underlying model calls.

## CLI

Node.js 20+ with no packages. Run from this folder. The example below writes two new files.

```sh
node bill.cjs examples/first.csv
node bill.cjs examples/first.csv --todo > needed-local-ids.json
node bill.cjs examples/first.csv examples/second.csv --rate 75 --penalty 0.1
node bill.cjs examples/first.csv examples/second.csv --svg > result.svg
node bill.cjs result.svg --rate 60
```

Defaults to JSON totals. `--rate` takes an integer from 0 to 200. `--penalty` estimates net savings including one flat loss per error. `--todo` lists original IDs and required fields. Keep that file local. `--svg --zh` writes a Chinese card. The CLI reads a card as unverified numerical aggregates, ignoring study identity. The browser checks tagged demo cards against the bundled data and restores a matching study configuration.

## Arithmetic and disclosure

- Routed cost = repriced first-stage charges + checks + B on retries + any direct B calls. The last term applies to the built-in first-batch policies. The comparator runs B on every item.
- For the selected B calls, use the sum of their own charges. The overall-mean estimate is shown alongside it so you can see the difference. Replayed orders assume no cross-row interactions.
- Price per correct result divides each bill by its own number of correct results. A zero count leaves it undefined. Unknown grades produce possible ranges. A retry shares its B grade on both sides and cannot contribute to a win or loss. If B costs are missing, the tool shows the known lower bound and any remaining gap to break even.
- With a flat loss per error, net savings equal B-only cost minus routed cost plus the penalty times the net change in correct count. When losses vary, check each group separately. The penalty is a local what-if and stays off the card. No predictions of API prices, latency or economic return.
- Money uses fixed point arithmetic. Display ratios are rounded. Full card totals preserve the original nine-place precision.

## Share an SVG without sending your logs

Choose **Save offline** for a clean standalone copy before working with sensitive data. Both [English](index.html) and [Chinese](zh/index.html) pages run from local files in current browsers. Calculation requires no uploads, telemetry, accounts or remote scripts. External links navigate only when selected. Keep secrets, personal details and prompts out of your input.

The SVG carries a visible summary and a versioned block of counts and costs for the filtered set. Inspect the block in the page. It includes no IDs, group names, file names, raw prompts or text cells. Small groups can still reveal individual outcomes. Confirm aggregate sharing is appropriate.

A teammate can drop the original file into [Read card](https://tryu-ai.github.io/rollout-weight/fallback/#read) and change the first-stage rate. It only reads constrained numerical metadata and rebuilds the report. A screenshot loses the metadata. The reader never renders the supplied artwork. The totals are unauthenticated.

## Check the work

```sh
python3 verify.py
node test.cjs
```

Python 3.11+ standard library for the tables. Node compares the implementation with 1,152 independently tabulated scenarios and exhaustively checks 9,261 grade triplets. Another 384 settings check vote order. Optional `python3 test_browser.py chrome firefox webkit` requires Playwright and those browsers. `python3 build.py` rebuilds the standalone pages. `cover.py` paints the previews using a local Chrome installation.

Apache-2.0. See [license](../LICENSE), [source notice](store/NOTICE), [study methods](study/README.md) and [shopping data attribution](store/README.md). No model weights are bundled.
