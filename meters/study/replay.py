"""Optional macOS-only replay with synthetic local HTTP responses. No account."""

# SPDX-License-Identifier: Apache-2.0
import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from contextlib import contextmanager

ROOT = Path(__file__).resolve().parent
VERSIONS = ("0.159.2", "0.177.4")
MODEL = "local-meter-fixture"
Q = "codex"
S = "codex-sample"
Z = "codex-zed"
A = (46, 46, 46)
B = (46, 68, 87)
SUPPLEMENT = (12, 14, 18)
W = 10080
DAY = 86400


def inputs():
    # A list of three ordered lists of headers, per arm. Reset instants are
    # offsets in seconds from a single shared anchor for both pairs.
    def series(family, values, span=W, side="primary", reset=4 * DAY):
        return [
            [
                (
                    family,
                    side,
                    value,
                    span,
                    (reset[i] if isinstance(reset, tuple) else reset),
                )
            ]
            for i, value in enumerate(values)
        ]

    def add(*xs):
        return [sum((x[i] for x in xs), []) for i in range(3)]

    a, b = series(Q, A), series(Q, B)
    s = series(S, SUPPLEMENT)
    z = series(Z, (80, 82, 84), 300, reset=12000)
    d = add(series(Q, (8, 16, 22), 300, reset=12000), series(Q, B, side="secondary"))
    off = [[] for _ in B]
    return {
        "a": a,
        "b": b,
        "a+s": add(a, s),
        "b+s": add(b, s),
        "s+a": add(s, a),
        "s+b": add(s, b),
        "dual": d,
        "dual+s": add(d, s),
        "b+secondary": add(b, series(S, SUPPLEMENT, side="secondary")),
        "b+s+z": add(b, s, z),
        "z+s+b": add(z, s, b),
        "switch": [b[0], b[1] + s[1], b[2]],
        "gap": [b[0], [], b[2]],
        "none": off,
        "partial": [
            [(Q, "primary", 0, None, None)],
            [(Q, "primary", 13, None, None)],
            [(Q, "primary", 27, 300, None)],
        ],
        "scale": series(Q, (99.25, 100, 102.5)),
        "reset": series(Q, (99, 2, 3), reset=(DAY, 3 * DAY, 3 * DAY)),
        "alternate": add(
            series(S, SUPPLEMENT), series(S, (44, 45, 47), 300, "secondary", 7200)
        ),
    }


def call_headers(obs, origin):
    result = {}
    for family, side, pct, span, at in obs:
        group = f"x-{family}-{side}-"
        for name, v in [
            ("used-percent", pct),
            ("window-minutes", span),
            ("reset-at", origin + at if at is not None else None),
        ]:
            if v is not None:
                result[group + name] = str(v)
    return result


def body(i):
    msg = dict(
        id=f"msg_fixture_{i}",
        type="message",
        role="assistant",
        status="completed",
        content=[
            dict(type="output_text", text="Local fixture complete.", annotations=[])
        ],
    )
    response = dict(
        id=f"resp_fixture_{i}",
        object="response",
        model=MODEL,
        status="completed",
        created_at=int(time.time()),
        output=[msg],
        usage=dict(input_tokens=10, output_tokens=3, total_tokens=13),
    )
    events = [
        (
            "response.created",
            dict(response={**response, "status": "in_progress", "output": []}),
        ),
        (
            "response.output_item.added",
            dict(output_index=0, item={**msg, "content": [], "status": "in_progress"}),
        ),
        (
            "response.output_text.delta",
            dict(
                item_id=msg["id"],
                output_index=0,
                content_index=0,
                delta=msg["content"][0]["text"],
            ),
        ),
        ("response.output_item.done", dict(output_index=0, item=msg)),
        ("response.completed", dict(response=response)),
    ]
    return "".join(
        "event: " + k + "\ndata: " + json.dumps(dict(type=k, **props)) + "\n\n"
        for k, props in events
    ).encode()


@contextmanager
def loopback(obs, origin):
    seen = []

    class Mock(BaseHTTPRequestHandler):
        def do_POST(self):
            i = len(seen)
            if (
                self.path != "/v1/responses"
                or self.headers.get("Authorization")
                or self.headers.get("Content-Encoding")
                or i >= 3
            ):
                self.send_error(400)
                return
            n = int(self.headers.get("Content-Length", "-1"))
            if not 0 < n < 2 * 1024**2:
                self.send_error(400)
                return
            obj = json.loads(self.rfile.read(n))
            if obj.get("model") != MODEL or not isinstance(obj.get("input"), list):
                self.send_error(400)
                return
            payload = body(i)
            headers = call_headers(obs[i], origin)
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Content-Length", str(len(payload)))
            for name, value in headers.items():
                self.send_header(name, value)
            seen.append(tuple(headers.items()))
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, *_):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Mock) as http:
        th = threading.Thread(
            target=http.serve_forever, kwargs={"poll_interval": 0.04}, daemon=True
        )
        th.start()
        try:
            yield http.server_port, seen
        finally:
            http.shutdown()
            th.join()


def client(binary, version, base, port):
    home, cwd, tmp, state = [base / v for v in ["fakehome", "empty", "tmp", "fresh"]]
    for d in [home, cwd, tmp, state]:
        d.mkdir(mode=0o700)
    env = {
        "HOME": str(home),
        "CODEX_HOME": str(state),
        "PATH": "/usr/bin:/bin",
        "TMPDIR": str(tmp),
        "NO_PROXY": "127.0.0.1",
        "LANG": "en_US.UTF-8",
        "NO_COLOR": "1",
    }
    cfg = {
        "model_provider": "fixture",
        "model_providers.fixture.name": "Synthetic",
        "model_providers.fixture.base_url": f"http://127.0.0.1:{port}/v1",
        "model_providers.fixture.wire_api": "responses",
        "model_providers.fixture.requires_openai_auth": False,
        "model_providers.fixture.request_max_retries": 0,
        "model_providers.fixture.stream_max_retries": 0,
        "analytics.enabled": False,
        "feedback.enabled": False,
        "check_for_update_on_startup": False,
        "shell_environment_policy.inherit": "none",
    }
    flags = [a for k, v in cfg.items() for a in ("-c", k + "=" + json.dumps(v))]
    policy = f'(version 1)(allow default)(deny network*)(allow network-outbound (remote ip "localhost:{port}"))'

    def invoke(*args):
        p = subprocess.run(
            ["/usr/bin/sandbox-exec", "-p", policy, str(binary), *args],
            env=env,
            cwd=cwd,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            timeout=40,
        )
        if p.returncode:
            raise ValueError("Isolated client failed. No process output preserved.")
        return p.stdout.decode()

    if invoke("--version").strip() != "codex-cli " + version:
        raise ValueError("Incorrect CLI release")
    sid = None
    for i in range(3):
        result = invoke(
            "exec",
            "--sandbox",
            "read-only",
            *flags,
            *(["resume"] if i else []),
            "--ignore-user-config",
            "--ignore-rules",
            "--skip-git-repo-check",
            "-m",
            MODEL,
            "--json",
            "--",
            *([sid] if i else []),
            f"Meter fixture {i}.",
        )
        msgs = [json.loads(v) for v in result.splitlines()]
        (thread,) = [v["thread_id"] for v in msgs if v["type"] == "thread.started"]
        if i and thread != sid or sum(v["type"] == "turn.completed" for v in msgs) != 1:
            raise ValueError("Unexpected client state")
        sid = thread
    (file,) = (state / "sessions").rglob("*.jsonl")
    if file.is_symlink() or not file.resolve().is_relative_to(state):
        raise ValueError("Unexpected fixture path")
    payload = []
    for line in file.read_bytes().splitlines():
        record = json.loads(line)
        if (
            record.get("type") == "event_msg"
            and record["payload"].get("type") == "token_count"
        ):
            payload.append(record["payload"])
    if len(payload) != 3:
        raise ValueError("Expected one token count per completed turn")
    return payload


def project(ev, t0):
    # Publish only known artificial families and a few numeric properties.
    info = ev["info"]["total_token_usage"]
    r = ev.get("rate_limits") or {}
    family = r.get("limit_id")
    if family not in {None, "codex", "codex_sample", "codex_zed"}:
        raise ValueError("Unknown family")
    out = [info["total_tokens"], family]
    for k in ("primary", "secondary"):
        m = r.get(k)
        if m is None:
            out.append(None)
            continue
        pct, span, at = (
            m.get("used_percent"),
            m.get("window_minutes"),
            m.get("resets_at"),
        )
        if (
            not isinstance(pct, (float, int))
            or not math.isfinite(pct)
            or not 0 <= pct <= 103
        ):
            raise ValueError("Unexpected percentage")
        if (
            span not in {300, W, None}
            or at is not None
            and at - t0 not in {7200, 12000, DAY, 3 * DAY, 4 * DAY}
        ):
            raise ValueError("Unexpected time")
        out.append([pct, span, at - t0 if at is not None else None])
    return out


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument(
        "--codex-bin",
        required=True,
        type=Path,
        help="Trusted native executable. No shell or npm wrapper.",
    )
    args.add_argument("--version", choices=VERSIONS, required=True)
    args.add_argument(
        "--save",
        action="store_true",
        help="Write numeric outputs to a new JSON (will not replace an existing file).",
    )
    opt = args.parse_args()
    if sys.platform != "darwin" or not Path("/usr/bin/sandbox-exec").is_file():
        raise SystemExit("macOS with sandbox-exec required for optional replay")
    binary = opt.codex_bin.resolve(strict=True)
    origin = int(time.time())
    actual = {}
    cases = inputs()
    for name, obs in cases.items():
        with (
            tempfile.TemporaryDirectory(prefix="two-meters-") as td,
            loopback(obs, origin) as (port, seen),
        ):
            actual[name] = client(binary, opt.version, Path(td).resolve(), port)
            if seen != [tuple(call_headers(o, origin).items()) for o in obs]:
                raise ValueError("Request mismatch")
        print(opt.version, name, len(seen), "responses", flush=True)
    if int(time.time()) - origin > 3600:
        raise ValueError("Run took too long")
    comparisons = {
        x + " vs " + y: actual[x] == actual[y]
        for x, y in [
            ("a", "b"),
            ("a+s", "b+s"),
            ("s+a", "s+b"),
            ("a+s", "s+a"),
            ("b+s", "s+b"),
            ("b+s+z", "z+s+b"),
            ("b", "b+secondary"),
            ("dual", "dual+s"),
        ]
    }
    obj = {
        "version": opt.version,
        "trials": len(cases),
        "responses": len(cases) * 3,
        "sent": cases,
        "saved": {k: [project(e, origin) for e in vals] for k, vals in actual.items()},
        "sameTokenCountPayloads": comparisons,
    }
    raw = json.dumps(obj, ensure_ascii=True, allow_nan=False, indent=2) + "\n"
    print(comparisons)
    path = ROOT / ("observed-" + opt.version + ".json")
    if opt.save:
        with path.open("x", encoding="utf-8") as f:
            f.write(raw)
    elif json.loads(raw) != json.loads(path.read_text()):
        raise ValueError("Release no longer matches the recorded result")
    print(hashlib.sha256(raw.encode()).hexdigest())


if __name__ == "__main__":
    main()
