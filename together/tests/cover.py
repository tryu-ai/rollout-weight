"""Optional. Capture the two public cards from the rebuilt synthetic demo."""

# SPDX-License-Identifier: Apache-2.0
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
LAYOUT = r"""zh=>{
const $=s=>document.querySelector(s);
const top=document.createElement("div");
top.className="line";
const label=document.createElement("b");
label.textContent=zh?"CODEX   /   合成示例":"CODEX   /   SYNTHETIC EXAMPLE";
top.append($(".name"),label);
const title=$("h1");
title.textContent=zh?"三份日志，单看都没重复。合起来呢？":"No repeats in any log. What about all three?";
const caption=document.createElement("div");
caption.className="line bottom";
const a=document.createElement("span"),b=document.createElement("span");
a.textContent=zh?"本机对比图片和音频编码，无需上传":"Compare image and audio data offline";
b.textContent="tryu-ai.github.io/rollout-weight/together/"+(zh?"zh/":"");
caption.append(a,b);
$(".badge").remove();
document.body.replaceChildren(top,title,$(".board"),caption);
}"""
CSS = """
body{margin:0;padding:30px 48px 16px;line-height:1.25}
.name{font-size:32px;font-weight:740}
.name svg{width:40px;height:40px}
.line b{color:var(--teal);font-size:20px;white-space:pre}
h1{font-size:52px;letter-spacing:-.046em;margin:26px 0 32px;line-height:1.15;white-space:nowrap;max-width:none}
html[lang=en] h1{font-size:53px}
html[lang=zh-Hans] h1{font-size:58px;line-height:1.1;letter-spacing:-.025em}
.board{padding:32px 40px;margin:0;grid-template-columns: 1fr 292px;height:350px}
.pictures h2{font-size:24px}
.tiles span{font-size:20px}
.compare span,.fileRow b{font-size:21px}
.compare strong{font-size:86px}
.key{font-size:16px}
.bottom{margin:27px 0 0;color:var(--teal);font-weight:650;font-size:22px;letter-spacing:-.01em}
"""
if __name__ == "__main__":
    with sync_playwright() as pw:
        try:
            b = pw.chromium.launch()
        except Exception:
            b = pw.chromium.launch(channel="chrome")
        for zh in (False, True):
            page = b.new_page(
                viewport={"width": 1200, "height": 630}, reduced_motion="reduce"
            )
            page.context.set_offline(True)
            page.goto((ROOT / ("zh/index.html" if zh else "index.html")).as_uri())
            page.wait_for_selector("#explain h3")
            assert (
                page.inner_text("#before") == "0" and page.inner_text("#after") == "24"
            )
            assert [
                page.locator("#matrix ." + k).count()
                for k in ("unique", "within", "across")
            ] == [12, 0, 24]
            page.evaluate(LAYOUT, zh)
            page.add_style_tag(content=CSS)
            page.evaluate("document.fonts.ready")
            assert page.evaluate(
                "document.documentElement.scrollWidth<=1200 && document.documentElement.scrollHeight<=630"
            )
            page.screenshot(path=ROOT / ("cover-zh.png" if zh else "cover.png"))
            page.close()
        b.close()
