"""Rebuild both single-file editions. Python 3.10+, no downloads."""

import base64
import hashlib
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "study"))
from compact import compact
from notes import population
from holdout import fresh

sys.path.insert(0, str(ROOT / "store"))
from results import compressed

REPO = "https://github.com/tryu-ai/rollout-weight"
BASE = "https://tryu-ai.github.io/rollout-weight/fallback/"
SRC = ROOT / "src"


def read(path):
    return path.read_text(encoding="utf-8")


def assign(label, data):
    raw = json.dumps(data, separators=(",", ":"), ensure_ascii=True)
    return f"const {label}=" + raw.replace("<", "\\u003c").replace("&", "\\u0026") + ";"


def main():
    study = compact()
    tasks = {}
    study["market"] = compressed(ROOT / "store" / "scores.csv")
    study["follow"] = compressed(ROOT / "store" / "follow" / "scores.csv")
    for name, records in [("first", population()), ("fresh", fresh()[0])]:
        assert {r["id"] for r in records} == {r[0] for r in study[name]}
        for task in records:
            text = task["prompt"].split("Your input\n")[1].split("\nYour output")[0]
            tasks[task["id"]] = [text, task["answer"]]
    assert len(tasks) == 576
    examples = [read(ROOT / "examples" / f"{v}.csv") for v in ["first", "second"]]
    script = "\n".join(
        [
            '"use strict";',
            assign("STUDY", study),
            assign("TASKS", tasks),
            assign("EXAMPLES", examples),
            *[read(SRC / n) for n in ["core.js", "trials.js", "share.js", "app.js"]],
        ]
    )
    css = read(SRC / "base.css")
    assert "</script" not in script.lower() and "</style" not in css.lower()
    digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
    template = read(SRC / "page.html")
    for zh in (False, True):
        path = ROOT / "zh" if zh else ROOT
        path.mkdir(exist_ok=True)
        s = re.sub(r"\[\[(.*?)\|\|(.*?)\]\]", lambda m: m[1 if zh else 2], template)
        assert "[[" not in s
        lang = "zh" if zh else "en"
        replacements = {
            "lang": "zh-CN" if zh else "en",
            "hl": "en" if zh else "zh",
            "base": BASE,
            "canonical": BASE + ("zh/" if zh else ""),
            "cover": BASE + f"cover-{lang}.png",
            "other": BASE + ("" if zh else "zh/"),
            "repo": REPO,
            "code": REPO + "/tree/main/fallback",
            "css": css,
            "js": script,
            "digest": digest,
        }
        for key, value in replacements.items():
            assert "@@" + key in s
            s = s.replace("@@" + key, value)
        assert "@@" not in s
        target = path / "index.html"
        target.write_bytes(s.encode("utf-8"))
        print(target.relative_to(ROOT), target.stat().st_size, digest)


if __name__ == "__main__":
    main()
