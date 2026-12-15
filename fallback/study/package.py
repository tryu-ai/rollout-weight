"""Compile public scores from local run.py results. No file paths or raw responses in the package."""

import csv
import hashlib
import json
import sys
from pathlib import Path
from statistics import median

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from notes import check, population, scores
from holdout import fresh


def fetch(base, run, role):
    data = [
        json.loads(z) for z in (base / f"{run}-{role}.jsonl").read_text().splitlines()
    ]
    if len(data) != 288:
        raise ValueError("incomplete model batch")
    assert [q["side"] for q in data] == ["B" if role == "b" else "A"] * 288
    return data


def rows_for(base, batch, role):
    data = fetch(base, batch, role)
    stage = "fresh" if batch == "test" else "first"
    tasks = fresh()[0] if stage == "fresh" else population()
    for i, (task, item) in enumerate(zip(tasks, data, strict=True)):
        check(task)
        assert item["prompt_hash"] == task["digest"] and item["id"] == task["id"]
        pair = (item["exact"], item["accept"])
        relaxed = (item["loose"], item["usable"])
        assert pair == ((False, False) if item["boxed"] else relaxed)
        norm = (
            json.dumps(item["answer"], separators=(",", ":"))
            if "answer" in item
            else ""
        )
        assert scores(task, norm) == relaxed
        if not 1 <= item["generated_tokens"] <= 96 or item["prompt_tokens"] < 1:
            raise ValueError("bad token counts")
        yield dict(
            batch=stage,
            case_id=task["id"],
            model=role,
            input_tokens=item["prompt_tokens"],
            output_tokens=item["generated_tokens"],
            end=item["end"],
            fence=int(item["boxed"]),
            valid=int(item["usable"]),
            correct=int(item["loose"]),
            valid_answer=norm,
            sha256=item["output_hash"],
        )


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def package(base, dest):
    dest.mkdir(exist_ok=True, parents=True)
    allrows = []
    repeats = {}
    for role in ["a", "m", "b"]:
        orig = list(rows_for(base, "first", role))
        allrows += orig
        allrows += list(rows_for(base, "test", role))
        if (base / f"repeat-{role}.jsonl").exists():
            rep = list(rows_for(base, "repeat", role))
            repeats[role] = dict(
                compared=len(rep),
                same=sum(x == y for x, y in zip(rep, orig, strict=True)),
            )
    with (dest / "runs.csv").open("w", newline="", encoding="utf-8") as f:
        wr = csv.DictWriter(f, fieldnames=list(allrows[0]), lineterminator="\n")
        wr.writeheader()
        wr.writerows(
            sorted(allrows, key=lambda r: (r["batch"], r["case_id"], r["model"]))
        )
    out = dict(hash=digest(dest / "runs.csv"), rows=len(allrows), repeat_check=repeats)
    for role in ["a", "m", "b"]:
        out[role] = {}
        for v in ["first", "test", "repeat"]:
            if (base / f"{v}-{role}.jsonl").is_file():
                out[role][v] = dict(
                    median_ms=round(
                        median(t["elapsed_ms"] for t in fetch(base, v, role)), 3
                    )
                )
    (dest / "recheck.json").write_text(json.dumps(out, indent=2) + "\n")
    print(out)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("package.py RUN_DIRECTORY OUTPUT_DIRECTORY")
    package(Path(sys.argv[1]), Path(sys.argv[2]))
