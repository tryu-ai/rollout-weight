"""Build two single-file readers. Only Python standard library and local sources needed."""

# SPDX-License-Identifier: Apache-2.0
from pathlib import Path
import base64
import json
from hashlib import sha256
import argparse
import re

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
BASE = "https://tryu-ai.github.io/rollout-weight/"
REPO = "https://github.com/tryu-ai/rollout-weight/tree/main/meters"


def read(path):
    return (HERE / path).read_text(encoding="utf-8")


def build(zh):
    if json.loads(read("study/observed-0.177.4.json")) != {
        **json.loads(read("study/observed-0.159.2.json")),
        "version": "0.177.4",
    }:
        raise ValueError("The two builds no longer agree")
    key = "zh" if zh else "en"
    template = read("src/page.html")
    values = json.loads(read("src/" + key + ".json"))
    code = "".join(read("../codec/decode.b64").split())
    digest = sha256(base64.b64decode(code, validate=True)).hexdigest()
    if digest != "03806c1c18e88208e3d7b65982e381bddff43666f7e3fc2d25a3fb43a9a6ee83":
        raise ValueError("Unexpected decoder")
    worker = "\n".join(
        [
            f'const ZSTD_MODULE="{code}";',
            read("../src/zstd.js"),
            read("src/core.js"),
            read("../last/src/source.js"),
            read("src/worker.js"),
        ]
    )
    main = read("src/core.js") + "\n;\n" + read("src/app.js")
    offset = "zh/" if zh else ""
    reserved = {
        "lang",
        "other",
        "own",
        "locale",
        "home",
        "repo",
        "url",
        "cover",
        "main",
        "hash",
        "worker",
        "style",
        "data",
        "credits",
    }
    if reserved.intersection(values):
        raise ValueError("Localized text shadows a template field")
    values.update(
        lang="zh-Hans" if zh else "en",
        other="en" if zh else "zh-Hans",
        own=offset,
        locale="" if zh else "zh/",
        home=BASE,
        repo=REPO,
        url=BASE + "meters/" + offset,
        cover="cover-zh.png" if zh else "cover.png",
        main=main,
        hash=base64.b64encode(sha256(main.encode()).digest()).decode(),
        worker=worker,
        data=json.dumps(
            json.loads(read("study/observed-0.177.4.json")), separators=(",", ":")
        ),
        style=read("src/screen.css"),
        credits="\n".join(
            read("../" + x) for x in ["NOTICE", "LICENSE", "codec/ZSTD-LICENSE"]
        ),
    )
    fields = r"@([A-Za-z_]+)@"
    if set(values) != set(re.findall(fields, template)):
        raise ValueError(set(values) ^ set(re.findall(fields, template)))
    if any("</script" in s.lower() for s in values.values()):
        raise ValueError("Embedded tag")
    return re.sub(fields, lambda m: values[m[1]], template).encode()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    for zh, file in [(False, "index.html"), (True, "zh/index.html")]:
        content = build(zh)
        path = HERE / file
        if args.check:
            if path.read_bytes() != content:
                raise ValueError("Stale " + file)
        else:
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(content)
        print(file, len(content), sha256(content).hexdigest())
