"""Optional. Uses only temporary files created in a local three-turn fixture."""

# SPDX-License-Identifier: Apache-2.0
import argparse
import json
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "turns/tests"))
import probe  # noqa: E402

CHECK = r"""
const api=require('./last/src/read.js')
const c=new api.Collector()
process.stdin.on('data',d=>c.write(d)).on('end',()=>{
 const a=c.finish();
 const correct=a.items.length===6 &&
   a.items.every((x,i)=> x.text===(i%2?'Fixture complete.':'Local serializer fixture '+(i/2)+'.')
     && x.author===(i%2?'agent':'user')
     && x.omitted===([0,4].includes(i)))
 if(!correct||a.stats.bad||a.stats.large||a.stats.skipped) process.exitCode=1;
 else console.log(JSON.stringify({messages:6,nonTextOmitted:2,expectedInOrder:true}));
});
"""
if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--codex-bin",
        type=Path,
        required=True,
        help="Trusted native executable for " + probe.VERSION,
    )
    args = parser.parse_args()
    if sys.platform != "darwin" or not Path("/usr/bin/sandbox-exec").is_file():
        raise SystemExit("Requires macOS with sandbox-exec")
    with (
        tempfile.TemporaryDirectory(prefix="three-turns-") as td,
        probe.fixture() as (port, seen),
    ):
        temp = Path(td).resolve()
        counts = probe.trial(
            args.codex_bin.resolve(strict=True), temp, port, True, ["A", "", "B"]
        )
        if counts != ["AB"] or len(seen) != 3:
            raise RuntimeError("Unexpected local trial")
        (p,) = list((temp / "empty/state/sessions").rglob("*.jsonl"))
        if p.is_symlink() or not p.resolve().is_relative_to(temp):
            raise ValueError("Unexpected location")
        with p.open("rb") as f:
            x = subprocess.run(
                ["node", "-e", CHECK],
                cwd=ROOT,
                stdin=f,
                capture_output=True,
                text=True,
                timeout=30,
            )
        if x.returncode:
            raise RuntimeError(
                "Expected three synthetic questions and answers in order."
            )
        out = json.loads(x.stdout)
        if out != {"messages": 6, "nonTextOmitted": 2, "expectedInOrder": True}:
            raise ValueError("Unexpected summary.")
        print(json.dumps({"client": probe.VERSION, **out}))
