"""Rebuild the published measurements and pages offline, without any model or network."""

from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256
import csv
import json
import subprocess
import sys
import shutil

ROOT = Path(__file__).resolve().parent


def check(folder, manifest):
    for line in (folder / manifest).read_text(encoding="utf-8").splitlines():
        digest, path = line.split("  ", 1)
        candidate = (folder / path).resolve()
        assert candidate.is_relative_to(ROOT)
        assert digest == sha256(candidate.read_bytes()).hexdigest(), path


def run(root, script, *args):
    cmd = [sys.executable, "-B", str(root / script), *(str(x) for x in args)]
    subprocess.run(cmd, cwd=root, check=True, stdout=subprocess.DEVNULL)


def same(a, b, *names):
    for key in names:
        if (a / key).read_bytes() != (b / key).read_bytes():
            raise ValueError(f"Mismatch in {key}")


def main(dest):
    if not __debug__:
        raise SystemExit("Enable Python assertions.")
    for k in ("study", "store", "src", "examples"):
        shutil.copytree(
            ROOT / k, dest / k, ignore=shutil.ignore_patterns("__pycache__", "*.pyc")
        )
    shutil.copyfile(ROOT / "build.py", dest / "build.py")
    origin = ROOT / "study"
    forms = dest / "study"
    for manifest in ("protocol.sha256", "robustness.sha256", "holdout.sha256"):
        check(origin, manifest)
    run(forms, "readout.py", forms)
    run(forms, "plain.py")
    same(origin, forms, "outcomes.csv", "sensitivity.csv", "policy.json")
    print(
        "Forms: designs, regenerated tasks, score ledger, fixed rules and tables match."
    )
    market = ROOT / "store"
    for manifest in ("protocol.sha256", "next.sha256"):
        check(market, manifest)
    t = sha256(b"T").hexdigest()
    total = 0
    for cohort in ("", "follow"):
        origin = market / cohort
        fresh = dest / "store" / cohort
        run(dest / "store", "results.py", fresh, "--scores", origin / "scores.csv")
        same(origin, fresh, "results.csv", "matrices.csv", "grid.csv", "checks.json")
        with (origin / "scores.csv").open(encoding="utf-8", newline="") as f:
            count = sum(
                x["sha256"] == t and x["guess"] == "?" for x in csv.DictReader(f)
            )
        assert count == (103 if cohort else 105)
        total += json.loads((fresh / "checks.json").read_bytes())["rows"]
    run(dest / "store", "agreement.py", dest / "store")
    same(market, dest / "store", "shortcuts.csv")
    print(
        "Shopping: all",
        total,
        "query pairs, both cohorts, both vote orders and all settings match.",
    )
    run(dest, "build.py")
    same(ROOT, dest, "index.html", "zh/index.html")
    print("Offline editions match.")


if __name__ == "__main__":
    with TemporaryDirectory() as d:
        main(Path(d))
