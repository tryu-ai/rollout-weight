"""Check numeric observations independently of the optional live client."""

# SPDX-License-Identifier: Apache-2.0
from pathlib import Path
import csv
import io
import json
import argparse

HERE = Path(__file__).resolve().parent


def projected(records):
    out = []
    for i, inputs in enumerate(records, 1):
        # Independent of replay.py. A default slot is present even in
        # the absence of meter headers. Only a primary discovers another id.
        fam = max(
            [f for f, s, *_ in inputs if s == "primary" and f != "codex"],
            default="codex",
        )
        got = {
            s: [v, m, r]
            for f, s, v, m, r in inputs
            if f == fam and (v != 0 or m or r is not None)
        }
        out.append(
            [13 * i, fam.replace("-", "_"), got.get("primary"), got.get("secondary")]
        )
    return out


def compare():
    w = io.StringIO()
    t = csv.writer(w, lineterminator="\n")
    t.writerow(
        [
            "version",
            "case",
            "turn",
            "sent_families",
            "sent_windows",
            "kept_id",
            "primary_percent",
            "primary_minutes",
            "primary_reset_offset_s",
            "secondary_percent",
            "secondary_minutes",
            "secondary_reset_offset_s",
            "total_tokens",
        ]
    )
    before = None
    for version in ("0.159.2", "0.177.4"):
        d = json.loads((HERE / ("observed-" + version + ".json")).read_text())
        assert d.pop("version") == version
        assert d["trials"] == 18 and d["responses"] == 54
        assert len(d["sent"]) == len(d["saved"]) == 18
        if before is not None:
            assert before == d
        before = d
        same = d["sameTokenCountPayloads"]
        assert len(same) == 8
        for name, pair in d["sent"].items():
            obs = d["saved"][name]
            assert len(pair) == 3 and projected(pair) == obs, name
            for turn, (submitted, (n, id_, a, b)) in enumerate(zip(pair, obs), 1):
                t.writerow(
                    [
                        version,
                        name,
                        turn,
                        len({r[0] for r in submitted}),
                        len(submitted),
                        id_,
                        *(a or [""] * 3),
                        *(b or [""] * 3),
                        n,
                    ]
                )
        for k, agree in same.items():
            a, b = k.split(" vs ")
            assert agree == (d["saved"][a] == d["saved"][b])
        for pair in [("a+s", "b+s"), ("s+a", "s+b")]:
            for key in pair:
                assert [r[2][0] for r in d["saved"][key]] == [12, 14, 18]
                assert all(r[1] == "codex_sample" for r in d["saved"][key])
            assert same[" vs ".join(pair)]
        assert not same["a vs b"]
        assert [v[2][0] for v in d["saved"]["a"]] == [46, 46, 46]
        assert [v[2][0] for v in d["saved"]["b"]] == [46, 68, 87]
    return w.getvalue()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--write", action="store_true")
    args = p.parse_args()
    if not __debug__:
        raise SystemExit("Run Python with assertions enabled")
    table = compare()
    dst = HERE / "observations.csv"
    if args.write:
        dst.write_text(table, encoding="utf-8")
    else:
        assert dst.read_text(encoding="utf-8") == table
    print(
        len(table.splitlines()) - 1,
        "synthetic HTTP responses. Both numeric projections match.",
    )
