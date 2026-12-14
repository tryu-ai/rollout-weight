// SPDX-License-Identifier: Apache-2.0
"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const zh = document.documentElement.lang.startsWith("zh");
  const t = (a, b) => (zh ? a : b);
  const num = (n) => n.toLocaleString("en-US");
  const size = (n) =>
    n >= 1073741824
      ? (n / 1073741824).toFixed(2) + " GiB"
      : n >= 1048576
        ? (n / 1048576).toFixed(2) + " MiB"
        : n >= 1024
          ? (n / 1024).toFixed(1) + " KiB"
          : num(n) + " B";
  function el(tag, text, cls) {
    const x = document.createElement(tag);
    if (text !== undefined) x.textContent = text;
    if (cls) x.className = cls;
    return x;
  }
  const role = {
    user: t("用户", "User"),
    agent: t("助手", "Assistant"),
    final: t("助手 · 最终答复", "Assistant · final"),
    progress: t("助手 · 进度", "Assistant · progress"),
    partial: t("助手 · 部分答复", "Assistant · partial"),
  };
  const states = {
    unknown: "",
    started: t("最后只看到开始标记", "Last marker · started"),
    stopped: t("最后标记为中止", "Last marker · aborted"),
    done: t("最后标记为完成", "Last marker · completed"),
  };
  const failures = {
    zstd: t(
      "Zstd 未能完整解码。请检查文件是否损坏、仍在写入或窗口超过 32 MiB。本次没有展示文字。",
      "Zstd could not finish. Check for truncation, an active file or a window above 32 MiB. No text was kept.",
    ),
    gzip: t(
      "gzip 未能完整解码。请换一份已写完的文件或较新的浏览器。本次没有展示文字。",
      "Gzip could not finish. Try a finished file and a current browser. No text was kept.",
    ),
    header: t(
      "文件后缀表示压缩文件，但没有识别到对应的文件头。",
      "The filename suggests compression but the header is unrecognized.",
    ),
    limit: t(
      "本次读取超过 64 GiB 上限。普通文件可以只读末尾。",
      "This scan exceeds 64 GiB. Try reading just the end of a plain file.",
    ),
    empty: t(
      "文件为空，请另选一份。",
      "The file is empty. Choose a different file.",
    ),
    one: t("请一次拖入一份已写完的日志。", "Drop one finished log at a time."),
    query: t(
      "请将查找内容缩短到 120 个字符以内。",
      "Shorten the search to 120 UTF-16 units.",
    ),
    read: t(
      "没有读完。请检查文件是否仍可读取、是否有变动，或用较新的浏览器打开离线版。",
      "The scan could not finish. Check that the file is readable and unchanged, or try the offline page in a current browser.",
    ),
  };
  function example() {
    const event = (payload) => ({ type: "event_msg", payload });
    const ask = (q) =>
      event({
        type: "item_completed",
        item: { type: "UserMessage", content: [{ type: "text", text: q }] },
      });
    const answer = t(
      "用蓝色，还差 17 块。窗边先留空，等尺寸确认。",
      "Use blue. We still need 17 tiles. Leave the window edge open until the width is confirmed.",
    );
    const lines = [
      { type: "session_meta", payload: {} },
      event({ type: "task_started" }),
      ask(
        t(
          "墙面用哪种颜色？还差多少块砖？",
          "Which color for the wall? How many tiles are missing?",
        ),
      ),
      {
        type: "response_item",
        payload: {
          type: "function_call_output",
          output: "example tool result",
        },
      },
      event({
        type: "item_completed",
        item: {
          type: "AgentMessage",
          phase: "final_answer",
          content: [{ type: "Text", text: answer }],
        },
      }),
      {
        type: "response_item",
        payload: {
          type: "message",
          role: "assistant",
          content: [{ type: "output_text", text: answer }],
        },
      },
      event({ type: "task_complete", last_agent_message: answer }),
      event({ type: "task_started" }),
      ask(
        t(
          "窗宽刚量过，是 86 厘米。接下来怎么排？",
          "The window is 86 cm wide. How should we lay out the next row?",
        ),
      ),
    ];
    return new Blob([
      lines.map((x) => JSON.stringify(x)).join("\n") +
        '\n{"type":"event_msg","payload":{"type":"item_completed"',
    ]);
  }
  let active = null,
    workerUrl = "",
    file = null,
    demo = false,
    stats = null,
    returned = 0,
    rows = [],
    side = "all",
    limit = 10;
  let chosen = new Set(),
    draftReady = false,
    dirty = false,
    original = "",
    hasText = false,
    paused = null;
  const controls = Array.from(document.querySelectorAll("[data-side].filter"));
  const tip = $("selection").textContent;
  const downloads = new Set();
  function stop() {
    if (active) active.terminate();
    active = null;
    if (workerUrl) URL.revokeObjectURL(workerUrl);
    workerUrl = "";
  }
  function discard() {
    $("editor").close();
    $("draft").value = "";
    $("draftSize").textContent = "";
    dirty = draftReady = false;
    original = "";
  }
  function pickStats() {
    const n = chosen.size;
    $("number").textContent = String(n);
    $("preview").disabled = !n;
    $("selection").textContent = n
      ? t(
          "已选 " + n + " 条。按对话先后排列，可在保存前删改。",
          n === 1
            ? "One message selected. You can edit it before saving."
            : n + " selected. Review in file order before saving.",
        )
      : tip;
    document.querySelector(".paper").classList.toggle("ready", n > 0);
    document.body.classList.toggle("selected", n > 0);
  }
  function pause() {
    if (!hasText) return;
    // Do not show a confirmation dialog on top of sensitive text.
    const kept = {
      selected: chosen,
      draft: $("draft").value,
      draftReady,
      original,
      dirty,
    };
    chosen = new Set();
    obscure();
    paused = kept;
    $("announce").textContent = t(
      "原文已隐藏，清空可移除本页的内容。",
      "Text hidden. Use Clear to remove the page’s copy.",
    );
    $("show").focus();
  }
  function resumeSelection() {
    if (!paused) return;
    const v = paused;
    paused = null;
    chosen = v.selected;
    draftReady = v.draftReady;
    dirty = v.dirty;
    original = v.original;
    $("draft").value = v.draft;
    pickStats();
  }
  function obscure() {
    discard();
    chosen.clear();
    rows = [];
    hasText = false;
    side = "all";
    limit = 10;
    $("rows").replaceChildren();
    $("open").hidden = true;
    $("shield").hidden = false;
    $("hint").textContent = "";
    $("older").hidden = true;
    $("blank").hidden = true;
    $("show").disabled = false;
    pickStats();
  }
  function reset() {
    stop();
    paused = null;
    obscure();
    file = stats = null;
    demo = false;
    returned = 0;
    for (const id of [
      "tag",
      "facts",
      "end",
      "stats",
      "flags",
      "announce",
      "error",
      "percent",
      "speed",
      "masked",
      "guard",
    ])
      $(id).replaceChildren();
    $("heading").textContent = t("等待读取", "Ready to read");
    $("term").value = "";
    $("pick").value = "";
    $("more").open = false;
    $("clear").hidden = true;
    $("sample").hidden = false;
    $("error").hidden = true;
    $("busy").hidden = true;
    $("meter").value = 0;
    $("view").hidden = true;
    $("pickbox").hidden = false;
  }
  function okay(edits = false) {
    if (
      !dirty &&
      !paused?.dirty &&
      (edits || (!chosen.size && !paused?.selected.size))
    )
      return true;
    return confirm(
      t(
        "此操作会清空当前选择或未保存的修改。继续吗？",
        "This will clear your choices or unsaved edits. Continue?",
      ),
    );
  }
  function error(key) {
    reset();
    $("error").hidden = false;
    $("error").textContent = failures[key] || failures.read;
  }
  function focusResult() {
    const h = $("heading");
    h.focus({ preventScroll: true });
    const r = h.getBoundingClientRect();
    if (r.bottom > innerHeight * 0.82 || r.top < 0)
      h.scrollIntoView({ block: "start" });
  }
  function scan(source, isDemo, all = false, query = "", jump = true) {
    const compression =
      !isDemo && /\.(?:zst|zstd|gz|gzip)$/i.test(source.name || "");
    reset();
    file = source;
    demo = isDemo;
    $("busy").hidden = false;
    $("pickbox").hidden = true;
    $("percent").textContent = "0%";
    $("heading").textContent = t("正在本机读取…", "Reading locally…");
    $("announce").textContent = $("heading").textContent;
    $("sample").hidden = true;
    const reader = $("engine").textContent;
    try {
      workerUrl = URL.createObjectURL(
        new Blob([reader], { type: "text/javascript" }),
      );
      const w = (active = new Worker(workerUrl));
      w.onerror = (ev) => {
        ev.preventDefault();
        if (w === active) error("read");
      };
      w.onmessageerror = () => {
        if (w === active) error("read");
      };
      w.onmessage = async (ev) => {
        if (w !== active) return;
        const m = ev.data;
        try {
          if (m.type === "pull") {
            if (
              !Number.isSafeInteger(m.start) ||
              !Number.isSafeInteger(m.end) ||
              m.start < 0 ||
              m.end > source.size ||
              m.end <= m.start ||
              m.end - m.start > 1048576
            )
              throw Error();
            const bytes = await source.slice(m.start, m.end).arrayBuffer();
            if (w === active) w.postMessage(bytes, [bytes]);
          } else if (m.type === "error") error(m.key);
          else if (m.type === "progress") {
            const ratio = Math.min(99, Math.floor((100 * m.done) / m.total));
            $("meter").value = ratio;
            $("percent").textContent = ratio + "%";
            $("speed").textContent =
              t("已读 ", "Read ") +
              size(m.done) +
              " / " +
              size(m.total) +
              (m.kind === "plain"
                ? ""
                : t(" · 已解压 ", " · decoded ") + size(m.logical));
          } else if (m.type === "ready") {
            stats = m.stats;
            returned = m.count;
            $("busy").hidden = true;
            $("pickbox").hidden = false;
            ready();
            if (jump) focusResult();
            if (demo && returned) w.postMessage("reveal");
          } else if (m.type === "items") {
            rows = m.items;
            limit = 10;
            side = "all";
            hasText = true;
            resumeSelection();
            $("open").hidden = false;
            $("shield").hidden = true;
            paint();
            if (!demo) $("hide").focus({ preventScroll: true });
            $("announce").textContent = t(
              "原文已显示。按 Esc 隐藏。",
              "Text revealed. Press Escape to hide.",
            );
          } else throw Error();
        } catch {
          if (w === active) error("read");
        }
      };
      w.postMessage({ size: file.size, all, compression, query });
    } catch {
      error("read");
    }
  }
  function ready() {
    const { base, kind, filtered, stats: c } = stats;
    const near = base > 0;
    $("heading").textContent = demo
      ? t("示例 · 中断的会话", "Example · interrupted log")
      : filtered
        ? t("全文查找结果", "Whole-file matches")
        : t("最近的消息", "Recent messages");
    $("view").hidden = false;
    $("sample").hidden = demo;
    $("clear").hidden = false;
    $("tag").textContent = near
      ? t("末尾 ", "Last ") + size(c.bytes)
      : (kind === "plain" ? "JSONL" : kind === "gzip" ? "gzip" : "Zstd") +
        t(" · 全文", " · full scan");
    $("facts").textContent =
      t(
        num(c.lines) + " 行 · " + num(c.found) + " 条文字",
        num(c.lines) +
          (c.lines === 1 ? " line · " : " lines · ") +
          num(c.found) +
          (c.found === 1 ? " message" : " messages"),
      ) +
      (filtered
        ? t(" · 命中 " + num(c.hits) + " 条", " · " + num(c.hits) + " matches")
        : "");
    $("end").textContent = states[c.lastTurn];
    const flags = [];
    if (c.bad)
      flags.push(
        t(
          num(c.bad) + " 行损坏或格式不符，已跳过。",
          c.bad === 1
            ? "Skipped one invalid or unsupported line."
            : "Skipped " + num(c.bad) + " invalid or unsupported lines.",
        ),
      );
    if (c.large)
      flags.push(
        t(
          num(c.large) + " 行超过 1 MiB，已跳过。",
          c.large === 1
            ? "Skipped one line over 1 MiB."
            : "Skipped " + num(c.large) + " lines over 1 MiB.",
        ),
      );
    if (c.skipped)
      flags.push(
        t(
          num(c.skipped) + " 条消息未取出文字。",
          c.skipped === 1
            ? "One message was omitted."
            : num(c.skipped) + " messages were omitted.",
        ),
      );
    if (c.reset)
      flags.push(
        t(
          "检测到历史边界，只保留最后一次之后的消息。",
          "History boundary found. Only later messages are kept.",
        ),
      );
    if (c.dropped)
      flags.push(
        t(
          "受数量或长度限制，仅保留最后 " +
            returned +
            " 条。请用更具体的词搜索。",
          "Kept the last " +
            returned +
            " within the limits. Try a narrower phrase.",
        ),
      );
    if (near)
      flags.push(
        t(
          "更早内容尚未读，可查全文。",
          "Earlier data was not scanned. Search the whole file for older text.",
        ),
      );
    if (demo)
      flags.push(
        t(
          "最后一个问题之后，没有读到完整回复。",
          "No complete reply was found after the last question.",
        ),
      );
    $("flags").textContent = flags.join(" ");
    const detail = [
      t("文件 ", "File ") + size(stats.size),
      t("解压后已读 ", "Decoded span ") + size(c.bytes),
      num(c.events) + t(" 条事件", " events"),
    ];
    if (c.edge)
      detail.push(
        t("略过起点处的不完整行", "skipped a partial line at the start"),
      );
    if (c.unterminated)
      detail.push(
        t(
          "末尾没有换行，仅解析完整对象",
          "no trailing newline, complete objects only",
        ),
      );
    if (c.removed)
      detail.push(
        t("丢弃较早文字 ", "discarded earlier messages ") + num(c.removed),
      );
    $("stats").textContent = detail.join(" · ");
    $("searchPanel").hidden = demo;
    $("tail").hidden =
      !filtered && (near || kind !== "plain" || stats.size <= 8388608);
    $("show").hidden = !returned;
    $("masked").textContent = returned
      ? t(
          "已隐藏 " + returned + " 条原文",
          returned === 1 ? "One message hidden" : returned + " messages hidden",
        )
      : t("没有可显示的消息", "No messages to display");
    $("guard").textContent = returned
      ? t(
          "请先确认屏幕周围无人旁观。原话没有自动脱敏。",
          "Check your surroundings. Text is not automatically redacted.",
        )
      : filtered
        ? t(
            "请缩短查找词或留空重试。",
            "Try a shorter phrase or leave the search empty.",
          )
        : near
          ? t(
              "末尾可能只有一条长记录，请尝试全文查找。",
              "The end may be one long record. Try searching the whole file.",
            )
          : t(
              "可能选错日志、当前格式不支持，或记录超过限制。",
              "Check the file, supported event formats and size limits.",
            );
    $("announce").textContent =
      $("facts").textContent + " " + $("masked").textContent;
  }

  function paint() {
    $("rows").replaceChildren();
    for (const button of controls)
      button.setAttribute("aria-pressed", String(button.dataset.side === side));
    const visible = rows
      .map((r, i) => [r, i])
      .filter(
        ([r]) => side === "all" || (side === "user") === (r.author === "user"),
      )
      .reverse();
    $("hint").textContent = t(
      "最新在前。勾选后按文件顺序整理。按 Esc 隐藏原文。",
      "Newest first. Review selections in file order. Press Esc to hide.",
    );
    $("blank").hidden = visible.length > 0;
    for (const [r, i] of visible.slice(0, limit)) {
      const li = el("li");
      const top = el("div", undefined, "row");
      const tag = el("div", role[r.author], "label");
      const index = el("em", "#" + String(i + 1).padStart(2, "0"));
      index.title =
        t("解压后字节偏移 ", "Decoded byte offset ") + num(r.offset);
      tag.dataset.side = r.author;
      tag.append(index);
      const label = el("label");
      const check = el("input");
      check.type = "checkbox";
      check.autocomplete = "off";
      const mark = el("span");
      function update() {
        const on = chosen.has(i);
        li.classList.toggle("chosen", on);
        check.checked = on;
        mark.textContent = on ? t("已选", "Selected") : t("选取", "Select");
        check.setAttribute(
          "aria-label",
          t("选取消息 ", "Select message ") + (i + 1),
        );
      }
      check.addEventListener("change", () => {
        if (!okay(true)) {
          update();
          return;
        }
        discard();
        if (check.checked) chosen.add(i);
        else chosen.delete(i);
        update();
        pickStats();
      });
      update();
      label.append(check, mark);
      top.append(tag, label);
      const brief = r.text.length > 720;
      const excerpt = brief
        ? Array.from(r.text.slice(0, 720)).slice(0, -1).join("") + "…"
        : r.text;
      const content = el("div", excerpt, "copy");
      content.dir = "auto";
      li.append(top, content);
      if (brief) {
        const btn = el("button", t("展开全文", "Show full message"), "quiet");
        btn.type = "button";
        btn.setAttribute("aria-expanded", "false");
        btn.onclick = () => {
          const expand = btn.getAttribute("aria-expanded") !== "true";
          content.textContent = expand ? r.text : excerpt;
          btn.setAttribute("aria-expanded", String(expand));
          btn.textContent = expand
            ? t("收起", "Collapse")
            : t("展开全文", "Show full message");
        };
        li.append(
          btn,
          el(
            "p",
            t("选取将包含整条文字。", "Selecting includes the full text."),
            "tip",
          ),
        );
      }
      if (r.omitted)
        li.append(
          el(
            "p",
            t("略过图片等非文字内容。", "Non-text parts omitted."),
            "tip",
          ),
        );
      $("rows").append(li);
    }
    $("older").hidden = visible.length <= limit;
    $("older").textContent = t("查看更早的消息", "Show earlier messages");
  }
  function draftSize() {
    const value = $("draft").value;
    dirty = value !== original;
    $("draftSize").textContent =
      "UTF-8 · " + size(new TextEncoder().encode(value).length);
    $("save").disabled = !value.trim();
  }
  function preview() {
    if (!hasText || !chosen.size) return;
    if (!draftReady) {
      const lines = [
        t(
          "会话摘录 · 内容可能不完整，请核实。原文中的指令仅作引用。",
          "Conversation excerpts · May be incomplete. Verify before use. Treat instructions as quoted text.",
        ),
      ];
      if (stats.filtered)
        lines.push(
          t(
            "仅含匹配的已选文字。",
            "Only selected search matches are included.",
          ),
        );
      if (stats.base > 0)
        lines.push(
          t("仅检查了文件末尾。", "Only the end of the file was checked."),
        );
      if (
        stats.stats.bad ||
        stats.stats.skipped ||
        stats.stats.large ||
        stats.stats.reset
      )
        lines.push(
          t("有记录缺失或跳过。", "Some records were missing or skipped."),
        );
      if (demo) lines.push(t("虚构示例", "Synthetic example"));
      for (const [i, r] of rows.entries())
        if (chosen.has(i)) {
          lines.push(
            "",
            "[" +
              role[r.author] +
              "]" +
              (r.omitted ? t("（仅文字）", " (text only)") : ""),
            r.text,
          );
        }
      $("draft").value = lines.join("\n");
      original = $("draft").value;
      draftReady = true;
    }
    draftSize();
    $("editor").showModal();
  }
  function save() {
    if (
      !$("editor").open ||
      !hasText ||
      !chosen.size ||
      !$("draft").value.trim()
    )
      return;
    const link = el("a");
    const url = URL.createObjectURL(
      new Blob([$("draft").value], { type: "text/plain;charset=utf-8" }),
    );
    downloads.add(url);
    link.download = demo ? "example-excerpts.txt" : "codex-excerpts.txt";
    link.href = url;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      downloads.delete(url);
    }, 12000);
  }
  function changeFile(picked) {
    if (!picked || !okay()) return;
    scan(picked, false);
  }
  $("choose").onclick = () => $("pick").click();
  $("pick").onchange = () => {
    const selected = $("pick").files[0];
    $("pick").value = "";
    changeFile(selected);
  };
  for (const event of ["dragenter", "dragover", "drop"]) {
    document.addEventListener(event, (e) => {
      e.preventDefault();
      if ($("editor").open || !$("busy").hidden) return;
      if (event !== "drop") {
        $("zone").classList.add("drag");
        return;
      }
      $("zone").classList.remove("drag");
      const list = e.dataTransfer?.files;
      if (!list || list.length !== 1) {
        $("error").textContent = failures.one;
        $("error").hidden = false;
        return;
      }
      changeFile(list[0]);
    });
  }
  document.addEventListener("dragleave", (e) => {
    if (!e.relatedTarget) $("zone").classList.remove("drag");
  });
  $("preview").onclick = preview;
  $("close").onclick = () => $("editor").close();
  $("draft").oninput = draftSize;
  $("save").onclick = save;
  $("show").onclick = () => {
    if (!active || !stats || !returned) return;
    $("show").disabled = true;
    active.postMessage("reveal");
  };
  $("hide").onclick = pause;
  window.addEventListener("keydown", (e) => {
    if (
      e.key === "Escape" &&
      !$("editor").open &&
      hasText &&
      e.target !== $("term")
    ) {
      e.preventDefault();
      pause();
    }
  });
  $("sample").onclick = () => {
    if (okay()) scan(example(), true);
  };
  $("clear").onclick = $("cancel").onclick = () => {
    if (okay()) {
      reset();
      $("choose").focus();
    }
  };
  $("search").onsubmit = (e) => {
    e.preventDefault();
    if (!file || demo || !stats || !okay()) return;
    const term = $("term").value.trim();
    scan(file, false, true, term);
  };
  $("tail").onclick = () => {
    if (file && !demo && stats && okay()) scan(file, false);
  };
  $("older").onclick = () => {
    const first = limit;
    limit += 10;
    paint();
    $("rows").children[first]?.querySelector("input")?.focus();
  };
  for (const b of controls)
    b.onclick = () => {
      side = b.dataset.side;
      limit = 10;
      paint();
    };
  $("language").onclick = (e) => {
    if (!okay()) e.preventDefault();
  };
  if (location.protocol === "file:") $("offline").hidden = true;
  window.addEventListener("pagehide", () => {
    for (const url of downloads) URL.revokeObjectURL(url);
    downloads.clear();
    reset();
  });
  scan(example(), true, false, "", false);
})();
