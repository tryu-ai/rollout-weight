# One image in the log. How many requests carried it?

[Replay eight local tests](https://tryu-ai.github.io/rollout-weight/turns/) · [中文](README.zh.md) · [Recorded counts](observed.json) · [Log inspector](../README.md)

Say you saved a picture once in a three-turn session. Does that tell you how many requests included the image? We tried attaching the same PNG on turn one, two or three. **Each final log held the image once. Our local receiver saw it in three, two or one requests.** This is a counterexample to inferring transmission from the number of copies on disk.

[![Attach on turn 1, 2 or 3. Each rollout stores the image once. A local HTTP test server receives it on 3, 2 or 1 requests.](cover.png)](https://tryu-ai.github.io/rollout-weight/turns/)

## What we observed

We ran Codex CLI 0.159.2 on macOS with a local test provider. A, B and C each stand for a distinct, generated 12 × 12 PNG. A dash means no image. Each row starts in a fresh temporary directory. **Resume** starts a session and resumes it twice. **Fresh** starts a separate session for each turn. In the logs column, a slash separates files. Each request column is the ordered list of image fields in one received HTTP body.

| Test | Thread | Attachments by turn | Logs | Req 1 | Req 2 | Req 3 | Request fields total |
|---|---|---|---|---|---|---|---:|
| First | Resume | A · – · – | A | A | A | A | 3 |
| Middle | Resume | – · A · – | A | – | A | A | 2 |
| Last | Resume | – · – · A | A | – | – | A | 1 |
| Repeat | Resume | A · A · A | AAA | A | AA | AAA | 6 |
| Distinct | Resume | A · B · C | ABC | A | AB | ABC | 6 |
| Fresh | Fresh | A · A · A | A / A / A | A | A | A | 3 |
| Mix | Fresh | A · B · AB | A / B / AB | A | B | AB | 4 |
| Empty | Resume | – · – · – | – | – | – | – | 0 |

Try [repeat](https://tryu-ai.github.io/rollout-weight/turns/#repeat) and [distinct](https://tryu-ai.github.io/rollout-weight/turns/#distinct). Both produce six image fields across three requests, yet only the first reuses the same image throughout. In [mix](https://tryu-ai.github.io/rollout-weight/turns/#mix) there are no repeated images inside an individual file. Our [cross-file reader](../together/README.md) finds two extra copies across the set.

## Measurement and limits

The [optional probe](tests/probe.py) supplies three ordinary PNGs made by [a fixture generator](../together/fixtures.py). It recognizes complete inline strings in `input_image` objects in received `input` arrays and, separately, in each client-written JSONL file. The script checks client thread identities, file counts and the results of the single-file and set readers. Only A/B/C labels, a fixed client and test description, trial flags and the hashes of those generated PNGs are published. No request or session files are in this directory.

The HTTP server sends fixed text and invented usage metadata to complete each interaction. There was **no live model**. This test cannot establish online service behavior, model visibility, caching, token counts, billing, typical usage, or the effect of deleting files. A different client build, transport, compaction strategy, upload mode or thread configuration may give different results. A file reference can have no comparable inline image. The readers report `imageReferences` separately. See the [measurement rules](../METHOD.md).

## Verify without running a client

From the repository root, use Python 3.10+ with no installation of Codex or model keys.

```sh
python3 -I turns/build.py --check
```

This checks the pinned [JSON](observed.json) hash, generated image hashes, observed field sequences and exact bytes of both offline pages. It only verifies the published data. The browser renders those records without running a client or reading any files you select. To rebuild, omit `--check`. Optional tests in [browser.py](tests/browser.py) use Python Playwright with `--engine chromium`, `firefox` or `webkit`. [cover.py](tests/cover.py) renders the cards.

## Optional independent capture

This step actually launches a client. Review the script first. It targets macOS with `sandbox-exec`, Node.js 24+ on PATH and a trusted native **0.159.2** binary you already have. Do not pass a package manager wrapper. The test intentionally stops on other versions. It uses a temporary home and state directory, a read-only client sandbox, a local-only provider and an outbound network restriction to the loopback fixture port. It does not ask for keys or existing logs. Only use it in a clean test environment. Use a new output path.

```sh
python3 -I turns/tests/probe.py --codex-bin /path/to/trusted/native/codex > replay-new.json
python3 -I turns/build.py --check --verify replay-new.json
```

The check compares the projection with the pinned capture. Treat mismatches as new observations to investigate. Never publish raw logs. Independent project, [Apache 2.0](../LICENSE).
