# How much does the second attempt cost?

[Replay](https://tryu-ai.github.io/rollout-weight/fallback/) · [中文](README.zh.md) · [Original plan](design.md) · [Robustness](robustness.md) · [Fresh-batch plan](holdout.md) · [Sample scores](runs.csv)

## First question and a negative result

If B runs on only a subset, using its mean cost over **all** requests can misprice that subset. Is the selected group more expensive? The original strict comparison gave little evidence in that direction. A free answer key sends 281 of 288 cases to B on both batches. Mean B work on those cases divided by mean B work overall was 0.995 on the first and 0.997 on the next. A light format check also selected a slightly cheaper subset under strict JSON.

Then allow one Markdown fence. Under light checks the selected B calls average **1.121×** and **1.126×** the full mean. In the second batch the full mean would put the routed total at 40,584.67. Summing the actual 128 selected B calls and every A gives 43,765. The effect varies by task. No updates reached B. The ratio was 0.984 for bids and 1.044 for receipts. Only receipts kept a ratio above one on both even and odd replicate halves of both batches. Mixing task types changes what the mean represents.

We saw regular use of a code fence in a separate warm-up and added the alternative parse before the first 288 study items. The small model used a fence on 195 and 193 items respectively. The two larger models used none. The opening view uses this secondary, deployable check to make the quality trade easy to examine. The first planned test is the first row below.

## A and B on the same cases

A is 0.6B here. B is 4B. Price A at 25% of B per weighted token. One input token costs one unit for B, an output token four. Check cost is assumed zero. The two batches each contain 288 cases. B alone cost 56,940 for 235 hits and 56,904 for 230 hits.

| Check after A | First bill | Hits | Fresh bill | Hits | Fresh gains / losses |
| --- | ---: | ---: | ---: | ---: | ---: |
| Answer key, strict (`exact`) | 70,597 | 238 | 70,652 | 233 | 3 / 0 |
| Light, strict (`accept`) | 68,373 | 235 | 67,150 | 222 | 3 / 11 |
| Answer key, allow fence (`loose`) | 63,084 | 242 | 64,384 | 234 | 4 / 0 |
| Light, allow fence (`usable`) | 45,005 | 155 | 43,765 | 129 | 4 / 105 |

The exact checks know the answer before routing. Light checks validate length, types and basic constraints. An update can have the right shape and refer to the wrong item. A bid can be eligible and still overpriced. Any rejection replaces A with B, even if B is wrong. Both use the selected parsing convention. No cost is recovered for a discarded call.

On the last row of the fresh batch, 0.25 × 61,176 + 28,471 = 43,765. Lower total cost coexists with higher cost per hit. Dividing 43,765 by 129 gives 339.26. The direct rate is 56,904 / 230 = 247.41. The displayed 37% increase describes these particular templates, parser and prices. **Cheaper per hit** also permits quality regressions. Replacing A with 1.7B at the same assumed price gave 197 correct, gaining 16 and losing 49 against B, at 31,235 units. Per-hit cost fell 35.9% with 33 fewer hits.

There is a simpler route for these inputs. A [short parser](plain.py) written after inspecting the known templates solves 576/576 from the request bodies without calls or access to the key while solving. It demonstrates how easy these structured inputs are to automate. A format change can invalidate it. Implementation, maintenance and checks all take work.

## Rules locked on the first batch

Twelve groups, three families by four sizes, 24 records per cell. Choose the cheapest of B alone, 0.6B then B or 1.7B then B subject to the training condition. The A routes use the fence-tolerant light check. [Policy file](frozen.json) and [local hashes](holdout.sha256) fixed before fresh inference. One overlapping generated input was replaced before use, `receive-01-38` with `receive-01-48`. Tasks are fresh within this generator. Domain and template shifts are untested.

| First-batch condition | Groups using A | First hits / B hits | Fresh hits / B hits | Fresh gains / losses | Fresh bill |
| --- | ---: | ---: | ---: | ---: | ---: |
| Preserve every B hit | 1 | 235 / 235 | 230 / 230 | 0 / 0 | 54,750 (−3.79%) |
| Preserve total hits per group | 4 | 243 / 235 | 229 / 230 | 6 / 7 | 50,694 (−10.91%) |

The first rule used 1.7B only on one-line receipts. It met its criterion on the second batch. The second added bid sizes 4, 8, 12 and missed the count target on the second batch. Repricing does not reselect these groups. See [every stratum](policy.json), where costs are in quarter-units.

## Reproduce without inference

From the parent folder run `python3 verify.py` and `node test.cjs`. [readout.py](readout.py) checks each regenerated task, normalized valid array, ledger checksum, fixed rule and outcome table. [outcomes.csv](outcomes.csv) includes size, family and even/odd breakdowns. [sensitivity.csv](sensitivity.csv) covers 10%, 25%, 50%, 100% and output weights 1, 4, 8. Blank ratios are undefined. The 1,728 score records contain hashes of the original model text, token counts, parse flags and normalized arrays for valid returns. Malformed output is represented by flags and a digest. Original prose cannot be recovered from the ledger.

## Optional local inference

Use an MLX-capable environment. Observed versions were MLX 0.32.5, mlx-lm 0.32.2, Transformers 5.27.1. Greedy decoding, no thinking, separate prompts, one call per input per model and 96 generated tokens at most. There were 864 first-batch calls, 864 same-input repeat calls in reverse model order, and 864 on new inputs. All 864 repeat scores, output hashes and lengths agreed on this machine. This does not imply cross-hardware determinism. [recheck.json](recheck.json) contains median sequential wall times for reference only. The calculator uses no measured time or current cloud price.

Place each model's exact files into a separate local folder. Supply only the files listed in [models.json](models.json) or [mid-model.json](mid-model.json). The scripts check their SHA-256 values before loading. Weight sources are [Qwen3-0.6B](https://huggingface.co/mlx-community/Qwen3-0.6B-4bit/tree/73e3e38d981303bc594367cd910ea6eb48349da8), [Qwen3-1.7B](https://huggingface.co/mlx-community/Qwen3-1.7B-4bit/tree/3b1b1768f8f8cf8351c712464f906e86c2b8269e) and [Qwen3-4B-Instruct-2507](https://huggingface.co/mlx-community/Qwen3-4B-Instruct-2507-4bit/tree/50d427756c6b1b2fe0c0a10f67fbda1fc8e82c1b). Set `W06`, `W17` and `W4` to the corresponding paths.

Run from this directory on a clean copy, using a new output directory. Output files stay local. `--freeze` checks the result against the existing frozen policy.

```sh
set -eu
out=$(mktemp -d)
mkdir "$out/mid"
cp run.py notes.py "$out/mid/"
cp mid-model.json "$out/mid/models.json"
python3 run.py A "$W06" "$out/first-a.jsonl"
python3 run.py B "$W4" "$out/first-b.jsonl"
python3 "$out/mid/run.py" A "$W17" "$out/first-m.jsonl"
python3 "$out/mid/run.py" A "$W17" "$out/repeat-m.jsonl"
python3 run.py B "$W4" "$out/repeat-b.jsonl"
python3 run.py A "$W06" "$out/repeat-a.jsonl"
python3 holdout.py --freeze "$out"
python3 holdout.py --infer a --weights "$W06" --output "$out/test-a.jsonl"
python3 holdout.py --infer m --weights "$W17" --output "$out/test-m.jsonl"
python3 holdout.py --infer b --weights "$W4" --output "$out/test-b.jsonl"
python3 package.py "$out" "$out/comparison"
cmp runs.csv "$out/comparison/runs.csv"
```

This is a local sequence of designs and checksums, without external preregistration. The 1.7B, per-hit and repeat checks were added after inspecting initial results. The new-batch rules were developed after that. The [shopping study](../store/README.md) is a separate follow-up using a different task and inclusion rule.
