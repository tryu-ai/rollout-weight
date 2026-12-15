# One change to the first model

16 December 2026, Beijing. After inspecting the first 576 runs (including a result of 235 correct with B and 155 under the fence-tolerant business check), repeat the first stage with the intermediate 1.7B model on every one of the same 288 notes. Pin next to the original model details. Keep the first 4B scores. This check holds the tasks, second stage, scoring, unit prices and prompt text fixed. It does not establish an equal-size price schedule. Report all four policies for this model. A change in direction is useful. Do not pool it with 0.6B.

An additional outcome suggested by the first run is weighted cost divided by the number of exact results. For each fixed policy and input mix, compare that ratio with the cost per exact result from B alone. If no correct answers, do not report a finite cost per exact result. Record the counts of B hits replaced with errors, B misses repaired and misses shared by both approaches, with their actual overlap. Under a fixed workload a lower cost per correct answer can still accompany worse quality.

To check reproducibility, run all three models once more on the fixed prompts, in reverse model order, after the first pass. Compare output digests, lengths, flags and scores to the original, excluding latency. Keep each original primary run. Any differences are material to interpreting determinism and will be reported. This replication adds no new test items. Add no more first-stage models on these tasks.

Use `run.py` unchanged on the 1.7B weights by placing a copy of `run.py` and `notes.py` in a separate folder with `mid-model.json` named `models.json`. Pass `A` as the side. Change only that manifest. Do not overwrite earlier outputs.
