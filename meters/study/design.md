# One response, two meters

A local serialization experiment for Codex CLI on macOS. No OpenAI account, real provider, or model is used. Only the small, invented numbers below enter the experiment. We test what the local file preserves. We cannot infer a production backend's headers, how often this combination occurs, or what a subscription was charged.

## Design before the paired run

Exploratory checks on CLI 0.159.2 and 0.177.4 already showed a single additional family instead of two in one arrangement. The following is a targeted demonstration, not blind discovery.

Use three requests in a fresh thread, resuming twice. In each turn an HTTP loopback fixture returns SSE, a fixed completion, 10 input tokens and 3 output tokens. Look at the `event_msg/token_count` records for those three requests. Compare two separate runs with the same resets and model. Ignore timestamps and thread IDs. Test full equality on the **ordered token-count payloads**, not whole files.

| Group | Default weekly used % | Second weekly used % | Prediction |
| --- | --- | --- | --- |
| A alone, B alone | A = 46, 46, 46. B = 46, 68, 87 | None | The three recorded readings differ between A and B. |
| A plus S, B plus S | Same A or B | S = 12, 14, 18 | Only S remains in the three token-count records. Those payloads match between runs. |
| Reverse insertion | Same A or B | Same S, send it first | Same output as above. |
| Split default | Primary = 8, 16, 22 over 300 minutes. Secondary = B over 10,080 | None, then S | Windows inside one family can coexist. A second family is a different case. |
| More controls | B plus additional secondary only, B plus two named families in both orders, B then two then B | Varies | Check the additional-primary discovery condition, ordering and what returns when one source goes away. |
| Gaps and scale | No meter, incomplete metadata, over 100, fractional, changing reset | None | Verify that a missing reading is not reconstructed from tokens. |

The assigned default jumps by **41 percentage points** in B. Neither 41 nor the 6 points on S is a rate conversion. The names `codex-sample` and `codex-zed` are synthetic header families. The test does not direct any real quota service to send anything.

## Reproduction contract

Keep the two release versions separate. No account configuration, telemetry, private prompts, or existing session is needed. Use a temporary home with a client sandbox allowing only the local fixture port. A completion must arrive once per turn, no authorization header is accepted, and recovery after a client error is not an extra turn. If the file shape changes, fail and inspect. A future release preserving more meters would be a useful change to document.

In addition to these paired runs, a separate test suite should try missing minutes, stale reset times, inconsistent file order, malformed UTF-8, absent family identifiers, simultaneous different IDs, and repeated readings. Never equate an observation with a billing event.
