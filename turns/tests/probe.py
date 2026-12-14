"""Optional macOS-only replay. Uses a trusted native CLI, no provider keys or model.

The default application and offline verifier never run this test. An explicit
--codex-bin argument is required. Only generated images may enter the test.
The only published output is the fixed-format projection checked below.
"""

# SPDX-License-Identifier: Apache-2.0
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import argparse
import base64
import hashlib
import json
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "together"))
from fixtures import png  # noqa: E402

VERSION = "codex-cli 0.159.2"
MODEL = "local-serializer-fixture"
ART = {k: png(i) for i, k in enumerate("ABC")}
CODES = {
    "data:image/png;base64," + base64.b64encode(v).decode(): k for k, v in ART.items()
}
TESTS = [
    ("first", True, ["A", "", ""]),
    ("middle", True, ["", "A", ""]),
    ("last", True, ["", "", "A"]),
    ("repeat", True, ["A", "A", "A"]),
    ("distinct", True, ["A", "B", "C"]),
    ("fresh", False, ["A", "A", "A"]),
    ("mix", False, ["A", "B", "AB"]),
    ("empty", True, ["", "", ""]),
]


def pictures(obj):
    if isinstance(obj, list):
        return "".join(pictures(o) for o in obj)
    if not isinstance(obj, dict):
        return ""
    if obj.get("type") == "input_image":
        code = CODES.get(obj.get("image_url"))
        if not code:
            raise ValueError("Unknown image or file reference")
        return code
    return "".join(pictures(v) for v in obj.values())


def stream(i):
    msg = dict(
        type="message",
        id=f"msg_fixture_{i}",
        role="assistant",
        status="completed",
        content=[dict(type="output_text", text="Fixture complete.", annotations=[])],
    )
    done = dict(
        id=f"resp_fixture_{i}",
        object="response",
        model=MODEL,
        status="completed",
        output=[msg],
        created_at=int(time.time()),
        usage=dict(input_tokens=10, output_tokens=3, total_tokens=13),
    )
    frames = [
        dict(
            type="response.created",
            response={**done, "status": "in_progress", "output": []},
        ),
        dict(
            type="response.output_item.added",
            output_index=0,
            item={**msg, "status": "in_progress", "content": []},
        ),
        dict(
            type="response.output_text.delta",
            item_id=msg["id"],
            output_index=0,
            content_index=0,
            delta="Fixture complete.",
        ),
        dict(type="response.output_item.done", output_index=0, item=msg),
        dict(type="response.completed", response=done),
    ]
    return "".join(
        "event: " + e["type"] + "\ndata: " + json.dumps(e) + "\n\n" for e in frames
    ).encode()


@contextmanager
def fixture():
    seen = []

    class Mock(BaseHTTPRequestHandler):
        def do_POST(self):
            if (
                self.path != "/v1/responses"
                or self.headers.get("Authorization")
                or self.headers.get("Content-Encoding")
                or len(seen) >= 3
            ):
                self.send_error(400)
                return
            n = int(self.headers.get("Content-Length", "-1"))
            if not 0 < n < 2 * 1024**2:
                self.send_error(413)
                return
            raw = json.loads(self.rfile.read(n))
            if raw.get("model") != MODEL or not isinstance(raw.get("input"), list):
                self.send_error(400)
                return
            seen.append(pictures(raw["input"]))
            buf = stream(len(seen))
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Content-Length", str(len(buf)))
            self.end_headers()
            self.wfile.write(buf)

        def log_message(self, *_):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Mock) as server:
        th = Thread(
            target=server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True
        )
        th.start()
        try:
            yield server.server_port, seen
        finally:
            server.shutdown()
            th.join()


def trial(executable, base, port, continued, attachments):
    home, proj, cache = [base / n for n in ("empty", "case", "scratch")]
    state = home / "state"
    for child in (home, proj, cache, state):
        child.mkdir(mode=0o700)
    env = {
        "HOME": str(home),
        "CODEX_HOME": str(state),
        "TMPDIR": str(cache),
        "PATH": "/usr/bin:/bin",
        "LANG": "en_US.UTF-8",
        "NO_COLOR": "1",
        "NO_PROXY": "127.0.0.1",
    }
    cfg = {
        "model_provider": "fixture",
        "model_providers.fixture.name": "Synthetic",
        "model_providers.fixture.base_url": f"http://127.0.0.1:{port}/v1",
        "model_providers.fixture.wire_api": "responses",
        "model_providers.fixture.request_max_retries": 0,
        "model_providers.fixture.stream_max_retries": 0,
        "model_providers.fixture.requires_openai_auth": False,
        "check_for_update_on_startup": False,
        "analytics.enabled": False,
        "feedback.enabled": False,
        "shell_environment_policy.inherit": "none",
    }
    flags = [v for k, x in cfg.items() for v in ("-c", k + "=" + json.dumps(x))]
    # The client runs with a fresh environment and can only reach this loopback port.
    policy = f'(version 1)(allow default)(deny network*)(allow network-outbound (remote ip "localhost:{port}"))'
    prefix = ["/usr/bin/sandbox-exec", "-p", policy, str(executable)]

    def invoke(*args):
        result = subprocess.run(
            [*prefix, *args],
            cwd=proj,
            env=env,
            capture_output=True,
            text=True,
            stdin=subprocess.DEVNULL,
            timeout=40,
        )
        if result.returncode:
            raise RuntimeError("Client failed. No request or file contents exported.")
        return result.stdout

    if invoke("--version").strip() != VERSION:
        raise RuntimeError("Test requires " + VERSION)
    for k, b in ART.items():
        (proj / f"{k}.png").write_bytes(b)
    session = None
    files = []
    threads = set()
    for i, s in enumerate(attachments):
        again = continued and i > 0
        previous = set(state.glob("sessions/**/*.jsonl"))
        choices = [x for key in s for x in ("--image", str(proj / f"{key}.png"))]
        result = invoke(
            "exec",
            "--sandbox",
            "read-only",
            *flags,
            *(["resume"] if again else []),
            "--ignore-user-config",
            "--ignore-rules",
            "--skip-git-repo-check",
            "-m",
            MODEL,
            "--json",
            *choices,
            "--",
            *([session] if again else []),
            f"Local serializer fixture {i}.",
        )
        events = [json.loads(line) for line in result.splitlines()]
        (thread,) = [e["thread_id"] for e in events if e["type"] == "thread.started"]
        if again and thread != session:
            raise ValueError("Unexpected thread")
        if not again and thread in threads:
            raise ValueError("Expected a new thread")
        threads.add(thread)
        if not any(e["type"] == "turn.completed" for e in events):
            raise ValueError("Incomplete turn")
        session = thread
        created = set(state.glob("sessions/**/*.jsonl")) - previous
        if again and created:
            raise ValueError("Unexpected file")
        if not again:
            (path,) = created
            if path.is_symlink() or not path.resolve().is_relative_to(state):
                raise ValueError("Unexpected path")
            files.append(path)
    counts = []
    for p in files:
        rows = p.read_bytes().splitlines()
        recorded = "".join(pictures(json.loads(x)) for x in rows)
        r = json.loads(
            subprocess.run(
                ["node", str(ROOT / "weigh.cjs"), "--json", "--", str(p)],
                capture_output=True,
                text=True,
                check=True,
                timeout=25,
            ).stdout
        )
        if (
            r["known"] != len(rows)
            or r["imageReferences"]
            or r["media"]["count"] != len(recorded)
            or r["images"]["unique"] != len(set(recorded))
        ):
            raise ValueError("Reader mismatch")
        counts.append(recorded)
    if len(files) > 1:
        m = json.loads(
            subprocess.run(
                [
                    "node",
                    str(ROOT / "together/compare.cjs"),
                    "--json",
                    "--",
                    *map(str, files),
                ],
                capture_output=True,
                text=True,
                check=True,
                timeout=25,
            ).stdout
        )["images"]
        n = sum(map(len, counts))
        u = sum(len(set(v)) for v in counts)
        k = len(set("".join(counts)))
        if [m["count"], m["distinct"], m["within"], m["across"]] != [
            n,
            k,
            n - u,
            u - k,
        ]:
            raise ValueError("Batch mismatch")
    return counts


def run_probe(executable):
    if sys.platform != "darwin" or not Path("/usr/bin/sandbox-exec").is_file():
        raise SystemExit("This optional replay requires macOS with sandbox-exec")
    rows = []
    for name, continued, sent in TESTS:
        with (
            tempfile.TemporaryDirectory(prefix="image-turns-") as td,
            fixture() as (port, seen),
        ):
            logs = trial(executable, Path(td).resolve(), port, continued, sent)
            if len(seen) != 3:
                raise ValueError("Expected exactly three requests")
            rows.append(
                dict(
                    name=name,
                    resumed=continued,
                    attached=sent,
                    logs=logs,
                    requests=seen,
                )
            )
    return dict(
        client=VERSION,
        endpoint="loopback HTTP fixture",
        pngSHA256={k: hashlib.sha256(v).hexdigest() for k, v in ART.items()},
        cases=rows,
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "--codex-bin",
        type=Path,
        required=True,
        help="Trusted native binary of the pinned CLI, not a shell or npm wrapper",
    )
    args = cli.parse_args()
    report = run_probe(args.codex_bin.resolve(strict=True))
    print(json.dumps(report, indent=2))
