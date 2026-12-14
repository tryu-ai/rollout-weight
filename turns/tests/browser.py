"""Serve the two public pages on loopback. Verify all eight trials in an offline copy."""

# SPDX-License-Identifier: Apache-2.0
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urlsplit
import argparse
import json
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
WIDTHS = [320, 360, 375, 390, 430, 550, 640, 780, 820, 821, 940, 1024, 1280, 1600]
FILE = (ROOT / "observed.json").read_bytes()
DATA = json.loads(FILE)["cases"]


@contextmanager
def serve():
    pages = {
        "/" + key: (ROOT / key).read_bytes() for key in ("index.html", "zh/index.html")
    }

    class OnlyPages(BaseHTTPRequestHandler):
        def do_GET(self):
            key = urlsplit(self.path).path
            if key.endswith("/"):
                key += "index.html"
            if key not in pages:
                self.send_error(404)
                return
            src = pages[key]
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(src)))
            self.end_headers()
            self.wfile.write(src)

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), OnlyPages) as server:
        t = Thread(target=server.serve_forever, daemon=True)
        t.start()
        try:
            yield "http://127.0.0.1:%d/" % server.server_port
        finally:
            server.shutdown()
            t.join()


def download(page, id, path=None):
    with page.expect_download(timeout=45000) as event:
        page.click(id)
    d = event.value
    if path:
        d.save_as(path)
    assert not d.failure()
    return d.path().read_bytes()


def verify(b, base, lang, tmp):
    zh = lang == "zh"
    s = "zh/" if zh else ""
    target = base + s
    errors, calls = [], []
    ctx = b.new_context(accept_downloads=True, service_workers="block")
    p = ctx.new_page()
    p.set_default_navigation_timeout(45000)
    p.set_default_timeout(12000)
    p.on("pageerror", lambda e: errors.append(str(e)))

    def route(r):
        if r.request.url.startswith(("http:", "https:")):
            calls.append(r.request.url)
            if r.request.url not in (
                target,
                target + "index.html",
                base + ("" if zh else "zh/"),
            ):
                r.abort()
                return
        r.continue_()

    ctx.route("**/*", route)
    p.goto(target + "#middle")
    p.wait_for_selector("#row-middle.current")
    html = (ROOT / s / "index.html").read_bytes()
    slot = Path(tmp) / ("standalone-" + lang + ".html")
    assert download(p, "#offline", slot) == html
    assert download(p, "#json") == FILE
    p.click("#other")
    p.wait_for_url(base + ("" if zh else "zh/") + "#middle")
    p.wait_for_selector("#row-middle.current")
    assert p.inner_text("#wire") == "2"
    calls.clear()
    ctx.set_offline(True)
    p.goto(slot.as_uri())
    p.wait_for_selector("#row-first.current")
    assert not p.is_visible("#offline")
    assert p.locator("tbody tr").count() == 8
    assert download(p, "#json") == FILE

    def check(row):
        name = row["name"]
        p.wait_for_selector("#row-" + name + ".current")
        q = [len(v) for v in row["requests"]]
        w = sum(map(len, row["logs"]))
        expect(p.locator("#logs")).to_have_text(str(w))
        assert p.inner_text("#wire") == str(sum(q))
        assert p.inner_text("#hits") == str(sum(v > 0 for v in q)) + " / 3"
        assert p.locator("#row-" + name + " td").all_inner_texts() == list(
            map(str, [w, *q, sum(q)])
        )
        chips = p.locator("#grid .badges").evaluate_all(
            """items=>items.map(z=>Array.from(z.querySelectorAll(".badge"),v=>v.textContent).join(""))"""
        )
        assert chips[::2] == row["attached"] and chips[1::2] == row["requests"]
        for width in WIDTHS:
            p.set_viewport_size(dict(width=width, height=811))
            assert p.evaluate("document.documentElement.scrollWidth-innerWidth") <= 1, (
                name,
                width,
            )
            bad = p.evaluate(
                """()=>[...document.querySelectorAll('button,a,.trace,.readout,.badges,td,th,.controls,.panel,.grid,.lead,.col,.readout span,h1,h2,select')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+4).map(e=>[e.tagName,e.className,e.scrollWidth,e.clientWidth])"""
            )
            assert not bad, (name, lang, width, bad)
        p.set_viewport_size(dict(width=360, height=830))

    for row in DATA:
        if row["name"] in ("first", "middle", "last"):
            p.locator('[data-id="' + row["name"] + '"]').press("Enter")
        else:
            p.select_option("#extra", row["name"])
        check(row)
    p.click("#row-first a")
    p.click("#swap")
    p.wait_for_selector("#row-last.current")
    p.click("#row-repeat a")
    p.click("#swap")
    p.wait_for_selector("#row-distinct.current")
    assert p.inner_text("#wire") == "6"
    p.reload()
    p.wait_for_selector("#row-distinct.current")
    assert download(p, "#json") == FILE
    assert not calls and not errors, (calls, errors)
    ctx.set_offline(False)
    ctx.close()
    print(lang, len(DATA), "cases", len(WIDTHS), "widths OK", flush=True)
    return dict(lang=lang, widths=WIDTHS, trials=len(DATA), offline_requests=0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--engine", default="chromium", choices=["chromium", "webkit", "firefox"]
    )
    parser.add_argument("--channel")
    args = parser.parse_args()
    with serve() as start, TemporaryDirectory() as temp, sync_playwright() as api:
        b = getattr(api, args.engine).launch(
            **({"channel": args.channel} if args.channel else {})
        )
        print(args.engine, b.version, flush=True)
        for lang in ("en", "zh"):
            verify(b, start, lang, temp)
        b.close()
