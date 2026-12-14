# What the reader can establish

[Inspector](https://tryu-ai.github.io/rollout-weight/) · [中文使用指南](README.zh.md)

## Unit of observation

One file, in file order. The reader streams UTF-8 JSON Lines. It never asks for a directory, opens a referenced file, looks up a URL from a log, renders a thumbnail, or executes an entry. Every physical line contributes its bytes once to the category table, including line endings and any initial byte order mark. An unterminated final line counts if present. The numerator of the main percentage is the number of Base64 characters in repeated image payloads **after JSON unescaping**. The denominator is all decompressed file bytes, including unknown or malformed lines. Escaped characters can occupy more physical bytes than this count.

A file's **logical size** is the length of the decoded stream, before parsing JSON. Repetitive data may already compress extremely well. Repeated bytes describe the structure of the log. They do not establish how much disk space could be reclaimed.

## Supported records

The parser is informed by a pinned public revision of Codex. See the [writer](https://github.com/openai/codex/blob/2cf1fa1e9ed5bbb516d47a21a4c22dd4b23111aa/codex-rs/rollout/src/recorder.rs#L2118-L2150), [item names](https://github.com/openai/codex/blob/2cf1fa1e9ed5bbb516d47a21a4c22dd4b23111aa/codex-rs/history/src/lib.rs#L453-L478), [compaction fields](https://github.com/openai/codex/blob/2cf1fa1e9ed5bbb516d47a21a4c22dd4b23111aa/codex-rs/history/src/lib.rs#L622-L640), [image forms](https://github.com/openai/codex/blob/2cf1fa1e9ed5bbb516d47a21a4c22dd4b23111aa/codex-rs/protocol/src/models.rs#L1011-L1015) and [plain or compressed input](https://github.com/openai/codex/blob/2cf1fa1e9ed5bbb516d47a21a4c22dd4b23111aa/codex-rs/rollout/src/compression.rs#L61-L66). Formats vary. A recognized label is a structural hint, not schema validation.

- The top-level `type` must be in the list in [scan.js](src/scan.js) and `payload` must be an object. A `compacted` line is a checkpoint. A tool result represented by a recognized output subtype under `response_item` is a tool line. The other response and event categories can contain additional kinds of output.
- Candidates are string values of nested `image_url` fields or direct string elements of `images` arrays under `payload`. These include images in structured tool data, which may have other meanings. JSON quoted inside a text string stays text. A matching key in an unfamiliar but structurally similar object can still be counted.
- The prefix is a simple ASCII `data:image/subtype;base64,` (case-insensitive, maximum 96 characters). Check the standard Base64 alphabet, plausible length and optional trailing padding. No normalization of padding. Data-URL parameters, URL-safe alphabets, whitespace, file references, external media, audio, video and bare Base64 fields are outside scope. The excluded-candidate count only covers some failed image-like strings. No image file format or pixel validation.
- For a supported payload, compare its length and ordered list of SHA-256 digests of 128 KiB blocks of the unescaped Base64 string. The MIME prefix is excluded. The first occurrence of each key is distinct. The rest count as repeats, even within one line. Re-encoding, resizing or changing padding can change a match. A cryptographic collision is theoretically possible.
- An occurrence is in replacement history only if under the direct `payload.replacement_history` array of a `compacted` row. An image can count towards a checkpoint only once for the `everyHistory` statistic. This is the number of distinct payloads appearing in that array in **every** checkpoint in the file. The result is zero when there are no checkpoints. The statistic includes checkpoints with an absent or empty history in its denominator.
- Whole-file and per-category totals include unsupported records as separate categories. Lines with malformed syntax or repeated tracked keys are excluded from image counts. Depth over 256 is treated as malformed. A valid JSON object that duplicates an untracked key is not rejected for that reason. Unknown lines and incomplete writes deserve review.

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

On one development machine, the raw generator output written to a file and read with Node 26 took 3.30 seconds with about 133 MiB peak resident memory. A Zstd level-3 copy was 3,012,052 bytes. The CLI, offline browser and both representations agreed on all report fields in this test. These are observations from one synthetic case. Throughput, memory and compression ratios depend on the machine and the data.

## Verify or rebuild

```sh
node --test tests/scan.cjs
node tests/scale.cjs | node weigh.cjs --json -
python3 build.py --check
```

The unit suite uses built-in Node modules. With Python 3.9+ run `python3 build.py` after editing `src/`. To test real browser behavior with Playwright and a local Chromium or Chrome installation, run `python3 tests/browser.py`. It serves only a static page on loopback, selects generated inputs and verifies a fresh offline download. The clipboard is mocked. `python3 tests/cover.py` optionally redraws the covers using the current demos. Font rendering can differ across machines.
