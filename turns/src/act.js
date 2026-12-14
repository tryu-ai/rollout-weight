// SPDX-License-Identifier: Apache-2.0
"use strict";
const $ = (id) => document.getElementById(id),
  zh = document.documentElement.lang.startsWith("zh");
const t = (a, b) => (zh ? a : b),
  rows = JSON.parse($("data").textContent).cases,
  data = new Map(rows.map((r) => [r.name, r]));
const labels = {
  first: t("首轮附 A", "A on turn 1"),
  middle: t("次轮附 A", "A on turn 2"),
  last: t("末轮附 A", "A on turn 3"),
  repeat: t("同一会话 · 都发 A", "Resume · A every time"),
  distinct: t("同一会话 · 每轮换图", "Resume · change image"),
  fresh: t("分开 · 都发 A", "Fresh · A every time"),
  mix: t("分开 · A、B、AB", "Fresh · A, B, AB"),
  empty: t("同一会话 · 无图", "Resume · no images"),
};
const early = t("只附一次，后两轮也带上了它。", "Attach once. Both later requests also carried it.");
const notes = {
  first: [
    early,
    t(
      "末轮才附图，日志同样写一次，只有末轮请求带图。",
      "Attach on turn 3 instead. The log still has one image, but only the last request carries it.",
    ),
  ],
  middle: [
    t("第 2 轮附图，第 3 轮又带了一次。", "Attach on turn 2. The image appears again on turn 3."),
    t(
      "三种附图时机的日志都只写一次，请求里的次数是 3、2、1。",
      "All three timings have one stored image field. The requests contain 3, 2 or 1 appearances.",
    ),
  ],
  last: [
    t(
      "同样只写一次，只有最后一次请求带图。",
      "One image in the log. Only the final request carried it.",
    ),
    t(
      "把附图时机换回首轮，同一张图就会在三轮请求里各出现一次。",
      "Compare turn 1. In that trial the same image appeared in all three requests.",
    ),
  ],
  repeat: [
    t("请求里出现 6 次，都是同一张图。", "Six fields in the requests. One distinct image."),
    t(
      "对照每轮换图，字段数一样，图片种类完全不同。",
      "The changing-image trial has the same field count with three different images.",
    ),
  ],
  distinct: [
    t(
      "请求里同样出现 6 次，实际有 3 种图。",
      "Six fields again, this time with three distinct images.",
    ),
    t("第一张出现三次，第二张两次，最后一张一次。", "A appeared three times, B twice and C once."),
  ],
  fresh: [
    t("新开三次会话，每次请求都只带一张图。", "Three fresh sessions, one image per request."),
    t(
      "三份日志各存一次 A。换成在同一会话里发三轮，请求中的字段数从 3 变成 6。",
      "Each log contains A once. In one thread the same three attachments produced six request fields.",
    ),
  ],
  mix: [
    t("分开查三份日志，都没有重复。", "No repeats inside any of the three logs."),
    t(
      "把三份放在一起，4 次图片写入只对应 A、B 两种编码。",
      "Together, four image writes reduce to two distinct encodings, A and B.",
    ),
  ],
  empty: [
    t("三次请求都没有图片。", "All three requests had no images."),
    t(
      "空白对照保留相同的文字交互流程，核对接收端没有自行添图。",
      "This control used the same text interaction without attachments.",
    ),
  ],
};
const peer = {
  first: "last",
  last: "first",
  middle: "first",
  repeat: "distinct",
  distinct: "repeat",
  fresh: "repeat",
  mix: "first",
  empty: "first",
};
const sum = (arr) => arr.reduce((n, x) => n + x.length, 0);
function make(tag, txt, cls) {
  const e = document.createElement(tag);
  if (txt !== undefined) e.textContent = txt;
  if (cls) e.className = cls;
  return e;
}
function badges(seq) {
  const e = make("span", undefined, "badges");
  if (!seq) e.append(make("span", t("无", "–"), "absent"));
  else for (const key of seq) e.append(make("span", key, "badge b" + key));
  return e;
}
const buttons = [...document.querySelectorAll("[data-id]")];
const opts = [...$("extra").options].map((s) => s.value);
for (const row of rows) {
  const tr = make("tr"),
    h = make("th"),
    link = make("a", labels[row.name]);
  tr.id = "row-" + row.name;
  h.scope = "row";
  link.href = "#" + row.name;
  link.onclick = (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    select(row.name);
    $("title").focus({ preventScroll: true });
    $("lab").scrollIntoView();
  };
  h.append(link);
  tr.append(h);
  for (const n of [sum(row.logs), ...row.requests.map((x) => x.length), sum(row.requests)])
    tr.append(make("td", String(n)));
  $("rows").append(tr);
}
$("title").tabIndex = -1;
const mainTitle = $("title").textContent;
let active = "first";
function render(key) {
  const r = data.get(key) || data.get("first");
  key = r.name;
  active = key;
  $("title").textContent = opts.includes(key)
    ? t(
        "三轮对话，日志和请求各记了几次图？",
        "Three turns. How many image fields did each side record?",
      )
    : mainTitle;
  $("scenario").textContent = r.resumed
    ? t("同一会话，三轮", "One thread, three turns")
    : t("三次独立会话", "Three separate threads");
  for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.id === key));
  $("extra").value = opts.includes(key) ? key : "";
  const grid = $("grid");
  grid.replaceChildren();
  for (const title of [t("轮次", "Turn"), t("这轮新附", "Attached"), t("请求中出现", "In request")])
    grid.append(make("span", title, "col"));
  r.attached.forEach((s, i) => {
    grid.append(
      make("span", String(i + 1).padStart(2, "0"), "index"),
      badges(s),
      badges(r.requests[i]),
    );
  });
  $("logs").textContent = sum(r.logs);
  $("wire").textContent = sum(r.requests);
  $("hits").textContent = r.requests.filter((s) => s).length + " / 3";
  $("finding").replaceChildren(make("h3", notes[key][0]), make("p", notes[key][1]));
  $("swap").textContent = t("对照", "Try") + " · " + labels[peer[key]] + " →";
  for (const v of rows) {
    const tr = $("row-" + v.name);
    tr.classList.toggle("current", v.name === key);
    if (v.name === key) tr.querySelector("a").setAttribute("aria-current", "true");
    else tr.querySelector("a").removeAttribute("aria-current");
  }
}
function select(key) {
  if (!key) key = "first";
  render(key);
  try {
    history.replaceState(null, "", "#" + active);
  } catch {}
}
for (const b of buttons) b.onclick = () => select(b.dataset.id);
$("extra").onchange = () => select($("extra").value);
$("swap").onclick = () => select(peer[active]);
if (location.protocol === "file:") {
  $("offline").hidden = true;
  $("other").href = document.querySelector('link[hreflang="' + $("other").lang + '"]').href;
  $("other").append(" ↗");
}
$("other").addEventListener("click", () => {
  $("other").hash = active;
});
window.addEventListener("hashchange", () => render(location.hash.slice(1)));
render(location.hash.slice(1));
