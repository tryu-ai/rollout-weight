"""Optional compressed-stream stress test. No real logs, media or home paths.

Default ~8 MiB. --full asks the CLI to process exactly 417 billion logical
bytes, with many identical and exceptionally compressible Zstd frames.
Only the small compressed streams are written. Use --full deliberately.
"""

# SPDX-License-Identifier: Apache-2.0
from pathlib import Path
import argparse
import json
import subprocess
import tempfile
import time
from statistics import mean

ROOT = Path(__file__).resolve().parents[1]
RUNNER = r"""
const {compare}=require(process.argv[1]);
(async()=>{
const marks=[];
const report=await compare(process.argv.slice(2),(i,n)=>{
 marks.push(process.memoryUsage().rss);
 if(i===1||i===n||i%10===0) console.error(i+"/"+n,Math.round(process.uptime()),"s");
});
console.log(JSON.stringify({report,marks,peak:process.resourceUsage().maxRSS}));
})().catch(e=>{console.error(e.kind||"scan failed");process.exitCode=1});
"""


def frame(data):
    return subprocess.run(
        ["zstd", "-q", "-1", "-T1", "-c"],
        input=data,
        stdout=subprocess.PIPE,
        check=True,
    ).stdout


def test(n, each, total):
    head = b'{"type":"session_meta","payload":{"case":"%03d"}}'
    before = b'{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_image","image_url":"data:image/png;base64,'
    after = b'"}]}}\n'
    quantity = n * each
    unit = (
        (total - n * len((head % 1) + b"\n") - quantity * (len(before) + len(after)))
        // quantity
        // 4
        * 4
    )
    assert unit > 0
    line = before + b"QUJD" * (unit // 4) + after
    pad = total - quantity * len(line) - n * len((head % 1) + b"\n")
    assert 0 <= pad < 4 * quantity
    # A distinct metadata tag makes each file different.
    fragment = frame(line)
    assert len(fragment) * quantity < 192 * 1024**2
    packed = fragment * each
    with tempfile.TemporaryDirectory() as directory:
        paths = []
        for i in range(n):
            path = Path(directory) / f"test-{i:03d}.jsonl.zst"
            prefix = (head % i) + b" " * (pad // n + int(i < pad % n)) + b"\n"
            path.write_bytes(frame(prefix) + packed)
            paths.append(path)
        stored = sum(p.stat().st_size for p in paths)
        print(
            "Logical bytes",
            total,
            "compressed bytes",
            stored,
            "payload length",
            unit,
            flush=True,
        )
        start = time.perf_counter()
        answer = json.loads(
            subprocess.check_output(
                ["node", "-e", RUNNER, ROOT / "compare.cjs", *paths]
            )
        )
        elapsed = time.perf_counter() - start
    report = answer["report"]
    assert [
        report[k]
        for k in (
            "files",
            "stored",
            "bytes",
            "lines",
            "known",
            "invalid",
            "other",
            "blank",
            "excluded",
            "unclassified",
            "noMatches",
        )
    ] == [n, stored, total, quantity + n, quantity + n, 0, 0, 0, 0, 0, 0]
    assert report["imageReferences"] == 0
    assert report["images"] == report["media"] and not any(report["audio"].values())
    assert report["media"] == dict(
        count=quantity,
        bytes=quantity * unit,
        distinct=1,
        distinctBytes=unit,
        within=quantity - n,
        withinBytes=(quantity - n) * unit,
        across=n - 1,
        acrossBytes=(n - 1) * unit,
        shared=1,
        sharedCount=quantity,
        sharedBytes=quantity * unit,
        inEveryFile=1,
        maxFiles=n,
        most=quantity,
    )
    print(
        json.dumps(
            dict(
                report=report,
                seconds=round(elapsed, 3),
                peak_rss_kib=answer["peak"],
                mean_file_end_rss_bytes=int(mean(answer["marks"])),
            )
        )
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    group = cli.add_mutually_exclusive_group()
    group.add_argument("--full", action="store_true")
    group.add_argument("--pilot", action="store_true")
    opt = cli.parse_args()
    test(
        *(
            (143, 1049, 417_000_000_000)
            if opt.full
            else (3, 1049, 8_750_000_000)
            if opt.pilot
            else (4, 9, 8 * 1024**2)
        )
    )
