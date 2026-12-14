"""Browser acceptance tests. Only a loopback server and invented or public rows."""

# SPDX-License-Identifier: Apache-2.0
import argparse
import json
from verify import TAG, bundle, cases
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WIDTHS = (320, 360, 390, 430, 620, 680, 820, 821, 980, 1024, 1280, 1680)


@contextmanager
def loopback():
    pages = {"/" + f: (ROOT / f).read_bytes() for f in ("index.html", "zh/index.html")}

    class Pages(BaseHTTPRequestHandler):
        def do_GET(self):
            path = urlsplit(self.path).path
            if path.endswith("/"):
                path += "index.html"
            if path not in pages:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(pages[path])))
            self.end_headers()
            self.wfile.write(pages[path])

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Pages) as server:
        t = Thread(target=server.serve_forever, daemon=True)
        t.start()
        try:
            yield "http://127.0.0.1:%d/" % server.server_address[1]
        finally:
            server.shutdown()
            t.join()


def download(page, selector, dest=None):
    with page.expect_download(timeout=45000) as grab:
        page.click(selector)
    d = grab.value
    assert d.failure() is None
    if dest:
        d.save_as(dest)
    return d.path().read_bytes()


def check_browser(b, base, lang, saved, all_cases):
    ctx = b.new_context(accept_downloads=True, service_workers="block")
    p = ctx.new_page()
    p.set_default_timeout(12000)
    p.set_default_navigation_timeout(45000)
    prefix = "zh/" if lang == "zh" else ""
    start = base + prefix
    calls, errors = [], []
    p.on("pageerror", lambda e: errors.append(str(e)))

    def route(r):
        url = r.request.url
        if url.startswith(("http:", "https:")):
            calls.append(url)
            if url not in (start, start + "index.html"):
                r.abort()
                return
        r.continue_()

    ctx.route("**/*", route)
    p.goto(start)
    p.wait_for_selector("#explain h3")
    packet = bundle()
    assert download(p, "#fixtures") == packet
    raw = download(p, "#offline", saved)
    assert raw == (ROOT / prefix / "index.html").read_bytes()
    assert set(calls).issubset({start, start + "index.html"})
    calls.clear()
    ctx.set_offline(True)
    p.goto(saved.as_uri() + "#both")
    p.wait_for_selector("#explain h3")
    assert p.inner_text("#before") == "18" and p.inner_text("#after") == "24"
    assert not p.is_visible("#offline")

    def layouts():
        for w in WIDTHS:
            p.set_viewport_size(dict(width=w, height=840))
            assert p.evaluate("document.documentElement.scrollWidth-innerWidth") <= 1, (
                lang,
                w,
            )
            cut = p.evaluate(
                """()=>[...document.querySelectorAll('article,button,h1,h2,h3,.totals b,.tiles span,.line,.panel,dl,.desk,.board,.pictures,.compare,details[open] p')].filter(n=>n.clientWidth>0&&n.scrollWidth>n.clientWidth+3).map(n=>[n.className,n.id,n.scrollWidth,n.clientWidth])"""
            )
            assert not cut, (lang, w, cut)
        p.set_viewport_size(dict(width=390, height=820))

    layouts()
    for key, within, across in (("separate", 0, 0), ("both", 18, 6), ("shared", 0, 24)):
        p.focus(f'[data-sample="{key}"]')
        p.keyboard.press("Enter")
        expect(p.locator("#before")).to_have_text(str(within))
        expect(p.locator("#after")).to_have_text(str(within + across))
        assert p.locator("#matrix .within").count() == within
        assert p.locator("#matrix .across").count() == across
        assert p.locator("#matrix .unique").count() == 36 - within - across
    p.focus(".skip")
    assert p.locator(".skip").bounding_box()["x"] >= 0
    p.keyboard.press("Enter")
    p.wait_for_function("location.hash === '#local'")
    p.click('.take a[href="#local"]')
    snapshots = []

    def select(files):
        stuff = [
            dict(name=name, mimeType="application/octet-stream", buffer=buf)
            for name, buf in files
        ]
        with p.expect_file_chooser() as picker:
            p.click("#choose")
        assert picker.value.is_multiple()
        picker.value.set_files(stuff)

    def no_result():
        assert not p.is_visible("#result")
        assert p.evaluate("()=>!document.getElementById('download').onclick")
        assert TAG not in p.inner_text("body")

    for key, (files, ref) in all_cases.items():
        select(files)
        expect(p.locator("#begin")).to_be_visible()
        no_result()
        assert p.evaluate("()=>document.querySelector('#pick').files.length===0")
        p.click("#begin")
        p.wait_for_selector("#result:visible, #error:visible")
        assert not p.is_visible("#error"), (key, p.inner_text("#error"))
        checks = p.locator("#totals b").all_inner_texts()
        assert [int(x.replace(",", "")) for x in checks] == [
            ref["media"][k] for k in ("distinct", "within", "across")
        ]
        assert p.is_visible("#coverage .attention") == (
            key in ("coverage", "no_media", "referenced", "only_references")
        )
        if ref["imageReferences"]:
            assert "2" in p.inner_text("#coverage .refs")
            assert TAG not in p.inner_text("#coverage")
            if key == "only_references":
                assert ref["media"]["count"] == 0
            if key == "referenced":
                assert ref["media"]["count"] == 2
        else:
            assert not p.locator("#coverage .refs").count()
        answer = download(p, "#download")
        assert json.loads(answer) == ref, key
        assert TAG.encode() not in answer and TAG not in p.inner_text("body")
        if key in ("coverage", "referenced"):
            layouts()
            p.click('[data-sample="separate"]')
            expect(p.locator("#after")).to_have_text("0")
            assert download(p, "#download") == answer
            assert download(p, "#fixtures") == packet
        snapshots.append([key, len(files), ref["media"]["count"]])
    p.click("#clear")
    no_result()
    good = all_cases["shared"][0]
    for files in [good[:1], [good[0], ("empty.jsonl", b"")]]:
        select(files)
        expect(p.locator("#error")).to_be_visible()
        assert not p.is_visible("#begin")
        no_result()
    for name, buf in [
        ("unknown.jsonl", b'{"type":"not-a-record","payload":{}}'),
        ("truncated.jsonl.gz", good[1][1][:-7]),
        ("truncated.jsonl.zst", good[0][1][:-3]),
        ("wrong.gz", good[0][1]),
    ]:
        select([good[2], (name, buf)])
        p.click("#begin")
        p.wait_for_selector("#result:visible, #error:visible")
        assert p.is_visible("#error"), name
        no_result()
    # Simulate an outstanding read, clear it and ensure its late arrival cannot
    # overwrite the next comparison.
    p.evaluate("""()=>{const original=Blob.prototype.arrayBuffer;
       Blob.prototype.arrayBuffer=function(){Blob.prototype.arrayBuffer=original;
         return new Promise((ok,bad)=>{window.later=()=>original.call(this).then(ok,bad)})}}""")
    select(good)
    p.click("#begin")
    p.wait_for_function("()=>!!window.later")
    p.click("#clear")
    no_result()
    clean, ref = all_cases["separate"]
    select(clean)
    p.click("#begin")
    p.wait_for_selector("#result:visible")
    p.evaluate("()=>window.later()")
    assert json.loads(download(p, "#download")) == ref
    assert download(p, "#fixtures") == packet
    assert not errors and not calls, (errors, calls)
    assert TAG not in p.inner_text("body")
    # Firefox loads the original origin to inspect storage.
    offline_requests = len(calls)
    ctx.set_offline(False)
    state = ctx.storage_state()
    assert not state["cookies"] and not state["origins"]
    ctx.close()
    print(
        lang,
        "offline",
        len(snapshots),
        "sets, cancel, invalid streams, no outbound requests,",
        len(WIDTHS),
        "widths OK",
        flush=True,
    )
    return dict(
        language=lang,
        sets=snapshots,
        network_requests_offline=offline_requests,
        widths=list(WIDTHS),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--engine", choices=["chromium", "firefox", "webkit"], default="chromium"
    )
    parser.add_argument("--channel")
    args = parser.parse_args()
    all_cases = cases()
    with loopback() as base, TemporaryDirectory() as tmp, sync_playwright() as pw:
        b = getattr(pw, args.engine).launch(
            **({"channel": args.channel} if args.channel else {})
        )
        print(args.engine, b.version)
        for lang in ("en", "zh"):
            check_browser(b, base, lang, Path(tmp) / (lang + ".html"), all_cases)
        b.close()
