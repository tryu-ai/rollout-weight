"""Optional local reproduction. No file downloads. Record only short array answers and score data."""

import argparse
from hashlib import sha256, file_digest
from importlib.metadata import version
import json
import os
from pathlib import Path
import sys
from time import monotonic

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from notes import SYSTEM, check, population, scores, unbox


def verify(folder, side):
    meta = json.loads((HERE / "models.json").read_bytes())[side]
    if set(q.name for q in folder.iterdir() if not q.name.startswith(".")) != set(
        meta["files"]
    ):
        raise ValueError("Use a folder with just the files listed in models.json")
    for name, value in meta["files"].items():
        with (folder / name).open("rb") as f:
            if file_digest(f, "sha256").hexdigest() != value:
                raise ValueError(f"Unexpected bytes in {name}")
    for name in ("config.json", "tokenizer_config.json"):
        if "auto_map" in json.loads((folder / name).read_bytes()):
            raise ValueError("Expected stock model types")


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("side", choices=["A", "B"])
    cli.add_argument("path", type=Path)
    cli.add_argument("dest", type=Path)
    cli.add_argument("--smoke", action="store_true")
    a = cli.parse_args()
    if a.dest.exists() and not a.smoke:
        cli.error("Select an unused output file")
    verify(a.path, a.side)
    os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1")
    from mlx_lm import load, stream_generate
    from mlx_lm.sample_utils import make_sampler
    import mlx.core as mx

    mx.random.seed(120)
    model, tok = load(
        str(a.path.resolve()), tokenizer_config={"trust_remote_code": False}
    )
    sampling = make_sampler(temp=0.0)

    def call(msg):
        messages = [dict(role="system", content=SYSTEM), dict(role="user", content=msg)]
        tokens = tok.apply_chat_template(
            messages, tokenize=True, add_generation_prompt=True, enable_thinking=False
        )
        if hasattr(tokens, "input_ids"):
            tokens = tokens.input_ids
        t = monotonic()
        parts = []
        for y in stream_generate(model, tok, tokens, max_tokens=96, sampler=sampling):
            parts.append(y.text)
        mx.synchronize()
        elapsed = monotonic() - t
        if y.prompt_tokens != len(tokens) or not 0 < y.generation_tokens <= 96:
            raise ValueError("Check token counts")
        return dict(
            prompt_tokens=int(y.prompt_tokens),
            generated_tokens=int(y.generation_tokens),
            end=y.finish_reason,
            elapsed_ms=round(elapsed * 1000, 3),
        ), "".join(parts)

    warm, warm_text = call(
        "Please return the array of the two integers 3 and 7 in order."
    )
    print(
        "warmup",
        a.side,
        warm,
        json.dumps(
            dict(
                brackets=warm_text.count("["),
                fence=warm_text.count(chr(96) * 3),
                empty_pair=warm_text.count("<think>\n\n</think>"),
                only_numbers=set(warm_text.strip()).issubset(set("[] ,1234567890\n")),
            )
        ),
        *[version(k) for k in ("mlx", "mlx-lm", "transformers")],
        flush=True,
    )
    if a.smoke:
        return
    with a.dest.open("x", encoding="utf-8") as f:
        for i, entry in enumerate(population()):
            check(entry)
            row, text = call(entry["prompt"])
            correct, admissible = scores(entry, text)
            row.update(
                id=entry["id"],
                side=a.side,
                prompt_hash=entry["digest"],
                output_hash=sha256(text.encode()).hexdigest(),
                exact=correct,
                accept=admissible,
            )
            inner = unbox(text)
            relaxed, usable = scores(entry, inner)
            row.update(boxed=(text != inner), loose=relaxed, usable=usable)
            if usable:
                row["answer"] = json.loads(inner)
            print(json.dumps(row, separators=(",", ":")), file=f, flush=True)
            if (i + 1) % 36 == 0:
                print(a.side, i + 1, flush=True)


if __name__ == "__main__":
    main()
