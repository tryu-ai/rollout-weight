"""Independent small-input oracle for the printed counts. Synthetic inputs only."""

# SPDX-License-Identifier: Apache-2.0
from pathlib import Path
import base64
import gzip
import hashlib
import io
import json
import struct
import subprocess
import tempfile
import wave
import zipfile
import zlib
from collections import Counter
from html.parser import HTMLParser

P = Path(__file__).resolve().parents[1]
TAG = "INVENTED_MARKER_NOT_FOR_EXPORT"


class Sample(HTMLParser):
    data = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "button" and a.get("id") == "fixtures":
            self.data = base64.b64decode(a["data-pack"], validate=True)


def bundle():
    found = []
    for f in ("index.html", "zh/index.html"):
        p = Sample()
        p.feed((P / f).read_text("utf-8"))
        found.append(p.data)
    assert found[0] == found[1] and found[0]
    return found[0]


def png_data(data):
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    pos = 8
    blocks = {}
    for k in (b"IHDR", b"IDAT", b"IEND"):
        length = int.from_bytes(data[pos : pos + 4], "big")
        tag = data[pos + 4 : pos + 8]
        assert k == tag
        buf = data[pos + 8 : pos + 8 + length]
        assert int.from_bytes(
            data[pos + 8 + length : pos + 12 + length], "big"
        ) == zlib.crc32(k + buf)
        blocks[k] = buf
        pos += 12 + length
    assert pos == len(data) and blocks[b"IHDR"] == struct.pack(
        ">IIBBBBB", 12, 12, 8, 2, 0, 0, 0
    )
    raw = zlib.decompress(blocks[b"IDAT"])
    assert len(raw) == 12 * 37 and not any(raw[::37])
    return raw


def check_zip(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        expected = {"README.txt", "LICENSE", "expected.json"}
        groups = ("shared", "separate", "both")
        expected.update(f"{k}/{j}.jsonl" for k in groups for j in (1, 2, 3))
        assert z.testzip() is None and sorted(z.namelist()) == sorted(expected)
        assert z.read("LICENSE") == (P.parent / "LICENSE").read_bytes()
        ref = json.loads(z.read("expected.json"))
        outputs = {}
        actual_images = set()
        for k in groups:
            group = [z.read(f"{k}/{i}.jsonl") for i in (1, 2, 3)]
            assert all(len(b) == ref["bytesPerFile"] == 9925 for b in group)
            assert (
                len(set(group)) == 3
                and [hashlib.sha256(b).hexdigest() for b in group]
                == ref["groups"][k]["sha256"]
            )
            for b in group:
                assert len(b.splitlines()) == 13
                for ln in b.splitlines()[1:]:
                    value = json.loads(ln)["payload"]["content"][0]["image_url"]
                    assert value.startswith("data:image/png;base64,")
                    code = value.split(",")[1]
                    assert len(code) == ref["charactersPerImage"] == 684
                    actual_images.add(png_data(base64.b64decode(code, validate=True)))
            result = expected_report(group)
            for field, n in ref["groups"][k]["images"].items():
                assert result["images"][field] == n
            assert [
                result["media"][f] for f in ("distinct", "within", "across")
            ] == dict(shared=[12, 0, 24], separate=[36, 0, 0], both=[12, 18, 6])[k]
            outputs[k] = group
        assert len(actual_images) == 36
        return outputs


def counts(by_file):
    all_keys = [k for row in by_file for k in row]

    def size(keys):
        return sum(len(x[1]) for x in keys)

    freq = Counter(all_keys)
    groups = Counter(key for row in by_file for key in set(row))
    shared = [k for k in all_keys if groups[k] > 1]
    one_per_file = [k for row in by_file for k in set(row)]
    return dict(
        count=len(all_keys),
        bytes=size(all_keys),
        distinct=len(freq),
        distinctBytes=size(freq),
        within=len(all_keys) - len(one_per_file),
        withinBytes=size(all_keys) - size(one_per_file),
        across=len(one_per_file) - len(freq),
        acrossBytes=size(one_per_file) - size(freq),
        shared=len(set(shared)),
        sharedCount=len(shared),
        sharedBytes=size(shared),
        inEveryFile=sum(f == len(by_file) for f in groups.values()),
        maxFiles=max(groups.values(), default=0),
        most=max(freq.values(), default=0),
    )


def expected_report(group, stored=None):
    # Kept deliberately separate from the streaming scanner. Only this small
    # set of record types and healthy media strings is needed by the fixtures.
    counts0 = Counter()
    files = []
    for buf in group:
        hits = []

        def collect(obj):
            if isinstance(obj, list):
                for x in obj:
                    collect(x)
            if isinstance(obj, dict):
                if (
                    obj.get("type") == "input_image"
                    and isinstance(obj.get("file_id"), str)
                    and obj["file_id"]
                ):
                    counts0["imageReferences"] += 1
                for k, v in obj.items():
                    if k in ("image_url", "audio_url", "images"):
                        for u in v if k == "images" else [v]:
                            if not isinstance(u, str):
                                collect(u)
                                continue
                            kind = "audio" if k == "audio_url" else "image"
                            if not u.startswith("data:" + kind + "/"):
                                counts0["unclassified"] += 1
                                continue
                            val = u.split(",", 1)[1]
                            try:
                                base64.b64decode(val, validate=True)
                            except ValueError:
                                counts0["excluded"] += 1
                                continue
                            hits.append((kind, val))
                    else:
                        collect(v)

        for ln in buf.splitlines():
            counts0["lines"] += 1
            if not ln.strip():
                counts0["blank"] += 1
                continue
            try:
                r = json.loads(ln)
            except ValueError:
                counts0["invalid"] += 1
                continue
            if r.get("type") not in (
                "response_item",
                "compacted",
                "event_msg",
                "session_meta",
            ):
                counts0["other"] += 1
                continue
            counts0["known"] += 1
            collect(r["payload"])
        if not hits:
            counts0["noMatches"] += 1
        files.append(hits)
    total = sum(len(buf) for buf in group)
    out = dict(
        format="rollout-overlap/1",
        files=len(group),
        stored=stored if stored is not None else total,
        bytes=total,
    )
    for key in (
        "lines",
        "known",
        "other",
        "blank",
        "invalid",
        "excluded",
        "unclassified",
        "noMatches",
        "imageReferences",
    ):
        out[key] = counts0[key]
    for key in ("images", "audio", "media"):
        out[key] = counts(
            [
                [x for x in row if key == "media" or x[0] == key.rstrip("s")]
                for row in files
            ]
        )
    return out


def alternates(groups):
    # PCM is intentionally repetitive. It spans several reader boundaries.
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setparams((1, 2, 48000, 0, "NONE", "NONE"))
        wav.writeframes(b"\x00\x00\x00\x01\x00\x00\x00\xff" * 136000)
    with wave.open(io.BytesIO(buf.getvalue()), "rb") as w:
        assert len(w.readframes(w.getnframes())) == 136000 * 8
    clip = "data:audio/wav;base64," + base64.b64encode(buf.getvalue()).decode()
    pic = json.loads(groups["shared"][0].splitlines()[1])["payload"]["content"][0][
        "image_url"
    ]

    def row(kind, **kw):
        return json.dumps(dict(type=kind, payload=kw)).encode()

    first = (
        b"\n".join(
            [
                row("response_item", audio_url=clip, image_url=pic),
                row("compacted", replacement_history=[dict(audio_url=clip)]),
            ]
        )
        + b"\n"
    )
    second = b"\r\n".join(
        [
            row("event_msg", images=[pic, pic], audio_url=clip),
            row("session_meta", note=TAG),
        ]
    )
    coverage = b"\n".join(
        [
            row(
                "event_msg",
                audio_url="https://example.invalid/" + TAG,
                images=["ref-" + TAG, "data:image/png;base64,!!"],
            ),
            b"",
            row("unrecognized", image_url=pic),
            b'{"type":"compacted"',
        ]
    )
    return dict(
        pair=[first, second],
        referenced=[
            row(
                "response_item",
                type="message",
                content=[
                    dict(type="input_image", image_url=pic),
                    dict(file_id=TAG, type="input_image"),
                ],
            ),
            row(
                "compacted",
                replacement_history=[
                    dict(type="input_image", file_id=TAG),
                    dict(type="other", file_id=TAG),
                    dict(type="input_image", image_url=pic),
                ],
            ),
        ],
        only_references=[
            row(
                "response_item",
                type="message",
                content=[dict(type="input_image", file_id=TAG)],
            ),
            row(
                "event_msg",
                type="user_message",
                images=[dict(file_id=TAG, type="input_image")],
            ),
        ],
        coverage=[first, second, coverage],
        no_media=[
            row("session_meta", note=TAG),
            row("event_msg", image_url="ref-" + TAG),
        ],
    )


def compressed(group):
    def zstd(b):
        return subprocess.run(
            ["zstd", "-1", "-q", "-c", "-T1"],
            input=b,
            stdout=subprocess.PIPE,
            check=True,
        ).stdout

    return [
        (f"{TAG}-0.jsonl.zst", zstd(group[0])),
        (f"{TAG}-1.jsonl.gz", gzip.compress(group[1], mtime=0)),
    ] + [(f"{TAG}-{j}.jsonl", buf) for j, buf in enumerate(group[2:], start=2)]


def compare_cli(files):
    with tempfile.TemporaryDirectory() as td:
        paths = []
        for name, data in files:
            p = Path(td) / name
            p.write_bytes(data)
            paths.append(p)
        answer = subprocess.run(
            ["node", P / "compare.cjs", "--json", "--", *paths], capture_output=True
        )
        assert answer.returncode in [0, 4] and not answer.stderr
        assert TAG.encode() not in answer.stdout
        assert all(p.read_bytes() == v[1] for p, v in zip(paths, files))
        report = json.loads(answer.stdout)
        assert (answer.returncode == 4) == bool(report["invalid"])
        return report


def cases():
    src = check_zip(bundle())
    src.update(alternates(src))
    result = {}
    for k, group in src.items():
        files = compressed(group)
        expected = expected_report(group, sum(len(v) for _, v in files))
        assert expected == compare_cli(files), k
        result[k] = (files, expected)
    return result


if __name__ == "__main__":
    for k, (files, r) in cases().items():
        print(
            k, r["files"], r["media"]["within"], r["media"]["across"], r["unclassified"]
        )
    print("PNG, WAV, CLI, JSONL, Gzip, Zstd and coverage checks passed")
