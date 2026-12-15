/* Apache-2.0. The reader recovers numbers from one constrained line of text.
   It never displays supplied artwork or passes an SVG to a renderer. */
const Share = (() => {
  "use strict";
  const B = typeof module !== "undefined" && module.exports ? require("./core.js") : Bill;
  const HEAD = '<metadata id="fallback-bill-v1">',
    END = "</metadata>";
  const allowed = ["accept", "usable", "exact", "loose", "net", "protect"];
  const Z = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const invalid = () => {
    throw new B.Problem("card");
  };
  function validate(x) {
    if (!Array.isArray(x) || x.length !== 3 || !Number.isInteger(x[1]) || x[1] < 0 || x[1] > 200)
      invalid();
    const tags = x[2];
    if (tags !== null) {
      if (
        !Array.isArray(tags) ||
        tags.length !== 5 ||
        !["a", "m"].includes(tags[0]) ||
        ![1, 4, 8].includes(tags[4])
      )
        invalid();
      if (["market", "follow"].includes(tags[2])) {
        if (!["once", "twice"].includes(tags[1]) || !["all", "us", "es", "jp"].includes(tags[3]))
          invalid();
      } else if (
        !allowed.includes(tags[1]) ||
        !["first", "fresh"].includes(tags[2]) ||
        !["all", "receive", "bid", "amend"].includes(tags[3])
      )
        invalid();
      if ((tags[1] === "net" || tags[1] === "protect") && tags[0] !== "m") invalid();
    }
    return { t: B.unpack(x[0]), price: x[1], tags };
  }
  function readCard(text) {
    if (typeof text !== "string" || text.length > 200000) invalid();
    const begin = text.indexOf(HEAD);
    const finish = text.indexOf(END);
    if (begin === -1 || begin !== text.lastIndexOf(HEAD) || finish !== text.lastIndexOf(END)) invalid();
    const line = text.slice(begin + HEAD.length, finish);
    if (line.length > 1200 || !/^[a-z0-9,"\[\]]+$/.test(line)) invalid();
    let v;
    try {
      v = JSON.parse(line);
    } catch {
      invalid();
    }
    if (JSON.stringify(v) !== line) invalid();
    return validate(v);
  }
  const range = (arr) => (arr[0] === arr[1] ? String(arr[0]) : arr.join("–"));
  const money = (v, n = 1n) => {
    const text = B.scaledMoney(v, n, 11);
    if (text === "—") return text;
    const [whole, frac] = text.split(".");
    const pre = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return pre + (frac ? "." + frac : "");
  };
  const percent = (x, digits = 1) => {
    if (x === null || !Number.isFinite(x)) return "—";
    if (x === 0) return "0%";
    const a = Math.abs(x),
      s = x > 0 ? "+" : "−";
    if (a < 0.5 / 10 ** digits) return s + "<" + (1 / 10 ** digits).toFixed(digits) + "%";
    if (a >= 100000) return s + a.toExponential(1) + "%";
    return s + Number(a.toFixed(digits)) + "%";
  };
  const short = (v) => (v.length > 17 ? Number(v.replaceAll(",", "")).toPrecision(8) : v);
  const inks = {
    ink: "#142f33",
    muted: "#486060",
    dark: "#102e32",
    mint: "#a7efcd",
    rose: "#ffad90",
    green: "#006a58",
    bad: "#aa3216",
    line: "#c6d0c8",
    paper: "#fffef8",
  };
  function card(t, p, zh, tags = null, animated = true) {
    const z = [B.pack(t), p, tags];
    validate(z);
    const m = B.price(t, p),
      q = m.q;
    const L = (a, b) => (zh ? a : b);
    const X = inks;
    const words = (x, y, s, sz = 24, fill = X.ink, bold = 500, align = "start", extra = "") =>
      '<text x="' +
      x +
      '" y="' +
      y +
      '" text-anchor="' +
      align +
      '" font-size="' +
      sz +
      '" font-weight="' +
      bold +
      '" fill="' +
      fill +
      '" ' +
      extra +
      ">" +
      Z(s) +
      "</text>";
    const box = (x, y, w, h, c, r = 0, attr = "") =>
      '<rect x="' +
      x +
      '" y="' +
      y +
      '" width="' +
      w +
      '" height="' +
      h +
      '" rx="' +
      r +
      '" fill="' +
      c +
      '" ' +
      attr +
      "/>";
    const line = (y, c = X.line) => box(52, y, 856, 1.5, c);
    const title = L("先试小模型，划算吗？", "Is trying the smaller model cheaper?");
    const plus = L("先试 A，再按规则调用 B", "Try A first, then B when requested");
    const user = tags === null;
    const market = tags && ["market", "follow"].includes(tags[2]);
    const twice = market && tags[1] === "twice";
    const header = market
      ? L("ESCI 商品检索 · 假设费率", "ESCI search · Assumed rates")
      : user
        ? L("用户提供的汇总", "Reader-provided totals")
        : L("合成任务 · 单价假设", "Synthetic tasks · Assumed rates");
    const reason = t.missing ? L("缺少基准费用", "Incomplete baseline") : L("总成本变化", "Bill change");
    const base = m.complete
      ? short(money(m.base))
      : L("缺 " + t.missing + " 项", t.missing + " missing");
    const actual = short(money(m.paid));
    const direct = L("只用 B", "B only"),
      mixed = L("分流后", "Routed");
    const fixed = tags && (tags[1] === "net" || tags[1] === "protect");
    const bodyTitle = twice
      ? L("两次不一致或格式有误时用 B", "Try A twice. Disagreement or invalid → B")
      : fixed
        ? L("按首批规则分流", "Route by the first batch")
        : plus;
    const dim = L("每条正确结果的成本", "Cost per correct result");
    let details = user
      ? [
          L(
            "A 的费用按原值的 " + p + "% 计算。检查费用保持原值。",
            "A costs scaled to " + p + "% of input. Check fees unchanged.",
          ),
          L(
            "同一计价单位。只含汇总。请从原始记录核实输入。",
            "One cost unit. Aggregates only. Check inputs against source records.",
          ),
        ]
      : [
          (["first", "market"].includes(tags[2])
            ? L("首批", "First batch")
            : L("新一批", "Fresh batch")) +
            " / " +
            {
              all: L("全部任务", "All types"),
              us: "US",
              es: "ES",
              jp: "JP",
              receive: L("到货", "Receipts"),
              bid: L("报价", "Bids"),
              amend: L("改单", "Updates"),
            }[tags[3]] +
            " / " +
            {
              once: L("A 一次", "A once"),
              twice: L("A 两次", "A twice"),
              accept: L("严格格式", "Strict checks"),
              usable: L("容许代码围栏", "Allow fences"),
              loose: L("参考答案 · 允许围栏", "Answer key + fences"),
              exact: L("参考答案 · 严格", "Answer key + strict"),
              net: L("保总数", "Protect total"),
              protect: L("逐条保护", "Protect items"),
            }[tags[1]],
          "Qwen3 · " +
            (tags[0] === "a" ? "0.6B" : "1.7B") +
            " / 4B  ·  A = " +
            p +
            "% × B  ·  " +
            L("输入 + " + tags[4] + " × 输出", "In + " + tags[4] + " × out"),
        ];
    const desc = [
      header,
      bodyTitle,
      reason,
      percent(m.billDelta),
      dim,
      percent(m.perDelta),
      direct,
      base,
      range(q.baseline),
      mixed,
      actual,
      range(q.actual),
      ...details,
    ].join(" · ");
    const color = (d) => (d === null || !d ? X.paper : d > 0 ? X.rose : X.mint);
    let shape = box(0, 0, 960, 844, X.paper) + box(0, 0, 960, 92, X.dark);
    shape += words(52, 56, L("A / B    先试小模型", "A / B    CHEAP FIRST?"), 26, X.paper, 800);
    shape += words(908, 56, header, 22, X.mint, 600, "end");
    shape += words(52, 159, bodyTitle, twice ? 33 : 37, X.ink, 770);
    shape += words(
      52,
      202,
      twice
        ? L(
            m.n + " 条任务 · 先试 " + m.n * 2 + " 次 · " + m.retry + " 条再交给 B",
            m.n + " tasks · " + m.n * 2 + " small calls · " + m.retry + " retries with B",
          )
        : L(
            m.n + " 条任务 · 先试 " + (m.n - m.direct) + " 条 · " + m.retry + " 条再交给 B",
            m.n + " tasks · " + (m.n - m.direct) + " first attempts · " + m.retry + " retries with B",
          ),
      24,
      X.muted,
    );
    shape += box(52, 235, 856, 158, X.dark, 13);
    for (const [x, label, val] of [
      [83, reason, m.billDelta],
      [489, dim, m.perDelta],
    ]) {
      shape += words(x, 284, label, 22, X.paper, 500);
      const txt = percent(val);
      shape += words(x, 355, txt, txt.length > 8 ? 43 : 61, color(val), 800);
    }
    shape += words(52, 455, L("同一批记录", "Same cases"), 20, X.muted, 650);
    shape += words(655, 455, L("费用合计", "Total cost"), 20, X.muted, 650, "end");
    shape += words(908, 455, L("正确数", "Correct"), 20, X.muted, 650, "end");
    shape += line(476);
    let full = m.complete ? (m.paid > m.base ? m.paid : m.base) : 0n;
    for (const [i, key, bill, hits, num] of [
      [0, direct, base, q.baseline, m.base],
      [1, mixed, actual, q.actual, m.paid],
    ]) {
      const y = 523 + i * 69;
      shape += words(52, y, key, 27, X.ink, 720);
      if (full) {
        const width = Number((num * 1920n) / full) / 10;
        shape += box(200, y - 19, 192, 16, "#e3e9e3", 4);
        if (width > 0)
          shape += box(200, y - 19, width, 16, i ? X.green : X.ink, 4, 'class="draw' + i + '"');
      }
      shape += words(655, y, bill, bill.length > 13 ? 22 : 27, X.ink, 650, "end");
      shape += words(908, y, range(hits), 27, X.ink, 650, "end") + line(y + 22);
    }
    shape += words(
      52,
      662,
      L(
        "新增正确 " + range(q.won) + " 条     失去原有正确 " + range(q.lost) + " 条",
        "Newly correct " + range(q.won) + "    ·    Lost correct " + range(q.lost),
      ),
      25,
      X.ink,
      700,
    );
    shape += words(52, 711, details[0], 21, X.muted, 600);
    shape += words(52, 745, details[1], 21, X.muted);
    shape += line(770);
    shape += words(52, 814, L("拖回网页复算", "Drop SVG to replay"), 22, X.green, 750);
    shape += words(
      908,
      814,
      "tryu-ai.github.io/rollout-weight/fallback/" + (zh ? "zh/" : ""),
      21,
      X.muted,
      550,
      "end",
    );
    const css = animated
      ? "<style>@media(prefers-reduced-motion:no-preference){.draw0,.draw1{transform-box:fill-box;transform-origin:left;animation:reveal .85s ease-out both}.draw1{animation-delay:.25s}@keyframes reveal{from{transform:scaleX(0)}to{transform:scaleX(1)}}}</style>"
      : "";
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="844" viewBox="0 0 960 844" role="img" aria-labelledby="ttl info" xml:lang="' +
      (zh ? "zh" : "en") +
      '">\n<title id="ttl">' +
      Z(title) +
      '</title>\n<desc id="info">' +
      Z(desc) +
      "</desc>\n" +
      HEAD +
      JSON.stringify(z) +
      END +
      "\n" +
      css +
      '\n<g font-family="Arial, PingFang SC, Microsoft YaHei, sans-serif" style="font-variant-numeric:tabular-nums">' +
      shape +
      "</g>\n</svg>\n"
    );
  }
  return { range, percent, money, readCard, card };
})();
if (typeof module !== "undefined" && module.exports) module.exports = Share;
