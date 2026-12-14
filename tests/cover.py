"""Optional. Render both cards from the two bundled demo results in Chromium."""

from pathlib import Path
import base64
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PAINT = r"""([data,z])=>{
const c=document.createElement("canvas");c.width=1200;c.height=630;
const g=c.getContext("2d"),ink="#102328",white="#f5f4e9",orange="#ff8652",mint="#8de3c2",grey="#bfd3d0";
const txt=(v,x,y,s,w,col=white,max=1000,align="left")=>{
   g.fillStyle=col;g.textAlign=align;
   g.font=w+" "+s+"px Arial, 'PingFang SC', 'Microsoft YaHei', sans-serif";
   const measure=g.measureText(v).width;
   if(measure>max)g.font=w+" "+s*(max/measure)+"px Arial, 'PingFang SC', 'Microsoft YaHei', sans-serif";
   g.fillText(v,x,y,max);
};
const fill=(x,y,w,h,color)=>{g.fillStyle=color;g.fillRect(x,y,w,h)};
fill(0,0,1200,630,ink);
for(let i=2;i>=0;i--){
  g.beginPath();g.fillStyle=[orange,mint,white][i];
  for(const [x,y] of [[0,12],[24,0],[48,12],[24,24]])g.lineTo(x+54,y+40+i*11);
  g.fill();
}
txt("Rollout Weight",119,74,33,700);
txt(z?"CODEX  /  合成示例":"CODEX  /  SYNTHETIC EXAMPLE",1149,73,21,700,mint,480,"right");
fill(55,114,1090,2,"#385254");
txt(z?"两份日志一样大，图片重复了几次？":"Same file size. How many repeats?",52,201,z?62:67,700,white,1099);
for(let i=0;i<2;i++){
 const d=data[i], x=55+i*568, w=522,h=143,y=341;
 const m=d.images;
 const size=(d.bytes/1024).toFixed(2)+" KiB";
 txt(String(m.repeats),x,311,90,700,i?mint:orange,125);
 txt(z?"次重复":"repeats",x+(i?63:112),306,31,600,i?mint:orange,197);
 txt(size,x+w-2,305,26,600,grey,211,"right");
 for(let j=0;j<4;j++)fill(x,y+j*h/3,w,1,"#385254");
 const max=Math.max(...d.bins.map(b=>b.bytes)),step=w/d.bins.length;
 d.bins.forEach((b,k)=>{
    let cursor=y+h;
    [b.bytes-b.first-b.repeat,b.first,b.repeat].forEach((v,j)=>{
       const height=h*v/max;
       fill(x+k*step+1,cursor-height,step-2,height,["#68838a",mint,orange][j]);
       cursor-=height;
    })
 });
 txt(z?m.count+" 次图片写入  ·  "+m.unique+" 种编码":m.count+" payloads  /  "+m.unique+" distinct",x,531,27,600,white,512)
}
fill(0,567,1200,63,"#1e383b");
txt(z?"在浏览器里本地检查  ·  无需上传":"Read a log offline. No uploads.",55,609,24,600,mint);
txt("tryu-ai.github.io/rollout-weight",1145,609,24,600,white,495,"right");
return c.toDataURL("image/png").split(",")[1]
}"""


def launch(pw):
    try:
        return pw.chromium.launch()
    except Exception:
        return pw.chromium.launch(channel="chrome")


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = launch(pw)
        for zh in [False, True]:
            page = b.new_page(reduced_motion="reduce")
            page.goto((ROOT / ("zh/index.html" if zh else "index.html")).as_uri())
            page.wait_for_selector("#output:visible")
            a = page.evaluate("last.data")
            page.click('[data-case="fresh"]')
            page.wait_for_selector('[data-case="fresh"][aria-pressed=true]')
            d = page.evaluate("last.data")
            assert a["bytes"] == d["bytes"] and [
                v["images"]["repeats"] for v in [a, d]
            ] == [43, 0]
            raw = base64.b64decode(page.evaluate(PAINT, [[a, d], zh]))
            (ROOT / ("cover-zh.png" if zh else "cover.png")).write_bytes(raw)
            page.close()
        b.close()
