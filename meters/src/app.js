// SPDX-License-Identifier: Apache-2.0
"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const zh = document.documentElement.lang.startsWith("zh");
  const t = (cn, en) => (zh ? cn : en);
  const s = (id, str) => ($(id).textContent = str);
  const show = (id, on) => ($(id).hidden = !on);
  const el = (tag, txt, cls) => {
    const n = document.createElement(tag);
    if (txt !== undefined) n.textContent = txt;
    if (cls) n.className = cls;
    return n;
  };
  const count = (n) => n.toLocaleString(zh ? "zh-CN" : "en-US");
  const F = (n) => (n === null ? "—" : String(n));
  const pct = (n) => (n == null ? "—" : F(n) + "%");
  const plus = (x) => (x > 0 ? "+" : "") + F(x);
  const pp = t(" 个百分点", " pp");
  const lab = JSON.parse($("fixture").textContent);
  const cleanPage = "<!doctype html>\n" + document.documentElement.outerHTML;
  const downloads = new Set();
  function save(name, content, type) {
    const link = el("a");
    const url = URL.createObjectURL(new Blob([content], { type }));
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    downloads.add(url);
    try {
      link.click();
    } finally {
      link.remove();
      setTimeout(() => {
        URL.revokeObjectURL(url);
        downloads.delete(url);
      }, 30000);
    }
  }
  $("offline").onclick = $("page").onclick = () =>
    save("two-meters-" + (zh ? "zh" : "en") + ".html", cleanPage, "text/html;charset=utf-8");
  $("other").href += ["#mine", "#pair", "#proof", "#start", "#lab"].includes(location.hash)
    ? location.hash
    : "";
  function series(nums, highlight) {
    const create = (name, attrs, root) => {
      const node = document.createElementNS("http://www.w3.org/2000/svg", name);
      for (const k in attrs) node.setAttribute(k, String(attrs[k]));
      if (root) root.appendChild(node);
      return node;
    };
    const chart = create("svg", {
      viewBox: "0 0 144 54",
      "aria-hidden": "true",
      class: "chart",
      preserveAspectRatio: "none",
    });
    for (let y of [4, 27, 50])
      create(
        "path",
        { d: "M5 " + y + " H139", stroke: "#527664", "stroke-dasharray": "2 5", "stroke-width": 1 },
        chart,
      );
    const color = highlight ? "#ff9d68" : "#c2ffb7";
    const points = nums.map((v, i) => [6 + i * 66, 50 - v * 0.46]);
    create(
      "path",
      { d: "M" + points.map((p) => p.join(",")).join(" L"), stroke: color, "stroke-width": 2.7 },
      chart,
    );
    for (let p of points)
      create(
        "circle",
        { cx: p[0], cy: p[1], r: 4, fill: color, stroke: color, "stroke-width": 0.6 },
        chart,
      );
    return chart;
  }
  let choice = "";
  function reveal(answer) {
    choice = answer;
    const solo = $("control").checked && !!answer;
    show("covered", !answer);
    show("reveal", !!answer);
    $("charts").replaceChildren();
    for (let run of ["a", "b"]) {
      const key = run + (solo ? "" : "+s");
      const values = answer ? lab.sent[key].map((seq) => seq[0][2]) : lab.saved[key].map((r) => r[2][0]);
      const hit = run === "b" && answer;
      const tr = el("div", undefined, "track" + (hit ? " highlight" : ""));
      const label = el("div", run === "a" ? t("甲", "A") : t("乙", "B"), "letter");
      const box = el("div"),
        vals = el("div", undefined, "vals");
      values.forEach((n, i) => {
        if (i) vals.append(el("span", "›"));
        vals.append(pct(n));
      });
      const desc = answer
        ? solo
          ? t("主额度入档", "Saved · main")
          : t("实际返回 · 主额度", "Sent · main")
        : t("日志 · 第二组", "Log · second meter");
      box.append(vals, el("span", desc, "small"));
      tr.append(label, series(values, hit), box);
      $("charts").append(tr);
    }
    s(
      "challenge",
      !answer
        ? t(
            "只看保存下来的三条记录，哪组的主额度涨了 41 个点？",
            "Which main meter rose by 41 points? You only have the three saved readings.",
          )
        : solo
          ? t(
              "去掉第二组额度，日志就能区分甲乙。",
              "Remove the second meter and the logs tell them apart.",
            )
          : t("乙的主额度从 46% 升到 87%。", "B’s main meter rose from 46% to 87%."),
    );
    s(
      "lineNote",
      !answer
        ? t(
            "三次回复的已用比例。两次实验的累计 token 计数也都为 13、26、39。",
            "Percent used across three replies. Both token counters also go from 13 to 26 to 39.",
          )
        : solo
          ? t(
              "甲的记录相差 0 个点，乙相差 41 个点。第二组额度已经移除。",
              "With only the main meter sent, the saved changes are 0 points in A and 41 in B.",
            )
          : t(
              "两组实验里，另一块表都是 12% → 14% → 18%。用量日志只留下了这一块。",
              "The other meter read 12% → 14% → 18% in both runs. Only that meter survived in these records.",
            ),
    );
    const msg =
      answer === "x"
        ? t("你判断对了。", "Exactly. ")
        : answer === "b"
          ? t("猜中了乙。", "B is a lucky guess. ")
          : t("实际是乙。", "It was B. ");
    s(
      "result",
      solo
        ? t(
            "两版客户端都得到一样的对照结果。百分比由本机实验指定，未发生线上扣费。",
            "Both versions match. These are invented percentages from a local fixture, with no live charge.",
          )
        : msg +
            t(
              "仅凭原来的三条用量记录无法判断。",
              "The original usage records alone cannot identify the answer.",
            ),
    );
  }
  for (const b of document.querySelectorAll("[data-pick]"))
    b.onclick = () => {
      reveal(b.dataset.pick);
      $("control").focus({ preventScroll: true });
    };
  $("again").onclick = () => {
    $("control").checked = false;
    reveal("");
    $("covered").querySelector("button").focus({ preventScroll: true });
  };
  $("control").onchange = () => reveal(choice);
  $("control").checked = false;
  reveal("");
  const dtext = {
    same: [
      t("同一组读数", "Comparable readings"),
      t(
        "两端可按显示值比较。变化可能包括延迟、取整或其他活动，无法分摊到这一次任务。",
        "Compare the displayed values. Delays, rounding and other activity can all contribute. This is not a per-task charge.",
      ),
    ],
    reversal: [
      t("读数曾回落", "Reading fell"),
      t(
        "中途或终点读数下降。这里仅列首尾显示值的差，不能据此主张额度返还。",
        "A reading decreased along the way. The endpoint difference does not establish a refund.",
      ),
    ],
    changed: [
      t("重置条件不同", "Reset changed"),
      t(
        "单独核对两段时间。不要把这两个读数当成同一周期内的变化。",
        "Check the periods separately. The readings do not establish movement within one window.",
      ),
    ],
    unknown: [
      t("先认准是哪块表", "Check the meter"),
      t(
        "无法确认是否同一额度。先对照账号、额度标识及周期长度。",
        "Confirm the account, meter identifier and duration first. A shared label like “weekly” is insufficient.",
      ),
    ],
    meter: [
      t("换了比较对象", "Different meters"),
      t(
        "两次读数来自不同的范围。请分开查看，保留切换前后的两条记录。",
        "These readings refer to different scopes. Keep the observations separate.",
      ),
    ],
    slot: [
      t("记录位置不同", "Different slots"),
      t(
        "一个在 primary，另一个在 secondary。请选相同位置和同一周期。",
        "Primary and secondary slots differ. Choose the same slot and window.",
      ),
    ],
    span: [
      t("周期无法匹配", "Check window length"),
      t(
        "周期长度缺失或不同。不要假设 primary 必定是五小时。",
        "Window length is missing or different. The primary slot is not necessarily five hours.",
      ),
    ],
    noReset: [
      t("没法确认重置时间", "Reset unverified"),
      t(
        "请找到两次读数各自对应的下一次重置时间。仅有百分比还不够。",
        "Find each reading’s next reset time before comparing. Two percentages alone are insufficient.",
      ),
    ],
    expired: [
      t("超过重置时间", "Reset already due"),
      t(
        "至少一条记录写入时已到或超过所列重置时间。查是否为旧读数。",
        "At least one reading was logged at or after its stated reset. Check for a stale observation.",
      ),
    ],
    time: [
      t("检查先后顺序", "Check time order"),
      t(
        "先选较早的记录，再选较晚的记录。缺少时间、同一毫秒或时间回退也会中断比较。",
        "Pick the earlier observation first. A missing, repeated or out-of-order timestamp also breaks the comparison.",
      ),
    ],
    gap: [
      t("中间有缺口", "Gap in the log"),
      t(
        "中间可能缺少读数、换过会话或跳过了行。请缩小范围。缺失不会按 0% 处理。",
        "An intervening reading is missing, the session changed or a line was skipped. Narrow the range. A gap is never counted as 0%.",
      ),
    ],
    plan: [
      t("套餐字段变化", "Plan field changed"),
      t(
        "记录的套餐信息有变化或缺失。分段核对。",
        "Plan metadata changed or disappeared. Inspect the segments separately.",
      ),
    ],
    label: [
      t("额度名称变化", "Meter label changed"),
      t(
        "即使额度标识相同，名称变化也要先确认。",
        "Check the label change, even if the meter identifier remains the same.",
      ),
    ],
    noReading: [
      t("等两个读数", "Two readings needed"),
      t(
        "请填入两个非负百分数。剩余比例最多 100%，小数点用英文句点。",
        "Enter two nonnegative percentages. A remaining percentage cannot exceed 100. Use a decimal point.",
      ),
    ],
  };
  function diagnose(id, answer, manual) {
    const frame = $(id);
    frame.replaceChildren();
    const mode = answer.code;
    frame.className = "diagnosis" + (mode === "same" ? "" : " caution");
    if (manual && answer.a !== null && answer.b !== null)
      frame.append(
        el("div", t("换成已用 ", "Used ") + pct(answer.a) + " → " + pct(answer.b), "readings"),
      );
    let title = el("div", undefined, "score");
    if (answer.change !== null) {
      if (!manual) frame.append(el("div", t("两端已用比例相差", "Change in percent used"), "small"));
      title.append(plus(answer.change), el("span", pp, "points"));
    } else title.textContent = dtext[mode][0];
    frame.append(title);
    frame.append(el("p", (mode === "reversal" ? dtext[mode][0] + t("。", ". ") : "") + dtext[mode][1]));
    if (answer.all?.length > 1)
      frame.append(
        el(
          "p",
          t("还需核对列表中的情况。", "Also check the following. ") +
            answer.all
              .slice(1)
              .map((m) => dtext[m][0])
              .join(t("、", ", ")),
        ),
      );
  }
  const presets = {
    same: [
      "46",
      "used",
      "87",
      "used",
      "yes",
      "yes",
      67921,
      t(
        "按报告者记录的同一周计，12 月 13 日 08:47 至 14 日 09:42，UTC−3。无法据此确定这些点数由哪次操作产生。",
        "The reporter identified one weekly window, Dec 13 at 08:47 to Dec 14 at 09:42 (UTC−3). Individual charges cannot be inferred.",
      ),
    ],
    reset: [
      "63",
      "used",
      "0",
      "used",
      "yes",
      "no",
      67082,
      t(
        "12 月 10 日，本机前一条写入时间比所列重置时刻还晚约 29 秒。随后一条显示的重置日期已变为 12 月 17 日。",
        "On Dec 10 the first record was written about 29 seconds after its stated reset. The next record listed a Dec 17 reset.",
      ),
    ],
    mix: [
      "35",
      "left",
      "65",
      "used",
      "yes",
      "yes",
      null,
      t(
        "虚构示例。同一组额度，剩余 35% 和已用 65% 表达的是同一件事。",
        "Synthetic example. On one meter, 35% left and 65% used describe the same reading.",
      ),
    ],
    own: [
      "",
      "used",
      "",
      "used",
      "?",
      "?",
      null,
      t(
        "只记录数字。没有确认同一账号、额度及重置条件时，保留两条读数。",
        "Enter numbers only. Keep the readings separate when their scope or reset is unknown.",
      ),
    ],
  };
  let chosen = "same";
  const fields = ["x", "xs", "y", "ys", "match", "epoch"];
  function choose(name, fill) {
    chosen = name;
    const pick = presets[name];
    if (fill) fields.forEach((v, i) => ($(v).value = pick[i]));
    for (const b of document.querySelectorAll("[data-case]"))
      b.setAttribute("aria-pressed", String(b.dataset.case === name));
    const note = $("caseNote");
    note.replaceChildren(pick[7]);
    if (pick[6]) {
      const a = el("a", t("公开报告 #", "Issue #") + pick[6] + " ↗");
      a.href = "https://github.com/openai/codex/issues/" + pick[6];
      note.append(" ", a);
    }
    const raw = (k) => ({ raw: $(k).value, left: $(k + "s").value === "left" });
    diagnose("manual", Meters.byHand(raw("x"), raw("y"), $("match").value, $("epoch").value), true);
  }
  for (const b of document.querySelectorAll("[data-case]"))
    b.onclick = () => {
      choose(b.dataset.case, true);
      if (b.dataset.case === "own") $("x").focus();
    };
  for (const k of fields)
    $(k).addEventListener($(k).tagName === "SELECT" ? "change" : "input", () => {
      if (chosen !== "own") {
        if (k !== "match") $("match").value = "?";
        if (k !== "epoch") $("epoch").value = "?";
      }
      choose("own", false);
    });
  choose("same", true);
  function matrix() {
    const first = el("div");
    first.append(
      el("b", t("实验", "Case")),
      el("b", t("保存的标识", "Saved ID")),
      el("b", t("已用 %", "Used %")),
    );
    $("matrix").append(first);
    for (const [k, rows] of Object.entries(lab.saved)) {
      const r = el("div"),
        names = rows.map((x) => x[1] || "—"),
        series = el("span"),
        idList = [...new Set(names)];
      for (const [slot, p] of [
        [2, "P"],
        [3, "S"],
      ]) {
        const values = rows.map((a) => a[slot]?.[0] ?? "—");
        series.append(el("div", p + "  " + values.join(" / ")));
      }
      r.append(el("b", k), el("span", idList.length > 1 ? names.join(" → ") : names[0]), series);
      $("matrix").append(r);
    }
  }
  matrix();
  $("csv").onclick = () => {
    const rows = [
      [
        "version",
        "case",
        "turn",
        "sent_families",
        "sent_windows",
        "kept_id",
        "primary_percent",
        "primary_minutes",
        "primary_reset_offset_s",
        "secondary_percent",
        "secondary_minutes",
        "secondary_reset_offset_s",
        "total_tokens",
      ],
    ];
    for (const v of ["0.159.2", "0.177.4"])
      for (const [name, series] of Object.entries(lab.saved)) {
        series.forEach(([n, id, a, b], i) => {
          const sent = lab.sent[name][i];
          rows.push([
            v,
            name,
            i + 1,
            new Set(sent.map((s) => s[0])).size,
            sent.length,
            id,
            ...(a || ["", "", ""]),
            ...(b || ["", "", ""]),
            n,
          ]);
        });
      }
    save(
      "two-meters-replay.csv",
      rows.map((r) => r.join(",")).join("\n") + "\n",
      "text/csv;charset=utf-8",
    );
  };

  // The page only receives numbers and flags from the worker. Never render raw records.
  const time = (v) =>
    v == null
      ? t("未记录", "Missing")
      : new Date(v).toISOString().replace("T", " ").replace(".000Z", "Z");
  const windowText = (m) =>
    m == null
      ? t("长度未知", "Unknown duration")
      : m === 300
        ? t("5 小时", "5 hr")
        : m === 10080
          ? t("7 天", "7 days")
          : m % 1440 === 0
            ? F(m / 1440) + t(" 天", " days")
            : m % 60 === 0
              ? F(m / 60) + t(" 小时", " hr")
              : F(m) + t(" 分钟", " min");
  const group = (id) =>
    id === 0 ? t("无标识", "No ID") : id === 1 ? "codex" : t("其他 ", "Other ") + (id - 1);
  const name = (p) => group(p.id) + " · " + (p.slot === 0 ? "P" : "S") + " · " + windowText(p.minutes);
  const line = (p) => t("第 " + p.line + " 行", "Line " + p.line);
  const selected = (p, q) => !!p && !!q && p.index === q.index && p.slot === q.slot;
  const nextReset = (p) => (p.reset ? time(p.reset * 1000) : time(null));
  function mock() {
    const base = Date.UTC(2026, 10, 6, 10, 0);
    const arr = [
      { type: "session_meta", timestamp: new Date(base).toISOString(), payload: { id: "demo" } },
    ];
    const turns = [
      [12, 34],
      [13, 35],
      [33, 37],
      [43, 40],
      [8, 42],
      [10, 42],
      [null, null],
      [19, 43],
      [20, 43],
      [25, 44],
    ];
    for (let i = 0; i < turns.length; i++) {
      const [x, y] = turns[i];
      const ts = new Date(base + 60000 * i).toISOString();
      const v = (n) => ({
        input_tokens: n * 2800,
        cached_input_tokens: n * 1800,
        output_tokens: n * 200,
        reasoning_output_tokens: n * 55,
        total_tokens: n * 3000,
      });
      const w = (v, m, shift) =>
        v == null ? null : { used_percent: v, window_minutes: m, resets_at: base / 1000 + shift };
      const rate_limits = {
        limit_id: i === 3 ? "codex_sample" : "codex",
        primary: w(x, 300, i < 4 ? 230 : 18000),
        secondary: w(y, 10080, 370000),
      };
      arr.push({
        type: "event_msg",
        timestamp: ts,
        payload: {
          type: "token_count",
          rate_limits,
          info: { total_token_usage: v(i + 1), last_token_usage: v(1) },
        },
      });
    }
    return arr.map((a) => JSON.stringify(a)).join("\n") + "\n";
  }
  let result = null,
    active = null,
    uri = null,
    demo = false,
    summary = null,
    observations = [],
    left = null,
    right = null,
    page = 0,
    visible = [],
    current = null;
  const errors = {
    empty: t("文件是空的。", "This file is empty."),
    noEvents: t(
      "没有找到 event_msg / token_count。可能是云端记录、其他格式，或只有截断行。",
      "No event_msg / token_count found. The format may be unsupported, remote-only or incomplete.",
    ),
    read: t(
      "无法读完。请检查文件是否仍在写入、浏览器能否读取，或试用下载后的离线版。",
      "Could not finish reading. Check for changes and permissions, or try a saved copy in a recent browser.",
    ),
    header: t(
      "文件扩展名与内容不符。需提供 JSONL、gzip 或 Zstd。",
      "The extension and contents disagree. Choose JSONL, gzip or Zstd.",
    ),
    zstd: t(
      "无法完整解码 Zstd。检查文件是否完整、是否使用外部字典，或先在本机解压。",
      "Zstd did not finish. Check for truncation or an external dictionary, or decompress locally first.",
    ),
    gzip: t(
      "无法完整解码 gzip。检查文件是否完整，或用较新的浏览器。",
      "Gzip did not finish. Check for truncation or try a recent browser.",
    ),
    limit: t(
      "文件或解压结果超过 2 GiB。请先在本机按完整行切分。",
      "File or decoded size exceeds 2 GiB. Split locally at full lines.",
    ),
    events: t(
      "用量事件超过 60,000 条。请按完整行切分后再试。",
      "More than 60,000 usage events. Split locally at full lines.",
    ),
    names: t(
      "不同标识太多。请用单一会话记录。",
      "Too many distinct identifiers. Choose a single session log.",
    ),
    many: t("请一次只选一份文件。", "Choose just one file at a time."),
  };
  function endWorker() {
    active?.terminate();
    active = null;
    if (uri) {
      URL.revokeObjectURL(uri);
      uri = null;
    }
  }
  function clear() {
    endWorker();
    if ($("modal").open) $("modal").close();
    $("include").checked = false;
    $("history").open = false;
    $("input").value = "";
    for (let id of [
      "list",
      "picked",
      "analysis",
      "counter",
      "report",
      "stats",
      "missing",
      "emptyState",
      "error",
      "shortcuts",
      "reviewTitle",
      "filter",
      "period",
      "range",
      "origin",
      "progressText",
    ])
      $(id).replaceChildren();
    result = summary = left = right = current = null;
    observations = [];
    visible = [];
    page = 0;
    demo = false;
    for (let id of ["read", "error", "progress", "emptyState"]) show(id, false);
    show("pick", true);
  }
  function error(kind) {
    clear();
    s("error", errors[kind] || errors.read);
    show("error", true);
  }
  function scan(file, example = false) {
    clear();
    if (!file || !file.size) return error("empty");
    if (file.size > Meters.limits.decoded) return error("limit");
    demo = example;
    show("pick", false);
    show("progress", true);
    $("gauge").value = 0;
    s("progressText", t("本机读取中…", "Reading on this device…"));
    try {
      uri = URL.createObjectURL(new Blob([$("engine").textContent], { type: "text/javascript" }));
      const worker = (active = new Worker(uri));
      worker.onerror = (ev) => {
        ev.preventDefault();
        if (active === worker) error("read");
      };
      worker.onmessageerror = () => {
        if (active === worker) error("read");
      };
      worker.onmessage = async (ev) => {
        if (active !== worker) return;
        const msg = ev.data;
        try {
          if (msg.type === "pull") {
            const { start, end } = msg;
            if (
              !Number.isSafeInteger(start) ||
              !Number.isSafeInteger(end) ||
              start < 0 ||
              end > file.size ||
              end <= start ||
              end - start > 1048576
            )
              throw Error();
            const data = await file.slice(start, end).arrayBuffer();
            if (active === worker) worker.postMessage(data, [data]);
          } else if (msg.type === "progress") {
            let frac = Math.min(99, Math.floor((100 * msg.done) / msg.total));
            $("gauge").value = frac;
            s(
              "progressText",
              t("本机读取中 ", "Local read ") +
                frac +
                "% · " +
                count(msg.logical) +
                t(" 字节", " bytes"),
            );
          } else if (msg.type === "ok") {
            endWorker();
            result = msg;
            show("progress", false);
            ready();
          } else error(msg.kind);
        } catch {
          if (active === worker || result === msg) error("read");
        }
      };
      worker.postMessage({
        size: file.size,
        compression: !example && /\.(gz|gzip|zst|zstd)$/i.test(file.name || ""),
      });
    } catch {
      error("read");
    }
  }
  function pickPair(a, b) {
    left = a;
    right = b;
    selection();
    render();
  }
  function rowNotice() {
    const c = result.stats;
    const parts = [
      [c.noMeter, t("条无读数", "without readings")],
      [c.bad, t("行无法解析", "malformed lines")],
      [c.large, t("行超过上限", "oversized lines")],
      [c.invalid, t("条含异常字段", "with invalid fields")],
      [c.missingID, t("条缺少标识", "without meter ID")],
      [c.missingTime, t("条时间无效", "with invalid time")],
    ];
    const v = parts.filter((p) => p[0]).map(([n, txt]) => count(n) + " " + txt);
    return v.join(" · ");
  }
  function ready() {
    const { stats, records } = result;
    show("read", true);
    summary = Meters.overview(records);
    s(
      "origin",
      (demo ? t("虚构日志", "SYNTHETIC LOG") : t("所选文件", "LOCAL FILE")) +
        " / " +
        result.kind.toUpperCase(),
    );
    s(
      "reviewTitle",
      stats.readings
        ? t("先看两端，再查中间", "Check the endpoints and the interval")
        : t("没有可用的百分比", "No usable percentages"),
    );
    for (const [n, txt] of [
      [stats.events, t("用量事件", "Usage events")],
      [stats.readings, t("读数", "Readings")],
      [summary.ids, t("额度标识", "Known IDs")],
      [summary.minutes.length, t("周期长度种类", "Window lengths")],
    ]) {
      const tile = el("div");
      tile.append(el("b", count(n)), el("span", txt));
      $("stats").append(tile);
    }
    const note = rowNotice();
    show("missing", !!note);
    if (note) s("missing", note + t("。缺项不会补零。", ". Gaps are not zeroes."));
    if (!summary.focus) {
      show("rows", false);
      show("emptyState", true);
      s(
        "emptyState",
        t(
          "文件里有 token 计数事件，但没有可读的 rate_limits 百分比。请另查用量页。不要用 token 数倒推。",
          "The file contains token-count events without readable rate_limits percentages. Check the Usage page. Token counts cannot reconstruct them.",
        ),
      );
    } else {
      show("rows", true);
      for (let i = 0; i < records.length; i++)
        for (let slot = 0; slot < 2; slot++) {
          const obs = Meters.at(records, i, slot);
          if (obs) observations.push(obs);
        }
      const options = [[t("全部", "All"), ""]];
      for (let g of summary.groups)
        options.push([name(g.start) + " (" + count(g.number) + ")", key(g.start)]);
      for (let [label, k] of options) {
        let opt = el("option", label);
        opt.value = k;
        $("filter").append(opt);
      }
      const make = (txt, a, b, k) => {
        const btn = el("button", txt, "tab");
        btn.dataset.short = k;
        btn.onclick = () => {
          pickPair(a, b);
          indexOfStart();
        };
        $("shortcuts").append(btn);
      };
      if (summary.split) make(t("检查断点", "Check a break"), summary.split.a, summary.split.b, "split");
      if (summary.best)
        make(
          (summary.best.change > 0
            ? t("最大相邻升幅 ", "Largest adjacent rise ")
            : t("相邻最大差 ", "Max adjacent change ")) +
            plus(summary.best.change) +
            pp,
          summary.best.a,
          summary.best.b,
          "rise",
        );
      if (observations.length > 1)
        make(t("首尾读数", "First & last"), observations[0], observations.at(-1), "ends");
      const custom = el("button", t("自己选两条 ↓", "Pick any two ↓"), "tab");
      custom.onclick = () => {
        $("history").open = true;
        indexOfStart();
        $("history").scrollIntoView({ block: "start" });
        $("history").querySelector("summary").focus({ preventScroll: true });
      };
      $("shortcuts").append(custom);
      visible = observations;
      pickPair(summary.focus.a, summary.focus.b);
    }
    $("reviewTitle").focus({ preventScroll: true });
    const bounds = $("reviewTitle").getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > innerHeight * 0.78)
      $("read").scrollIntoView({ block: "start" });
  }
  function endpoint(a, k) {
    const b = el("div", undefined, "endpoint");
    if (!a) {
      b.append(el("p", t("只有一个读数，无法核对变化。", "One reading only. Change unavailable.")));
      return b;
    }
    const desc = el("div", undefined, "what");
    desc.append(el("span", k, "order"), line(a));
    b.append(
      desc,
      el("div", name(a), "what"),
      el("span", t("已用", "Used"), "tip"),
      el("strong", pct(a.used)),
    );
    for (const [v, label] of [
      [time(a.t), t("写入 UTC", "Logged UTC")],
      [nextReset(a), t("重置 UTC", "Reset UTC")],
    ]) {
      const row = el("div", label, "tip");
      row.append(el("time", v));
      b.append(row);
    }
    return b;
  }
  function tokenNote(a) {
    if (!a?.tokens)
      return t(
        "本次不列 token 变化。仅在同一段内各项累计数可核对时列出。",
        "No token difference shown. This requires consistent cumulative counters in one segment.",
      );
    const [i, c, o, r, n] = a.tokens;
    return (
      t("同段累计 token 计数器差值", "Counter differences over this interval") +
      t("。输入 ", ". Input ") +
      count(i) +
      t("（含缓存 ", " (cached ") +
      count(c) +
      t("），输出 ", "), output ") +
      count(o) +
      t("（含推理 ", " (reasoning ") +
      count(r) +
      t("），合计 ", "), total ") +
      count(n) +
      t("。计数器无法解释扣费。", ". Counters cannot explain charges.")
    );
  }
  function selection() {
    $("picked").replaceChildren(endpoint(left, "A"), endpoint(right, "B"));
    for (let b of $("shortcuts").querySelectorAll("[data-short]")) {
      let k = b.dataset.short,
        c =
          k === "rise"
            ? summary.best
            : k === "split"
              ? summary.split
              : { a: observations[0], b: observations.at(-1) };
      b.setAttribute("aria-pressed", String(selected(left, c.a) && selected(right, c.b)));
    }
    current = right
      ? Meters.compare(result.records, left.index, left.slot, right.index, right.slot)
      : null;
    if (current) diagnose("analysis", current, false);
    else {
      $("analysis").className = "diagnosis caution";
      s("analysis", t("需要同一周期内的另一条有效读数。", "A second reading in this window is needed."));
    }
    $("preview").disabled = !right;
    s("counter", tokenNote(current));
  }
  const key = (x) => [x.id, x.slot, x.minutes].join("-");
  function indexOfStart() {
    $("filter").value = "";
    visible = observations;
    page = Math.floor(
      Math.max(
        0,
        visible.findIndex((x) => selected(x, left)),
      ) / 10,
    );
    render();
  }
  function render() {
    $("list").replaceChildren();
    const total = visible.length;
    const lo = page * 10,
      hi = Math.min(lo + 10, total);
    s(
      "period",
      t(
        "写入与重置均为 UTC。P 为 primary，S 为 secondary。",
        "Logged and reset times in UTC. P = primary, S = secondary.",
      ),
    );
    s("range", count(lo + 1) + "–" + count(hi) + " / " + count(total));
    $("back").disabled = lo === 0;
    $("more").disabled = hi >= total;
    for (let a of visible.slice(lo, hi)) {
      const row = el("div", undefined, "readrow");
      const item = (label, txt, cls) => {
        const f = el("div");
        f.append(el("small", label), el("span", txt, cls));
        row.append(f);
      };
      item(line(a), time(a.t), "mono");
      item(t("标识与周期", "Meter"), name(a));
      item(t("已用", "Used"), pct(a.used), "mono");
      item(t("重置", "Reset"), nextReset(a), "mono");
      const buttons = el("div");
      for (let k of ["A", "B"]) {
        const b = el("button", k);
        b.setAttribute("aria-label", k + " · " + line(a) + " · " + name(a));
        b.setAttribute("aria-pressed", String(selected(k === "A" ? left : right, a)));
        b.dataset.index = a.index + "-" + a.slot + "-" + k;
        b.onclick = () => {
          pickPair(k === "A" ? a : left, k === "B" ? a : right);
          $("list")
            .querySelector('[data-index="' + b.dataset.index + '"]')
            ?.focus({ preventScroll: true });
        };
        buttons.append(b);
      }
      row.append(buttons);
      $("list").append(row);
    }
  }
  $("filter").onchange = () => {
    let k = $("filter").value;
    visible = k ? observations.filter((a) => key(a) === k) : observations;
    page = 0;
    render();
  };
  for (let [id, d] of [
    ["back", -1],
    ["more", 1],
  ])
    $(id).onclick = () => {
      page += d;
      render();
      $("history").scrollIntoView({ block: "start" });
    };

  function draft() {
    if (!current) return;
    const precise = $("include").checked;
    const report = [
      t("# Codex 本地读数复核", "# Codex local meter check"),
      "",
      demo
        ? t("虚构日志，仅供演练。", "Synthetic log for practice.")
        : t(
            "单个本地文件，未核实账号身份或其他客户端活动。",
            "One local file. Account identity and other clients not verified.",
          ),
      t("P 与 S 分别表示 primary 与 secondary。", "P and S mean primary and secondary."),
      "",
    ];
    for (const [k, p] of [
      ["A", left],
      ["B", right],
    ]) {
      let row =
        k +
        " · " +
        (p.slot === 0 ? "P" : "S") +
        " · " +
        windowText(p.minutes) +
        " · " +
        pct(p.used) +
        t(" 已用", " used");
      if (precise)
        row += " · " + t("写入 ", "logged ") + time(p.t) + " · " + t("重置 ", "reset ") + nextReset(p);
      report.push("- " + row);
    }
    report.push(
      "",
      "- " +
        t("额度标识", "Meter IDs") +
        " · " +
        (!left.id || !right.id
          ? t("未核实", "unknown")
          : left.id === right.id
            ? t("相同", "same")
            : t("不同", "different")),
    );
    report.push(
      "- " +
        t("重置时间", "Reset times") +
        " · " +
        (!left.reset || !right.reset
          ? t("未核实", "unknown")
          : left.reset === right.reset
            ? t("相同", "same")
            : t("不同", "different")),
    );
    report.push(
      "- " +
        (current.change === null
          ? t("不报告变化值", "Change withheld")
          : t("已用显示值变化 ", "Displayed change ") + plus(current.change) + pp),
    );
    const codes = current.all.length ? current.all : [current.code];
    for (const code of codes) report.push("- " + dtext[code][0] + t("。", ". ") + dtext[code][1]);
    if (current.tokens) report.push("", tokenNote(current));
    if (rowNotice())
      report.push(
        "",
        t("整份文件中有缺失或跳过的读数。", "The file contains missing or skipped observations."),
      );
    report.push(
      "",
      t(
        "时间按文件写入记录。百分比可能取整、延迟或来自其他活动。无法从文件证明实际费用、扣费原因或某项任务的份额。",
        "File timestamps reflect logging. Percentages can be rounded, delayed or affected by other activity. Charges, causes and per-task shares cannot be established from this file.",
      ),
    );
    s("report", report.join("\n") + "\n");
  }
  $("preview").onclick = () => {
    if (!current) return;
    $("include").checked = false;
    draft();
    $("modal").showModal();
  };
  $("include").onchange = draft;
  $("dismiss").onclick = () => $("modal").close();
  $("modal").onclose = () => {
    s("report", "");
    $("include").checked = false;
  };
  $("export").onclick = () => {
    if (current && $("modal").open) {
      draft();
      save(
        demo ? "sample-readings.md" : "local-readings.md",
        $("report").textContent,
        "text/markdown;charset=utf-8",
      );
    }
  };
  $("clear").onclick = $("cancel").onclick = () => {
    clear();
    $("file").focus();
  };
  $("sample").onclick = () => scan(new Blob([mock()], { type: "text/plain" }), true);
  $("take").onclick = () => save("two-meters-example.jsonl", mock(), "application/x-ndjson");
  $("file").onclick = () => {
    $("input").value = "";
    $("input").click();
  };
  $("input").onchange = () => {
    const f = $("input").files?.[0];
    $("input").value = "";
    if (f) scan(f);
  };
  for (let k of ["dragover", "drop"]) {
    window.addEventListener(k, (e) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    });
  }
  const area = $("drop");
  area.ondragover = (e) => {
    e.preventDefault();
    area.classList.add("here");
  };
  area.ondragleave = () => area.classList.remove("here");
  area.ondrop = (e) => {
    e.preventDefault();
    area.classList.remove("here");
    if (e.dataTransfer.files.length !== 1) {
      error("many");
      return;
    }
    scan(e.dataTransfer.files[0]);
  };
  window.addEventListener("pagehide", () => {
    clear();
    for (let url of downloads) URL.revokeObjectURL(url);
    downloads.clear();
    choose("same", true);
  });
  if (location.hash === "#answer") reveal("x");
})();
