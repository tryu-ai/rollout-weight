"""Optional. Test the Node reader on fresh, synthetic CLI logs before temporary file removal."""

# SPDX-License-Identifier: Apache-2.0
import argparse
from compression import zstd
from pathlib import Path
import json
import sys
import tempfile
import time
import gzip
import subprocess

meter = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(meter / "study"))
import replay  # noqa: E402


def report(file):
    out = subprocess.run(
        ["node", str(meter / "report.cjs"), "--", str(file)],
        capture_output=True,
        timeout=35,
    )
    if out.returncode or out.stderr:
        raise ValueError("Unable to read generated sample")
    for word in (
        str(file).encode(),
        b"fixture",
        b"codex_sample",
        b"rate_limits",
        b"local-meter-",
        b"timestamp",
        b"thread",
        b"prompt",
    ):
        assert word not in out.stdout
    return json.loads(out.stdout)


def main():
    opts = argparse.ArgumentParser(description=__doc__)
    opts.add_argument("--codex-bin", required=True, type=Path)
    opts.add_argument("--version", choices=replay.VERSIONS, required=True)
    args = opts.parse_args()
    if (
        not __debug__
        or sys.platform != "darwin"
        or not Path("/usr/bin/sandbox-exec").is_file()
    ):
        raise SystemExit(
            "This optional check needs macOS with sandbox-exec and Python assertions enabled."
        )
    executable = args.codex_bin.resolve(strict=True)
    start = int(time.time())
    expected = json.loads(
        (meter / "study" / ("observed-" + args.version + ".json")).read_text()
    )
    tests = 0
    examples = {}
    for name, obs in replay.inputs().items():
        with (
            tempfile.TemporaryDirectory(prefix="check-meters-") as tmp,
            replay.loopback(obs, start) as (port, seen),
        ):
            base = Path(tmp).resolve()
            recorded = replay.client(executable, args.version, base, port)
            assert len(seen) == 3
            assert [replay.project(y, start) for y in recorded] == expected["saved"][
                name
            ]
            (f,) = (base / "fresh/sessions").rglob("*.jsonl")
            raw = f.read_bytes()
            a = report(f)
            assert a.pop("encoding") == "plain" and a["events"] == 3
            assert a["observations"] == sum(
                int(x is not None) for v in expected["saved"][name] for x in v[2:]
            )
            for alg, fn in (("gzip", gzip.compress), ("zstd", zstd.compress)):
                g = base / ("fixtures." + alg)
                g.write_bytes(fn(raw))
                b = report(g)
                assert b.pop("encoding") == alg and b == a
            examples[name] = a
            tests += 3
    assert examples["a"]["largestRise"] is None
    assert examples["b"]["largestRise"]["deltaPoints"] == 22
    assert examples["a+s"]["largestRise"]["deltaPoints"] == 4
    assert examples["b+s"] == examples["a+s"] == examples["s+b"] == examples["s+a"]
    assert examples["switch"]["exampleBreak"]["status"] == "meter"
    assert examples["gap"]["withoutReadings"] == 1
    assert examples["none"]["observations"] == 0
    assert examples["reset"]["exampleBreak"]["status"] == "changed"
    print(
        args.version,
        len(examples),
        "local three-reply trials.",
        tests,
        "successful file checks.",
    )


if __name__ == "__main__":
    main()
