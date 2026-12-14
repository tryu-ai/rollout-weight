#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Rebuild two single-file pages using Python 3.9+ without network access."""

import argparse
import base64
from hashlib import sha256
import json
from pathlib import Path
import re

from examples import bundle

ROOT = Path(__file__).resolve().parent
SITE = "https://tryu-ai.github.io/rollout-weight/"
REPO = "https://github.com/tryu-ai/rollout-weight"
DIGEST = "03806c1c18e88208e3d7b65982e381bddff43666f7e3fc2d25a3fb43a9a6ee83"


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def build(language):
    labels = json.loads(read(f"src/{language}.json"))
    code = "".join(read("codec/decode.b64").split())
    if sha256(base64.b64decode(code, validate=True)).hexdigest() != DIGEST:
        raise ValueError("decoder mismatch")
    worker = "\n".join(
        [
            f'const ZSTD_MODULE="{code}";',
            *(read("src/" + p + ".js") for p in ["scan", "zstd", "worker"]),
        ]
    )
    labels.update(
        repo=REPO,
        base=SITE,
        url=SITE + ("zh/" if language == "zh" else ""),
        css=read("src/main.css"),
        app=read("src/app.js"),
        sample_archive=base64.b64encode(bundle()).decode(),
        worker=worker,
        report_js=read("src/report.js"),
        credits="\n".join(read(p) for p in ["NOTICE", "LICENSE", "codec/ZSTD-LICENSE"]),
        labels=json.dumps(labels["labels"], ensure_ascii=False, separators=(",", ":")),
    )
    template = read("src/page.html")
    placeholder = r"@([a-zA-Z_]+)@"
    if set(re.findall(placeholder, template)) != set(labels):
        raise ValueError(set(labels) ^ set(re.findall(placeholder, template)))
    if any("</script" in v.lower() for v in labels.values()):
        raise ValueError("Unexpected script tag")
    return re.sub(placeholder, lambda m: labels[m[1]], template).encode()


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "--check", action="store_true", help="only verify the committed HTML"
    )
    args = cli.parse_args()
    for lang, name in [("en", "index.html"), ("zh", "zh/index.html")]:
        data = build(lang)
        path = ROOT / name
        if args.check:
            if data != path.read_bytes():
                raise SystemExit("Stale file: " + name)
        else:
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(data)
        print(sha256(data).hexdigest(), name)
