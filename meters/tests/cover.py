"""Optional static preview cards built from the actual page data with no external assets."""

# SPDX-License-Identifier: Apache-2.0
import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BUILD = r"""cn=>{
 const $=q=>document.querySelector(q)
 const t=(a,b)=>cn?a:b
 const node=(k,c,txt)=>{const e=document.createElement(k);e.className=c;e.textContent=txt;return e}
 const label=node("div","bar")
 label.append($(".brand"),node("span","type","CODEX  /  "+t("离线复核","OFFLINE CHECK")))
 const grid=node("div","spread")
 const left=node("div","left")
 left.append(node("h1","headline",t("两份日志，\n相同的读数。","Two logs.\nSame readings.")),
    node("p","legend",t("哪一组的主额度涨了 41 个点？","Which main meter rose by 41 points?")))
 grid.append(left,$(".experiment"))
 const foot=node("div","bar foot")
 foot.append(node("span","",t("两版客户端　·　108 次本机固定回复","Two CLI builds   /   108 fixed local replies")),
             node("span","","tryu-ai  /  "+t("两块表","Two Meters")))
 document.body.replaceChildren(label,grid,foot)
 const custom=node("style","",`
 body{display:grid;grid-template-rows:90px 1fr 76px;width:1200px;height:630px;padding:5px 62px 7px;overflow:hidden}
 .brand{font-size:24px;display:block;padding-left:18px;position:relative}
 .brand>svg{display:none}
 .brand::before{content:"";width:10px;height:23px;position:absolute;left:0;top:9px;background:#ef6d36;border-radius:3px}
 .type,.foot{font:600 18px/1.5 var(--mono);color:var(--green);letter-spacing:.05em}
 .bar:first-child{border-bottom:1px solid var(--rule)}
 .spread{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:26px}
 h1.headline,:lang(zh) h1.headline{font-size:`+(cn?76:65)+`px;line-height:1.18;letter-spacing:-.045em;text-wrap:unset;white-space:pre-line;margin:0 0 20px}
 p.legend{font-size:`+(cn?27:25)+`px;line-height:1.35;font-weight:650;color:var(--rust);letter-spacing:-.03em}
 #challenge,#covered,#lineNote{display:none}
 #charts{margin:0;gap:15px}
 .track{padding:16px 18px}
 .track .vals{font-size:21px}
 .track .small{font-size:14px}
 .flag,.experiment .mono{font-size:14px}
 .foot{border-top:1px solid var(--rule);font-size:17px}
 `)
 document.head.append(custom)
 return [document.body.scrollWidth,document.body.scrollHeight,$("h1").getBoundingClientRect().height]
}"""

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--channel", default="chrome")
    opts = p.parse_args()
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel=opts.channel)
        for cn in [True, False]:
            page = b.new_page(
                viewport={"width": 1200, "height": 630}, device_scale_factor=1
            )
            page.context.set_offline(True)
            page.goto((ROOT / ("zh" if cn else "") / "index.html").as_uri())
            w, h, head = page.evaluate(BUILD, cn)
            if w != 1200 or h != 630 or head > 210:
                raise ValueError("Unexpected layout")
            page.screenshot(path=ROOT / ("cover-zh.png" if cn else "cover.png"))
            page.close()
        b.close()
