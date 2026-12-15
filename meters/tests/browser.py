"""Offline UI checks. Python 3.14+, Playwright and the selected browsers."""

# SPDX-License-Identifier: Apache-2.0
from compression import zstd
from pathlib import Path
import argparse
import json
import csv
import gzip
import tempfile

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parents[1]
CANARY = "synthetic-must-not-appear-13b"
WIDTHS = [
    320,
    360,
    375,
    390,
    414,
    435,
    480,
    600,
    601,
    700,
    820,
    821,
    912,
    1020,
    1021,
    1180,
    1280,
    1536,
]


def fixture(rows=4):
    body = [{"type": "session_meta", "payload": {"id": CANARY, "cwd": CANARY}}]
    for i in range(rows):
        vals = {
            "input_tokens": 25 * i,
            "output_tokens": 4 * i,
            "cached_input_tokens": 15 * i,
            "reasoning_output_tokens": 3 * i,
            "total_tokens": 29 * i,
        }
        limit = {
            "limit_id": CANARY,
            "plan_type": CANARY,
            "limit_name": CANARY,
            "primary": {
                "used_percent": (3 * i + 4) % 101,
                "window_minutes": 10080,
                "resets_at": 1800000000,
            },
        }
        body.append(
            {
                "type": "event_msg",
                "timestamp": f"2026-11-13T14:{i // 60:02}:{i % 60:02}.000Z",
                "payload": {
                    "type": "token_count",
                    "rate_limits": limit,
                    "info": {"total_token_usage": vals},
                    "comment": CANARY,
                },
            }
        )
    return ("\n".join(json.dumps(m) for m in body) + "\n").encode()


def run(browser, lang, fast):
    cn = lang == "zh"
    requests = []
    js = []
    logs = []
    p = browser.new_page(viewport={"width": 1280, "height": 912}, accept_downloads=True)
    p.set_default_timeout(7600)
    p.on(
        "request",
        lambda req: (
            requests.append(req.url)
            if not req.url.startswith(("file:", "data:", "blob:"))
            else None
        ),
    )
    p.on("pageerror", lambda exc: js.append(str(exc)[:98]))
    p.on("console", lambda m: logs.append(m.text[:240]) if m.type == "error" else None)
    p.context.set_offline(True)
    p.goto((HERE / ("zh" if cn else "") / "index.html").as_uri())

    def assert_clean():
        assert not js and not requests, (js, requests)
        assert CANARY not in p.content()

    layouts = 0
    downloads = 0

    def layout(label):
        nonlocal layouts
        for width in [320, 828] if fast else WIDTHS:
            p.set_viewport_size({"width": width, "height": 840})
            issues = p.evaluate("""() => {
              const bad=[...document.querySelectorAll('h1,h2,h3,a,button,span,strong,summary,.endpoint time,select,.vals,code,main,nav,.nav,.tools,dialog[open]')].filter(el=>{
                if (!el.getClientRects().length || !el.offsetWidth) return false;
                const b=el.getBoundingClientRect();
                return (el.clientWidth && el.scrollWidth > el.clientWidth + 3 && el.tagName!=='SELECT') || b.left< -1 || b.right>innerWidth+1
              });
              return [document.documentElement.scrollWidth-innerWidth,...bad.slice(0,5).map(a=>[a.tagName,a.id||a.className,a.textContent.slice(0,26),a.scrollWidth,a.clientWidth])]
            }""")
            assert issues == [0], (label, width, issues)
            layouts += 1
        p.set_viewport_size({"width": 1070, "height": 900})
        assert_clean()

    def click(sel):
        p.locator(sel).click()

    def download(sel):
        nonlocal downloads
        with p.expect_download() as info:
            click(sel)
        d = info.value
        raw = d.path().read_bytes()
        assert raw and CANARY.encode() not in raw and CANARY not in d.suggested_filename
        downloads += 1
        return raw

    def send(payload, name="fixture.jsonl", fail=False):
        if p.locator("#read").is_visible():
            click("#clear")
        p.set_input_files(
            "#input",
            {"name": name, "mimeType": "application/octet-stream", "buffer": payload},
        )
        p.wait_for_selector("#read:not([hidden]),#error:not([hidden])")
        assert p.is_visible("#error") == fail, (name, p.inner_text("#error"), js, logs)
        if fail:
            assert p.inner_text("#report") == "" and not p.is_visible("#preview")
        assert_clean()

    assert len(p.locator("#matrix>div").all()) == 19, (js, logs)
    for txt in p.locator("button,a,h1,h2,summary").all_text_contents():
        assert txt.strip() and txt.strip() != "zh/", txt
    assert p.locator("#charts .vals").all_text_contents() == ["12%›14%›18%"] * 2
    layout("landing")
    for pick in ["a", "b", "x"]:
        click("[data-pick=" + pick + "]")
        assert (
            "87%" in p.inner_text("#charts")
            and "41" in p.inner_text("#challenge")
            or "87%" in p.inner_text("#challenge")
        )
        assert "41" in p.inner_text("#challenge") or "87%" in p.inner_text("#challenge")
        click("#control")
        assert "41" in p.inner_text("#lineNote")
        if pick == "x":
            layout("control")
        click("#again")
    assert "+41" in p.inner_text("#manual")
    p.fill("#x", "33")
    assert p.input_value("#match") == "?" and p.input_value("#epoch") == "?"
    assert "+54" not in p.inner_text("#manual")
    p.select_option("#match", "yes")
    p.select_option("#epoch", "yes")
    assert "+54" in p.inner_text("#manual")
    click("[data-case=reset]")
    assert "63" in p.inner_text("#manual") and "-63" not in p.inner_text("#manual")
    click("[data-case=mix]")
    assert p.locator("#manual .score").inner_text().startswith("0")
    click("[data-case=own]")
    assert p.input_value("#x") == "" and p.input_value("#y") == ""
    p.fill("#x", "35")
    p.fill("#y", "25")
    p.select_option("#xs", "left")
    p.select_option("#ys", "left")
    p.select_option("#match", "yes")
    p.select_option("#epoch", "yes")
    assert "+10" in p.inner_text("#manual")
    p.fill("#x", "101")
    assert p.locator("#manual .points").count() == 0
    click("[data-case=same]")
    rows = list(csv.reader(download("#csv").decode().splitlines()))
    frozen = list(
        csv.reader((HERE / "study/observations.csv").read_text().splitlines())
    )
    assert len(rows) == len(frozen) == 109
    for a, b in zip(rows, frozen):
        assert len(a) == len(b)
        for x, y in zip(a, b):
            assert x == y or float(x) == float(y)
    example = download("#take")
    assert len(example.splitlines()) == 11
    click("#sample")
    p.wait_for_selector("#picked .endpoint")
    assert p.locator("#stats b").all_text_contents() == ["10", "18", "2", "2"]
    assert p.locator("#analysis .points").count() == 0
    layout("sample")
    click("[data-short=rise]")
    assert "+20" in p.inner_text("#analysis")
    click("#preview")
    draft = download("#export").decode()
    assert "2026-" not in draft and "20" in draft
    click("#include")
    assert "2026-11-" in download("#export").decode()
    layout("preview")
    click("#dismiss")
    click("#history summary")
    assert p.locator(".readrow").count() == 10
    click("#more")
    assert p.locator(".readrow").count() == 8
    click("#back")
    p.select_option("#filter", index=1)
    assert p.locator(".readrow").count() < 10
    layout("timeline")
    click("#clear")
    send(example)
    assert p.locator("#stats b").all_text_contents() == ["10", "18", "2", "2"]
    raw = fixture(14)
    packed = zstd.compress(raw)
    for name, data in [
        (CANARY + ".jsonl", raw),
        (CANARY + ".gz", gzip.compress(raw)),
        (CANARY + ".zst", packed),
    ]:
        send(data, name)
        assert p.locator("#stats b").all_text_contents() == ["14", "14", "1", "1"]
        assert "+3" in p.inner_text("#analysis")
        click("[data-short=ends]")
        assert "+39" in p.inner_text("#analysis")
        click("#preview")
        note = download("#export").decode()
        assert (
            "+39" in note
            and "377" in note
            and "2026-" not in note
            and "2027-" not in note
        )
        click("#dismiss")
    click("#history summary")
    click('button[data-index="0-0-B"]')
    assert not p.locator("#analysis .points").count()
    click('button[data-index="4-0-B"]')
    assert "+12" in p.inner_text("#analysis")
    click('button[data-index="3-0-A"]')
    assert "+3" in p.inner_text("#analysis")
    offline = download("#offline")
    assert b"2026-11-13 14:" not in offline
    send(b'{"type":"event_msg","payload":{"type":"token_count","rate_limits":null}}')
    assert p.is_visible("#emptyState") and not p.is_visible("#preview")
    send(fixture(1))
    assert p.is_disabled("#preview")
    for name, data in [
        ("a.jsonl", b"not data"),
        ("x.jsonl", b""),
        ("b.gz", raw),
        ("c.zst", packed[:-1]),
        ("d.gz", gzip.compress(raw)[:-6]),
    ]:
        send(data, name, True)
    if not fast:
        send(fixture(4) * 3000)
        assert p.locator("#stats b").first.inner_text().replace(",", "") == "12000"
        click("#clear")
        p.set_input_files(
            "#input",
            {
                "name": "large.jsonl",
                "mimeType": "application/octet-stream",
                "buffer": fixture(30) * 1000,
            },
        )
        click("#cancel")
        assert p.is_visible("#pick") and not p.is_visible("#read")
    with tempfile.TemporaryDirectory() as td:
        target = Path(td) / "offline.html"
        target.write_bytes(offline)
        p.goto(target.as_uri())
        assert (
            not p.is_visible("#read") and len(p.locator("#matrix>div").all()) == 19
        ), (logs, js)
        send(packed, "again.zst")
        assert "+3" in p.inner_text("#analysis")
        click("#clear")
        assert p.inner_text("#report") == ""
    assert_clean()
    p.close()
    return dict(lang=lang, layouts=layouts, downloads=downloads, external=len(requests))


def main():
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("--browser", nargs="+", default=["chromium", "firefox", "webkit"])
    a.add_argument("--fast", action="store_true")
    args = a.parse_args()
    if not __debug__:
        raise SystemExit("Enable assertions.")
    with sync_playwright() as pw:
        for n in args.browser:
            b = (
                pw.chromium.launch(channel="chrome")
                if n == "chrome"
                else getattr(pw, n).launch()
            )
            for lang in ["zh", "en"]:
                print(n, run(b, lang, args.fast), flush=True)
            b.close()


if __name__ == "__main__":
    main()
