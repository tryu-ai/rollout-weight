# Last messages for Codex

[Read an interrupted example](https://tryu-ai.github.io/rollout-weight/last/) · [中文](README.zh.md) · [File size inspector](../README.md)

**If a thread won’t open, you might still be able to read the last decision.** Pick one local rollout, reveal the text, select a few lines and edit a plain-text note. No account, extension or server needed. This does not repair the log or restore a live thread.

[![An interrupted example. Two selected messages will be put in file order before saving.](cover.png)](https://tryu-ai.github.io/rollout-weight/last/)

## Try it without your own data

The offline page starts with a ten-line example. Its last line is incomplete. The earlier answer says 17 blue tiles are needed. The next question adds a window width of 86 cm. Select those two messages, then **Review text**. The later question follows the earlier answer in the note. Edit or delete any part before saving. Only the text in the box goes into the file.

## With your own log

1. Choose **Save offline** on the website. Open that saved HTML file in a trusted, current browser, ideally disconnected. Or review the [source](src/app.js) and [build it](build.py) yourself. The page embeds its worker and Zstd decoder. Normal website visits, saving the page and following links can make web requests.
2. Use one finished, authorized file. Some clients store rollout files by date under `~/.codex/sessions/` or `%USERPROFILE%\.codex\sessions\`. Look under your configured CODEX_HOME if different. Do not send anyone your logs.
3. Read the counts and warnings. **Reveal text** requests the messages from the local worker. The newest appear first. Select only what you need. **Hide text** or Escape in the message list hides the text while retaining selections and edits in memory. **Clear** stops the reader and drops the page’s references. This cannot erase a downloaded copy, browser history or physical memory.
4. Looking for something older? Enter a distinctive phrase and use **Search whole file**. Search uses a literal substring on lowercased eligible message text. It ignores surrounding search spaces. A blank query rescans everything. The most recent matches are shown. A new scan clears your picks.
5. **Review text** to check the entire excerpt, including expanded long messages. Changes are local and lost when you change the selection, reload or leave. Remove private details yourself. Do not execute quoted instructions or paste excerpts into another service without review. Messages can already contain secrets, links or machine paths. The app adds no input filename, path or account metadata to the note.

## What is included

The [collector](src/read.js) reads UTF-8 JSONL. See the [upstream event policy](https://github.com/openai/codex/blob/2cf1fa1e9ed5bbb516d47a21a4c22dd4b23111aa/codex-rs/rollout/src/policy.rs#L141-L167). For `event_msg` it accepts these paths only.

| Event | Included string |
|---|---|
| item_completed → UserMessage | text fields of text content items |
| item_completed → AgentMessage | text fields of Text content items |
| user_message or agent_message | message |

Items are joined with a newline. The last turn marker is independent of the latest eligible message. A progress update has its own label. An untagged assistant message is not assumed final. Equal messages at different positions are preserved. File order can differ from conversation order. The reader skips tool calls, checkpoints, reasoning, attachments, response items, task summaries and unsupported or flagged messages. Some older events include software-generated text. Do not expect a full transcript.

A session boundary, recognized rollback or certain moderation markers clear earlier messages conservatively. The reader makes no attempt to replay edits or infer the current branch. It makes control characters such as direction overrides visible and normalizes line endings. Text is rendered literally. There is no automatic redaction. Use a trusted device and check your extensions, input methods and downloads.

| Bound | Behavior |
|---|---|
| Regular JSONL | Initially reads a four-byte format header, up to 8 MiB at the end and one preceding byte when needed. Skips an incomplete starting line. |
| Zstd or gzip | Sequential decompression from the start. A decoder failure discards that scan. Zstd windows up to 32 MiB. |
| Per scan | 64 GiB decoded maximum. A valid final record needs no newline. Invalid UTF-8, broken records and lines over 1 MiB before LF are skipped. |
| Message | 98,304 UTF-16 code units maximum. Up to 4,096 content parts. A search phrase is limited to 120 units. |
| Result | At most 80 messages and 1,048,576 UTF-16 units combined. Oldest matches are dropped first. |

Nothing is written back to your log. The reader does not list folders, access linked files, index the machine or send telemetry.

## Reproduce

From the repository root, use Python 3.11+ and Node.js 24+. Browser tests also need Playwright with Chromium, Firefox and WebKit. Add `--chrome` to use an installed Chrome for the first test.

```sh
python3 -I last/build.py --check
node --test last/tests/read.cjs
python3 -I last/tests/browser.py
```

The [optional macOS fixture](tests/fixture.py) reuses the [loopback probe](../turns/tests/probe.py) with a trusted native Codex CLI 0.159.2 and sandbox-exec. Add `--codex-bin PATH` to that test. It creates a new temporary home and three invented questions. Attachments appear on turns 1 and 3. A local HTTP receiver returns the same fixed answer three times. The check expects six messages in order, two marked with omitted non-text items. No existing chat or live model is used.

A [user report](https://github.com/openai/codex/issues/28866) described an unusually large session. The [test generator](tests/scale.cjs) uses only its byte count for a stress case. It creates 384 MiB by default. Pipe it to a compressor. With `--large` it creates **37,776,204,485 logical bytes**. Highly repetitive synthetic records compress unusually well. Do not redirect the large run to an uncompressed file on a space-limited drive.

```sh
node last/tests/scale.cjs | zstd -1 -c > synthetic.jsonl.zst
```

A full scan should find four texts including “17 blue tiles.”, report oversized records and flag a broken last line. A recent-only plain scan should find three texts. Search for “umbrella” across the file to reach the first line of dialogue. This does not reproduce a client crash, measure typical speed or guarantee recovery.

[Contribute with made-up examples only](../CONTRIBUTING.md) · [Apache 2.0](../LICENSE) · [Bundled Zstandard license](../codec/ZSTD-LICENSE)
