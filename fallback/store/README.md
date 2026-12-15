# Would asking twice help product search?

[First 288](https://tryu-ai.github.io/rollout-weight/fallback/#market) · [Next 288](https://tryu-ai.github.io/rollout-weight/fallback/#follow) · [中文](README.zh.md) · [Original design](design.md) · [Follow-up design](next.md)

A catalog team has a query and a product title. Which label best fits the pair? Two independent calls to 1.7B see the two fields in opposite order. Keep the label only if both are valid and agree. Otherwise use one independent 4B call with query first. B ran on every case so the counterfactual is observed.

**The combined requirement failed on both cohorts.** The two-vote rule cost more in total and lost existing 4B hits. The raw number of correct labels improved twice. A narrow per-hit advantage on the first cohort disappeared on the next.

| 288 items each | 4B only | 1.7B once | 1.7B twice | Always E | Literal, else 4B |
| --- | ---: | ---: | ---: | ---: | ---: |
| First hits | 193 | 209 | 211 | 208 | 193 |
| First gains / losses vs 4B | 0 / 0 | 46 / 30 | 28 / 10 | 57 / 42 | 0 / 0 |
| First macro F1 | .447 | .370 | .467 | .210 | .447 |
| First bill | 51,403 | 27,604.75 | 55,559.50 | 0 | 48,281 |
| Next hits | 187 | 192 | 193 | 195 | 186 |
| Next gains / losses vs 4B | 0 / 0 | 42 / 37 | 20 / 14 | 56 / 48 | 0 / 1 |
| Next macro F1 | .378 | .322 | .400 | .202 | .376 |
| Next bill | 51,064 | 24,611 | 55,608.50 | 0 | 49,248 |

Only weighted model tokens are billed. We assign one unit to a 4B input token, four to a 4B output token and a quarter of those rates to either smaller model. Software, maintenance, review and latency have no assumed price here. The single-vote rule uses B on invalid format only. Literal predicts E when the full normalized case-folded query is a substring of the title and uses B otherwise.

- **Cost per correct label.** The two-vote version changed the total bill by +8.09% and +8.90% versus 4B. Cost per hit moved −1.13% then +5.51%. The same policy and prices were used. Comparing it to the single-vote version instead, the second vote changed which answers were correct by +20/−18 then +23/−22.
- **Class mix.** Exact / Substitute / Complement / Irrelevant counts were 208/56/4/20 and 195/70/2/21. Always E beats the raw hit count of 4B in both groups, while missing every non-E case. For substitutes, 4B found 34/56 and 45/70. The two-vote route found 24/56 and 32/70. Macro F1 averages the four per-class F1 scores equally, counting a completely absent class as zero. Tiny class counts make this measure unstable.
- **Literal matches.** Skipping B on a full substring saved 6.07% and kept all 193 baseline hits in the first group. It saved 3.56% and lost one in the next. No guarantee accompanies this shortcut.
- **Marketplaces.** The 1.7B two-vote bill changed by −6.2%, −2.3%, +28.0% in US, ES, JP on the first cohort and −6.0%, +0.9%, +27.5% on the next. Query mix, title length, model output and formatting all vary together. This cannot identify a language effect.

## One practical saving that preserves the decision

When the first vote returns an invalid label, valid agreement is impossible. Start B immediately and omit the second small call. This **post-hoc replay** makes the same final choice on every recorded example. Query-first execution skips 75 and 63 second calls. At the original hypothetical prices the bills become 51,822 and 52,720.25. Both still exceed B alone. The prompt order that saves more changes between groups.

```python
from agreement import decide

# Each function takes no arguments and returns output text for the same item.
answer = decide(query_first, title_first, independent_fallback)
```

[Reference code and test](agreement.py) · [384 order and price comparisons](shortcuts.csv). This requires lazy independent calls. Starting both at once can trade more expense for lower latency. Model sampling, shared state, interactions and variable serving times can change actual results. The main study charges both attempts as originally planned.

## Source and boundaries

Reddy, Chandan K., et al. (2022), [Shopping Queries Dataset: A Large-Scale ESCI Benchmark for Improving Product Search](https://arxiv.org/abs/2206.06588). [Amazon Science distribution](https://github.com/amazon-science/esci-data/tree/7916cdf6ab75a462e77f20ab40428a10923998d5), [Apache-2.0](../../LICENSE). [Source notice and modifications](NOTICE). This release includes selected reference labels and derived measurements, with cohort ordinals in place of source identifiers. No query text, titles, entire outputs, credentials or model weights.

Use the large test split. Require an apparel or home-textiles term in each of the query and title, apply the [declared normalization and exclusions](selection.py), and take one product per distinct normalized query by fixed hash. Eligible queries numbered 2,172 US, 243 ES and 214 JP. Positions 1–96 per marketplace went to cohort one. Only after seeing those results did we specify 97–192 per marketplace in the [new protocol](next.md). The latter excludes shared original item pairs and normalized queries within market. Individual products can recur. Ordinals reset within each group. Compare on **cohort + market + ordinal**.

The inclusion rule favors relevant results. One product per query and equal numbers across marketplaces do not reproduce customer traffic. Locale does not determine language. Instructions were always English. A hit means agreement with the published annotation, which may use information outside the title. The released dataset predates the models, so contamination is possible. No direct inference to sales, conversion, real-time demand or current model rankings.

## Inspect and reproduce

See [first scores](scores.csv), [summary](results.csv), [confusion matrices](matrices.csv), [price sweep](grid.csv) and corresponding [second cohort](follow/). Each cohort has 288 pairs × five independent calls. Each model-vote row includes measured counts, termination flag, output hash, predicted label or `?`, literal-match flag and published class. `a` is 0.6B, `m` is 1.7B, `b` is 4B. `swap=1` means title first.

Only E, S, C, I in uppercase after trimming whitespace are valid. No prose extraction or correction. Invalid counts for the 1.7B query-first and title-first calls were 75 and 68 in cohort one, 63 and 73 in cohort two. Among these invalids, the hashes of 105 and 103 outputs respectively match the single letter T. No other model had invalid outputs in this sample. Protocols and hashes were recorded locally. [First hashes](protocol.sha256) · [Follow-up hashes](next.sha256).

From this directory run `python3 results.py CHECK` and `python3 results.py CHECK/follow --scores follow/scores.csv`, then `python3 agreement.py CHECK`. Use Python 3.11+ with assertions on. The [parent verifier](../verify.py) checks the builds against the published files and needs no weights or dataset downloads.

For **optional inference**, get both original Parquet files under `shopping_queries_dataset` from the pinned distribution using Git LFS. Set `DATA` to their folder. [Model sources and environment](../study/README.md) are the same as for the generated forms. The cohort selector used Python 3.14.6 with DuckDB 2.0.1. Set `SELECT_PY` to that interpreter. Set `MLX_PY` to the MLX Python environment, tested with Python 3.11.15. Use a new temporary directory and keep extracted source records private. Generation is capped at 32 tokens here. Do not run these scripts with untrusted model directories.

```sh
set -eu
out=$(mktemp -d)
mkdir "$out/first" "$out/follow"
"$SELECT_PY" selection.py "$DATA" "$out/first/selected.jsonl"
"$SELECT_PY" next_batch.py "$DATA" "$out/first/selected.jsonl" "$out/follow/selected.jsonl"
for cohort in first follow
do
  dir="$out/$cohort"
  "$MLX_PY" infer.py m "$W17" "$dir/selected.jsonl" "$dir/m.jsonl"
  "$MLX_PY" infer.py a "$W06" "$dir/selected.jsonl" "$dir/a.jsonl"
  "$MLX_PY" infer.py b "$W4" "$dir/selected.jsonl" "$dir/b.jsonl"
  python3 results.py "$dir/export" --from-runs "$dir"
done
cmp scores.csv "$out/first/export/scores.csv"
cmp follow/scores.csv "$out/follow/export/scores.csv"
```

Different inference environments can give different scores. The two cohorts and the [forms](../study/README.md) remain separate.
