#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Portable inputs for testing a reader. No user files, network or Node required."""

import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
# (distinct by family, image writes, audio writes, extra images, extra audio)
CASES = {
    "echo": (9, 52, 0, 43, 0),
    "fresh": (52, 52, 0, 0, 0),
    "audio": (9, 8, 44, 0, 43),
}
DESCRIPTION = """Rollout Weight  /  Reader fixtures 1
https://github.com/tryu-ai/rollout-weight
Copyright 2026 tryu-ai  |  Apache-2.0

Feed each JSONL file to a reader separately in file order. Compare its counts
with expected.json. All three contain 41 lines, 8 checkpoints and 52 Base64
fields. Each file is exactly 867645 bytes. Contents are invented structural
examples. They are not playable media or resumable conversations.

File          Distinct     Extra images     Extra audio     Repeated chars
echo.jsonl        9             43               0               704512
fresh.jsonl      52              0               0                    0
audio.jsonl       9              0              43               704512

Count every occurrence after the first. Group by media family and unescaped
Base64 string. In audio.jsonl the second image and the audio use identical
characters. Keep them in different groups. Count presence in each replacement
history only once per payload and checkpoint. Tools that require a complete
Codex session schema or decoded media may reject these minimal rows.
The counts do not establish cost, storage savings or cause of any incident.

逐个读取三份合成 JSONL，每次从零开始，与 expected.json 对比。
三份均为 867645 字节、41 行、8 条压缩记录、52 个媒体字段。
按媒体种类和去转义后的 Base64 字符串分组，首次出现以后才计重复。
audio.jsonl 中有一张图片与音频的编码字符完全相同，仍需分开计数。
同一压缩记录的替换历史中同一编码出现多次，覆盖记录数只加一。
这是测试字段结构的最小样例，不含可播放媒体，不可作为会话恢复。
请勿用这些数字推算费用、可回收空间或故障成因。
"""


def example(mode):
    """Independent construction, in the order used by the web demo."""
    alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

    def entry(family, n):
        mime = "image/png" if family == "image" else "audio/wav"
        key = "A" + alphabet[n]
        return {
            "type": "input_" + family,
            family + "_url": "data:" + mime + ";base64," + key * 8192,
        }

    rows = []

    def add(kind, **payload):
        rows.append({"type": kind, "payload": payload})

    def message(content):
        return dict(type="message", role="user", content=content)

    add("session_meta")
    i = 0
    for turn in range(8):
        add("turn_context")
        first = 0 if mode == "echo" else turn if mode == "audio" else i
        add("response_item", **message([entry("image", first)]))
        add("response_item", type="function_call_output", output="x" * 1200)
        add("event_msg", type="token_count")
        n = turn + 2
        if mode == "audio":
            history = [entry("audio", 1)] * n
        else:
            start = i + 1 if mode == "fresh" else 0
            history = [entry("image", k) for k in range(start, start + n)]
        add("compacted", message="", replacement_history=[message(history)])
        i += n + 1
    buf = b"".join(
        (json.dumps(row, separators=(",", ":")) + "\n").encode() for row in rows
    )
    if len(buf) != 867645 or len(rows) != 41:
        raise ValueError(mode)
    return buf


def files():
    outputs, expected = {}, {}
    for key, (unique, images, audio, ir, ar) in CASES.items():
        name = key + ".jsonl"
        buf = outputs[name] = example(key)
        expected[name] = dict(
            sha256=sha256(buf).hexdigest(),
            bytes=len(buf),
            lines=41,
            checkpoints=8,
            fields=52,
            distinct=unique,
            image_fields=images,
            audio_fields=audio,
            extra_images=ir,
            extra_audio=ar,
            repeated_characters=(ir + ar) * 16384,
            present_in_all_eight_histories={"echo": 2, "fresh": 0, "audio": 1}[key],
        )
    return {
        "README.txt": DESCRIPTION.encode(),
        "expected.json": (json.dumps(expected, indent=2) + "\n").encode(),
        **outputs,
        "LICENSE": (ROOT / "LICENSE").read_bytes(),
    }


def bundle():
    output = BytesIO()
    with ZipFile(output, "w") as archive:
        for name, data in files().items():
            z = ZipInfo(name, (2026, 12, 14, 0, 0, 0))
            z.create_system = 3
            z.external_attr = 0o100644 << 16
            archive.writestr(z, data, compress_type=ZIP_DEFLATED)
    return output.getvalue()


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("output", type=Path, help="new ZIP path")
    dest = cli.parse_args().output
    data = bundle()
    with dest.open("xb") as f:
        f.write(data)
    print(sha256(data).hexdigest(), dest)
