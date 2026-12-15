"""Optional browser check. Playwright for Python, with a local Chrome or playwright browser."""

import argparse
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

HOME = Path(__file__).resolve().parent


def download(page, button, file):
    with page.expect_download() as item:
        page.click("#" + button)
    item.value.save_as(file)
    return file.read_text(encoding="utf-8")


def inspect(browser, folder):
    errors = []
    requests = []
    new = browser.new_context(
        offline=True, accept_downloads=True, reduced_motion="reduce"
    )
    new.on(
        "request",
        lambda r: (
            requests.append(r.url) if r.url.startswith(("http:", "https:")) else None
        ),
    )
    p = new.new_page()
    p.set_default_timeout(5500)
    p.on("pageerror", lambda e: errors.append(str(e)))
    for lang in ("en", "zh"):
        a, b = (HOME, HOME / "zh") if lang == "en" else (HOME / "zh", HOME)
        p.goto((a / "index.html").as_uri())
        assert p.is_hidden("#errline")
        assert p.locator("#matrix i").count() == 288
        assert "37%" in p.inner_text("#hBottom")
        p.click("#marketTab")
        assert "211" in p.inner_text("#lead")
        p.click("#shopBatch")
        assert "193" in p.inner_text("#lead") and "5.5%" in p.inner_text("#hBottom")
        p.select_option("#locale", "jp")
        assert p.locator("#matrix i").count() == 96
        demo = folder / "study.svg"
        download(p, "cardSave", demo)
        p.click("#mineTab")
        p.click("#sampleOne")
        assert "0.36" in p.inner_text("#lead")
        p.click("#primary")
        assert "0.5775" in p.inner_text("#why")
        test = "id,group,first_cost,retry,first_ok,base_cost,base_ok\nlocalExampleId,zPrimary,0.35,0,1,0.5,1\nsecond,zSecondary,0.2,1,0,0.23,0"
        p.fill("#inputOne", test)
        p.fill("#inputTwo", "")
        assert p.is_hidden("#report")
        p.click("#calculate")
        p.fill("#penalty", "887766.44")
        custom = folder / "aggregate.svg"
        offline = folder / "offline.html"
        combined = download(p, "cardSave", custom) + download(p, "saveOffline", offline)
        for marker in ["localExampleId", "zPrimary", "zSecondary", "887766.44"]:
            assert marker not in combined
        p.goto((b / "index.html").as_uri() + "#read")
        p.set_input_files("#fileCard", custom)
        p.wait_for_selector("#report")
        assert "0.78" in p.inner_text("#nums")
        assert p.locator("#groupSelect option").count() == 0
        p.set_input_files("#fileCard", demo)
        p.wait_for_selector("#classes")
        assert p.locator("#matrix i").count() == 96
        assert p.input_value("#locale") == "jp" and p.url.endswith("#follow")
        p.goto(offline.as_uri())
        assert p.locator("#matrix i").count() == 288
        assert p.input_value("#inputOne") == ""
        for width in [320, 390, 820, 1336]:
            p.set_viewport_size({"width": width, "height": 950})
            assert p.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    new.close()
    assert not requests and not errors, (len(requests), errors)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("engines", nargs="*")
    args = cli.parse_args()
    with TemporaryDirectory() as d, sync_playwright() as pw:
        for name in args.engines or ["chromium"]:
            if name not in ("chrome", "chromium", "firefox", "webkit"):
                cli.error("Use chrome, chromium, firefox or webkit")
            b = (
                pw.chromium.launch(channel="chrome")
                if name == "chrome"
                else getattr(pw, name).launch()
            )
            inspect(b, Path(d))
            b.close()
            print("Passed", name, flush=True)
