/* Apache-2.0. Runs without a server, keys, analytics or saved state. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const zh = document.documentElement.lang.startsWith("zh");
  const L = (cn, en) => (zh ? cn : en);
  const clean = "<!doctype html>\n" + document.documentElement.outerHTML;
  const say = (id, v) => {
    $(id).textContent = v;
  };
  const show = (id, on) => {
    $(id).hidden = !on;
  };
  const on = (id, fn, what = "click") => $(id).addEventListener(what, fn);
  const node = (tag, cl = "", text = "") => {
    const el = document.createElement(tag);
    if (cl) el.className = cl;
    if (text !== "") el.textContent = text;
    return el;
  };
  const go = (id) => {
    const x = $(id);
    x.scrollIntoView({ block: "start" });
    if (x.hasAttribute("tabindex")) x.focus({ preventScroll: true });
  };
  const download = (text, type, file) => {
    const link = node("a"),
      uri = URL.createObjectURL(new Blob([text], { type: type + ";charset=utf-8" }));
    link.href = uri;
    link.download = file;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(uri), 30000);
  };
  const { money, range, percent } = Share;
  const sign = (x) => (x > 0 ? "+" + x : String(x).replace("-", "−"));
  const signed = (a) => (a[0] === a[1] ? sign(a[0]) : a.map(sign).join(L(" 到 ", " to ")));
  const num = (n) => n.toLocaleString(zh ? "zh-CN" : "en-US");
  const priceUnit = (v, n) => {
    if (v === null || !n[1]) return "—";
    const fmt = (k) => {
      const den = BigInt(k);
      const s = Bill.scaledMoney(v, den, 4);
      if (s === "0" && v > 0n) return "<0.0001";
      const [whole, frac] = s.split(".");
      return numFor(whole) + (frac ? "." + frac : "");
    };
    if (n[0] === n[1]) return fmt(n[0]);
    if (!n[0]) return L("若答对 ≥ ", "If any, ≥ ") + fmt(n[1]);
    return fmt(n[1]) + "–" + fmt(n[0]);
  };
  const numFor = (v) => v.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const sampleRate = () => ({
    batch: "fresh",
    who: "a",
    gate: "usable",
    family: "all",
    weight: 4,
    rate: 25,
  });
  const marketDefaults = (batch = "market") => ({
    batch,
    who: "m",
    gate: "twice",
    family: "all",
    weight: 4,
    rate: 25,
  });
  let s = sampleRate();
  const shopping = () => mode === "demo" && ["market", "follow"].includes(s.batch);
  const reroll = () => shopping() && s.gate === "twice";
  const fixed = () => s.gate === "protect" || s.gate === "net";
  const strict = () => s.gate === "accept" || s.gate === "exact";
  const oracle = () => s.gate === "exact" || s.gate === "loose";
  const familyName = (k) =>
    ({
      us: "US",
      jp: "JP",
      es: "ES",
      all: L("全部", "All types"),
      receive: L("到货", "Receipts"),
      bid: L("报价", "Bids"),
      amend: L("改单", "Updates"),
    })[k];
  const batchName = (t) =>
    ["first", "market"].includes(t) ? L("首批", "First batch") : L("新一批", "Fresh batch");
  const policyName = (k) =>
    k === "protect" ? L("逐条保护", "Keep every hit") : L("保总数", "Keep total");
  const modelName = (t) => (t === "a" ? "0.6B" : t === "m" ? "1.7B" : "4B");
  const rowType = {
    same: L("都正确", "Both correct"),
    lost: L("失去正确", "Lost"),
    won: L("新增正确", "Gained"),
    miss: L("都错误", "Both wrong"),
    unknown: L("待复核", "Unknown"),
  };
  const hint = {
    amend: L(
      "依次更新每个订单的数量，求指定订单最后一次出现的数量。",
      "Read top to bottom. Return the last quantity for the requested order.",
    ),
    receive: L(
      "按原顺序列出每行的实收数量 arrived，忽略 requested。",
      "List the arrived quantities in order. Ignore requested amounts.",
    ),
    bid: L(
      "选运费最低的可行报价。天数不能超期，运力要够。答案为报价字母。",
      "Find the cheapest bid that meets both the deadline and weight requirement. Return its letter.",
    ),
  };
  let mode = "demo",
    rows = [],
    raw = null,
    buckets = [],
    total = null,
    basis = null;
  let preview = null,
    matches = [],
    caseIndex = 0,
    timer = null,
    active = null,
    sample = 0;
  const examples = () => mode === "demo";
  const taskRows = () => Trials.run(STUDY, s.batch, s.who, s.gate, s.family, s.weight);
  const tagged = () => (examples() ? [s.who, s.gate, s.batch, s.family, s.weight] : null);
  function headline(m) {
    const { q } = m;
    const a = m.billDelta,
      b = m.perDelta;
    const text1 = $("hTop"),
      text2 = $("hBottom");
    const nice = (x) => percent(x, Math.abs(x) < 10 ? 1 : 0).slice(1);
    const accent = (x) => node("em", x < 0 ? "green" : "bad", nice(x));
    text1.replaceChildren();
    text2.replaceChildren();
    if (!m.complete) {
      text1.append(
        L("还差 ", "Still missing "),
        node("em", "bad", num(m.t.missing)),
        L(" 笔", " costs"),
      );
      text2.append(
        m.delta < 0n
          ? L("已知部分就更贵", "B alone already costs more")
          : L("才能补齐基准", "for a full baseline"),
      );
    } else {
      if (a === null) text1.append(L("基准成本为零", "B alone costs zero"));
      else if (a === 0) text1.append(L("总费用相同", "Same total cost"));
      else if (zh) text1.append(a < 0 ? "少花 " : "多花 ", accent(a));
      else text1.append(accent(a), a < 0 ? " less spent" : " more spent");
      const opposite = a !== null && a * b < 0;
      if (b === null) {
        if (!q.actual[1]) text2.append(L("分流后答对 0 条", "No routed hits"));
        else if (!q.baseline[1]) text2.append(L("只用 B 答对 0 条", "No hits for B alone"));
        else if (m.q.unclear) text2.append(L("还需核对答案", "Grades still missing"));
        else text2.append(L("看每条的差额", "Compare unit costs"));
      } else if (!b) text2.append(L("答对一条同价", "Same cost per hit"));
      else if (zh)
        text2.append("答对一条" + (opposite ? "却" : "") + (b > 0 ? "贵 " : "省 "), accent(b));
      else text2.append(accent(b), b > 0 ? " more per hit" : " less per hit");
    }
    $("headline").classList.toggle(
      "long",
      Math.max(text1.textContent.length, text2.textContent.length) > (zh ? 14 : 19),
    );
    const name = examples()
      ? (shopping() ? L("ESCI 商品检索", "ESCI shopping") : L("合成表单", "Synthetic forms")) +
        "  /  Qwen3  /  " +
        batchName(s.batch) +
        (s.family === "all" ? "" : "  /  " + familyName(s.family))
      : mode === "read"
        ? L("结果卡 · 来自文件的汇总", "Result card · unverified totals")
        : sample
          ? L("教学样例 · 合成账单", "Example · synthetic log")
          : L("本机复算 · 当前选择", "Local report · current selection");
    say("tagline", name);
    const quantity = L(
      `${num(m.n)} 条任务，只用 ${examples() ? "4B" : "B"} 答对 ${range(q.baseline)} 条。${examples() && !fixed() ? "先问 " + modelName(s.who) + (reroll() ? " 两次" : "") + "，未通过检查再用 4B，" : "分流后"}答对 ${range(q.actual)} 条。`,
      `Same ${num(m.n)} tasks. ${examples() ? "4B" : "B"} alone got ${range(q.baseline)} right. ${examples() && !fixed() ? modelName(s.who) + (reroll() ? " twice" : " first") + ", with 4B on rejection," : "Routing"} got ${range(q.actual)} right. `,
    );
    const change = L(
      `新增 ${range(q.won)} 条正确答案，失去 ${range(q.lost)} 条原先答对的。`,
      `Gained ${range(q.won)} correct, lost ${range(q.lost)} that were right before.`,
    );
    const msg =
      m.delta < 0n
        ? L(
            `只看已知费用，分流已少花 ${money(-m.delta)}。缺少的费用会进一步拉大或保持差距。`,
            `Routing saves at least ${money(-m.delta)} on known costs alone. Missing costs cannot reduce that saving.`,
          )
        : L(
            `缺失的 B 费用合计超过 ${money(m.delta)}，分流才省钱。合计相等就打平。`,
            `Those missing B costs must add up to more than ${money(m.delta)} for routing to save money. At exactly that amount it ties.`,
          );
    say("lead", m.complete ? quantity + change : msg);
    const scope = shopping()
      ? reroll()
        ? L("两次都按实际 token 计费。", "Both attempts billed.")
        : L("格式正确就保留。", "Keep any valid label.")
      : fixed()
        ? L(
            `${m.direct} 条直接给 4B。选路依据锁定在首批，改价只重算费用。`,
            `${m.direct} go straight to 4B. The first batch fixed the rule. Repricing changes costs only.`,
          )
        : oracle()
          ? L("用标准答案决定是否重试。", "An answer key decides which cases to retry.")
          : L("仅检查格式和基本约束。", "Checks cover format and basic constraints.");
    say(
      "assumptions",
      examples()
        ? L(
            `假设 ${modelName(s.who)} 单价是 4B 的 ${s.rate}%，输出权重 ${s.weight}。${scope}`,
            `Assume ${modelName(s.who)} costs ${s.rate}% of 4B, output weighted ${s.weight}×. ${scope}`,
          )
        : L(
            `A 按输入成本的 ${s.rate}% 计算。检查费和 B 的费用保持不变。`,
            `A scaled to ${s.rate}% of input costs. Checks and B costs held fixed.`,
          ),
    );
    say("live", text1.textContent + " · " + text2.textContent + " · " + $("lead").textContent);
    say(
      "primary",
      examples()
        ? fixed()
          ? L("看两批复验", "Compare batches")
          : s.who === "a"
            ? L("换 1.7B 试试 →", "Try 1.7B first →")
            : L("换 0.6B 试试 →", "Try 0.6B first →")
        : sample === 1
          ? L("补上六笔再看 →", "Add six costs →")
          : L("看成本明细", "See cost details"),
    );
    say("jump", examples() ? L("算自己的账", "Try my CSV") : L("带走结果卡", "Save a card"));
  }
  function outcomeCounts(q) {
    return { same: q.both, lost: q.lost[0], won: q.won[0], miss: q.neither, unknown: q.unclear };
  }
  function draw(m) {
    const q = m.q,
      counts = outcomeCounts(q),
      mat = $("matrix"),
      legend = $("legend");
    const demo = examples();
    say("billhead", L("逐条对照", "What changed?"));
    say(
      "count",
      demo
        ? L("一格一条 · " + num(m.n), num(m.n) + " cases · one per tile")
        : L(num(m.n) + " 条", num(m.n) + " cases"),
    );
    const cells = document.createDocumentFragment(),
      key = document.createDocumentFragment(),
      alt = [];
    mat.className = demo ? (m.n <= 96 ? "mid" : "") : "stacked";
    if (demo) {
      for (const [j, r] of rows.entries()) {
        const cell = node("i", Trials.color(r));
        cell.style.setProperty("--wait", Math.floor((9 * j) / 12) + "ms");
        cells.append(cell);
      }
    }
    for (const [k, v] of Object.entries(counts)) {
      if (k === "unknown" && !v) continue;
      const link = demo && v > 0;
      const chip = node(link ? "button" : "div", "chip");
      const title = rowType[k];
      chip.append(node("i", "swatch " + k), title, node("b", "", num(v)));
      alt.push(title + " " + num(v));
      if (link) {
        chip.title = L("看一条任务", "Inspect one case");
        chip.addEventListener("click", () => chooseCase(k, true));
      }
      key.append(chip);
      if (!demo && v > 0) {
        const bar = node("div", k);
        bar.style.flex = String(v);
        cells.append(bar);
      }
    }
    mat.replaceChildren(cells);
    legend.replaceChildren(key);
    say("chartAlt", alt.join(" · "));
    say(
      "billfoot",
      shopping()
        ? L(
            "按站点和抽样顺序排列。点图例看模型标签和费用，网页不展示商品原文。",
            "Sorted by market and sample order. Choose a legend item to inspect labels and costs. Original shopping text is omitted.",
          )
        : demo
          ? L(
              "按任务类型和长度排列。点图例可看原题、标准答案和两次输出。",
              "Sorted by type and size. Choose a legend item to inspect the inputs and answers.",
            )
          : L(
              "只把两边结果都已知的记录归入得失。待复核记录单列。",
              "Gains and losses above include only known pairs. Uncertain outcomes are separate.",
            ),
    );
  }
  function trow(target, data) {
    const tr = node("tr");
    for (const [i, v] of data.entries()) {
      const a = node(i ? "td" : "th", "", v);
      if (!i) a.scope = "row";
      tr.append(a);
    }
    target.append(tr);
  }
  function numbers(m) {
    const { q } = m;
    const base = m.complete ? money(m.base) : "≥ " + money(m.known);
    const v = document.createDocumentFragment();
    trow(v, [L("总费用", "Total cost"), base, money(m.paid)]);
    trow(v, [L("正确数", "Correct"), range(q.baseline), range(q.actual)]);
    trow(v, [
      L("每条正确的成本", "Cost per correct"),
      priceUnit(m.base, q.baseline),
      priceUnit(m.paid, q.actual),
    ]);
    trow(v, [L("B 调用次数", "B calls"), num(m.n), num(m.actualCalls)]);
    trow(v, [
      examples() ? L("模型总调用", "All model calls") : L("调用阶段数¹", "Call stages¹"),
      num(m.n),
      num(m.n + m.retry + (reroll() ? m.n : 0)),
    ]);
    $("nums").replaceChildren(v);
    const change = L(
      "净增正确数 " + signed(q.delta) + "。",
      "Net correct change " + signed(q.delta) + ". ",
    );
    const note = m.complete ? "" : L("只用 B 的费用为已知下限。", "B-only cost is a lower bound. ");
    const detail = q.unclear
      ? L(
          "未知标注按所有可能结果列出范围。重试行两边共用 B 的答案。",
          "Ranges include all possible grades. Retried rows share the same B answer on both sides. ",
        )
      : "";
    say(
      "denom",
      note +
        change +
        detail +
        L(
          "每条正确的成本 = 总费用 ÷ 正确数。正确数为零时不计算。",
          "Cost per correct = total cost divided by correct answers. Undefined at zero hits.",
        ) +
        (examples()
          ? ""
          : L(
              " ¹ 每条记录按一次 A 阶段及可能的一次 B 计，同阶段可合并多次费用。",
              " ¹ One A stage and an optional B stage per row. A stage can include multiple calls.",
            )),
    );
    say("billTitle", L("每一笔花在哪里", "Where the money went"));
    const labels = [
      mode === "demo" ? L("先试 A", "Try A") : L("A 阶段", "A stage"),
      L("检查费", "Review"),
      L("重试 B", "Retry with B"),
      L("直接走 B", "Straight to B"),
    ];
    const amount = [m.first, m.check, m.rerun, m.t.base[2] * 100n];
    const counts = [m.n - m.direct + (reroll() ? m.n : 0), null, m.retry, m.direct];
    $("bar").replaceChildren();
    $("parts").replaceChildren();
    amount.forEach((v, i) => {
      if (i === 3 && m.direct === 0) return;
      const u = node("div");
      const times = counts[i] === null ? "" : " × " + num(counts[i]);
      u.append(node("i", "paid" + i), labels[i] + times, node("b", "", money(v)));
      $("parts").append(u);
      if (v) {
        const fill = node("b", "paid" + i);
        fill.style.flex = String(Number(v) / Number(m.paid));
        $("bar").append(fill);
      }
    });
    const estimate = m.complete ? priceUnit(m.avgEstimate, [m.n, m.n]) : null;
    let why;
    if (!m.complete) {
      why = L(
        `目前已知 B 的费用合计 ${money(m.known)}。还有 ${m.t.missing} 条未填。这里保留空值，避免按零元处理。`,
        `Known B costs total ${money(m.known)}. Another ${m.t.missing} are missing. Keeping them unknown preserves the distinction between unmeasured and free.`,
      );
    } else if (!m.actualCalls) {
      why = L(
        "本次没有调用 B。实际只支付了 A 和检查费。",
        "No B calls in this route. The bill consists of A and the review fee.",
      );
    } else if (m.actualCalls === m.n) {
      why = L(
        "所有任务都调用了 B。分流的额外支出等于 A 和检查费之和。",
        "B ran on every request. The extra charge is A plus review.",
      );
    } else {
      const ratio =
        m.relCost === null
          ? ""
          : L(
              `这 ${m.actualCalls} 条的 B 均价是全部 B 均价的 ${m.relCost.toFixed(2)} 倍。`,
              `The ${m.actualCalls} selected B calls cost ${m.relCost.toFixed(2)}× the overall mean for B. `,
            );
      const flip = m.meanFlip
        ? L("据此判断是否省钱，结论会变。", "That changes whether routing saves money.")
        : "";
      why =
        ratio +
        L(
          `若按全部 B 的平均费用估算分流，总计约 ${estimate}，逐条相加是 ${money(m.paid)}。`,
          `Using B’s overall mean gives a routed estimate of ${estimate}, versus ${money(m.paid)} from the selected calls. `,
        ) +
        flip;
    }
    say("why", why);
    $("why").classList.toggle("warn", m.meanFlip || !m.complete);
    decide(m);
    const needed = mode === "mine" && (m.t.missing > 0 || q.unclear > 0);
    show("checklist", needed);
    if (needed)
      say(
        "shortfall",
        L(
          `缺 ${num(m.t.missing)} 笔 B 费用，${num(q.unclear)} 条对错尚未核全。待补清单只列当前筛选范围，已替换的 A 无需补打分。`,
          `Missing ${num(m.t.missing)} B costs. ${num(q.unclear)} outcomes need review. The list uses the selected group and skips unused A grades on retries.`,
        ),
      );
  }
  function decide(m) {
    const missing = L("还缺基准费用", "Missing B costs");
    const tie = (id, r) => {
      let text;
      if (!m.complete) text = missing;
      else if (!m.t.first) text = L("A 原价为零", "A starts at zero");
      else if (r === null)
        text = m.q.unclear
          ? L("还需核对答案", "Missing grades")
          : L("正确数为零", "No hits on one side");
      else if (r < 0) text = L("免费也更贵", "Higher even with free A");
      else
        text = (r !== 0 && (r < 0.01 || r > 100000) ? r.toExponential(2) : Number(r.toFixed(2))) + "%";
      $(id).classList.toggle("text", !text.endsWith("%"));
      say(id, text);
    };
    tie("tieBill", m.breakEven);
    tie("tieHit", m.unitTie);
    const start = examples()
      ? L("比例以 B 单价为基数。", "Rates are relative to B’s unit price. ")
      : L("比例以输入的 A 费用为基数。", "Rates are relative to the A costs you entered. ");
    const note = !m.complete
      ? L(
          "补齐每次独立调用 B 的费用后才能求出打平点。",
          "Add missing independent B costs to get the thresholds.",
        )
      : !m.t.first
        ? L("改价对这组没有影响。", "Repricing leaves this group unchanged.")
        : L(
            "打平点为近似值。保持任务、检查和模型输出不变，费率低于对应打平点时分流更省。",
            "Thresholds are approximate. Below a given threshold, routing costs less on that measure with the same tasks, decisions and outputs.",
          );
    say("threshold", start + note);
    const [a, b] = m.q.delta;
    const fmt = (x) => {
      const v = Number(x);
      return v === 0
        ? "0"
        : v < 0.01 || v > 1e6
          ? v.toExponential(3)
          : v.toLocaleString("en-US", { maximumFractionDigits: 4 });
    };
    let reason;
    if (a !== b || !m.complete)
      reason = L(
        "输入错误的代价，可查看当前已知数据能确定的节省范围。",
        "Enter a penalty to see the savings range supported by the known costs and grades.",
      );
    else if (!a)
      reason =
        m.q.lost[0] || m.q.unclear
          ? L(
              "两边答对同样多。如果某种错误更严重，需分组复查。",
              "Net correct count is unchanged. Check groups separately if one kind of mistake matters more.",
            )
          : L(
              "两边的错误数相同。统一的错误损失不影响成本差。",
              "Both have the same error count. A uniform penalty leaves the difference unchanged.",
            );
    else if (m.errorTie !== null) {
      const amount = fmt(m.errorTie);
      reason =
        a < 0
          ? L(
              `本次分流多错 ${-a} 条。每错一条损失超过约 ${amount}，省下的费用就会被抵消。`,
              `Routing adds ${-a} errors. Above about ${amount} per error, the savings are gone.`,
            )
          : L(
              `本次分流少错 ${a} 条。每错一条损失超过约 ${amount}，分流就更划算。`,
              `Routing avoids ${a} errors. Above about ${amount} per error, routing costs less overall.`,
            );
    } else
      reason =
        a < 0
          ? L("分流费用更高，错误也更多。", "Routing costs more and makes more mistakes.")
          : L("分流费用更低，错误也更少。", "Routing costs less and makes fewer mistakes.");
    say("errorTie", reason);
    penalty();
  }
  function penalty() {
    const el = $("penalty"),
      out = $("margin");
    out.className = "";
    out.textContent = "";
    el.removeAttribute("aria-invalid");
    const text = el.value.trim();
    if (!active || !text) return;
    let value;
    try {
      value = Bill.cost(text);
    } catch {
      out.textContent = L(
        "填非负数，最多 12 位整数、9 位小数。",
        "Use a nonnegative cost, at most 12 integer and 9 fractional digits.",
      );
      el.setAttribute("aria-invalid", "true");
      out.className = "bad";
      return;
    }
    const { min, max } = Bill.impact(active, value);
    const saving = (v) =>
      v > 0n
        ? L("省 " + money(v), "save " + money(v))
        : v < 0n
          ? L("多花 " + money(-v), "pay " + money(-v) + " more")
          : L("打平", "break even");
    const summary =
      max === null
        ? L("节省下限 " + money(min), "lower bound on savings " + money(min))
        : max === min
          ? saving(min)
          : saving(min) + L(" 至 ", " to ") + saving(max);
    out.className = min > 0n ? "green" : max !== null && max < 0n ? "bad" : "";
    out.textContent = L("计入损失后，分流" + summary, "With penalties, " + summary);
  }
  const grade = (k) =>
    ({
      E: L("完全匹配", "Exact"),
      S: L("替代品", "Substitute"),
      C: L("互补品", "Complement"),
      I: L("不相关", "Irrelevant"),
      "?": L("格式无效", "Invalid format"),
    })[k];
  function shopTask(r, target, out) {
    const place = L("样本序号 ", "Sample ") + batchName(s.batch) + " / " + r.id;
    const fact = r.literal
      ? L("标题中含有完整搜索词。", "The normalized query occurs in the title.")
      : L("标题中没有完整的搜索词。", "The title lacks the full normalized query.");
    target.replaceChildren(
      node("h3", "", place),
      node(
        "p",
        "",
        L(
          "只看搜索词和商品标题，判断商品与搜索意图的关系。",
          "Judge product relevance from a search query and title alone.",
        ),
      ),
      node("p", "", fact),
      node(
        "p",
        "note",
        L(
          "此处只显示标签及计量。按公开脚本和数据版本，可在本机还原输入。",
          "Only labels and counts are included. Reproduce inputs locally with the pinned selection script and dataset.",
        ),
      ),
    );
    out.replaceChildren(
      node("h3", "", L("数据集标注 ", "Dataset label ") + r.truth + " · " + grade(r.truth)),
    );
    const renderLine = (tag, item, isB) => {
      if (!item) return;
      const line = node("div", "answerline"),
        [inside, outside, y] = item;
      const amt = BigInt(inside + outside * s.weight) * Bill.NANO * BigInt(isB ? 100 : s.rate);
      const status = isB && !r.mode ? L("仅供对照", "Comparison") : L("计费", "Billed");
      line.append(
        node("b", "", tag),
        node("strong", y === r.truth ? "green" : "bad", y + "  " + grade(y)),
        node(
          "small",
          "",
          L(
            `输入 ${inside} · 输出 ${outside} · 费用 ${money(amt)} · ${status}`,
            `${inside} in · ${outside} out · cost ${money(amt)} · ${status}`,
          ),
        ),
      );
      out.append(line);
    };
    renderLine(modelName(r.route) + L(" 搜索词在前", " · query first"), r.first, false);
    renderLine(modelName(r.route) + L(" 标题在前", " · title first"), r.second, false);
    renderLine("4B", r.b, true);
    const why = r.mode ? L("调用 4B", "Use 4B") : L("保留 A", "Keep A");
    out.append(
      node(
        "p",
        "result " + (r.guess === r.truth ? "green" : "bad"),
        why +
          " · " +
          rowType[Trials.color(r)] +
          " · " +
          money(r.aCost * BigInt(s.rate) + (r.mode ? r.bCost * 100n : 0n)),
      ),
    );
    say(
      "caseNote",
      L(
        "只记录有效的 E、S、C、I 标签。无法解析时标问号。B 始终使用搜索词在前的独立输入。",
        "Only E, S, C and I are valid. A question mark denotes invalid output. B always saw an independent query-first prompt.",
      ),
    );
  }
  function shops(m) {
    const methods = [
      [L("只用 4B", "4B only"), (x) => x.b[2], m.base],
      [L("当前分流", "This route"), (x) => x.guess, m.paid],
      [L("全选 E", "Always E"), () => "E", 0n],
      [
        L("字面匹配", "Literal"),
        (x) => (x.literal ? "E" : x.b[2]),
        rows.reduce((z, x) => z + (x.literal ? 0n : x.bCost * 100n), 0n),
      ],
    ];
    const table = document.createDocumentFragment();
    for (const [name, predict, cost] of methods) {
      const { total, scores, macro } = Trials.classes(rows, predict);
      trow(table, [
        name,
        total,
        ...scores.map((c) => c.right + " / " + c.truth),
        macro.toFixed(3),
        money(cost),
      ]);
    }
    $("byClass").replaceChildren(table);
    const b = Trials.classes(rows, methods[0][1]),
      y = Trials.classes(rows, methods[1][1]);
    show("skipVote", reroll());
    if (reroll()) {
      const votes = document.createDocumentFragment();
      trow(votes, [
        L("每条问两次", "Always ask twice"),
        0,
        money(m.paid),
        percent(m.billDelta, 2),
        percent(m.perDelta, 2),
      ]);
      for (const j of [0, 1]) {
        const v = Trials.shortcut(rows, j, s.weight, s.rate);
        const cost = m.paid - v.amount;
        const delta = (Number(cost - m.base) / Number(m.base)) * 100;
        const per =
          y.total && b.total
            ? (Number(cost * BigInt(b.total) - m.base * BigInt(y.total)) /
                Number(m.base * BigInt(y.total))) *
              100
            : null;
        trow(votes, [
          j ? L("先问标题在前版", "Title first") : L("先问搜索词在前版", "Query first"),
          v.skipped,
          money(cost),
          percent(delta, 2),
          percent(per, 2),
        ]);
      }
      $("voteTable").replaceChildren(votes);
    }
    const common = b.scores[0].truth;
    const count = rows.filter((x) => x.literal).length;
    const lost = rows.filter((x) => x.literal && x.bOK && x.truth !== "E").length;
    say(
      "sliceNote",
      L(
        `${m.n} 条中有 ${common} 条标为 E。全选 E 也能答对 ${common} 条，另外三类一条都抓不到。${modelName(s.who)} 分流后，替代品命中 ${y.scores[1].right} 条，4B 单独命中 ${b.scores[1].right} 条。`,
        `${common} of ${m.n} items are labeled E. Always answering E scores ${common} hits and misses every other class. The ${modelName(s.who)} route finds ${y.scores[1].right} substitutes. 4B alone finds ${b.scores[1].right}.`,
      ),
    );
    say(
      "literalDetails",
      L(
        `字面规则在规范化后的标题包含完整搜索词时选 E，其余交给 4B。本组触发 ${count} 次，丢掉 ${lost} 条原有正确答案。`,
        `The literal rule answers E if the normalized title contains the entire query. It uses 4B otherwise. It fired ${count} times here, losing ${lost} original hits.`,
      ),
    );
    say(
      "controlTitle",
      L(
        "全选 E 得 " + common + " 条，替代品命中 0 条",
        "Always E gets " + common + " hits and misses every substitute",
      ),
    );
    say(
      "controlText",
      L(
        "四类等权的 Macro F1，4B 为 " + b.macro.toFixed(3) + "，当前分流为 " + y.macro.toFixed(3) + "。",
        "Macro F1 weights four classes equally. 4B scored " +
          b.macro.toFixed(3) +
          ", this route " +
          y.macro.toFixed(3) +
          ".",
      ),
    );
    const other = s.batch === "market" ? "follow" : "market";
    const alt = Bill.price(
      Bill.sum(Trials.run(STUDY, other, s.who, s.gate, s.family, s.weight)),
      s.rate,
    );
    $("controlText").append(
      L(
        ` 同样设置在${batchName(other)}每条正确的成本变化为 ${percent(alt.perDelta)}。`,
        ` With the same settings in the ${batchName(other).toLowerCase()}, cost per hit changes by ${percent(alt.perDelta)}.`,
      ),
    );
    say("cross", L("分开看四类 ↓", "Compare classes ↓"));
  }
  function demoNote(m) {
    if (shopping()) {
      shops(m);
      return;
    }
    const main = Bill.price(
      Bill.sum(Trials.run(STUDY, s.batch, s.who, "exact", s.family, s.weight)),
      s.rate,
    );
    say("controlTitle", L("固定格式还有一个选择", "A simpler path for fixed forms"));
    say(
      "controlText",
      L(
        `看过格式后写的规则，零次模型调用答对 576/576。上方用于比较费用。按原设计只收纯 JSON 且用标准答案决定是否重试，当前模型组合的总账单变化 ${percent(main.billDelta)}，答对 ${main.q.actual[0]}/${main.n}。`,
        `A script written for these formats got 576/576 without model calls. The examples isolate costs. With these models and the original raw-JSON answer-key test, the bill changes by ${percent(main.billDelta)} for ${main.q.actual[0]}/${main.n} hits.`,
      ),
    );
    say("cross", L("换商品检索试试 →", "Try shopping data →"));
  }
  function cases() {
    if (!examples()) return;
    const counts = outcomeCounts(active.q);
    const keys = ["lost", "won", "miss", "same"].filter((x) => counts[x]);
    const past = $("type").value;
    $("type").replaceChildren(...keys.map((k) => new Option(rowType[k] + " (" + counts[k] + ")", k)));
    chooseCase(keys.includes(past) ? past : keys[0], false);
  }
  function chooseCase(k, move) {
    $("type").value = k;
    matches = rows.map((r, i) => (Trials.color(r) === k ? i : -1)).filter((i) => i >= 0);
    caseIndex = 0;
    inspect();
    if (move) {
      go("inspect");
      $("type").focus({ preventScroll: true });
    }
  }
  function inspect() {
    if (!examples() || !matches.length) return;
    const place = matches[caseIndex],
      r = rows[place];
    const target = $("question"),
      out = $("answer");
    if (shopping()) {
      shopTask(r, target, out);
      caseFoot(place);
      return;
    }
    const [text, gold] = TASKS[r.id];
    const kind = familyName(r.group);
    const el = node("h3", "", kind + "  /  " + r.id);
    target.replaceChildren(el, node("p", "", hint[r.group]), node("pre", "", text));
    const json = (x) => JSON.stringify(x);
    out.replaceChildren(node("h3", "", L("标准答案  ", "Expected  ") + json(gold)));
    const answer = (record, letter, ok, fee, used) => {
      const line = node("div", "answerline");
      const title = letter + " " + modelName(letter === "B" ? "b" : r.route);
      if (!record) {
        line.append(
          node("b", "", L("跳过 A", "Skipped A")),
          node("span", "", L("走固定规则", "Fixed rule")),
        );
      } else {
        const status = ok ? L("正确", "Right") : L("错误", "Wrong");
        const framed = record[2] ? L(" · 代码框", " · fenced") : "";
        const view = record[3] ? json(record[5]) : L("未通过基础检查", "Failed basic checks");
        const tokens = L(
          `输入 ${record[0]} · 输出 ${record[1]} · `,
          `${record[0]} in · ${record[1]} out · `,
        );
        const cost = L("费用 ", "cost ") + money(fee);
        line.append(
          node("b", "", title),
          node("strong", ok ? "green" : "bad", status),
          node("code", "", view + framed),
          node("span", "", used ? L("计费", "Billed") : L("仅供对照", "Comparison")),
          node("small", "", tokens + cost),
        );
      }
      out.append(line);
    };
    answer(r.aRecord, "A", r.aOK, r.aCost * BigInt(s.rate), true);
    answer(r.bRecord, "B", r.bOK, r.bCost * 100n, r.mode !== 0);
    const route = [
      L("保留 A", "Keep A"),
      L("调用 B 替换", "Retry with B"),
      L("直接用 B", "Use B directly"),
    ][r.mode];
    const tone = r.mode ? r.bOK : r.aOK;
    const cost = r.aCost * BigInt(s.rate) + (r.mode ? r.bCost * 100n : 0n);
    out.append(
      node(
        "p",
        "result " + (tone ? "green" : "bad"),
        route + "   ·   " + rowType[Trials.color(r)] + "   ·   " + money(cost),
      ),
    );
    say(
      "caseNote",
      L(
        "题面保留英文输入。基础检查通过的输出显示解析后的数组。只收 JSON 时，带代码框的答案计错。白色外框对应上方的格子。",
        "The input stays in English. Parsed arrays appear for responses that passed light checks. A fence fails strict parsing. Look for the outlined tile above.",
      ),
    );
    caseFoot(place);
  }
  function caseFoot(place) {
    say("position", caseIndex + 1 + " / " + matches.length);
    $("prev").disabled = $("next").disabled = matches.length === 1;
    $("matrix").querySelector(".focused")?.classList.remove("focused");
    $("matrix").children[place]?.classList.add("focused");
  }
  function policies() {
    const v = document.createDocumentFragment();
    for (const gate of ["protect", "net"])
      for (const batch of ["first", "fresh"]) {
        const m = Bill.price(Bill.sum(Trials.run(STUDY, batch, "m", gate)), 25),
          q = m.q;
        trow(v, [
          policyName(gate),
          batchName(batch),
          percent(m.billDelta, 2),
          q.actual[0] + " / " + q.baseline[0],
          q.won[0],
          q.lost[0],
        ]);
      }
    $("policies").replaceChildren(v);
  }
  function clearPreview() {
    clearTimeout(timer);
    $("cardPreview").removeAttribute("src");
    if (preview) URL.revokeObjectURL(preview);
    preview = null;
  }
  function saveCard(animated = true) {
    return Share.card(total, s.rate, zh, tagged(), animated);
  }
  function updatePreview() {
    clearPreview();
    if (!total) return;
    preview = URL.createObjectURL(new Blob([saveCard(false)], { type: "image/svg+xml" }));
    $("cardPreview").src = preview;
  }
  function embedded(sliding) {
    const info = L(
      "顺序为 [汇总，A 费率百分数，实测设置或 null]。汇总从左到右为 27 种计数，原始 A 与检查总费，保留、重试、直用三种情形的 B 已知总费，缺失的 B 费用笔数。费用以十亿分之一单位储存。计数依次按路由（保留、重试、直用）、A 和 B 的标注（错、对、未知）排列，每三个数字一轮 B。实测设置为模型、检查、批次、类型、输出权重。",
      "Order is [totals, A rate in percent, study settings or null]. Totals holds 27 counts, original A cost, review cost, known B amounts on kept, retried and direct cases, then the number of missing B costs. Amounts are in billionths of a unit. Counts run over route (keep, retry, direct), A grade and B grade (wrong, right, unknown), B fastest. Study settings are model, check, batch, family and output weight.",
    );
    const payload = JSON.stringify([Bill.pack(total), s.rate, tagged()]);
    $("embedded").replaceChildren(node("p", "", info), node("p", "mono", payload));
    clearTimeout(timer);
    if (sliding) timer = setTimeout(updatePreview, 120);
    else updatePreview();
  }
  function controls() {
    const demo = examples();
    for (const id of ["both", "extra", "inspect", "control"]) show(id, demo);
    for (const id of ["rules", "familyLabel", "replay"]) show(id, demo && !shopping());
    for (const id of ["storeMode", "localeLabel", "classes"]) show(id, shopping());
    show("groups", mode === "mine" && buckets.length > 1);
    show("pairCsv", demo && !fixed());
    show("shopBatch", shopping());
    say(
      "shopBatch",
      s.batch === "market" ? L("看新一批 →", "See fresh cases →") : L("回到首批 →", "See first batch →"),
    );
    $("adjust").classList.toggle("compact", !demo);
    if (demo) {
      $(shopping() ? "attempt" : "gate").value = s.gate;
      $(shopping() ? "locale" : "family").value = s.family;
      $("weight").value = String(s.weight);
      document
        .querySelectorAll("[data-batch]")
        .forEach((b) =>
          b.setAttribute(
            "aria-pressed",
            String(b.dataset.batch === (["first", "market"].includes(s.batch) ? "first" : "fresh")),
          ),
        );
      document.querySelectorAll("[data-model]").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.model === s.who));
        b.disabled = fixed();
      });
    }
    say(
      "rateLabel",
      demo ? L("A 单价相对 B", "A’s rate vs B") : L("A 费用相对原值", "A vs input costs"),
    );
    $("rate").value = String(s.rate);
    $("rateOut").value = s.rate + "%";
    if (!demo) {
      const custom = mode === "mine";
      say(
        "ruleExplain",
        custom
          ? L(
              "100% 对应实际填写的 A 费用。调价不改变重试记录。",
              "100% uses the A costs in your log. Repricing leaves routing unchanged.",
            )
          : L(
              "来自结果卡的汇总值。100% 对应制卡时输入的 A 原价。卡内没有逐条任务，无法重新分组。",
              "Aggregate data from a card. 100% uses A’s original input costs. Individual tasks and filtering are unavailable.",
            ),
      );
      return;
    }
    if (shopping()) {
      say(
        "ruleExplain",
        reroll()
          ? L(
              "交换搜索词和商品标题的顺序再问一次。两次答案相同且都是有效标签才保留，否则转给 4B。",
              "Ask again with the query and title in reverse order. Keep A only if the two labels agree and both are valid. Otherwise use 4B.",
            )
          : L(
              "提问时先给搜索词再给商品标题。只要 A 返回一个有效标签就保留，其他情况交给 4B。",
              "Query first, then title. Keep any single valid label and send all other cases to 4B.",
            ),
      );
      return;
    }
    const checks = oracle()
      ? L(
          "对答案模式提前知道正确结果，A 答错就调用 4B。仅供估算理想情况。",
          "Answer-key mode retries every incorrect A. It requires the truth at routing time.",
        )
      : fixed()
        ? s.gate === "protect"
          ? L(
              "首批逐条保护要求保住每一个 4B 原先答对的结果。新一批沿用同一规则。",
              "The first batch required every 4B hit to survive. Fresh cases reuse its frozen routing rule.",
            )
          : L(
              "首批保总数要求每组正确数不降，允许以新换旧。新一批沿用同一规则。",
              "Training allowed new hits to offset losses within each group. Fresh cases reuse those choices.",
            )
        : L(
            "数量、类型和基本约束通过就保留 A。比如报价符合期限、运力足够，仍可能选贵了。",
            "Keep A when shape, types and basic constraints pass. A feasible bid can still be overpriced.",
          );
    say(
      "ruleExplain",
      checks +
        " " +
        (strict()
          ? L("只收纯 JSON。", "Both models must return plain JSON.")
          : L("两边都允许一层代码框。", "Both models may wrap JSON in a single fence.")),
    );
  }
  function render(sliding = false) {
    if (!total) return;
    const m = Bill.price(total, s.rate);
    active = m;
    if (examples()) demoNote(m);
    show("report", true);
    controls();
    headline(m);
    numbers(m);
    if (!sliding) {
      draw(m);
      cases();
    } else if (examples()) inspect();
    embedded(sliding);
  }
  function demo() {
    if (fixed()) s.who = "m";
    rows = taskRows();
    total = Bill.sum(rows);
    render();
  }
  function hideReport() {
    $("penalty").value = "";
    $("penalty").removeAttribute("aria-invalid");
    active = total = null;
    rows = [];
    matches = [];
    caseIndex = 0;
    show("report", false);
    clearPreview();
    for (const id of [
      "hTop",
      "hBottom",
      "lead",
      "assumptions",
      "tagline",
      "live",
      "count",
      "matrix",
      "legend",
      "chartAlt",
      "nums",
      "parts",
      "bar",
      "why",
      "tieHit",
      "tieBill",
      "margin",
      "errorTie",
      "denom",
      "threshold",
      "shortfall",
      "embedded",
      "rateOut",
    ])
      $(id).replaceChildren();
  }
  const issues = {
    size: L("超过文件限制。", "File is too large."),
    encoding: L("请保存为 UTF-8 纯文本。", "Use UTF-8 text."),
    field: L("字段过长或列数过多。", "A field is too long or there are too many columns."),
    quote: L("引号未配对、位置有误或字段跨行。", "Check quoting. Multiline values are unsupported."),
    length: L("每份应有 1 到 100,000 行数据。", "Use between 1 and 100,000 data rows."),
    empty: L("需要列名和至少一行数据。", "Include column names and at least one row."),
    header: L("有未知列名或重复列名。请检查列名。", "Use only documented headers, without duplicates."),
    required: L("缺少必填列。", "Required column is missing."),
    width: L("实际列数与表头不符。", "Column count differs from the header."),
    id: L("编号不能为空，最长 160 个字符。", "ID required, up to 160 characters."),
    group: L("分组名最长 96 个字符。", "Group names may have at most 96 characters."),
    groups: L("最多 128 个分组。", "Use at most 128 groups."),
    duplicate: L("同一份文件中出现重复编号。", "Repeated ID in one file."),
    mark: L("标记填 1 或 0，未知对错留空。", "Use 1 or 0 for a flag. Leave unknown grades blank."),
    amount: L(
      "请填非负金额，最多 12 位整数、9 位小数。",
      "Use non-negative costs with up to 12 integer and 9 fractional digits.",
    ),
    gate: L("每一行都要标明是否重试。", "Set retry on every row."),
    extra: L("补充表中的编号没有对应的第一条记录。", "A baseline ID has no match in the first file."),
    conflict: L("同一编号在两份记录中的非空值不同。", "Two nonempty values for one ID disagree."),
    retry: L("重试行需要 B 的实际成本。", "A retry needs the actual B cost."),
    card: L(
      "无法读取卡片中的汇总数字。请选择这里保存的原始 SVG。",
      "Invalid totals. Choose an original SVG saved by this tool.",
    ),
    claimed: L(
      "这些数字与卡片标注的实测记录不符。请核查原文件。",
      "The totals do not match the study settings in this card.",
    ),
    many: L("请一次选择一个文件。", "Select one file at a time."),
    file: L("读取失败。请选择本机文件。", "Could not read the local file."),
  };
  function displayIssue(area, e) {
    const source = e.source === 2 ? L("补充表 · ", "Second file · ") : "";
    const line = e.line ? L(`第 ${e.line} 行 · `, `Line ${e.line} · `) : "";
    const key = e.key ? e.key + " · " : "";
    say(area, source + line + key + (issues[e.code] ?? issues[area === "cardError" ? "card" : "file"]));
    show(area, true);
  }
  function dirty(changed = true) {
    sample = 0;
    raw = null;
    buckets = [];
    hideReport();
    $("groupSelect").replaceChildren();
    show("csvError", false);
    say("csvError", "");
    say("dirty", changed ? L("内容已更改，请重新计算。", "Data changed. Recalculate to update.") : "");
  }
  function validateBytes(x) {
    if (x.length > Bill.LENGTH || new TextEncoder().encode(x).length > Bill.LENGTH)
      throw new Bill.Problem("size");
    return x;
  }
  function calculate(preview = 0) {
    dirty(false);
    try {
      const x = validateBytes($("inputOne").value),
        y = validateBytes($("inputTwo").value);
      const parsed = Bill.read(x, y.trim() ? y : null);
      raw = parsed;
      sample = preview;
      buckets = Array.from(new Set(raw.map((x) => x.group)));
      const opts = [new Option(L("全部分组", "All groups"), "-1")];
      buckets.forEach((name, i) =>
        opts.push(new Option(i + 1 + " · " + (name || L("未分组", "Ungrouped")), String(i))),
      );
      $("groupSelect").replaceChildren(...opts);
      $("groupSelect").value = "-1";
      s.rate = 100;
      filterGroup();
      say("dirty", L("已复算 " + num(raw.length) + " 条。", num(raw.length) + " records checked."));
      go("report");
    } catch (e) {
      displayIssue("csvError", e);
    }
  }
  function filterGroup() {
    if (!raw || mode !== "mine") return;
    const i = Number($("groupSelect").value);
    rows = i < 0 ? raw : raw.filter((r) => r.group === buckets[i]);
    total = Bill.sum(rows);
    render();
  }
  function example(n) {
    filesLoading = filesLoading.map((x) => x + 1);
    $("inputOne").value = EXAMPLES[0];
    $("inputTwo").value = n === 1 ? "" : EXAMPLES[1];
    calculate(n);
  }
  function erase() {
    filesLoading = filesLoading.map((x) => x + 1);
    dirty(false);
    for (const id of ["inputOne", "inputTwo", "fileOne", "fileTwo", "fileCard"]) $(id).value = "";
    say("dirty", L("输入和当前结果已清空。", "Inputs and report cleared."));
    $("inputOne").focus();
  }
  function todo() {
    if (mode !== "mine" || !total) return;
    const list = [];
    for (const r of rows) {
      const missing = [];
      if (r.bCost === null) missing.push("base_cost");
      if (r.bOK === 2) missing.push("base_ok");
      if (!r.mode && r.aOK === 2) missing.push("first_ok");
      if (missing.length) list.push({ id: r.id, missing });
    }
    download(JSON.stringify(list, null, 2) + "\n", "application/json", "needed-local-ids.json");
  }
  function dataCsv(cases, p) {
    // Only trusted synthetic rows ever reach this exporter.
    return (
      [
        "id,group,first_cost,first_ok,retry,base_cost,base_ok,check_cost",
        ...cases.map((r) =>
          [
            r.id,
            r.group,
            Bill.scaledMoney(r.aCost * BigInt(p)),
            r.aOK === 2 ? "" : r.aOK,
            r.mode,
            Bill.scaledMoney(r.bCost * 100n),
            r.bOK,
            Bill.scaledMoney(r.fee * 100n),
          ].join(","),
        ),
      ].join("\r\n") + "\r\n"
    );
  }
  function clearReader() {
    basis = null;
    hideReport();
    show("cardError", false);
    say("cardError", "");
  }
  function importCard(text) {
    clearReader();
    try {
      const result = Share.readCard(text);
      if (result.tags) {
        const [who, gate, batch, family, weight] = result.tags;
        const checked = Bill.sum(Trials.run(STUDY, batch, who, gate, family, weight));
        if (JSON.stringify(Bill.pack(checked)) !== JSON.stringify(Bill.pack(result.t)))
          throw new Bill.Problem("claimed");
        const options = { batch, who, gate, family, weight, rate: result.price };
        switchTab("demo", false, options);
        replaceHash(shopping() ? s.batch : "demo");
        go("report");
        return;
      }
      basis = result.price;
      total = result.t;
      s.rate = result.price;
      render();
      go("report");
    } catch (e) {
      displayIssue("cardError", e);
    }
  }
  let filesLoading = [0, 0, 0];
  function bindDrop(id, file, choose, field, i) {
    const area = $(id),
      input = $(file),
      card = field === null;
    const ingest = async (list) => {
      if (!list.length) return;
      const f = list[0],
        n = list.length;
      input.value = "";
      const ticket = ++filesLoading[i];
      if (card) clearReader();
      else {
        $(field).value = "";
        dirty();
      }
      const errorId = card ? "cardError" : "csvError";
      const valid = () => ticket === filesLoading[i] && mode === (card ? "read" : "mine");
      try {
        if (n !== 1) throw new Bill.Problem("many");
        if (f.size > (card ? 200000 : Bill.LENGTH)) throw new Bill.Problem("size");
        const contents = await f.arrayBuffer();
        if (!valid()) return;
        let text;
        try {
          text = new TextDecoder("utf-8", { fatal: true }).decode(contents);
        } catch {
          throw new Bill.Problem("encoding");
        }
        if (card) importCard(text);
        else {
          $(field).value = text;
          dirty();
        }
      } catch (e) {
        if (valid()) displayIssue(errorId, e);
      }
    };
    on(choose, () => input.click());
    input.addEventListener("change", () => ingest(input.files));
    area.addEventListener("dragover", (e) => {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      area.classList.add("over");
    });
    area.addEventListener("dragleave", () => area.classList.remove("over"));
    area.addEventListener("drop", (e) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      area.classList.remove("over");
      ingest(e.dataTransfer.files);
    });
    if (!card)
      on(
        field,
        () => {
          filesLoading[i]++;
          dirty();
        },
        "input",
      );
  }
  function replaceHash(x) {
    if (location.hash === "#" + x) return;
    try {
      history.replaceState(null, "", "#" + x);
    } catch {
      location.hash = x;
    }
  }
  function switchTab(tab, scroll = true, opt = null) {
    filesLoading = filesLoading.map((x) => x + 1);
    if (tab !== mode || opt) {
      dirty(false);
      clearReader();
      mode = tab;
      s = opt ?? sampleRate();
    }
    const k = shopping() ? "market" : mode;
    for (const name of ["demo", "mine", "read", "market"])
      $(name + "Tab").setAttribute("aria-pressed", String(name === k));
    show("entry", mode === "mine");
    show("import", mode === "read");
    if (examples()) demo();
    const jump = shopping() ? s.batch : tab;
    if (scroll) {
      replaceHash(jump);
      window.scrollTo(0, 0);
    }
    languageTarget();
  }
  function languageTarget() {
    $("language").hash = shopping() ? "#" + s.batch : mode === "demo" ? "" : "#" + mode;
  }
  function openPage(k, scroll = true) {
    if (["market", "follow"].includes(k)) switchTab("demo", scroll, marketDefaults(k));
    else switchTab(k, scroll, k === "demo" ? sampleRate() : null);
  }
  function startup() {
    for (const key of ["demo", "mine", "read", "market"]) on(key + "Tab", () => openPage(key));
    on("cross", () => (shopping() ? go("classes") : openPage("market")));
    on("shopBatch", () => {
      if (shopping()) {
        s.batch = s.batch === "market" ? "follow" : "market";
        replaceHash(s.batch);
        languageTarget();
        demo();
        go("report");
      }
    });
    on("logo", (e) => {
      e.preventDefault();
      switchTab("demo", true, sampleRate());
    });
    window.addEventListener("hashchange", () => {
      const requested = location.hash.slice(1);
      if (
        ["demo", "market", "follow", "mine", "read"].includes(requested) &&
        requested !== (shopping() ? s.batch : mode)
      )
        openPage(requested);
    });
    for (const what of ["drop", "dragover"])
      window.addEventListener(what, (e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      });
    bindDrop("dropFirst", "fileOne", "chooseFirst", "inputOne", 0);
    bindDrop("dropSecond", "fileTwo", "chooseSecond", "inputTwo", 1);
    bindDrop("dropCard", "fileCard", "chooseCard", null, 2);
    on("sampleCard", () => {
      filesLoading[2]++;
      importCard(Share.card(Bill.sum(Bill.read(...EXAMPLES)), 100, zh));
    });
    on("calculate", () => calculate());
    on("erase", erase);
    on("sampleOne", () => example(1));
    on("sampleBoth", () => example(2));
    on("sampleCsv", () => download(dataCsv(Bill.read(...EXAMPLES), 100), "text/csv", "sample-full.csv"));
    on("groupSelect", filterGroup, "change");
    on("penalty", penalty, "input");
    on("primary", () => {
      if (examples()) {
        if (fixed()) {
          go("replay");
          return;
        }
        s.who = s.who === "a" ? "m" : "a";
        demo();
      } else if (sample === 1) example(2);
      else go("numbers");
    });
    on("jump", () => (examples() ? switchTab("mine") : go("export")));
    on(
      "rate",
      () => {
        s.rate = Number($("rate").value);
        render(true);
      },
      "input",
    );
    for (const [attr, val] of [
      ["batch", "batch"],
      ["model", "who"],
    ]) {
      document.querySelectorAll("[data-" + attr + "]").forEach((b) =>
        b.addEventListener("click", () => {
          if (!examples()) return;
          if (shopping() && attr === "batch") {
            s.batch = b.dataset.batch === "first" ? "market" : "follow";
            replaceHash(s.batch);
            languageTarget();
          } else s[val] = b.dataset[attr];
          demo();
        }),
      );
    }
    on(
      "attempt",
      () => {
        if (shopping()) {
          s.gate = $("attempt").value;
          demo();
        }
      },
      "change",
    );
    on(
      "locale",
      () => {
        if (shopping()) {
          s.family = $("locale").value;
          demo();
        }
      },
      "change",
    );
    for (const k of ["gate", "family", "weight"])
      on(
        k,
        () => {
          if (!examples()) return;
          if (k === "weight") $("penalty").value = "";
          s[k] = k === "weight" ? Number($(k).value) : $(k).value;
          demo();
        },
        "change",
      );
    on("reset", () => {
      $("penalty").value = "";
      if (examples()) {
        s = shopping() ? marketDefaults(s.batch) : sampleRate();
        $("type").value = "lost";
        demo();
      } else if (mode === "mine") {
        s.rate = 100;
        $("groupSelect").value = "-1";
        filterGroup();
      } else {
        s.rate = basis;
        render();
      }
    });
    on("type", () => chooseCase($("type").value, false), "change");
    for (const [button, z] of [
      ["next", 1],
      ["prev", -1],
    ])
      on(button, () => {
        caseIndex = (caseIndex + matches.length + z) % matches.length;
        inspect();
      });
    on("todo", todo);
    on("pairCsv", () => {
      if (examples() && !fixed())
        download(
          dataCsv(rows, s.rate),
          "text/csv",
          "sample-" + s.batch + "-" + s.who + "-" + s.gate + "-" + s.rate + ".csv",
        );
    });
    on("cardSave", () => {
      if (total) download(saveCard(), "image/svg+xml", "fallback-" + (zh ? "zh" : "en") + ".svg");
    });
    on("saveOffline", () => download(clean, "text/html", "cheap-first-" + (zh ? "zh" : "en") + ".html"));
    policies();
    const start = location.hash.slice(1);
    openPage(["mine", "read", "market", "follow"].includes(start) ? start : "demo", false);
  }
  try {
    startup();
  } catch {
    say(
      "errline",
      L(
        "加载失败。请换用支持 BigInt 的现代浏览器，并允许本地脚本运行。",
        "Could not load. Use a current browser with BigInt and allow local scripts.",
      ),
    );
    show("errline", true);
  }
})();
