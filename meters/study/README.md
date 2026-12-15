# When two different header histories yield the same saved readings

[Try the comparison](https://tryu-ai.github.io/rollout-weight/meters/) · [中文工具](https://tryu-ai.github.io/rollout-weight/meters/zh/) · [Design and scope](design.md) · [CSV](observations.csv) · [0.159.2](observed-0.159.2.json) · [0.177.4](observed-0.177.4.json)

**A local log can preserve one meter while omitting a different meter from the same HTTP reply.** We used a loopback HTTP service with entirely invented responses and tested macOS Codex CLI [0.159.2](https://github.com/openai/codex/releases/tag/rust-v0.159.2) and [0.177.4](https://github.com/openai/codex/releases/tag/rust-v0.177.4). Each row below represents its own three-turn session. The two builds agreed on every numeric row.

| Case | Default weekly meter sent, % used | Other weekly meter sent | ID in saved events | % used saved |
| --- | --- | --- | --- | --- |
| a | 46, 46, 46 | absent | codex | 46, 46, 46 |
| b | 46, 68, 87 | absent | codex | 46, 68, 87 |
| a+s | 46, 46, 46 | 12, 14, 18 | codex_sample | 12, 14, 18 |
| b+s | 46, 68, 87 | 12, 14, 18 | codex_sample | 12, 14, 18 |
| s+a | 46, 46, 46 | 12, 14, 18 sent first | codex_sample | 12, 14, 18 |
| s+b | 46, 68, 87 | 12, 14, 18 sent first | codex_sample | 12, 14, 18 |

Every reply specified 10 input tokens and 3 output tokens. Each run accumulated 13, 26 and 39 total tokens. The two weekly meters use the same duration and next reset. Only their identities and the supplied percentages distinguish them. Within each build, the three complete parsed `token_count` **payloads** for a+s and b+s were equal in order. This comparison excludes the event envelope, timestamps and session-specific content. Full session files differ.

The paired observations are compatible with zero or 41 percentage points of movement on the default meter. The visible six points describe the **other** meter. An algorithm whose only inputs are these three payloads cannot distinguish the default histories. The numbers 46 and 87 also illustrate a [user's weekly comparison](https://github.com/openai/codex/issues/67921). Our invented intermediate sequence and second meter do not reconstruct that user's case.

### Other controls

- `dual` sends both a 300-minute primary and a 10,080-minute secondary for the same ID. Both survive. `dual+s` retains the sample ID only. Additional IDs and multiple windows within one ID are different.
- `b+secondary` sends a secondary without a primary for an additional ID. The default survives. `b+s+z` and `z+s+b` both retain the alphabetically last additional family in this fixture.
- `switch`, `gap`, `none` and `partial` exercise ID changes, an absent observation and incomplete metadata. `scale` includes 99.25% and 102.5%. `reset` changes reset times. `alternate` sends two windows under the same additional ID.
- A fixed response is an intervention on this one HTTP path. The design does not test production service behavior, account limits, WebSocket events, client UI, price or quota accounting. In particular it does not establish the cause of [a report about different IDs](https://github.com/openai/codex/issues/43136), [a reset disagreement](https://github.com/openai/codex/issues/67082) or [a user-compiled tracker](https://github.com/openai/codex/issues/41220).

### Code path to inspect

For 0.177.4 the [parser](https://github.com/openai/codex/blob/50c90d2e9294930c2a5ee77eb106498f1e2a096e/codex-rs/codex-api/src/rate_limits.rs#L28-L51) emits the default followed by additional IDs from an ordered set. Additional IDs are discovered via a [primary percentage header](https://github.com/openai/codex/blob/50c90d2e9294930c2a5ee77eb106498f1e2a096e/codex-rs/codex-api/src/rate_limits.rs#L263-L270). The [HTTP SSE handler](https://github.com/openai/codex/blob/50c90d2e9294930c2a5ee77eb106498f1e2a096e/codex-rs/codex-api/src/sse/responses.rs#L47-L87) turns snapshots into events. The [turn loop](https://github.com/openai/codex/blob/50c90d2e9294930c2a5ee77eb106498f1e2a096e/codex-rs/core/src/session/turn.rs#L3909-L3914) records each update and [defers emission](https://github.com/openai/codex/blob/50c90d2e9294930c2a5ee77eb106498f1e2a096e/codex-rs/core/src/session/turn.rs#L4205-L4212). [Session state](https://github.com/openai/codex/blob/50c90d2e9294930c2a5ee77eb106498f1e2a096e/codex-rs/core/src/state/session.rs#L417-L428) holds the latest snapshot, which can then appear in a [token count](https://github.com/openai/codex/blob/50c90d2e9294930c2a5ee77eb106498f1e2a096e/codex-rs/core/src/session/mod.rs#L6440-L6449).

For tool authors, preserve the meter identity as well as duration and reset, and state which observations a report cannot see. For a recorder capable of keeping all updates, test both insertion orders and a transition back to one ID. Attaching several meter readings to one completion should not multiply its token totals.

### Check without launching a client

From the repository root, using Python 3.14 and Node.js 26 as tested.

```sh
python3 meters/study/verify.py
node meters/tests/math.cjs
python3 meters/build.py --check
```

The verifier recomputes the projected response using a separate implementation, checks 18 × 3 observations in each version, checks parity and reconstructs the CSV. In JSON, each sent window is `[family, slot, percent, minutes, seconds from anchor to reset]`. The logged projection is `[cumulative total tokens, normalized ID, primary, secondary]` where each window is null or `[percent, minutes, seconds from anchor to reset]`. In CSV, missing fields are empty. The `sameTokenCountPayloads` booleans are computed from actual parsed payloads before projection and deletion. The numeric comparison alone cannot re-establish equality for fields outside the projection.

### Optional full replay on macOS

[replay.py](replay.py) requires an explicit **trusted native executable** for the matching release and macOS `sandbox-exec`. It will not fetch one or run an npm wrapper. The fixture launches the executable with temporary empty home, configuration and working directories, read-only client settings, a fixed local provider and network restricted to the fixture’s own loopback port. No authentication is accepted. Each case starts a new session and resumes it twice. The files are removed as each temporary directory closes. All 108 rows count local fixture replies only.

```sh
python3 meters/study/replay.py --version 0.177.4 --codex-bin /path/to/trusted/native-codex
python3 meters/study/replay.py --version 0.159.2 --codex-bin /path/to/other/trusted/native-codex
```

A separate optional [end-to-end check](../tests/native.py) repeats the 18 sessions for a specified release. It runs the Node reader on the untouched synthetic logs and on gzip and Zstd copies. The resulting 54 checks per version are encoding checks, not additional evidence of incidence.

```sh
python3 meters/tests/native.py --version 0.177.4 --codex-bin /path/to/trusted/native-codex
python3 meters/tests/browser.py --browser chrome firefox webkit
```

The browser checks require Playwright and the named engines. The Python CLI replay uses the standard library. No executable, account material, real session or personal message is distributed.
