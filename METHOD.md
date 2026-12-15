# What the reader can establish

[Inspector](https://tryu-ai.github.io/rollout-weight/) · [中文使用指南](README.zh.md)

This page describes one file. For two or more explicit inputs, [the set reader](together/README.md) uses the same media keys and splits each key’s *n* writes in *f* files into 1 distinct, *n − f* within-file repeats and *f − 1* additional copies across files. All *n* occurrences are shared when *f > 1*. Do not add that last figure to the others.

## Comparing allowance snapshots

[Two Meters](meters/README.md) checks percentages, IDs and reset times within one explicitly chosen file. A count of bytes, saved images or requests does not establish a quota charge. Two different HTTP header histories can give the same three saved usage payloads in the [controlled replay](meters/study/README.md). The session inspector and the meter reader do not transfer data to one another.

## Reading excerpts is separate

[Last messages](last/README.md) is a separate, opt-in reader with its own selection, limits and warnings. The size inspector does not display a conversation or pass the file to that page. If you want to read eligible text, open the separate offline page and explicitly select a file there. Keep real messages private.

## Unit of observation

One file, in file order. The reader streams UTF-8 JSON Lines. It never asks for a directory, opens a referenced file, looks up a URL from a log, renders a thumbnail, or executes an entry. Every physical line contributes its bytes once to the category table, including line endings and any initial byte order mark. An unterminated final line counts if present. The numerator of the main percentage is the number of Base64 characters in repeated image and audio payloads **after JSON unescaping**. The denominator is all decompressed file bytes, including unknown or malformed lines. Escaped characters can occupy more physical bytes than this count.

A file's **logical size** is the length of the decoded stream, before parsing JSON. Repetitive data may already compress extremely well. Repeated bytes describe the structure of the log. They do not establish how much disk space could be reclaimed.

## File references and requests

The single and multiple file reports also include an additive `imageReferences` count. In recognized payloads, count each object with a direct `type` of `input_image` and a nonempty string `file_id` once, regardless of field order. The reader keeps a presence flag and never compares, prints or looks up IDs. This counts occurrences, not distinct files. A repeated ID does not add to inline repeats. In a mixed object the inline field is checked independently. Duplicate tracked keys including `file_id` mark the line as malformed. A zero reference count does not rule out other forms of storage. See the [upstream file-backed image test](https://github.com/openai/codex/blob/2cf1fa1e9ed5bbb516d47a21a4c22dd4b23111aa/codex-rs/core/tests/suite/image_rollout.rs#L398-L476).

A local rollout alone cannot establish transmission. [Eight controlled local trials](turns/README.md) compare persisted image fields to received request bodies. No live model, token or cost measurements.

## Supported records

The `rollout-weight/2` output keeps the previous `images` counters and introduces separate `audio` and combined `media` counters. Graph bins use the combined counters. A row with both kinds is one row, so do not add per-kind row counts. Earlier `rollout-weight/1` results measured only images.

The parser is informed by a pinned public revision of Codex. See the [audio fields](https://github.com/openai/codex/blob/2cf1fa1e9ed5bbb516d47a21a4c22dd4b23111aa/codex-rs/protocol/src/models.rs#L1018-L1024), [writer](https://github.com/openai/codex/blob/2cf1fa1e9ed5bbb516d47a21a4c22dd4b23111aa/codex-rs/rollout/src/recorder.rs#L2118-L2150), [item names](https://github.com/openai/codex/blob/2cf1fa1e9ed5bbb516d47a21a4c22dd4b23111aa/codex-rs/history/src/lib.rs#L453-L478), [compaction fields](https://github.com/openai/codex/blob/2cf1fa1e9ed5bbb516d47a21a4c22dd4b23111aa/codex-rs/history/src/lib.rs#L622-L640), [image forms](https://github.com/openai/codex/blob/2cf1fa1e9ed5bbb516d47a21a4c22dd4b23111aa/codex-rs/protocol/src/models.rs#L1011-L1015) and [plain or compressed input](https://github.com/openai/codex/blob/2cf1fa1e9ed5bbb516d47a21a4c22dd4b23111aa/codex-rs/rollout/src/compression.rs#L61-L66). Formats vary. A recognized label is a structural hint, not schema validation.

- The top-level `type` must be in the list in [scan.js](src/scan.js) and `payload` must be an object. A `compacted` line is a checkpoint. A tool result represented by a recognized output subtype under `response_item` is a tool line. The other response and event categories can contain additional kinds of output.
- Candidates are string values of nested `image_url` fields or `audio_url` fields or direct string elements of `images` arrays under `payload`. These include images in structured tool data, which may have other meanings. JSON quoted inside a text string stays text. A matching key in an unfamiliar but structurally similar object can still be counted.
- The prefix is a simple ASCII `data:image/subtype;base64,` in image fields or `data:audio/subtype;base64,` in `audio_url` (case-insensitive, maximum 96 characters). Check the standard Base64 alphabet, plausible length and optional trailing padding. No normalization of padding. Data-URL parameters, URL-safe alphabets, whitespace, file references, external media, video and bare Base64 fields are outside scope. The excluded-candidate count only covers some failed media-like strings. No format, sound or pixel validation.
- For a supported payload, compare its length and ordered list of SHA-256 digests of 128 KiB blocks of the unescaped Base64 string. Image and audio families are kept separate. Within either family the MIME subtype is excluded, so equal payloads marked PNG and JPEG match, while equal image and audio strings never do. The first occurrence of each key is distinct. The rest count as repeats, even within one line. Re-encoding, resizing or changing padding can change a match. A cryptographic collision is theoretically possible.
- An occurrence is in replacement history only if under the direct `payload.replacement_history` array of a `compacted` row. A payload can count towards a checkpoint only once for the `everyHistory` statistic. This is the number of distinct media payloads appearing in that array in **every** checkpoint in the file. The result is zero when there are no checkpoints. The statistic includes checkpoints with an absent or empty history in its denominator.
- Whole-file and per-category totals include unsupported records as separate categories. Lines with malformed syntax or repeated tracked keys are excluded from media counts. Depth over 256 is treated as malformed. A valid JSON object that duplicates an untracked key is not rejected for that reason. Unknown lines and incomplete writes deserve review.

## Privacy and limits

At most 64 adjacent bins survive. Bins merge in pairs when full. No raw content, filename, URL, timestamp, digest, free-text label or identifier goes into the report. The app retains counters until a new scan or Clear. Matching needs temporary bytes and a table of digests while scanning. A worker is terminated after each scan. Browser and OS memory management, file pickers, clipboard, downloads, network access to the page host and browser extensions remain outside this guarantee.

The scanner reads bounded chunks, keeps per-payload digests and buffers a bounded number of pending records. Its memory use grows with distinct payloads and open-line fingerprints. Limits include 64 GiB logical input, 300,000 matched occurrences per file, 50,000 per line and a 32 MiB Zstd window. A device can run out of resources earlier. Use trusted local files and avoid active writers. Gzip uses platform support. The [embedded Zstd decoder](codec/README.md) requires WebAssembly. Use standard frames without external dictionaries. It checks the last frame boundary and verifies checksums when present. A cleanly removed whole frame cannot be detected from the remaining frames alone.

## Synthetic reference

The [generator](tests/scale.cjs) writes 136 lines. The first image-bearing record has 66 payloads. The 133 checkpoints then use 39 sets of 66, one set of 33 and 93 sets of seven. This gives 3,324 occurrences, each 830,176 Base64 characters with `--large`. All input is fabricated. Values are chosen to test the counters against a known construction. The relative prevalence of repeats cannot be inferred for other sessions.

| Metric | Expected with `--large` |
|---|---:|
| Logical bytes | 2,899,180,563 |
| Longest line, including newline | 139,460,687 |
| Encoded characters | 2,759,505,024 |
| Repeated characters | 2,704,713,408 |
| Repeated occurrences | 3,258 |
| Highest occurrence count | 134 |
| Payloads tied at the maximum | 7 |
| Payloads present in every checkpoint | 7 |

On one development machine, the raw generator output written to a file and read with Node 26 took 3.40 seconds with about 135 MiB peak resident memory. A Zstd level-3 copy was 3,012,052 bytes. The CLI, offline browser and both representations agreed on all report fields in this test. These are observations from one synthetic case. Throughput, memory and compression ratios depend on the machine and the data.

## Separate audio from images

A second [public report](https://github.com/openai/codex/issues/67674) included totals for WAV, PNG and repeated Base64. The optional [mixed generator](tests/mixed.cjs) constructs an independent test matching only those three quantities. It uses three distinct strings per family. It deliberately chooses how the non-repeated characters split across the two families. The original file, line counts, MIME combinations, causes and distribution of duplicates are unknown. No raw data from the report is used. This implementation groups by family, length and block hash, so unlike a per-MIME analysis, two different subtypes in one family can match.

```sh
node tests/mixed.cjs | node weigh.cjs -
node tests/mixed.cjs --large | node weigh.cjs --json -
```

The large pipe emits 14,642,101,189 bytes in 3,319 lines. The longest line is 591,496,773 bytes. The expected audio count is 11,696,323,112 characters, with 11,097,283,112 repeated. The image count is 2,945,343,420 characters, with 2,794,696,136 repeated. Combined repeated length is 13,891,979,248. Running the CLI and browser on a compressed copy produced identical numeric reports. This extremely compressible fixture is for checking streaming and accounting only.

## Test another reader on the three equal-size inputs

Choose the download link below the sample chart, or run `python3 examples.py sample.zip` in the project root. Use a new output name. The [Python builder](examples.py) constructs the records independently of the [JavaScript demo](src/worker.js). Both must agree on every byte of each JSONL, even if ZIP compression differs between systems. Each input has 41 lines, eight checkpoints and 52 media strings, each with 16,384 Base64 characters.

| Input | Distinct | Extra images | Extra audio | Encodings in all eight replacement histories |
|---|---:|---:|---:|---:|
| `echo.jsonl` | 9 | 43 | 0 | 2 |
| `fresh.jsonl` | 52 | 0 | 0 | 0 |
| `audio.jsonl` | 9 | 0 | 43 | 1 |

Start from empty state for each file. Compare the counts with `expected.json`. A repeated field means one occurrence after the first, even in the same record. A payload appearing several times in the same replacement history counts only once toward checkpoint coverage. In `audio.jsonl` the second image and all 44 audio fields use the same Base64 string. A counter which ignores the media family would overcount repeats by one. These minimal test records do not contain valid playable media or a complete session for resumption.

The sample archive is embedded at build time. The page reads user-selected files in slices of at most one MiB and transfers the buffers on demand to a dedicated worker. This keeps reads in the document that received file access, including when a local page and its worker have different opaque origins. The reader receives a compression hint, file size and bytes. The file name stays in the document. A delayed read from a cancelled job cannot supply bytes to the next job.

## Verify or rebuild

```sh
node --test tests/scan.cjs
node tests/scale.cjs | node weigh.cjs --json -
python3 build.py --check
```

The unit suite uses built-in Node modules. With Python 3.9+ run `python3 build.py` after editing `src/`. Run `python3 tests/browser.py` with Playwright and a local Chromium or Chrome installation. Add `--engine firefox` or `--engine webkit` to exercise those Playwright engines. Install the selected engine first. It serves only a static page on loopback, selects generated inputs and verifies a fresh offline download. The same test downloads and reimports the three JSONL inputs and checks each file against the browser demo and CLI. The clipboard is mocked. `python3 tests/cover.py` optionally redraws the covers using the current demos. Font rendering can differ across machines.
