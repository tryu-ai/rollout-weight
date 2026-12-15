"""Optional ordered calls. Stop once an agreement is impossible."""

from itertools import product
from pathlib import Path
import sys
from typing import Callable

HOME = Path(__file__).resolve().parent
LABELS = "ESCI"


def label(text: str) -> str | None:
    token = text.strip()
    return token if len(token) == 1 and token in LABELS else None


def decide(
    first: Callable[[], str], second: Callable[[], str], fallback: Callable[[], str]
) -> str:
    """Call the second judge only on a valid first vote. Any failure of agreement uses B."""
    initial = label(first())
    if initial is None or label(second()) != initial:
        return fallback()
    return initial


def verify():
    for left, right, base in product(
        ["E", "S", "C", "I", "?", "T", "", " I ", "SC"], repeat=3
    ):
        seen = []

        def access(k, x):
            seen.append(k)
            return x

        actual = decide(
            lambda: access("left", left),
            lambda: access("right", right),
            lambda: access("base", base),
        )
        valid = left.strip() in ("E", "S", "C", "I")
        match = valid and left.strip() == right.strip()
        assert actual == (left.strip() if match else base)
        assert ("right" in seen) == valid and ("base" in seen) != match


def replay(book, first="m0", weight=4, rate=25):
    assert first in ["a0", "a1", "m0", "m1"]
    second = first[0] + str(1 - int(first[1]))

    def fee(key):
        i, o, _ = row[key]
        return (i + o * weight) * (100 if key == "b0" else rate)

    skip = base = two = early = hits = before = lost = gained = 0
    for row in book:
        seen = []

        def call(key):
            seen.append(key)
            return row[key][2]

        x = row[first][2]
        y = row[second][2]
        agree = x != "?" and x == y
        plain = x if agree else row["b0"][2]
        result = decide(lambda: call(first), lambda: call(second), lambda: call("b0"))
        assert plain == result
        skip += int(second not in seen)
        base += fee("b0")
        two += fee(first) + fee(second) + (0 if agree else fee("b0"))
        early += sum(map(fee, seen))
        correct = result == row["truth"]
        was = row["b0"][2] == row["truth"]
        hits += int(correct)
        before += int(was)
        lost += int(was and not correct)
        gained += int(correct and not was)
    return dict(
        first=first,
        weight=weight,
        rate=rate,
        n=len(book),
        skipped=skip,
        base=base / 100,
        two=two / 100,
        early=early / 100,
        base_hits=before,
        hits=hits,
        lost=lost,
        gained=gained,
    )


def main(folder):
    sys.path.insert(0, str(HOME))
    from results import load, save

    data = []
    for group in ("first", "follow"):
        pairs = load(HOME / ("follow" if group == "follow" else "") / "scores.csv")
        for lang in ("all", "us", "es", "jp"):
            sub = [r for r in pairs if lang == "all" or r["lang"] == lang]
            for order, w, r in product(
                ["m0", "m1", "a0", "a1"], [1, 4, 8], [10, 25, 50, 100]
            ):
                z = replay(sub, order, w, r)
                data.append(dict(cohort=group, locale=lang, **z))
                if lang == "all" and w == 4 and r == 25:
                    print(group, order, z["skipped"], z["early"], z["hits"])
    folder.mkdir(exist_ok=True, parents=True)
    save(folder / "shortcuts.csv", data)


if __name__ == "__main__":
    verify()
    if len(sys.argv) != 2:
        raise SystemExit("python agreement.py OUTPUT_DIRECTORY")
    main(Path(sys.argv[1]))
