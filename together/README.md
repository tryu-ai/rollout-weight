# Rollout Weight · Compare files

[Try three files](https://tryu-ai.github.io/rollout-weight/together/) · [中文](README.zh.md) · [One file](../README.md)

**Each log has 12 images and zero repeats. How many copies can we see by looking at all three?** In the first sample, 24. In the second, zero. All six files are the same size.

[![The same twelve images occur in three logs in different orders. No internal repeats. Twenty-four extra copies across logs.](cover.png)](https://tryu-ai.github.io/rollout-weight/together/)

Users have described [media repeated across rollouts](https://github.com/openai/codex/issues/35470) and [large related files](https://github.com/openai/codex/issues/42518). The first useful question is whether the files you picked actually contain the same encodings. This tool measures that overlap. It cannot tell who copied whom, which files are safe to remove, what a model saw or what anyone was charged. The reports inspired the question. We did not access the reporters’ logs.

## Check it without a private file

Click **Get test files and answers**, unpack the ZIP and select all three JSONL files in **one** group. Each file has 9,925 bytes and 12 inline PNG images. The first file is identical in `shared` and `separate` as a control. Run the groups separately. The images are real 12 × 12 PNGs, the sessions synthetic. Do not resume them.

| Group | Writes | Distinct in set | Repeats inside files | Additional first copies across files | All writes with a match in another file |
|---|---:|---:|---:|---:|---:|
| [shared](https://tryu-ai.github.io/rollout-weight/together/) | 36 | 12 | 0 | 24 | 36 |
| [separate](https://tryu-ai.github.io/rollout-weight/together/#separate) | 36 | 36 | 0 | 0 | 0 |
| [both](https://tryu-ai.github.io/rollout-weight/together/#both) | 36 | 12 | 18 | 6 | 18 |

For one encoding seen *n* times in *f* files, keep one, count *n − f* repeats within files and *f − 1* extra first copies across files. Those three numbers sum to *n*. The last column asks a different question. If two files each contain the same image 100 times, all 200 writes have a cross-file match. The split is **1 + 198 + 1**, independent of input order.

## Inspect your files privately

1. Save the page, disconnect, then open the HTML in a trusted browser. Select 2–512 closed Codex rollout files you may inspect. A folder scan is never required. Pick a single copy of each file. The browser cannot detect hard links, copies or missing files reliably.
2. Choose **Start comparison**. Review counts for images, audio and coverage. If results are incomplete, check for unrecognized records, unsupported encodings, paths or a file still being written. Go to the [single-file reader](https://tryu-ai.github.io/rollout-weight/) for line groups and compaction records.
3. The optional JSON export contains a schema version and counts. Review sizes and activity counts before sharing. Never send logs, paths or screenshots of private content. The worker ends on completion or cancellation. The app does not persist session data or load referenced URLs. Visits and clicked links, browser extensions, system dialogs and downloads remain outside the app’s control.

### CLI

From the repository root, with Node.js 24+ and no npm packages, run one of the following. `--` ends options. Paths may be visible in shell history or to other local processes.

```sh
node together/compare.cjs -- a.jsonl b.jsonl.gz c.jsonl.zst
node together/compare.cjs --json -- a.jsonl b.jsonl.zst
```

Only explicit regular files. The CLI checks for duplicate file identities and changed metadata. Use stable inputs on trusted filesystems. Exit **0** means the scan completed, **4** means a report exists but malformed lines were skipped, and **2** means no usable report. Even on exit 0, check `noMatches` (files), `other` (unknown records), `excluded` (rejected media candidates) and `unclassified` (other candidate strings, including possible references). An input without any recognized records fails the comparison.

The new `imageReferences` field counts occurrences of `input_image` objects with a nonempty string `file_id`. It is separate from the inline counts. The ID is never compared or exposed. See the [request experiment](../turns/README.md) for a second limitation of interpreting log counts.

### What matches

- See [the parser rules](../METHOD.md). In recognized payloads the reader looks for data URLs in `image_url`, `audio_url` and direct strings in `images` arrays. It groups unescaped Base64 text by media family, length and ordered SHA-256 block digests. Subtypes within one family are ignored. Re-encoding or changing padding can break a match. No media is rendered or verified.
- `stored` counts input file bytes and top-level `bytes` counts decompressed bytes. In the `images`, `audio` and `media` objects, `bytes` and other byte totals count Base64 characters. Each occupies one ASCII byte after JSON unescaping. They do not measure original pixels, decoded audio or recoverable disk space.
- `shared` counts distinct encodings in at least two files. `sharedCount` and `sharedBytes` cover **all** occurrences of those encodings. `inEveryFile` uses all selected files as the denominator. `most` and `maxFiles` are separate maxima over encodings.
- Limits before and after decompression are 64 GiB per file and 512 GiB per set. Up to 1,000,000 matches per file and 50,000 candidates per line. Across a set, at most 200,000 distinct keys and 50,331,648 key characters. Zstd windows up to 32 MiB. Large inputs can be slow and memory depends on the number and size of distinct keys. Try a small group first.

## Reproduce

Use Python 3.10+ and Node.js from the project root. The fixture builder takes a new destination. The verifier and scale tests also need a local `zstd` executable. [The independent Python counter](tests/verify.py) compares full strings on small known inputs, including a generated WAV, PNGs, mixed compression, unclassified fields and malformed records.

```sh
python3 together/fixtures.py examples.zip
node --test tests/scan.cjs together/tests/check.cjs
python3 together/tests/verify.py
python3 together/tests/scale.py
python3 build.py --check
python3 together/build.py --check
```

After editing shared sources, rebuild both pages without `--check`. ZIP compression can differ across environments. Compare extracted JSONL hashes in `expected.json`. With Python Playwright and an installed engine, run `python3 together/tests/browser.py --engine webkit` or use `firefox` or `chromium`. The test serves two local pages over loopback, saves an offline copy, disconnects it and checks its exports, cancellation, keyboard use, failures and layout. [Cover renderer](tests/cover.py) uses the same demo.

### Optional large test

The default stream is 8 MiB. Only run `python3 together/tests/scale.py --full` if you want to process **417,000,000,000 logical bytes**. It generates 143 files with 1,049 occurrences of one artificial Base64 string in each file. A run with Node 26 and Zstd 1.5.7 read 56,712,942 compressed bytes and counted **150,007 = 1 + 149,864 + 142**. This is an exceptionally compressible test string, not a valid image or representative workload. It exercises the CLI streaming path with a single distinct key. It says nothing about real directory sizes, browser limits or typical throughput.

Independent open source utility. [Apache 2.0](../LICENSE) with [Zstandard decoder notices](../codec/ZSTD-LICENSE).
