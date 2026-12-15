"""Synthetic receiving notes, delivery bids and item amendments. Standard library only."""

import hashlib
import json
import random
import re
import string


SIZES = {
    "receive": (1, 3, 6, 10),
    "bid": (2, 4, 8, 12),
    "amend": (2, 5, 10, 16),
}
REPEATS = 24
SYSTEM = (
    "Reply with one JSON array and nothing else. Follow the examples. No explanations."
)


def generate(kind, n, rep):
    case = f"{kind}-{n:02}-{rep:02}"
    rng = random.Random("roundtrip/20261216/v1/" + case)
    digit = lambda: rng.randint(1, 9)
    if kind == "receive":
        guide = (
            "Give the quantity that actually arrived on each line, in order. "
            "Use integers from 1 to 9. Ignore requested amounts. "
            "Example input\nLot X | requested 7 | arrived 3\nLot Y | requested 5 | arrived 6\n"
            "Example output\n[3,6]\nYour input\n"
        )
        gold = []
        lines = []
        for letter in rng.sample(string.ascii_uppercase, n):
            req, got = digit(), digit()
            gold.append(got)
            lines.append(f"Lot {letter} | requested {req} | arrived {got}")
        candidates = None
    elif kind == "bid":
        due, weight = rng.randint(3, 7), rng.randint(3, 7)
        guide = (
            "Choose the least expensive bid with days at most the deadline AND capacity "
            "at least the weight. Return one uppercase bid letter in a JSON array.\n"
            "Example input\nDeadline 4 / weight 5\nBid Y | days 3 | capacity 4 | price 1\n"
            'Bid Z | days 4 | capacity 7 | price 9\nExample output\n["Z"]\nYour input\n'
        )
        candidates = []
        while not candidates:
            lines = [f"Deadline {due} / weight {weight}"]
            offers = {}
            for label, fee in zip(
                string.ascii_uppercase, rng.sample(range(10, 100), n)
            ):
                days, cap = digit(), digit()
                lines.append(
                    f"Bid {label} | days {days} | capacity {cap} | price {fee}"
                )
                if days <= due and cap >= weight:
                    candidates.append(label)
                    offers[label] = fee
        gold = [min(offers, key=offers.get)]
    else:
        assert kind == "amend"
        guide = (
            "Read from top to bottom. Each new line replaces the previous quantity for that order. "
            "Give the latest quantity for the requested order, as one integer from 1 to 9.\n"
            "Example input\nOrder X\nX = 2\nY = 6\nX = 3\nExample output\n[3]\nYour input\n"
        )
        pool = rng.sample(string.ascii_uppercase, min(5, n))
        target = rng.choice(pool)
        force = rng.randrange(n)
        lines = [f"Order {target}"]
        gold = []
        for i in range(n):
            key = target if i == force else rng.choice(pool)
            value = digit()
            lines.append(f"{key} = {value}")
            if key == target:
                gold = [value]
        candidates = None
    prompt = guide + "\n".join(lines) + "\nYour output\n"
    digest = hashlib.sha256((SYSTEM + "\0" + prompt).encode()).hexdigest()
    return dict(
        id=case,
        kind=kind,
        n=n,
        rep=rep,
        prompt=prompt,
        digest=digest,
        answer=gold,
        candidates=candidates,
    )


def population():
    v = [
        generate(kind, n, i)
        for kind, sizes in SIZES.items()
        for n in sizes
        for i in range(REPEATS)
    ]
    random.Random("workload-mix-v1").shuffle(v)
    return v


def unbox(text):
    match = re.fullmatch(
        r"\s*```(?:json)?[ \t]*\r?\n([\s\S]+?)\r?\n```\s*", text, re.I | re.ASCII
    )
    return match[1] if match else text


def parse(reply):
    try:
        a = json.loads(reply)
    except (ValueError, RecursionError):
        return None
    return a if isinstance(a, list) else None


def scores(task, reply):
    x = parse(reply)
    if task["kind"] == "bid":
        ok = bool(
            x is not None
            and len(x) == 1
            and type(x[0]) is str
            and x[0] in task["candidates"]
        )
    else:
        expected = task["n"] if task["kind"] == "receive" else 1
        ok = bool(
            x is not None
            and len(x) == expected
            and all(type(u) is int and 1 <= u <= 9 for u in x)
        )
    return bool(ok and x == task["answer"]), ok


def check(task):
    """Independent text-based reference, no access to generation state."""
    given = (
        task["prompt"].split("Your input\n")[1].split("\nYour output")[0].splitlines()
    )
    if task["kind"] == "receive":
        assert len(given) == task["n"]
        answer = [int(x.rsplit(" ", 1)[1]) for x in given]
    elif task["kind"] == "amend":
        key = given[0][-1]
        assert len(given) == task["n"] + 1
        answer = [int(dict(x.split(" = ") for x in given[1:])[key])]
    else:
        a, b = map(int, re.findall(r"\d+", given[0]))
        good = []
        for line in given[1:]:
            x, y, z = map(int, re.findall(r"\d+", line))
            if x <= a <= 9 and y >= b:
                good.append((z, line[4]))
        assert sorted(t[1] for t in good) == sorted(task["candidates"])
        answer = [min(good)[1]]
    assert task["answer"] == answer
    assert scores(task, json.dumps(answer)) == (True, True)
    for bad in (
        "[]",
        "[null]",
        "[true]",
        "[0]",
        "[1.0]",
        "[12]",
        '["yz"]',
        "{}",
        "ok",
        "```json\n[1]\n```",
    ):
        assert scores(task, bad) == (False, False)


if __name__ == "__main__":
    items = population()
    assert len(items) == len({t["id"] for t in items}) == 288
    for t in items:
        check(t)
    print("verified", len(items), "distinct", len(set(t["digest"] for t in items)))
