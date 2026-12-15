"""Freeze the rules with discovery outcomes, then use new notes. Standard library except for --infer."""

from __future__ import annotations

import argparse
from pathlib import Path
import hashlib
import json
import random
import sys

HOME = Path(__file__).resolve().parent
sys.path.insert(0, str(HOME))
from notes import SIZES, REPEATS, generate, population, check


def fresh():
    seen = {x["digest"] for x in population()}
    log = []
    out = []
    for kind, sizes in SIZES.items():
        for size in sizes:
            spare = 2 * REPEATS
            for r in range(REPEATS, 2 * REPEATS):
                trial = generate(kind, size, r)
                while trial["digest"] in seen:
                    next_try = generate(kind, size, spare)
                    log.append([trial["id"], next_try["id"]])
                    trial = next_try
                    spare += 1
                check(trial)
                seen.add(trial["digest"])
                out.append(trial)
    random.Random("new-mix-20261216").shuffle(out)
    return out, log


def cost(x):
    return x["prompt_tokens"] + 4 * x["generated_tokens"]


def read_raw(root, run):
    columns = [
        [
            json.loads(line)
            for line in (root / f"{run}-{t}.jsonl").read_text().splitlines()
        ]
        for t in "amb"
    ]
    tasks = population() if run == "first" else fresh()[0]
    rows = []
    for t, a, m, b in zip(tasks, *columns, strict=True):
        for x in [a, m, b]:
            assert x["id"] == t["id"] and x["prompt_hash"] == t["digest"]
        rows.append(dict(a=a, m=m, b=b, cell=t["id"].rsplit("-", 1)[0]))
    return rows


def decision(row, letter):
    base = row["b"]
    if letter == "b":
        return 4 * cost(base), base["loose"], False
    q = row[letter]
    retry = not q["usable"]
    bill = cost(q) + 4 * cost(base) * retry
    ok = (base if retry else q)["loose"]
    return bill, ok, retry


def train(rows):
    result = {}
    for k in sorted(set(r["cell"] for r in rows)):
        scores = {}
        for letter in ("b", "a", "m"):
            paid = improved = lost = 0
            items = [row for row in rows if row["cell"] == k]
            assert len(items) == 24
            for item in items:
                bill, ok, _ = decision(item, letter)
                base = item["b"]["loose"]
                paid += bill
                improved += ok and not base
                lost += not ok and base
            scores[letter] = (paid, improved, lost)

        def best(net):
            allowed = [
                x
                for x, (_, gain, loss) in scores.items()
                if (loss <= gain if net else loss == 0)
            ]
            return min(allowed, key=lambda x: scores[x][0])

        result[k] = dict(protect=best(False), net=best(True))
    return result


def tally(rows, route):
    total = right = won = lost = first = retry = 0
    per = {}
    for row in rows:
        cell = row["cell"]
        method = route[cell]
        paid, ok, tried = decision(row, method)
        base = row["b"]["loose"]
        gained = ok and not base
        gone = not ok and base
        total += paid
        right += ok
        won += gained
        lost += gone
        first += method != "b"
        retry += tried
        vals = per.setdefault(cell, [0, 0, 0, 0, 0])
        for i, x in enumerate([paid, ok, gained, gone, tried]):
            vals[i] += x
    return dict(
        quarter_units=total,
        exact=right,
        won=won,
        lost=lost,
        initial=first,
        retry=retry,
        second_calls=len(rows) - first + retry,
        cells=dict(sorted(per.items())),
    )


def score(rows, rules):
    routes = {
        mode: {s: v[mode] for s, v in rules.items()} for mode in ["protect", "net"]
    }
    routes.update({method: {s: method for s in rules} for method in "amb"})
    return {k: tally(rows, route) for k, route in routes.items()}


def freeze(path):
    rows = read_raw(path, "first")
    p = HOME / "frozen.json"
    hold, changes = fresh()
    assert len(hold) == 288
    stamp = hashlib.sha256("\n".join(h["digest"] for h in hold).encode()).hexdigest()
    v = dict(policy=train(rows), replaced=changes, holdout_sha256=stamp)
    data = json.dumps(v, sort_keys=True, indent=2) + "\n"
    if p.exists():
        assert p.read_text() == data
    else:
        p.write_text(data)
    print(
        "first attempts by rule",
        *(
            sum(z[mode] != "b" for z in v["policy"].values())
            for mode in ("protect", "net")
        ),
    )
    print("removed duplicates", len(changes))
    for k, x in score(rows, v["policy"]).items():
        print(k, x["quarter_units"], x["exact"], x["won"], x["lost"])


def infer(which, path, dest):
    import run

    hold, _ = fresh()
    meta = json.loads((HOME / "frozen.json").read_text())
    assert (
        hashlib.sha256("\n".join(h["digest"] for h in hold).encode()).hexdigest()
        == meta["holdout_sha256"]
    )
    run.population = lambda: hold
    if which == "m":
        original = run.verify

        def check_weights(folder, side):
            assert side == "A"
            # The first validation function can also read the alternate manifest.
            from tempfile import TemporaryDirectory

            with TemporaryDirectory() as work:
                run.HERE = Path(work)
                (run.HERE / "models.json").write_bytes(
                    (HOME / "mid-model.json").read_bytes()
                )
                original(folder, side)
                run.HERE = HOME

        run.verify = check_weights
    sys.argv = ["run.py", "B" if which == "b" else "A", str(path), str(dest)]
    run.main()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--freeze", type=Path)
    parser.add_argument("--infer", choices=["a", "m", "b"])
    parser.add_argument("--weights", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.freeze:
        freeze(args.freeze)
    elif args.infer and args.output and args.weights:
        infer(args.infer, args.weights, args.output)
    else:
        parser.error("Use --freeze DIR or --infer a|m|b --weights DIR --output FILE")
