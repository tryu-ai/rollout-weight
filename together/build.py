#!/usr/bin/env python3
"""Build the offline file-set inspector with no network dependencies."""

# SPDX-License-Identifier: Apache-2.0
from pathlib import Path
import argparse
import base64
import hashlib
import json
import re
from fixtures import bundle, source

ROOT = Path(__file__).resolve().parent
HOME = "https://tryu-ai.github.io/rollout-weight/"
REPO = "https://github.com/tryu-ai/rollout-weight/tree/main/together"


def text(path):
    return (ROOT / path).read_text(encoding="utf8")


def compact(t):
    return json.dumps(t, ensure_ascii=False, separators=(",", ":")).replace(
        "<", "\\u003c"
    )


def build(lang):
    zh = lang == "zh"
    site = HOME + "together/"
    code = "".join(text("../codec/decode.b64").split())
    if (
        hashlib.sha256(base64.b64decode(code, validate=True)).hexdigest()
        != "03806c1c18e88208e3d7b65982e381bddff43666f7e3fc2d25a3fb43a9a6ee83"
    ):
        raise ValueError("Zstd decoder mismatch")
    worker = (
        "const ZSTD_MODULE="
        + compact(code)
        + ";\n"
        + "\n".join(
            text(path)
            for path in (
                "../src/scan.js",
                "../src/zstd.js",
                "src/group.js",
                "src/worker.js",
            )
        )
    )
    values = dict(
        lang="zh-Hans" if zh else "en",
        short=lang,
        other="../" if zh else "./zh/",
        otherlang="en" if zh else "zh-Hans",
        repo=REPO,
        base=site,
        url=site + ("zh/" if zh else ""),
        single=HOME + ("zh/" if zh else ""),
        cover="cover-zh.png" if zh else "cover.png",
        title="单看不重复，一起看呢？ · Rollout Weight"
        if zh
        else "What do separate logs miss? · Rollout Weight",
        description="比较多份 Codex 会话，分开统计文件内和跨文件的图片、音频重复。三组实测样本，断网也可用。"
        if zh
        else "Compare inline images and audio across Codex rollouts. Separate repeats inside each file from first copies shared across files. Runs offline.",
        sheet=text("src/style.css"),
        worker=worker,
        app='"use strict";\nconst DEMOS='
        + compact(source())
        + ";\n"
        + text("src/app.js"),
        pack=base64.b64encode(bundle()).decode(),
        credits="\n".join(
            text("../" + x) for x in ("NOTICE", "LICENSE", "codec/ZSTD-LICENSE")
        ),
    )
    html = re.sub(
        r"\[\[([^|\]]+)\|([^\]]+)\]\]",
        lambda m: m[1 if zh else 2],
        text("src/page.html"),
    )
    if "[[" in html or "]]" in html:
        raise ValueError("Untranslated label")
    pattern = r"@@([a-z]+)@@"
    if set(re.findall(pattern, html)) != set(values) or any(
        "</script" in v.lower() for v in values.values()
    ):
        raise ValueError("Template fields")
    return re.sub(pattern, lambda m: values[m[1]], html).encode()


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    for lang, path in [("en", "index.html"), ("zh", "zh/index.html")]:
        p = ROOT / path
        raw = build(lang)
        if args.check:
            if p.read_bytes() != raw:
                raise SystemExit("Stale " + path)
        else:
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(raw)
        print(path, len(raw), hashlib.sha256(raw).hexdigest())
