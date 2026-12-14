"""Optional preview cards from three exact local CLI trials."""

# SPDX-License-Identifier: Apache-2.0
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
LAYOUT = r"""zh=>{
const $=s=>document.querySelector(s);
const data=JSON.parse($("#data").textContent).cases.slice(0,3);
const node=(tag,t,cls)=>{const e=document.createElement(tag);e.textContent=t||"";e.className=cls||"";return e};
const top=node("div",null,"strip");
top.append($(".brand"),$(".marker"));
const title=node("h1",zh?"日志里只记一次，几次请求带图？":"One stored image. How many requests?");
const table=node("section",null,"drawing");
for(const s of zh?["附图时机","日志写入","请求 1","请求 2","请求 3","含图请求"]:["Attach on","In log","Req 1","Req 2","Req 3","With image"])table.append(node("div",s,"sub"));
for(const [i,r] of data.entries()){
 table.append(node("div",zh?"第 "+(i+1)+" 轮":"Turn "+(i+1),"turn"));
 table.append(node("div",r.logs.join("").length,"num"));
 for(const s of r.requests){
   const c=node("div");c.append(node("span",s||"–",s?"yes":"no"));table.append(c);
 }
 const hits=r.requests.filter(Boolean).length;
 const n=node("div",null,"out");n.append(node("strong",hits),node("span","/ 3"));table.append(n);
}
const bottom=node("div",null,"strip bottom");
bottom.append(node("b",zh?"真实客户端  ·  本机模拟接收  ·  未调用线上模型":"Real CLI · Local HTTP fixture · No live model"),node("b","tryu-ai.github.io/rollout-weight/turns/"+(zh?"zh/":"")));
document.body.replaceChildren(top,title,table,bottom);
}"""
CSS = """
body{padding:30px 48px 12px}
.brand{font-size:33px}
.brand svg{width:42px;height:42px}
.marker{font-size:19px;font-weight:700}
body h1,html[lang=zh-Hans] body h1{font-size:56px;line-height:1.12;margin:19px 0 25px;max-width:none;white-space:nowrap}
.drawing{display:grid;grid-template-columns:1.2fr 1fr 1fr 1fr 1fr 1.3fr;align-content:center;padding:20px 43px 20px;background:#102a2d;color:#fffefa;border-radius:26px}
.drawing>div{height:91px;border-top:1px solid #45605e;display:flex;justify-content:center;align-items:center;line-height:1}
.drawing>div:nth-child(6n+1){justify-content:flex-start}
.drawing>.sub{height:52px;color:#c3d9d4;border:0;font-size:23px;font-weight:650}
.turn{font-size:32px;font-weight:650}.num{font-size:42px;font-weight:700}
.out{font-variant-numeric:tabular-nums;gap:14px;font-size:27px;font-weight:600;color:#c3d9d4}
.out strong{font-size:56px;color:#9ae3c4}
.no,.yes{font:700 32px Menlo,monospace;display:grid;place-items:center;width:67px;height:54px;border-radius:12px}
.yes{background:#9ae3c4;color:#153a36}.no{border:1px dashed #6d8982;color:#c3d9d4}
.bottom{margin-top:19px;font-size:22px;color:#05594c}
"""
if __name__ == "__main__":
    with sync_playwright() as pw:
        try:
            b = pw.chromium.launch()
        except Exception:
            b = pw.chromium.launch(channel="chrome")
        for zh in [True, False]:
            p = b.new_page(viewport={"width": 1200, "height": 630})
            p.context.set_offline(True)
            p.goto((ROOT / ("zh/index.html" if zh else "index.html")).as_uri())
            p.wait_for_selector("#row-first.current")
            p.evaluate(LAYOUT, zh)
            p.add_style_tag(content=CSS)
            assert p.locator(".out strong").all_text_contents() == ["3", "2", "1"]
            assert p.evaluate(
                "document.documentElement.scrollHeight<=630 && document.documentElement.scrollWidth<=1200"
            )
            p.screenshot(path=ROOT / ("cover-zh.png" if zh else "cover.png"))
            p.close()
        b.close()
