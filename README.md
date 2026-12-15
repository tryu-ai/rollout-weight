# Rollout Weight

**What made this Codex session file so big?** Open a single log and see how much is repeated inline image or audio data, how much is tool output and what the compaction records contain. No install, no log upload, no edits.

[Open the inspector](https://tryu-ai.github.io/rollout-weight/) · [中文界面](https://tryu-ai.github.io/rollout-weight/zh/) · [中文说明](README.zh.md) · [How the counts work](METHOD.md)

**Would a smaller model save money?** [Replay a bill](https://tryu-ai.github.io/rollout-weight/fallback/) or [reprice your own CSV](https://tryu-ai.github.io/rollout-weight/fallback/#mine). See how a 23% cheaper bill can cost 37% more per correct answer on fixed forms. Test a [second workload](https://tryu-ai.github.io/rollout-weight/fallback/#market) on 576 product searches. Local Qwen3 outcomes, hypothetical rates and a [standalone CLI](fallback/README.md).

**Unexpected quota change?** [Compare two readings](https://tryu-ai.github.io/rollout-weight/meters/#pair) or [inspect a closed local log](https://tryu-ai.github.io/rollout-weight/meters/#mine) for meter switches, reset changes and gaps. See how two different sets of headers can yield the same saved readings in [108 fixed local replies](meters/study/README.md). [Offline and CLI guide](meters/README.md)

**Thread won’t open?** [Read the last messages](https://tryu-ai.github.io/rollout-weight/last/), find a decision and edit selected lines into a plain-text note. The sample has a broken final line and three readable messages. Save the offline page before using sensitive logs. [Formats, privacy and limits](last/README.md)

**One image in the log. How many requests carried it?** [Replay eight trials](https://tryu-ai.github.io/rollout-weight/turns/). Attach on turn 1, 2 or 3 and our local receiver saw the image in 3, 2 or 1 requests. CLI 0.159.2, fixed replies, no live model. [Method and limitations](turns/README.md)

**Have several logs?** [Compare files together](https://tryu-ai.github.io/rollout-weight/together/). In the first example each file has zero repeats, yet 24 of the 36 image writes are extra copies. [CLI, independent tests and limits](together/README.md)

[![Two synthetic Codex logs of equal size with 52 image payloads each. One contains 43 extra copies, the other contains none.](cover.png)](https://tryu-ai.github.io/rollout-weight/)

## Try it in 15 seconds

Click **Repeated**, then **All distinct**. Both files have 41 lines and 52 image fields. The orange bars disappear. Click **Tools** to see what a large tool result looks like. These examples are generated in the tab from test strings.

**A second puzzle.** Switch to [Audio](https://tryu-ai.github.io/rollout-weight/#audio). The file is still 847.31 KiB. You still see 43 repeats. This time the eight image payloads are all distinct. A single audio payload appears 44 times. The inspector separates the two kinds without playing or displaying any media.

**Test your own reader.** Below the chart in any of the first three samples, click **Download 3 synthetic logs + answers**. It also works offline. Read each JSONL independently and compare with `expected.json`. All three files are exactly 867,645 bytes. Their extra image/audio counts are 43/0, 0/0 and 0/43. In the audio case, the second image uses the same Base64 string as the audio. The two belong in separate groups. The fixed package can never include the file you selected. To build it from source, run `python3 examples.py samples.zip`.

1. For a sensitive file, **Save offline** first. Disconnect and open the downloaded HTML in a trusted, current browser. The standalone page includes the decoder. Or inspect the source and run the CLI.
2. Choose one finished `rollout-….jsonl`, `.jsonl.zst` or `.jsonl.gz` file. Some clients keep local sessions by date under `~/.codex/sessions/` or `%USERPROFILE%\.codex\sessions\`. Check your own `CODEX_HOME` if different. Don't send anyone your logs.
3. Hover, tap or use the arrow keys to find the heaviest group of lines. White dots mark groups with compaction records. The table counts each line once, including any media bytes in it.
4. **Preview a card** to review a PNG and a plain-text summary made from counts. You choose what to save or copy. Sizes and activity patterns can still be sensitive.

**Keep existing files intact.** Repeated payloads on disk cannot tell you what reached a model, what you paid, what caused a slowdown or how much space can safely be reclaimed. Files may be needed to resume or branch conversations.

## Run from the terminal

Use Node.js 24+ from the repository root. No npm install. The CLI takes a single path or reads stdin.

```sh
node tests/scale.cjs | node weigh.cjs -
node weigh.cjs -- ./example.jsonl.zst
node weigh.cjs --json -- ./example.jsonl.gz
node weigh.cjs --zh -- ./example.jsonl
```

Replace the example paths with files you are allowed to inspect. For a compressed pipe use `--zstd -` or `--gzip -`. File paths use extensions in the CLI. The browser checks header bytes. The optional `rollout-weight/2` JSON includes numeric bins by line range plus separate `images`, `audio` and combined `media` counters. Exit codes are `0` success, `2` input or runtime error, `3` no recognized records and `4` partial report with malformed lines. Always review unknown or excluded fields.

## A reproducible large case

A [public issue](https://github.com/openai/codex/issues/67805) described a session of about 2.7 GiB with 3,324 inline image occurrences. Another [report](https://github.com/openai/codex/issues/24948) discussed large compaction records and tool results. This project uses no private session data. The following synthetic stress test deliberately matches several counts from the first report. It measures the reader and cannot reproduce or explain the reported incident.

```sh
node tests/scale.cjs --large | node weigh.cjs --json -
```

The pipe generates 2,899,180,563 logical bytes including a tool record over 133 MiB. It should find **66 distinct payloads, 3,258 repeats, 133 compaction records and seven payloads tied at 134 occurrences**. The patterned strings compress unusually well. The [method](METHOD.md) includes the exact totals, scope, browser limits and tests.

A [mixed-media report](https://github.com/openai/codex/issues/67674) inspired a second test. Run `node tests/mixed.cjs | node weigh.cjs -` to check image and audio totals separately. The optional `--large` generator deliberately produces over 14 GB of logical data. Use a pipe and see the [construction and limitations](METHOD.md).

## What stays local

The app reads just the selected file, in a worker. It has no telemetry, persistent app storage or remote scripts. The source code, page host, browser and extensions are part of your trust boundary. Visiting Pages or following a link makes a normal web request. A downloaded page can analyze files offline. Clearing results terminates the worker and drops references without promising physical memory erasure.

[Implementation and tests](METHOD.md) · [Rebuild the embedded decoder](codec/README.md) · [Contribute with synthetic data](CONTRIBUTING.md)

Independent open source utility, unaffiliated with OpenAI. Original code under [Apache 2.0](LICENSE). The bundled Zstandard decoder also carries its [BSD license](codec/ZSTD-LICENSE).
