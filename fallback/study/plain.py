"""After-the-fact control using the known forms, without an answer key or model at inference."""

import re
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from notes import population
from holdout import fresh


def solve(body):
    lines = body.strip().splitlines()
    if not lines:
        return None
    if lines[0].startswith("Order "):
        which = re.fullmatch(r"Order ([A-Z])", lines[0])
        last = {}
        for row in lines[1:]:
            update = re.fullmatch(r"([A-Z]) = ([1-9])", row)
            if not update:
                return None
            last[update[1]] = int(update[2])
        return [last[which[1]]] if which and which[1] in last else None
    if lines[0].startswith("Deadline "):
        goal = re.fullmatch(r"Deadline (\d+) / weight (\d+)", lines[0])
        if not goal:
            return None
        due, load = map(int, goal.groups())
        offers = []
        for row in lines[1:]:
            bid = re.fullmatch(
                r"Bid ([A-Z]) \| days (\d+) \| capacity (\d+) \| price (\d+)", row
            )
            if not bid:
                return None
            if int(bid[2]) <= due and int(bid[3]) >= load:
                offers.append((int(bid[4]), bid[1]))
        return [min(offers)[1]] if offers else None
    parts = []
    for row in lines:
        lot = re.fullmatch(r"Lot [A-Z] \| requested [1-9] \| arrived ([1-9])", row)
        if not lot:
            return None
        parts.append(int(lot[1]))
    return parts


if __name__ == "__main__":
    for name, tasks in [("first", population()), ("fresh", fresh()[0])]:
        bodies = [
            q["prompt"].split("Your input\n")[1].split("\nYour output")[0]
            for q in tasks
        ]
        output = [solve(s) for s in bodies]
        exact = sum(y == x["answer"] for x, y in zip(tasks, output, strict=True))
        print(name, exact, "/", len(tasks))
        assert exact == len(tasks)
    for other in [
        "",
        "Order Z\nP = 7",
        "Lot P | requested 1 | arrived ?",
        "Deadline 5 / weight 3\nNo bids",
    ]:
        assert solve(other) is None
