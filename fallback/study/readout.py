"""Read the public score ledger and recreate the tables with the Python standard library."""

from pathlib import Path
from collections import defaultdict
import csv, hashlib, json, sys, itertools

HOME = Path(__file__).resolve().parent
sys.path.insert(0, str(HOME))
from notes import check, population, scores
from holdout import fresh, score, train


def ledger():
    expected = json.loads((HOME / "recheck.json").read_text())
    book = HOME / "runs.csv"
    assert hashlib.sha256(book.read_bytes()).hexdigest() == expected["hash"]
    groups = {"first": population(), "fresh": fresh()[0]}
    todo = {q["id"]: q for z in groups.values() for q in z}
    assert len(todo) == len({x["digest"] for x in todo.values()}) == 576
    for q in todo.values():
        check(q)
    results = defaultdict(dict)
    with book.open(newline="") as f:
        for r in csv.DictReader(f):
            raw = todo[r["case_id"]]
            stage = r["model"]
            assert (
                stage in ("a", "m", "b") and stage not in results[r["batch"], raw["id"]]
            )
            valid = r["valid"] == "1"
            correct = r["correct"] == "1"
            boxed = r["fence"] == "1"
            assert scores(raw, r["valid_answer"]) == (correct, valid)
            key = (r["batch"], raw["id"])
            results[key][stage] = dict(
                prompt_tokens=int(r["input_tokens"]),
                generated_tokens=int(r["output_tokens"]),
                valid=valid,
                loose=correct,
                exact=correct and not boxed,
                usable=valid,
                accept=valid and not boxed,
                wrapped=boxed,
                stop=r["end"],
            )
    data = {}
    for batch, tasks in groups.items():
        data[batch] = []
        for task in tasks:
            row = results[batch, task["id"]]
            assert set(row) == set("amb")
            data[batch].append(
                dict(
                    id=task["id"],
                    family=task["kind"],
                    rep=task["rep"],
                    cell=task["id"].rsplit("-", 1)[0],
                    **row,
                )
            )
    assert len(results) == len(todo)
    return data


def div(a, b):
    return round(a / b, 8) if b else None


def compare(rows, who, gate, output=4, rate=25):
    ref = "loose" if gate in ("loose", "usable") else "exact"
    both, won, lost, miss = 0, 0, 0, 0
    a, b, on_miss, retry = 0, 0, 0, 0
    work = lambda d: d["prompt_tokens"] + output * d["generated_tokens"]
    for t in rows:
        m, n = t[who], t["b"]
        a += work(m)
        b += work(n)
        ok = n[ref]
        if not m[gate]:
            retry += 1
            on_miss += work(n)
            out = ok
        else:
            out = m[ref]
        both += out and ok
        won += out and not ok
        lost += ok and not out
        miss += not ok and not out
    n = len(rows)
    assert n == both + won + lost + miss
    pay = rate * a + 100 * on_miss
    naive = rate * a * n + 100 * retry * b
    return dict(
        first=who,
        gate=gate,
        weight=output,
        rate=rate,
        n=n,
        first_units=a,
        base=b,
        retry=retry,
        retry_units=on_miss,
        all_cost=pay / 100,
        expected_from_average=round(naive / n / 100, 8),
        multiplier=div(on_miss * n, retry * b),
        break_even=div(b - on_miss, a),
        total_ratio=div(pay, 100 * b),
        naive_ratio=div(naive, 100 * b * n),
        per_exact_ratio=div(pay * (both + lost), 100 * b * (both + won))
        if both + lost
        else None,
        both=both,
        won=won,
        lost=lost,
        miss=miss,
        direct_correct=both + lost,
        final_correct=both + won,
    )


def write_csv(p, table):
    with p.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(table[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(table)


def main(dest):
    dest.mkdir(parents=True, exist_ok=True)
    data = ledger()
    pinned = json.loads((HOME / "frozen.json").read_bytes())
    assert train(data["first"]) == pinned["policy"]
    assert pinned["replaced"] == fresh()[1]
    holdout = {}
    base, scenarios = [], []
    for stage, items in data.items():
        holdout[stage] = score(items, pinned["policy"])
        ranges = {"all": items}
        for tag in ["family", "cell"]:
            for lbl in sorted(set(row[tag] for row in items)):
                ranges[lbl] = [x for x in items if x[tag] == lbl]
        for l, v in list(ranges.items()):
            if len(v) < 96:
                continue
            for h in (0, 1):
                ranges[l + ("-odd" if h else "-even")] = [
                    x for x in v if x["rep"] % 2 == h
                ]
        for who, gate in itertools.product(
            "am", ["exact", "accept", "loose", "usable"]
        ):
            for key, sub in ranges.items():
                base.append(dict(batch=stage, slice=key, **compare(sub, who, gate)))
                if len(sub) >= 96:
                    for out, price in itertools.product([1, 4, 8], [10, 25, 50, 100]):
                        scenarios.append(
                            dict(
                                batch=stage,
                                slice=key,
                                **compare(sub, who, gate, out, price),
                            )
                        )
    (dest / "policy.json").write_text(json.dumps(holdout, indent=2) + "\n")
    write_csv(dest / "outcomes.csv", base)
    write_csv(dest / "sensitivity.csv", scenarios)
    for z in base:
        if z["slice"] == "all":
            print(
                z["batch"],
                z["first"],
                z["gate"],
                z["retry"],
                z["direct_correct"],
                z["final_correct"],
                z["total_ratio"],
                z["per_exact_ratio"],
            )
    for k, d in holdout.items():
        for key, z in d.items():
            print(
                k,
                key,
                z["initial"],
                z["retry"],
                z["quarter_units"],
                z["exact"],
                z["won"],
                z["lost"],
            )


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("readout.py OUTPUT_DIRECTORY")
    main(Path(sys.argv[1]))
