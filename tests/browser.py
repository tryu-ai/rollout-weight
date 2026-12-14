"""Optional integration test. Synthetic in-memory input only. No hosted request."""

from pathlib import Path
import argparse
from hashlib import sha256
from zipfile import ZipFile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import gzip
import json
import subprocess
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from cover import launch

ROOT = Path(__file__).resolve().parents[1]
TOKEN = "FICTITIOUS_INPUT_PRIVATE_0773"
src = (
    {
        "type": "response_item",
        "payload": {
            "content": [{"text": TOKEN}, {"image_url": "data:image/png;base64,YWJj"}]
        },
    },
    {
        "type": "compacted",
        "payload": {
            "replacement_history": [{"image_url": "data:image/png;base64,YWJj"}]
        },
    },
    {
        "type": "response_item",
        "payload": {"type": "function_call_output", "output": "x" * 200000},
    },
)
data = ("\n".join(json.dumps(s) for s in src) + "\n").encode()
compressed = subprocess.run(
    [
        "node",
        "-e",
        "process.stdout.write(require('node:zlib').zstdCompressSync(require('node:fs').readFileSync(0)))",
    ],
    input=data,
    capture_output=True,
    check=True,
).stdout
expect = json.loads(
    subprocess.run(
        ["node", "weigh.cjs", "--json", "-"],
        cwd=ROOT,
        input=data,
        capture_output=True,
        check=True,
    ).stdout
)


def feed(page, contents, suffix, valid=True):
    page.locator("#pick").set_input_files(
        {
            "name": TOKEN + suffix,
            "mimeType": "application/octet-stream",
            "buffer": contents,
        }
    )
    page.wait_for_function("()=>worker===null")
    assert page.locator("#output").is_visible() == valid
    assert page.locator("#failure").is_visible() != valid
    assert not page.locator("#pick").input_value()
    assert TOKEN not in page.locator("body").inner_text()
    assert TOKEN not in page.evaluate("JSON.stringify(last)")
    assert not page.locator("#examplesZip").is_visible()


def samples(page):
    """Reimport the untouched ZIP inputs and check them against both readers."""
    with page.expect_download() as download:
        page.click("#examplesZip")
    assert download.value.suggested_filename == "rollout-weight-examples.zip"
    with ZipFile(download.value.path()) as bundle:
        assert bundle.testzip() is None
        assert set(bundle.namelist()) == {
            "echo.jsonl",
            "fresh.jsonl",
            "audio.jsonl",
            "README.txt",
            "expected.json",
            "LICENSE",
        }
        expected = json.loads(bundle.read("expected.json"))
        assert list(expected) == ["echo.jsonl", "fresh.jsonl", "audio.jsonl"]
        for name, result in expected.items():
            raw = bundle.read(name)
            assert TOKEN.encode() not in raw
            assert sha256(raw).hexdigest() == result["sha256"]
            # The sample displayed in the tab must match the download byte for byte.
            mode = name.split(".")[0]
            page.click(f'[data-case="{mode}"]')
            page.wait_for_selector(f'[data-case="{mode}"][aria-pressed=true]')
            digest = page.evaluate(
                r"""async key => {
                const code = document.querySelector('#worker-source').textContent +
                    '\nself.onmessage = e => postMessage(fixture(e.data));';
                const url = URL.createObjectURL(new Blob([code], {type: 'text/javascript'}));
                const w = new Worker(url);
                const data = await new Promise((resolve, reject) => {
                    w.onmessage = e => resolve(e.data);
                    w.onerror = reject;
                    w.postMessage(key);
                });
                w.terminate();
                URL.revokeObjectURL(url);
                const d = await crypto.subtle.digest('SHA-256', data);
                return Array.from(new Uint8Array(d), b=>b.toString(16).padStart(2,'0')).join('');
            }""",
                mode,
            )
            assert digest == result["sha256"]
            cli = json.loads(
                subprocess.check_output(
                    ["node", "weigh.cjs", "--json", "-"], cwd=ROOT, input=raw
                )
            )
            assert page.evaluate("last.data") == cli
            assert cli["bytes"] == result["bytes"] == 867645
            assert cli["lines"] == result["lines"] == 41
            assert cli["groups"]["checkpoint"]["count"] == result["checkpoints"] == 8
            assert cli["media"]["count"] == result["fields"] == 52
            assert cli["media"]["unique"] == result["distinct"]
            assert cli["images"]["count"] == result["image_fields"]
            assert cli["audio"]["count"] == result["audio_fields"]
            assert cli["images"]["repeats"] == result["extra_images"]
            assert cli["audio"]["repeats"] == result["extra_audio"]
            assert cli["media"]["repeatBytes"] == result["repeated_characters"]
            assert (
                cli["media"]["everyHistory"] == result["present_in_all_eight_histories"]
            )
            feed(page, raw, ".jsonl")
            assert page.evaluate("last.data") == cli


def verify(page, z):
    page.wait_for_selector("#output:visible")
    assert page.get_by_role("heading", level=1).is_visible()
    assert page.evaluate("last.data.images.repeats") == 43
    total = page.evaluate("last.data.bytes")
    for width in [320, 360, 375, 390, 430, 568, 706, 768, 822, 1000, 1440]:
        page.set_viewport_size({"width": width, "height": 820})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), width
        assert page.evaluate(
            "by('ratio').getBoundingClientRect().right <= by('graph').getBoundingClientRect().left+1 || by('ratio').getBoundingClientRect().bottom < by('graph').getBoundingClientRect().top"
        )
    page.locator(".column.on").press("Home")
    assert page.locator(".column").first.get_attribute("tabindex") == "0"
    page.locator(".column.on").press("ArrowRight")
    assert page.locator(".column").nth(1).get_attribute("tabindex") == "0"
    page.locator(".column.on").press("End")
    assert page.locator(".column").last.get_attribute("tabindex") == "0"
    page.click('[data-case="fresh"]')
    page.wait_for_selector('[data-case="fresh"][aria-pressed=true]')
    assert page.evaluate("last.data.bytes") == total
    assert page.evaluate("last.data.images.repeats") == 0
    page.click('[data-case="audio"]')
    page.wait_for_selector('[data-case="audio"][aria-pressed=true]')
    assert page.evaluate("last.data.bytes") == total
    assert page.evaluate(
        "last.data.media.repeats===43 && last.data.audio.repeats===43 && last.data.images.repeats===0"
    )
    assert page.locator("#layers").is_visible()
    for width in [320, 375, 390, 706, 1024, 1280]:
        page.set_viewport_size({"width": width, "height": 920})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), width
    page.click("#export")
    assert ("音频 44" if z else "audio 44") in page.locator("#report").text_content()
    page.keyboard.press("Escape")
    page.click('[data-case="tools"]')
    page.wait_for_selector('[data-case="tools"][aria-pressed=true]')
    assert page.evaluate("last.data.groups.tools.bytes/last.data.bytes") > 0.95
    assert not page.locator("#examplesZip").is_visible()
    page.click("#export")
    assert ("合成示例" if z else "SYNTHETIC") in page.locator("#report").text_content()
    page.keyboard.press("Escape")
    references = json.dumps(
        dict(
            type="response_item",
            payload=dict(
                type="message",
                content=[
                    dict(type="input_image", file_id=TOKEN),
                    dict(file_id=TOKEN, type="input_image"),
                    dict(type="input_image", image_url="data:image/png;base64,QUJD"),
                ],
            ),
        )
    ).encode()
    feed(page, references, ".jsonl")
    assert page.evaluate("last.data.imageReferences===2 && last.data.images.count===1")
    assert page.locator("#caution").is_visible()
    assert "2" in page.locator("#caution").inner_text()
    page.click("#export")
    assert TOKEN not in page.locator("#report").text_content()
    assert ("2 处图片文件引用" if z else "Image file references: 2") in page.locator(
        "#report"
    ).text_content()
    page.keyboard.press("Escape")
    # No clipboard action until the person selects Copy. Replace the system
    # clipboard with a counter, without reading or writing the real one.
    page.evaluate(
        "Object.defineProperty(navigator,'clipboard',{value:{writeText:s=>{window.mockCopy=s}},configurable:true})"
    )
    for raw, suffix in [
        (data, ".jsonl"),
        (gzip.compress(data), ".gz"),
        (compressed, ".zst"),
    ]:
        feed(page, raw, suffix)
        assert page.evaluate("last.data") == expect
        assert page.evaluate("last.size") == len(raw)
        assert not page.evaluate("!!window.mockCopy")
        page.click("#export")
        assert TOKEN not in page.locator("#report").text_content()
        assert "SYNTHETIC" not in page.locator("#report").text_content()
        page.click("#copy")
        assert page.evaluate("window.mockCopy===by('report').textContent")
        page.evaluate("window.mockCopy=null")
        with page.expect_download() as info:
            page.click("#png")
        f = info.value
        assert f.suggested_filename == "rollout-weight.png"
        assert f.path().read_bytes().startswith(b"\x89PNG")
        assert TOKEN.encode() not in f.path().read_bytes()
        page.click("#close")
        page.click("#clear")
        assert page.evaluate(
            "last===null && !by('report').textContent && !by('groups').childElementCount"
        )
    feed(page, data + b"{", ".jsonl")
    assert page.locator("#caution").is_visible()
    for raw, suffix in [
        (compressed[:-1], ".zst"),
        (gzip.compress(data)[:-6], ".gz"),
        (data, ".gz"),
        (b"", ""),
        (b"{}", ""),
        (b"hello", ""),
    ]:
        feed(page, raw, suffix, False)
    page.evaluate(
        """()=>{begin('file',new Blob(['x'.repeat(256*1024)]));by('cancel').click()}"""
    )
    page.evaluate(
        """()=>{const t=new DataTransfer();t.items.add(new File(['{"type":"session_meta","payload":{}}'], 'fixture.jsonl'));by('drop').dispatchEvent(new DragEvent('drop',{dataTransfer:t,cancelable:true}))}"""
    )
    page.wait_for_selector("#output:visible")
    assert page.evaluate("last.data.lines===1 && last.data.known===1")
    page.click('[data-case="echo"]')
    page.wait_for_selector("#examplesZip:visible")
    samples(page)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "--engine", choices=("chromium", "firefox", "webkit"), default="chromium"
    )
    engine = cli.parse_args().engine
    with sync_playwright() as pw, TemporaryDirectory() as tmp:
        b = launch(pw) if engine == "chromium" else getattr(pw, engine).launch()
        try:
            for z in [False, True]:
                path = ROOT / ("zh/index.html" if z else "index.html")
                # Serve the one page from memory so the browser can exercise
                # the download link. All unrecognized requests abort.
                page = b.new_page(reduced_motion="reduce")
                page.set_default_timeout(6000)
                events = []
                page.on("pageerror", lambda e: events.append(str(e)))
                page.on(
                    "console",
                    lambda m: (
                        events.append(m.type)
                        if m.type == "error" or TOKEN in m.text
                        else None
                    ),
                )

                class PageOnly(BaseHTTPRequestHandler):
                    def do_GET(self):
                        if self.path != "/index.html":
                            events.append("Unexpected request")
                            self.send_error(404)
                            return
                        body = path.read_bytes()
                        self.send_response(200)
                        self.send_header("Content-Type", "text/html; charset=utf-8")
                        self.send_header("Content-Length", str(len(body)))
                        self.end_headers()
                        self.wfile.write(body)

                    def log_message(self, *args):
                        pass

                with ThreadingHTTPServer(("127.0.0.1", 0), PageOnly) as local:
                    thread = Thread(target=local.serve_forever, daemon=True)
                    thread.start()
                    try:
                        page.goto(f"http://127.0.0.1:{local.server_port}/index.html")
                        page.wait_for_selector("#output:visible")
                        feed(page, data, ".jsonl")
                        with page.expect_download() as dl:
                            page.click("#offline")
                        copy = Path(tmp) / ("offline-" + path.name)
                        dl.value.save_as(copy)
                    finally:
                        local.shutdown()
                        thread.join()
                assert copy.read_bytes() == path.read_bytes()
                assert not events, events
                page.close()
                off = b.new_page(reduced_motion="reduce")
                off.context.set_offline(True)
                off.set_default_timeout(9000)
                off.on("pageerror", lambda e: events.append(str(e)))
                off.on(
                    "request",
                    lambda r: (
                        events.append(r.url.split(":")[0])
                        if not r.url.startswith(("file:", "blob:", "data:"))
                        else None
                    ),
                )
                off.goto(copy.as_uri())
                verify(off, z)
                assert not events, events
                assert off.evaluate(
                    "localStorage.length===0 && sessionStorage.length===0"
                )
                # Restore connectivity before the next loopback navigation.
                off.context.set_offline(False)
                off.close()
                print(
                    "Passed",
                    engine,
                    path.parent.name,
                    "offline download, formats, errors, privacy, preview, keyboard and 11 widths",
                )
        finally:
            b.close()
