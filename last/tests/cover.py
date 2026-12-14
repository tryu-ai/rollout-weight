"""Capture the interrupted-log example with its two selected lines. No external data."""

# SPDX-License-Identifier: Apache-2.0
from pathlib import Path
from playwright.sync_api import sync_playwright

D = Path(__file__).resolve().parents[1]
JS = """z => {
  const find = s=>document.querySelector(s);
  const el=(tag,txt,cls)=>{const x=document.createElement(tag);x.className=cls||'';if(txt)x.textContent=txt;return x};
  const h=el('header');h.append(find('.brand'),el('span',z?'CODEX  /  本机读取':'CODEX  /  LOCAL READER','eyebrow'));
  const intro=el('div',null,'pitch');
  const title=el('h1',z?'会话卡住了？':'Thread won’t open?');
  const desc=el('p',z?'从日志读出最近的消息，挑出要保留的原话。':'Read the last messages and save the lines you need.');
  const formats=el('div','JSONL · Zstd · gzip','formats');
  const pane=el('section');pane.append(find('#heading'),find('#flags'));
  const list=el('ol');
  for(const li of [...document.querySelectorAll('li')].slice(0,2)) list.append(li);
  pane.append(list);
  const bar=el('footer');
  bar.append(el('b',z?'离线可用   /   不上传原日志':'Works offline   /   No log upload'),el('span','tryu-ai.github.io/rollout-weight/last/'+(z?'zh/':'')));
  intro.append(title,desc,formats);
  const grid=el('main');grid.append(intro,pane);document.body.replaceChildren(find(".icons"),h,grid,bar);
}"""
CSS = """
body{padding:40px 52px;height:630px;display:grid;grid-template-rows:56px auto 60px;background:#f8f7f1}
header,footer{display:flex;justify-content:space-between;align-items:center;border:0}.brand{font-size:29px}.brand svg{width:44px;height:44px}
.eyebrow,footer{font-size:20px}footer{border-top:1px solid #b6c7c2;padding-top:21px;color:#075a4c}
main{display:grid;grid-template-columns:38% 1fr;gap:37px;align-items:center}
.pitch{border-left:5px solid #f27745;padding-left:23px}
h1{font-size:62px;line-height:1.04;margin:0}
:lang(zh) h1{font-size:60px}
.pitch p{font-size:28px;margin:22px 0;color:#254c4f;max-width:24ch}
.formats{font-weight:600;font-size:23px;color:#075a4c;text-align:left;white-space:nowrap;margin:0;word-spacing:8px}
section{border-radius:16px;background:#102a2d;padding:19px 23px 21px}
h2{color:#f8f7f1;font-size:23px}
li{padding:9px 17px}ol{gap:9px}
#flags{font-size:17px;line-height:1.4;margin:13px 0 14px;background:#ffdfc4;border-color:#ff784c}
.label,li label{font-size:18px}.label em{font-size:16px}.copy{font-size:19px;line-height:1.34}
"""
if __name__ == "__main__":
    with sync_playwright() as pw:
        try:
            b = pw.chromium.launch()
        except Exception:
            b = pw.chromium.launch(channel="chrome")
        for zh in [True, False]:
            p = b.new_page(viewport={"width": 1200, "height": 630}, offline=True)
            p.goto((D / ("zh/index.html" if zh else "index.html")).as_uri())
            p.locator("li").last.wait_for()
            for i in (0, 1):
                p.locator("#rows input").nth(i).check()
            p.evaluate(JS, zh)
            p.add_style_tag(content=CSS)
            assert p.locator("li.chosen").count() == 2
            assert p.evaluate(
                "document.documentElement.scrollWidth<=1200 && document.documentElement.scrollHeight<=630"
            )
            assert p.locator("section").bounding_box()["height"] < 460
            p.screenshot(path=D / ("cover-zh.png" if zh else "cover.png"))
            p.close()
        b.close()
