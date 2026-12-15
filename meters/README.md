# Two Meters

[Check a local file](https://tryu-ai.github.io/rollout-weight/meters/#mine) · [Compare two readings](https://tryu-ai.github.io/rollout-weight/meters/#pair) · [Replay the experiment](https://tryu-ai.github.io/rollout-weight/meters/) · [中文](README.zh.md)

[![Two logs show the same three percentages. Which main meter rose by 41 points?](cover.png)](https://tryu-ai.github.io/rollout-weight/meters/)

**A five-hour reset, a different weekly meter, or just two displays showing “left” and “used”?** Put two readings on the same basis before reporting a jump. The free single-file page accepts numbers or a closed local Codex log. It runs offline without accounts or API credentials.

### In one minute

1. [Try a pair](https://tryu-ai.github.io/rollout-weight/meters/#pair). 35% left and 65% used represent the same reading. A reported move from 63% used to 0% used spans a change in reset metadata. Keep those observations separate.
2. [Try a synthetic file](https://tryu-ai.github.io/rollout-weight/meters/#mine). One log holds 10 events, 18 readings and 2 distinct IDs. Lines 4 and 5 both show a five-hour window. Their IDs differ, so the reader withholds a change. Select **Largest adjacent rise** to see lines 3 and 4 on the same meter, from 13% to 33%.
3. Download the page using **Save offline**. Reopen it disconnected. Select one closed local JSONL file, optionally compressed with gzip or Zstd. Look for a `rollout-*.jsonl` file under the date folders of `~/.codex/sessions/` or `%USERPROFILE%\.codex\sessions\`. Custom homes, other versions and remote clients can differ. Never select credentials.
4. Use **Browse readings** to select A and B in file order. P and S mean `primary` and `secondary`. An extra meter is assigned a local number. The name “Other 1” is meaningful only within this file. A slot does not imply a fixed duration.
5. **Preview summary** makes a local Markdown draft. It omits exact times unless requested. It never includes prompts, paths, free text, actual meter IDs, user IDs or session IDs. Percentages, counters and times can still reveal patterns. Check the draft yourself. Nothing is submitted.

### What it can measure

- One `event_msg` with a `token_count` payload can have two windows under one `rate_limits` snapshot, or no usable reading. An absent window is never filled with zero. Readings above 100% can appear. See the [client protocol](https://github.com/openai/codex/blob/50c90d2e9294930c2a5ee77eb106498f1e2a096e/codex-rs/protocol/src/protocol.rs#L2779-L2789).
- A log interval requires matching ID, slot, duration, label, plan metadata and reset. Each observed time must precede that reset and increase in file order at millisecond resolution. Unknown IDs, malformed lines, intervening gaps, a session marker or a conflicting observation interrupt the interval. Decreases receive a warning. The largest rise compares adjacent comparable events within a slot. It can be smaller than the rise over a longer period.
- Token differences use the change in `total_token_usage`. Cached input is already in input. Reasoning output is already in output. If a counter is missing, inconsistent or decreases, the page omits the difference. Counters can include synthetic adjustments. They do not measure charges.
- A file cannot establish a single account, a provider response history, all devices, billing errors or what a task cost. Percentages may be stale, rounded, delayed or shared across activities. See [current shared usage guidance](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits). The hand entry form relies on your confirmation of the same scope and next reset.

The page skips lines larger than 8 MiB and flags them. Maximum 2 GiB both on disk and decoded, 60,000 token-count events, bounded label dictionaries. Timestamps need ISO dates with explicit offsets. Compressed input must decode to the end before any result appears. It expects normal Codex JSONL, with a single value per JSON key. Byte decoding, file reads and parsing happen locally. There are no analytics or history features. Browser extensions, caches, downloads and source links are separate.

### Terminal and checks

From the repository root, with a recent Node.js build (tested on Node 26). Pass an explicit local file. No directory scan or account lookup. The JSON includes counts, a largest positive adjacent rise if found, and one break if present. Breaks with a change in ID have priority. File names, exact timestamps and raw labels are omitted. Overlapping readings are never summed into an account bill.

```sh
node meters/report.cjs -- path/to/closed-copy.jsonl
node meters/tests/math.cjs
python3 meters/study/verify.py
python3 meters/build.py --check
```

[18 groups per version](study/README.md) · [108 reply rows](study/observations.csv) · [Implementation](src/core.js) · [Browser tests](tests/browser.py) · [License](../LICENSE) · [Decoder notices](../NOTICE)

Independent open-source utility. No affiliation with OpenAI. All experimental headers and replies were synthetic.
