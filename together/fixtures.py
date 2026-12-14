"""Small reproducible Codex-shaped inputs with real, equal-length 12x12 PNGs."""

# SPDX-License-Identifier: Apache-2.0
from base64 import b64encode
from collections import Counter
import hashlib
from io import BytesIO
import json
from pathlib import Path
import struct
from zlib import adler32, crc32
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent
MATRIX = {
    "shared": [
        list(range(12)),
        list(range(4, 12)) + list(range(4)),
        list(range(8, 12)) + list(range(8)),
    ],
    "separate": [list(range(12 * i, 12 * (i + 1))) for i in range(3)],
    "both": [[0, 1, 2, 3 + i * 3, 4 + i * 3, 5 + i * 3] * 2 for i in range(3)],
}
INTRO = """Rollout Weight / Cross-file fixtures
https://github.com/tryu-ai/rollout-weight/tree/main/together
Copyright 2026 tryu-ai. Apache License 2.0.

Select the three JSONL files from ONE group at a time. Each has twelve
inline images. The encodings are real 12x12 PNGs made specifically for
these tests. The records are synthetic. Never resume them as conversations.
Use one copy per file only. No user content, timestamps or external URLs.

Group       Distinct  Repeats within files  Additional first copies across
shared            12                     0                               24
separate          36                     0                                0
both              12                    18                                6

Compare with expected.json. The counts and order of these three parts
describe the input set, not its origin, billing or deletable space.
"""


def u(n):
    return struct.pack(">I", n)


def chunk(tag, payload):
    return u(len(payload)) + tag + payload + u(crc32(tag + payload))


def png(i):
    # Generate a distinct glyph for each six-bit number, without file metadata.
    scan = bytearray()
    for y in range(12):
        scan.append(0)
        for x in range(12):
            bit = (x // 4) + 3 * (y // 6)
            code = (i >> bit) & 1
            scan.extend(
                (10 + i, 65 + bit * 19, 108 + 94 * code)
                if code
                else (240, 244, 213 - bit)
            )
    # One stored DEFLATE block keeps all 36 PNGs at exactly the same length.
    z = (
        b"\x78\x01\x01"
        + struct.pack("<HH", len(scan), 65535 - len(scan))
        + scan
        + u(adler32(scan))
    )
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", u(12) + u(12) + bytes([8, 2, 0, 0, 0]))
        + chunk(b"IDAT", z)
        + chunk(b"IEND", b"")
    )


def source():
    def dump(r):
        return json.dumps(r, separators=(",", ":")) + "\n"

    prefix = dump(dict(type="session_meta", payload={}))
    tail = []
    for i in range(36):
        uri = "data:image/png;base64," + b64encode(png(i)).decode()
        tail.append(
            dump(
                dict(
                    type="response_item",
                    payload=dict(
                        type="message",
                        role="user",
                        content=[dict(type="input_image", image_url=uri)],
                    ),
                )
            )
        )
    assert len(set(tail)) == 36 and len(set(map(len, tail))) == 1
    return dict(layout=MATRIX, prefix=prefix, lines=tail)


def records():
    s = source()
    cases = {}
    out = {}
    unit = len(b64encode(png(0)))
    for group, table in MATRIX.items():
        freqs = Counter(k for row in table for k in set(row))
        per_file = sum(freqs.values())
        spec = dict(
            count=36,
            distinct=len(freqs),
            within=36 - per_file,
            across=per_file - len(freqs),
            shared=sum(f > 1 for f in freqs.values()),
            inEveryFile=sum(f == 3 for f in freqs.values()),
            sharedCount=sum(freqs[k] > 1 for row in table for k in row),
        )
        for key in ("count", "distinct", "within", "across", "sharedCount"):
            alias = {"count": "bytes", "sharedCount": "sharedBytes"}.get(
                key, key + "Bytes"
            )
            spec[alias] = unit * spec[key]
        hashes = []
        for j, row in enumerate(table):
            buf = (s["prefix"] + "".join(s["lines"][i] for i in row)).encode()
            out[f"{group}/{j + 1}.jsonl"] = buf
            hashes.append(hashlib.sha256(buf).hexdigest())
        cases[group] = dict(images=spec, sha256=hashes)
    assert len(set(map(len, out.values()))) == 1
    assert len(set(hashlib.sha256(v).digest() for v in out.values())) == 8
    # shared/1 and separate/1 are intentionally the very same baseline file.
    for row in cases.values():
        assert len(set(row["sha256"])) == 3
    facts = dict(
        bytesPerFile=len(next(iter(out.values()))),
        charactersPerImage=unit,
        groups=cases,
    )
    out["expected.json"] = (json.dumps(facts, indent=2) + "\n").encode()
    out["README.txt"] = INTRO.encode()
    out["LICENSE"] = (ROOT.parent / "LICENSE").read_bytes()
    return out


def bundle():
    out = BytesIO()
    with ZipFile(out, "w") as z:
        for name, raw in sorted(records().items()):
            item = ZipInfo(name, (2026, 12, 14, 12, 0, 0))
            item.compress_type = ZIP_DEFLATED
            item.external_attr = 0o100644 << 16
            z.writestr(item, raw)
    return out.getvalue()


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    raw = bundle()
    with args.destination.open("xb") as f:
        f.write(raw)
    print(len(raw), hashlib.sha256(raw).hexdigest())
