"""Build a text-free score file, or recreate the tables from that file. Standard library only."""

import argparse
import csv
import hashlib
import itertools
import json
from pathlib import Path
import re
import sys
from collections import Counter

HOME = Path(__file__).resolve().parent
sys.path.insert(0, str(HOME))
from infer import inputs

LOCALES = ["us", "es", "jp"]
LABELS = "ESCI"
OPTIONS = ["b", "m2", "m1", "a2", "a1", "literal", "e"]
COLUMNS = [
    "id",
    "truth",
    "literal",
    "model",
    "swap",
    "guess",
    "inputs",
    "outputs",
    "end",
    "sha256",
]


def save(path, rows, columns=None):
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=columns or list(rows[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def package(folder, dest):
    tasks = inputs(folder / "selected.jsonl")
    records = []
    for k in "amb":
        source = [
            json.loads(x)
            for x in (folder / (k + ".jsonl")).read_text(encoding="utf-8").splitlines()
        ]
        plans = [(x, i) for x in tasks for i in ([0] if k == "b" else [0, 1])]
        for (task, swap), row in zip(plans, source, strict=True):
            assert (
                row["id"] == task["id"]
                and row["model"] == k
                and int(row["swap"]) == swap
            )
            lex = int(task["query"].casefold() in task["title"].casefold())
            records.append({**row, "truth": task["label"], "literal": lex})
    save(dest, records, COLUMNS)


def load(path):
    with path.open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 1440
    data = {}
    for row in rows:
        key = row["id"]
        assert re.fullmatch(r"(us|es|jp)-[0-9]{3}", key)
        assert row["guess"] in list(LABELS + "?") and row["truth"] in list(LABELS)
        assert row["literal"] in ("0", "1") and row["end"] in ("stop", "length")
        assert re.fullmatch("[0-9a-f]{64}", row["sha256"])
        item = data.setdefault(
            key,
            dict(id=key, lang=key[:2], truth=row["truth"], literal=int(row["literal"])),
        )
        assert item["truth"] == row["truth"] and item["literal"] == int(row["literal"])
        model = row["model"] + row["swap"]
        assert model not in item
        item[model] = [int(row["inputs"]), int(row["outputs"]), row["guess"]]
        assert item[model][0] > 0 and 0 < item[model][1] <= 32
    assert sorted(data) == [
        f"{l}-{i:03}" for l in sorted(LOCALES) for i in range(1, 97)
    ]
    for item in data.values():
        assert sorted(item) == sorted("id lang truth literal a0 a1 m0 m1 b0".split())
    return list(data.values())


def compressed(path):
    return [
        [x[k] for k in ["id", "truth", "literal", "a0", "a1", "m0", "m1", "b0"]]
        for x in load(path)
    ]


def decision(x, k, weight):
    def cost(v):
        return v[0] + weight * v[1]

    b = x["b0"]
    if k == "b":
        return 0, cost(b), True, b[2]
    if k == "literal":
        return (0, 0, False, "E") if x["literal"] else (0, cost(b), True, b[2])
    if k == "e":
        return 0, 0, False, "E"
    first = x[k[0] + "0"]
    both = k[1] == "2"
    second = x[k[0] + "1"]
    small = cost(first) + (cost(second) if both else 0)
    retry = first[2] == "?" or (both and first[2] != second[2])
    return small, (cost(b) if retry else 0), retry, (b[2] if retry else first[2])


def ratio(a, b):
    return round(a / b, 9) if b else None


def score(rows, k, weight, rate):
    base = small = selected = calls = lost = won = before = right = 0
    matrix = Counter()
    for r in rows:
        a, b, retry, guess = decision(r, k, weight)
        direct = r["b0"]
        base += direct[0] + weight * direct[1]
        small += a
        selected += b
        calls += int(retry)
        ref = direct[2] == r["truth"]
        ours = guess == r["truth"]
        before += int(ref)
        right += int(ours)
        won += int(ours and not ref)
        lost += int(ref and not ours)
        matrix[r["truth"], guess] += 1
    assert right - before == won - lost
    f1 = []
    sizes = {}
    for g in LABELS:
        sizes[g] = sum(matrix[g, p] for p in LABELS + "?")
        pred = sum(matrix[l, g] for l in LABELS)
        support = pred + sizes[g]
        f1.append(2 * matrix[g, g] / support if support else 0.0)
    bill = 100 * selected + rate * small
    n = len(rows)
    data = dict(
        option=k,
        rate=rate,
        weight=weight,
        n=n,
        first_units=small,
        base=base,
        b_calls=calls,
        b_units=selected,
        total=bill / 100,
        mean_estimate=ratio(rate * small * n + 100 * base * calls, 100 * n),
        multiplier=ratio(selected * n, base * calls),
        total_ratio=ratio(bill, 100 * base),
        per_hit_ratio=ratio(bill * before, 100 * base * right) if before else None,
        base_hits=before,
        hits=right,
        gained=won,
        lost=lost,
        accuracy=ratio(right, n),
        macro_f1=round(sum(f1) / 4, 9),
        invalid=sum(matrix[g, "?"] for g in LABELS),
        **{"support_" + g: v for g, v in sizes.items()},
    )
    return data, matrix


def produce(book, dest):
    rows = load(book)
    first = []
    grid = []
    tables = []
    for loc in ["all", *LOCALES]:
        sub = [r for r in rows if loc == "all" or r["lang"] == loc]
        for k in OPTIONS:
            d, mat = score(sub, k, 4, 25)
            first.append(dict(locale=loc, **d))
            for g in LABELS:
                tables.append(
                    dict(
                        locale=loc,
                        option=k,
                        truth=g,
                        **{p: mat[g, p] for p in LABELS},
                        invalid=mat[g, "?"],
                    )
                )
            if k[0] in "am":
                for weight, rate in itertools.product([1, 4, 8], [10, 25, 50, 100]):
                    grid.append(dict(locale=loc, **score(sub, k, weight, rate)[0]))
    save(dest / "results.csv", first)
    save(dest / "grid.csv", grid)
    save(dest / "matrices.csv", tables)
    fmt = {k: sum(x[k][2] == "?" for x in rows) for k in ["a0", "a1", "m0", "m1", "b0"]}
    facts = dict(
        rows=len(rows),
        sha256=hashlib.sha256(book.read_bytes()).hexdigest(),
        invalid=fmt,
    )
    (dest / "checks.json").write_text(
        json.dumps(facts, indent=2) + "\n", encoding="utf-8"
    )
    for r in first:
        if r["locale"] == "all":
            print(
                *(
                    r[x]
                    for x in (
                        "option",
                        "b_calls",
                        "total",
                        "total_ratio",
                        "hits",
                        "gained",
                        "lost",
                        "macro_f1",
                    )
                )
            )
    print("Format errors", fmt)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("output", type=Path)
    cli.add_argument("--from-runs", type=Path)
    cli.add_argument("--scores", type=Path, default=HOME / "scores.csv")
    args = cli.parse_args()
    args.output.mkdir(exist_ok=True, parents=True)
    book = args.scores
    if args.from_runs:
        book = args.output / "scores.csv"
        package(args.from_runs, book)
    produce(book, args.output)
