"""Optional. Paint the link-preview covers from the live examples in an offline browser."""

from base64 import b64decode
from pathlib import Path
from playwright.sync_api import sync_playwright

HOME = Path(__file__).resolve().parent
DRAW = r"""(zh)=>{
 const c=document.createElement("canvas"),u=c.getContext("2d");
 c.width=1200;c.height=630;
 const ink="#102e32",paper="#f7f6ef",white="#fffef8",mint="#a7efcd",green="#00654f",bad="#a63019",coral="#ffad90",gray="#486060";
 const L=(a,b)=>zh?a:b;
 const rect=(x,y,w,h,color,r=0)=>{u.fillStyle=color;u.beginPath();u.roundRect(x,y,w,h,r);u.fill()};
 const txt=(x,y,body,size,weight,color=ink,maxWidth=1100,align="left")=>{
   u.textAlign=align;u.fillStyle=color;
   const face='px Arial, "PingFang SC", "Microsoft YaHei", sans-serif';
   u.font=weight+" "+size+face;
   const width=u.measureText(body).width;
   if(width>maxWidth)u.font=weight+" "+size*maxWidth/width+face;
   u.fillText(body,x,y);
 };
 const rows=Trials.run(STUDY),m=Bill.price(Bill.sum(rows),25);
 if(m.n!==288||m.paid!==43765n*Bill.SCALE||m.q.lost[0]!==105)throw Error("Unexpected results");
 rect(0,0,1200,630,paper);
 rect(52,44,46,46,ink,11);
 u.strokeStyle=mint;u.lineWidth=4;u.lineJoin="round";u.lineCap="round";
 u.beginPath();u.moveTo(63,59);u.lineTo(87,59);u.moveTo(63,76);u.lineTo(73,76);u.quadraticCurveTo(80,76,80,69);u.lineTo(80,59);u.moveTo(82,54);u.lineTo(87,59);u.lineTo(82,64);u.stroke();
 txt(111,77,L("先试小模型，划算吗？","Cheap first?"),29,770);
 txt(1145,74,L("Qwen3   /   0.6B → 4B   /   288 条合成表单","Qwen3   /   0.6B → 4B   /   288 synthetic forms"),21,620,gray,625,"right");
 rect(52,117,1096,2,"#c1d0c7");
 const spend=Math.round(Math.abs(m.billDelta))+"%",unit=Math.round(m.perDelta)+"%";
 txt(52,215,L("账单少了 "+spend,spend+" less spent"),62,840,green,501);
 txt(52,309,L("答对一条贵 "+unit,unit+" more per hit"),63,840,bad,501);
 txt(52,387,L("只用 4B，答对 230 条。","4B alone got 230 right."),30,720,ink,485);
 txt(52,432,L("小模型先答，剩 129 条正确。","With a small model first, 129."),30,720,ink,490);
 txt(52,485,L("逐条看哪里变了，再换成自己的价格。","See each change. Try your own prices."),23,550,gray,505);
 rect(596,147,552,365,ink,19);
 const paint=(x,y,v,z)=>{
  let col={same:"#9ce1c0",lost:coral,won:"#f6cb52",miss:"#456669"}[v];
  rect(x,y,z,z,col,v==="won"?z/2:3);
  if(v==="lost"){
     u.lineWidth=2.4;u.strokeStyle="#c25536";u.beginPath();
     u.moveTo(x+3,y+z-3);u.lineTo(x+z-3,y+3);u.stroke();
  }
 };
 rows.forEach((r,i)=>paint(622+21*(i%24),174+21*Math.floor(i/24),Trials.color(r),16));
 rect(622,439,500,1,"#64827d");
 paint(623,465,"lost",19);paint(913,465,"won",19);
 txt(653,484,L("失去 105 条","105 lost"),24,720,white,234);
 txt(943,484,L("新增 4 条","4 gained"),24,720,white,181);
 rect(52,543,1096,2,"#c1d0c7");
 txt(52,593,L("假设小模型单价为 25%  ·  输出权重 4  ·  允许代码框","Assumed 25% rate   ·   Output 4×   ·   Light checks, fences allowed"),21,600,gray,775);
 txt(1147,593,"tryu-ai  /  Rollout Weight",22,720,ink,297,"right");
 return c.toDataURL("image/png").split(",")[1];
}"""

if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        for key in ("zh", "en"):
            page = browser.new_page(offline=True, reduced_motion="reduce")
            page.goto((HOME / ("zh" if key == "zh" else "") / "index.html").as_uri())
            (HOME / f"cover-{key}.png").write_bytes(
                b64decode(page.evaluate(DRAW, key == "zh"))
            )
            page.close()
        browser.close()
