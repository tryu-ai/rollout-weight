"""Follow-up sample in disjoint query positions 97 to 192. No changes to the original cohort."""

import json
from pathlib import Path
import sys
import selection
from infer import inputs


def extend(folder, original, target):
    old = inputs(original)
    selection.SIZE = 192
    try:
        data = selection.select(folder)
    finally:
        selection.SIZE = 96
    new = []
    start = []
    for j, lang in enumerate(selection.LANGS):
        assert all(t["lang"] == lang for t in data[j * 192 : (j + 1) * 192])
        block = data[j * 192 : (j + 1) * 192]
        assert len({x["query"].casefold() for x in block}) == 192
        start.extend(block[:96])
        for i, item in enumerate(block[96:]):
            new.append({**item, "id": f"{lang}-{i + 1:03}"})
    assert start == old
    assert not {x["ref"] for x in new} & {x["ref"] for x in old}
    with target.open("x", encoding="utf-8") as h:
        for row in new:
            print(json.dumps(row, ensure_ascii=False, separators=(",", ":")), file=h)


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit("python next_batch.py DATASET ORIGINAL_FILE SECOND_FILE")
    extend(*(Path(k) for k in sys.argv[1:]))
