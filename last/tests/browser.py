"""Exercise synthetic log reading, selection, privacy and export from a local file."""

# SPDX-License-Identifier: Apache-2.0
from pathlib import Path
import argparse
import gzip
import json
import subprocess
from playwright.sync_api import sync_playwright, expect

HERE = Path(__file__).resolve().parents[1]
WIDTHS = (320, 360, 375, 390, 430, 568, 584, 585, 684, 760, 761, 860, 990, 1152, 1440)


def row(k, **payload):
    return (
        json.dumps(
            dict(type="event_msg", payload=dict(type=k, **payload)), ensure_ascii=False
        )
        + "\n"
    ).encode()


def user(s):
    return row("user_message", message=s)


def data(contents, title="synthetic.jsonl"):
    return {"name": title, "buffer": contents, "mimeType": "application/octet-stream"}


def zstd(b):
    result = subprocess.run(
        [
            "node",
            "-e",
            "const z=require('node:zlib');process.stdout.write(z.zstdCompressSync(require('node:fs').readFileSync(0)))",
        ],
        input=b,
        capture_output=True,
        check=True,
    )
    return result.stdout


def check(p, zh):
    def layout():
        assert p.evaluate("document.documentElement.scrollWidth-innerWidth") <= 1

    def send(raw, name="synthetic.jsonl", failure=False, empty=False):
        p.set_input_files("#pick", data(raw, name))
        expect(
            p.locator("#error" if failure else "#masked" if empty else "#show")
        ).to_be_visible()
        assert p.locator("#rows li").count() == 0
        assert not p.input_value("#draft")
        assert name not in p.inner_text("body")

    def show(count):
        p.click("#show")
        expect(p.locator("#rows li")).to_have_count(count)
        layout()
        return p.inner_text("#rows")

    entries = p.locator("#rows li")
    expect(entries).to_have_count(3)
    assert "17" in p.inner_text("#rows") and "86" in p.inner_text("#rows")
    assert ("1" if zh else "Skipped one") in p.inner_text("#flags")
    for width in WIDTHS:
        p.set_viewport_size({"width": width, "height": 844})
        layout()
    p.set_viewport_size({"width": 360, "height": 740})
    p.locator("#rows input").first.check()
    p.locator("#rows input").nth(1).check()
    p.click("#preview")
    doc = p.input_value("#draft")
    assert doc.index("17") < doc.index("86")
    assert "example tool result" not in doc
    p.keyboard.press("Escape")
    p.click("#preview")
    assert p.input_value("#draft") == doc
    p.click("#close")
    p.once("dialog", lambda d: d.accept())
    p.click("#clear")
    assert not p.input_value("#draft") and not p.locator("li").count()
    # Mixed events. Only the direct message contents belong in the result.
    token = "SYNTHETIC_IGNORED_TEXT"
    literal = '<b id="synthetic-node">plain</b> 甲乙🙂'
    raw = (
        user("earliest word")
        + row(
            "item_completed",
            item={
                "type": "AgentMessage",
                "phase": "commentary",
                "content": [{"type": "Text", "text": "thinking about tiles"}],
            },
        )
        + row(
            "item_completed",
            item={
                "type": "UserMessage",
                "content": [
                    {"type": "local_image", "path": token},
                    {"type": "text", "text": literal},
                ],
            },
        )
        + row("agent_message", message="THE_LAST_TEXT", phase="final_answer")
        + row("task_complete", last_agent_message=token)
        + row("item_completed", item={"type": "CommandExecution", "text": token})
        + b'{"type":"event_msg",'
    )
    packed = zstd(raw)
    for n, b in (
        ("a.jsonl", raw),
        ("b.jsonl.gz", gzip.compress(raw)),
        ("c.jsonl.zst", packed),
    ):
        send(b, n)
        for width in (320, 390, 761, 1280):
            p.set_viewport_size({"width": width, "height": 830})
            layout()
        assert "THE_LAST_TEXT" not in p.inner_text("body")
        assert "THE_LAST_TEXT" not in p.content()
        printed = show(4)
        assert (
            token not in printed and literal in printed and "THE_LAST_TEXT" in printed
        )
        assert not p.locator("#synthetic-node").count()
        p.click(".filter[data-side=user]")
        expect(entries).to_have_count(2)
        p.click(".filter[data-side=reply]")
        expect(entries).to_have_count(2)
        p.click(".filter[data-side=all]")
        p.click("#hide")
        assert "THE_LAST_TEXT" not in p.content() and not p.locator("#rows li").count()
        show(4)
        p.fill("#term", "last_TEXT")
        p.click("#scan")
        expect(p.locator("#show")).to_be_visible()
        assert p.input_value("#term") == ""
        assert "THE_LAST_TEXT" in show(1)
        p.fill("#term", "no matching text")
        p.click("#scan")
        expect(p.locator("#masked")).to_be_visible()
        assert p.is_hidden("#show")
        p.click("#tail")
        assert literal in show(4)
        p.click("#clear")
    for n, b in (
        ("a.jsonl.gz", gzip.compress(raw)[:-3]),
        ("synthetic.zst", packed[:-1]),
        ("invalid.zst", raw),
        ("empty.jsonl", b""),
    ):
        send(b, n, failure=True)
        assert "THE_LAST_TEXT" not in p.inner_text("body")
    send(
        b'{"type":"response_item","payload":{"type":"message","role":"user","content":[]}}\n',
        empty=True,
    )
    assert p.is_hidden("#show")
    send(raw)
    p.set_viewport_size({"width": 320, "height": 760})
    show(4)
    p.locator("#rows input").first.check()
    p.locator("#rows input").nth(1).check()
    layout()
    p.click("#preview")
    draft = p.input_value("#draft")
    assert literal in draft and "THE_LAST_TEXT" in draft and token not in draft
    assert "earliest word" not in draft and "thinking about tiles" not in draft
    assert draft.index(literal) < draft.index("THE_LAST_TEXT")
    p.fill("#draft", "edited only\nanother line")
    p.click("#close")
    p.keyboard.press("Escape")
    assert p.is_hidden("#open") and not p.input_value("#draft")
    assert "edited only" not in p.content()
    show(4)
    assert p.locator("#rows input").first.is_checked()
    p.once("dialog", lambda d: d.dismiss())
    p.locator("#rows input").first.click()
    assert p.locator("#rows input").first.is_checked()
    p.click("#preview")
    assert p.input_value("#draft") == "edited only\nanother line"
    with p.expect_download() as doc:
        p.click("#save")
    assert doc.value.suggested_filename == "codex-excerpts.txt"
    assert doc.value.path().read_bytes() == b"edited only\nanother line"
    p.click("#close")
    p.once("dialog", lambda d: d.accept())
    p.click("#clear")
    assert "THE_LAST_TEXT" not in p.content()
    assert p.input_value("#draft") == ""
    send(user("b" * 1344 + "end of item") + user("short") * 120)
    results = show(10)
    assert "short" in results and "80" in p.inner_text("#flags")
    p.click("#older")
    expect(entries).to_have_count(20)
    p.fill("#term", "of item")
    p.click("#scan")
    expect(p.locator("#show")).to_be_visible()
    assert "end of item" not in show(1)
    p.click("#rows button")
    assert "end of item" in p.inner_text("#rows")
    layout()
    send(
        user("hidden once rolled back")
        + row("thread_rolled_back", num_turns=1)
        + user("later")
    )
    assert "hidden once" not in show(1)
    assert "later" in p.inner_text("#rows")
    p.click("#clear")
    # Artificially suspend file reads so a late callback arrives after Clear.
    p.evaluate("""()=>{const real=Blob.prototype.arrayBuffer;window.deferred=[];
        window.finishReads=()=>{Blob.prototype.arrayBuffer=real;for(const f of window.deferred)f()};
        Blob.prototype.arrayBuffer=function(){return new Promise(resolve=>window.deferred.push(()=>resolve(real.call(this))))}}""")
    p.set_input_files("#pick", data(raw))
    expect(p.locator("#cancel")).to_be_visible()
    for _ in range(75):
        if p.evaluate("window.deferred.length"):
            break
        p.evaluate("()=>new Promise(r=>requestAnimationFrame(r))")
    assert p.evaluate("window.deferred.length") > 0
    p.click("#cancel")
    p.evaluate("window.finishReads()")
    send(user("just the new message"))
    assert "THE_LAST_TEXT" not in show(1)
    assert "just the new message" in p.inner_text("#rows")
    p.reload()
    expect(entries).to_have_count(3)
    assert "just the new message" not in p.content() and p.input_value("#draft") == ""
    assert p.input_value("#term") == ""


def main():
    opt = argparse.ArgumentParser(description=__doc__)
    opt.add_argument("--engine", choices=["chromium", "webkit", "firefox"])
    opt.add_argument(
        "--chrome",
        action="store_true",
        help="Use installed Chrome for the Chromium test",
    )
    args = opt.parse_args()
    with sync_playwright() as pw:
        for name in [args.engine] if args.engine else ["chromium", "webkit", "firefox"]:
            b = getattr(pw, name).launch(
                **({"channel": "chrome"} if args.chrome and name == "chromium" else {})
            )
            for language in ["en", "zh"]:
                context = b.new_context(offline=True, accept_downloads=True)
                p = context.new_page()
                p.set_default_timeout(6000)
                events = []
                p.on("pageerror", lambda e: events.append(str(e)))
                p.on(
                    "request",
                    lambda e: (
                        events.append("network")
                        if e.url.startswith(("http:", "https:"))
                        else None
                    ),
                )
                p.goto(
                    (HERE / ("zh/" if language == "zh" else "") / "index.html").as_uri()
                )
                check(p, language == "zh")
                assert not events, events
                context.close()
                print(
                    json.dumps(
                        dict(
                            engine=name,
                            version=b.version,
                            language=language,
                            widths=len(WIDTHS),
                            offline=True,
                            formats=3,
                            edit=True,
                            rollback=True,
                            lateRead=True,
                        )
                    ),
                    flush=True,
                )
            b.close()


if __name__ == "__main__":
    main()
