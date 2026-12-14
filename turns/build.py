"""Validate a fixed, sanitized projection and build both standalone views offline."""

# SPDX-License-Identifier: Apache-2.0
from pathlib import Path
import argparse
import base64
import hashlib
import json
import re
import sys

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "together"))
from fixtures import png  # noqa: E402

SITE = "https://tryu-ai.github.io/rollout-weight/"
SRC = "https://github.com/tryu-ai/rollout-weight/tree/main/turns"
SHA = "4e356be1114b6ebb6d347edf39f9186ab85837f16bf7b9b5865f9484e4aace34"
ORDER = "first middle last repeat distinct fresh mix empty".split()


def verify(raw):
    if hashlib.sha256(raw).hexdigest() != SHA:
        raise ValueError("Different bytes. Review a new capture separately.")
    r = json.loads(raw)
    if r["client"] != "codex-cli 0.159.2" or r["endpoint"] != "loopback HTTP fixture":
        raise ValueError("Unexpected client")
    if r["pngSHA256"] != {
        k: hashlib.sha256(png(i)).hexdigest() for i, k in enumerate("ABC")
    }:
        raise ValueError("PNG changed")
    data = r["cases"]
    if [t["name"] for t in data] != ORDER:
        raise ValueError("Unexpected cases")
    for t in data:
        a = t["attached"]
        expected = [a[0], a[0] + a[1], "".join(a)] if t["resumed"] else a
        logs = ["".join(a)] if t["resumed"] else a
        if len(a) != 3 or t["logs"] != logs or t["requests"] != expected:
            raise ValueError("Observed trace changed")
        if not all(re.fullmatch("[ABC]*", s) for s in a):
            raise ValueError("Unexpected symbol")
    if [sum(map(len, t["requests"])) for t in data] != [3, 2, 1, 6, 6, 3, 4, 0]:
        raise ValueError("Request totals")
    return r


def build(lang):
    zh = lang == "zh"
    raw = (ROOT / "observed.json").read_bytes()
    r = verify(raw)

    def read(path):
        return (ROOT / path).read_text(encoding="utf-8")

    page = read("src/page.html")
    page = re.sub(r"\[\[([^|\]]+)\|([^\]]+)\]\]", lambda m: m[1 if zh else 2], page)
    values = dict(
        lang="zh-Hans" if zh else "en",
        title="一张图只写一次，几次请求带上它？ · Rollout Weight"
        if zh
        else "One image in the log. How many requests carried it? · Rollout Weight",
        description="把同一张图移到不同轮次，对比本机实际接收的请求与保留的日志。8 组可复核实验，无线上模型或账单。"
        if zh
        else "Move one image between turns. Compare the local HTTP receiver with the saved logs in eight offline trials. No live model or billing.",
        single=SITE + ("zh/" if zh else ""),
        many=SITE + "together/" + ("zh/" if zh else ""),
        canonical=SITE + "turns/" + ("zh/" if zh else ""),
        cover=SITE + "turns/cover" + ("-zh" if zh else "") + ".png",
        home=SITE + "turns/",
        repo=SRC,
        langurl="../" if zh else "zh/",
        otherlang="en" if zh else "zh-Hans",
        css=read("src/paint.css"),
        script=read("src/act.js"),
        projection=json.dumps(r, ensure_ascii=False, separators=(",", ":")),
        file=base64.b64encode(raw).decode(),
        license=read("../LICENSE"),
        sha=SHA,
    )
    pattern = r"@@([a-z]+)@@"
    if set(re.findall(pattern, page)) != set(values) or "[[" in page:
        raise ValueError("Check labels")
    if any("</script" in v.lower() for v in values.values()):
        raise ValueError("Unexpected tag")
    return re.sub(pattern, lambda m: values[m[1]], page).encode()


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    cli.add_argument(
        "--verify", type=Path, help="Check a separately captured projection first"
    )
    args = cli.parse_args()
    if args.verify:
        verify(args.verify.read_bytes())
        print("Exact match for all 24 request projections")
    for lang, name in [("en", "index.html"), ("zh", "zh/index.html")]:
        path = ROOT / name
        html = build(lang)
        if args.check:
            if html != path.read_bytes():
                raise SystemExit("Stale " + name)
        else:
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(html)
        print(name, len(html), hashlib.sha256(html).hexdigest())
