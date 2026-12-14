const by = (id) => document.getElementById(id);
const zh = document.documentElement.lang.startsWith("zh");
const tr = (z, e) => (zh ? z : e);
const num = (n) => n.toLocaleString("en-US");
function bytes(n) {
  const k = n ? Math.min(4, Math.floor(Math.log(n) / Math.log(1024))) : 0;
  return (n / 1024 ** k).toFixed(k ? 2 : 0) + " " + ["B", "KiB", "MiB", "GiB", "TiB"][k];
}
function pct(n, total) {
  if (!total || !n) return "0%";
  const p = (100 * n) / total;
  if (p < 0.05) return "<0.1%";
  if (p > 99.95 && n < total) return ">99.9%";
  return p.toFixed(1) + "%";
}
function node(tag, text, style) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (style) el.className = style;
  return el;
}
const actions = Array.from(document.querySelectorAll(".scenario"));
let worker = null,
  url = "",
  last = null,
  active = -1;
function stop() {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  if (url) {
    URL.revokeObjectURL(url);
    url = "";
  }
  by("reading").hidden = true;
  by("select").hidden = false;
  by("pick").value = "";
}
const hero = document.querySelector("h1"),
  mainTitle = hero.textContent;
function reset() {
  hero.textContent = mainTitle;
  stop();
  last = null;
  by("output").hidden = true;
  by("examplesZip").hidden = true;
  by("clear").hidden = true;
  by("failure").hidden = true;
  by("failure").textContent = "";
  by("review").close();
  by("report").textContent = "";
  for (const id of [
    "graph",
    "facts",
    "groups",
    "weight",
    "tag",
    "ratio",
    "heading",
    "extent",
    "finding",
    "caution",
    "limits",
    "detail",
    "status",
    "history",
    "layers",
  ])
    by(id).replaceChildren();
  const c = by("card");
  c.getContext("2d").clearRect(0, 0, c.width, c.height);
  for (const action of actions) action.setAttribute("aria-pressed", "false");
}
function fail(code) {
  reset();
  by("failure").hidden = false;
  by("failure").textContent = labels.errors[code] || labels.errors.read;
  by("status").textContent = by("failure").textContent;
}
function begin(mode, file) {
  reset();
  if (file && !file.size) return fail("unknown");
  if (file && file.size > 64 * 1024 ** 3) return fail("limit");
  const source = by("worker-source").textContent;
  try {
    url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    const job = new Worker(url);
    worker = job;
    by("select").hidden = true;
    by("reading").hidden = false;
    const progress = document.querySelector("progress");
    progress.value = 0;
    by("amount").textContent = "0%";
    by("status").textContent = labels.busy;
    job.onerror = (e) => {
      e.preventDefault();
      if (worker === job) fail("worker");
    };
    job.onmessage = async (e) => {
      if (worker !== job) return;
      const x = e.data;
      // A file: page and its worker can have different opaque origins. Read
      // only the requested slice here and transfer ownership of its buffer.
      if (x.kind === "pull") {
        const { start, end } = x;
        if (
          !file ||
          !Number.isSafeInteger(start) ||
          !Number.isSafeInteger(end) ||
          start < 0 ||
          start >= end ||
          end > file.size ||
          end - start > 1024 * 1024
        )
          return fail("read");
        try {
          const bytes = await file.slice(start, end).arrayBuffer();
          if (worker !== job) return;
          if (bytes.byteLength !== end - start) return fail("changed");
          job.postMessage(bytes, [bytes]);
        } catch {
          if (worker === job) fail("read");
        }
        return;
      }
      if (x.kind === "fail") return fail(x.code);
      if (x.kind === "progress") {
        progress.value = Math.min(99, Math.floor((100 * x.amount) / x.total));
        by("amount").textContent = tr("正在读取 ", "Reading ") + progress.value + "%";
        return;
      }
      if (x.kind !== "ok") return fail("read");
      stop();
      last = { data: x.data, mode, codec: x.codec, size: x.size };
      render(last);
    };
    job.postMessage({
      mode,
      size: file?.size,
      expectsCompression: /\.(?:zst|gz)$/i.test(file?.name || ""),
    });
  } catch {
    fail("worker");
  }
}
function explain(d, mode) {
  const m = d.media,
    g = d.groups;
  let heading, finding;
  if (mode === "audio") {
    heading = tr("重复次数还是 43，换成了同一段音频", "The same 43 repeats, all from one clip");
    finding = tr(
      "切回“图片重复”。两份文件大小相同，重复字节也一样。这个示例的 8 张图片都不同，另外 44 次写入的是同一段音频编码。",
      "Switch back to Repeated. Both files have the same size and the same repeated bytes. Here all eight image payloads are distinct. One audio payload appears 44 times.",
    );
  } else if (mode === "echo" || mode === "fresh") {
    heading = tr(
      "同样大，重复量相差 " + bytes(43 * 16384),
      "Same size. " + bytes(43 * 16384) + " apart in repeats.",
    );
    finding = tr(
      "切换前两个样例。两份文件都有 52 次图片载荷，连文件大小也一样。一份只用了 9 种内容，另一份用了 52 种。",
      "Switch between the first two demos. Both have 52 inline payloads and the same file size. One has 9 distinct payloads. The other has 52.",
    );
  } else if (m.repeatBytes > 0) {
    heading = tr(
      "重复的编码有 " + pct(m.repeatHistoryBytes, m.repeatBytes) + " 出现在替换历史里",
      pct(m.repeatHistoryBytes, m.repeatBytes) + " of repeat bytes are in replacement history",
    );
    finding = tr(
      "这里按文件顺序认定首次出现。有 " +
        num(m.repeatRows) +
        " 行包含重复媒体编码。用下表核实占空间最多的是哪类记录，不能据此推断它被发送了几次。",
      "First occurrence follows file order. Repeated payloads occur in " +
        num(m.repeatRows) +
        " lines. Use the table to see which records account for the bytes. Disk copies cannot tell you what was sent.",
    );
  } else if (m.count > 0) {
    heading = tr("在可识别的媒体编码里，未发现重复", "No matching repeats among recognized payloads");
    finding = tr(
      "相同的图片或音频重新编码后可能不同。再检查工具返回和压缩记录各占多少。",
      "Re-encoding can change an image or audio payload. Check the relative size of tool outputs and checkpoints below.",
    );
  } else {
    const leader = ranked(d)[0][0];
    heading = tr(
      "最多的是" + labels.groups[leader],
      labels.groups[leader] + " account for the most bytes",
    );
    finding = tr(
      "没有读到支持格式的内嵌图片或音频。只写文件引用、媒体在别处保存、换了记录格式，都可能得到这个结果。",
      "No supported inline images or audio were found. File references, externally stored media and other log formats can all produce this result.",
    );
  }
  by("heading").textContent = heading;
  by("finding").textContent = finding;
  const notices = [];
  if (d.imageReferences)
    notices.push(
      tr(
        `另有 ${num(d.imageReferences)} 处图片文件引用。只统计了引用次数，未获取或比较这些图片。`,
        `Image file references: ${num(d.imageReferences)}. Only the occurrences were counted. No files were fetched or compared by ID.`,
      ),
    );
  if (g.invalid.count || g.other.count || m.excluded)
    notices.push(
      tr(
        `另有 ${num(g.invalid.count)} 行格式异常、${num(g.other.count)} 行未识别和 ${num(m.excluded)} 个被略过的候选载荷。检查是否仍在写入或版本不兼容。`,
        `${num(g.invalid.count)} malformed lines, ${num(g.other.count)} unknown lines and ${num(m.excluded)} excluded candidates. Check for an active writer or a format change.`,
      ),
    );
  by("caution").textContent = notices.join(" ");
  by("caution").hidden = notices.length === 0;
}
function gcount(d) {
  return d.groups.checkpoint.count;
}
function ranked(d) {
  return Object.entries(d.groups).sort((a, b) => b[1].bytes - a[1].bytes);
}
function render({ data: d, mode, codec, size }) {
  const file = mode === "file";
  for (const a of actions) a.setAttribute("aria-pressed", String(a.dataset.case === mode));
  by("clear").hidden = !file;
  by("output").hidden = false;
  by("examplesZip").hidden = file || mode === "tools";
  const m = d.media,
    ext = file ? (codec === "plain" ? "JSONL" : codec === "gzip" ? "GZIP" : "ZSTD") : labels.demo;
  by("tag").textContent = ext + "  /  " + labels.names[mode];
  by("weight").textContent =
    (codec === "plain" ? "" : bytes(size) + tr(" 文件 → 解压后 ", " file → logical ")) +
    bytes(d.bytes) +
    tr("   ·   " + num(d.lines) + " 行", "   ·   " + num(d.lines) + " lines");
  by("ratio").textContent = pct(m.repeatBytes, d.bytes);
  by("extent").textContent =
    bytes(m.repeatBytes) + tr(" / 解析后共 ", " / ") + bytes(d.bytes) + tr("", " logical");
  by("facts").replaceChildren(
    ...[m.count, m.unique, m.repeats, d.groups.checkpoint.count].map((value, i) => {
      const block = node("div");
      block.append(node("b", num(value)), node("span", labels.facts[i]));
      return block;
    }),
  );
  if (d.audio.bytes > d.images.bytes)
    hero.textContent = tr("这段音频，存了几次？", "How often was that audio saved?");
  const layers = by("layers");
  layers.hidden = !d.audio.count;
  layers.replaceChildren(
    ...[d.images, d.audio].map((v, i) => {
      const entry = node("div");
      entry.append(
        node("strong", i ? tr("音频", "Audio") : tr("图片", "Images")),
        node(
          "span",
          tr(`${num(v.count)} 次 · ${bytes(v.bytes)}`, `${num(v.count)} entries · ${bytes(v.bytes)}`),
        ),
        node(
          "b",
          tr(
            `重复 ${num(v.repeats)} 次 · ${bytes(v.repeatBytes)}`,
            `${num(v.repeats)} repeats · ${bytes(v.repeatBytes)}`,
          ),
        ),
      );
      return entry;
    }),
  );
  draw(d);
  explain(d, mode);
  by("groups").replaceChildren(
    ...ranked(d)
      .filter(([, v]) => v.count)
      .map(([type, v]) => {
        const r = node("tr"),
          name = node("th", labels.groups[type]);
        name.scope = "row";
        const range = node("td", pct(v.bytes, d.bytes)),
          bar = node("i");
        bar.style.width = (100 * v.bytes) / d.bytes + "%";
        range.append(bar);
        r.append(name, node("td", num(v.count)), node("td", bytes(v.bytes)), range);
        return r;
      }),
  );
  by("limits").textContent = tr(
    `最长一行 ${bytes(d.largest)}。所有媒体编码共 ${bytes(m.bytes)}，其中重复 ${bytes(m.repeatBytes)}，重复中属于替换历史的部分为 ${bytes(m.repeatHistoryBytes)}。`,
    `Largest line ${bytes(d.largest)}. Encoded media ${bytes(m.bytes)}. Of ${bytes(m.repeatBytes)} repeated, ${bytes(m.repeatHistoryBytes)} are in replacement history.`,
  );
  const most = tr(
    `共有 ${num(m.tiedForMost)} 种编码达到最高频次，每种出现 ${num(m.most)} 次。`,
    `${num(m.tiedForMost)} distinct payloads reach the maximum frequency of ${num(m.most)} each. `,
  );
  const all = tr(
    `${num(gcount(d))} 条压缩记录中，有 ${num(m.historyRows)} 条在替换历史中包含内嵌图片或音频。每条压缩记录的替换历史里都出现的编码有 ${num(m.everyHistory)} 种。`,
    `${num(m.historyRows)} of ${num(gcount(d))} checkpoints contain inline media in replacement history. Payloads present in the replacement history of every checkpoint: ${num(m.everyHistory)}.`,
  );
  by("history").textContent = m.repeats ? most + (gcount(d) ? all : "") : "";
  by("status").textContent =
    by("tag").textContent + " · " + by("ratio").textContent + " " + labels.main;
}
function caption(d, k) {
  const s = k * d.linesPerBin + 1,
    b = d.bins[k],
    e = s + b.lines - 1;
  const id = num(s) + (s === e ? "" : "–" + num(e));
  return tr(
    `第 ${id} 行 · 共 ${bytes(b.bytes)} · 重复 ${bytes(b.repeat)} · 压缩 ${b.checkpoint} 条`,
    `Lines ${id} · ${bytes(b.bytes)} · ${bytes(b.repeat)} repeated · ${b.checkpoint} checkpoints`,
  );
}
function draw(d) {
  const data = d.bins,
    big = Math.max(...data.map((b) => b.bytes));
  const graph = by("graph");
  active = -1;
  function focus(i) {
    if (active !== -1) {
      graph.children[active].classList.remove("on");
      graph.children[active].tabIndex = -1;
    }
    graph.children[i].classList.add("on");
    graph.children[i].tabIndex = 0;
    active = i;
    by("detail").textContent = caption(d, i);
  }
  const columns = data.map((b, i) => {
    const bt = node("button", undefined, "column" + (b.checkpoint ? " cpt" : ""));
    bt.type = "button";
    bt.tabIndex = -1;
    bt.setAttribute("aria-label", caption(d, i));
    [b.repeat, b.first, b.bytes - b.first - b.repeat].forEach((v, n) => {
      const bar = node("i", undefined, ["orange", "mint", "slate"][n]);
      bar.style.height = (100 * v) / big + "%";
      bt.append(bar);
    });
    bt.onpointerenter = () => {
      if (!graph.contains(document.activeElement)) focus(i);
    };
    bt.onclick = bt.onfocus = () => focus(i);
    bt.onkeydown = (e) => {
      const j = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: data.length - 1 }[e.key];
      if (typeof j === "number") {
        e.preventDefault();
        graph.children[Math.max(0, Math.min(data.length - 1, j))].focus();
      }
    };
    return bt;
  });
  graph.replaceChildren(...columns);
  focus(data.findIndex((b) => b.bytes === big));
}

// The graphic is redrawn from numbers and a fixed label set. Never render the page
// or the file as a screenshot; even filenames and digest values are out of scope.
function postcard({ data: d, mode }) {
  const c = by("card"),
    g = c.getContext("2d");
  const white = "#fbfbf0",
    gray = "#c8dfda",
    mint = "#88e0bf",
    orange = "#ff834f",
    slate = "#648086";
  const m = d.media,
    p = pct(m.repeatBytes, d.bytes);
  const fill = (x, y, w, h, col) => {
    g.fillStyle = col;
    g.fillRect(x, y, w, h);
  };
  function label(s, x, y, px, weight, col, max, align = "left") {
    const set = () => {
      g.font =
        weight +
        " " +
        px +
        'px "Helvetica Neue",Arial,"PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif';
    };
    set();
    const width = g.measureText(s).width;
    if (width > max) {
      px = Math.floor((px * max) / width);
      set();
    }
    g.textAlign = align;
    g.textBaseline = "alphabetic";
    g.fillStyle = col;
    g.fillText(s, x, y, max);
  }
  function mark(x, y) {
    for (let i = 2; i >= 0; i--) {
      g.fillStyle = [orange, mint, white][i];
      g.beginPath();
      for (const [a, b] of [
        [0, 14],
        [31, 0],
        [62, 14],
        [31, 28],
      ])
        g.lineTo(x + a, y + b + 14 * i);
      g.closePath();
      g.fill();
    }
  }
  fill(0, 0, c.width, c.height, "#102328");
  mark(62, 51);
  label("Rollout Weight", 143, 93, 41, 700, white, 440);
  const example = mode !== "file";
  label(
    example
      ? labels.demo + "   /   " + labels.names[mode]
      : tr("本地统计   /   CODEX", "LOCAL STATISTICS   /   CODEX"),
    1376,
    91,
    29,
    650,
    mint,
    680,
    "right",
  );
  fill(64, 145, 1312, 2, "#3c5559");
  label(p, 55, 352, 159, 700, orange, 515);
  label(labels.main, 64, 427, 35, 650, white, 506);
  label(bytes(m.repeatBytes) + "  /  " + bytes(d.bytes), 64, 489, 32, 510, gray, 500);
  if (d.audio.count)
    label(
      tr(
        "重复次数 · 图片 " + num(d.images.repeats) + "　音频 " + num(d.audio.repeats),
        "Repeats · Images " + num(d.images.repeats) + " / Audio " + num(d.audio.repeats),
      ),
      64,
      542,
      24,
      600,
      mint,
      495,
    );
  const x = 608,
    y = 246,
    w = 766,
    h = 234;
  const colors = [orange, mint, slate];
  const names = zh ? ["重复编码", "首次编码", "其余字节"] : ["Repeated", "First seen", "Other bytes"];
  for (let i = 0; i < 3; i++) {
    const px = x + (i * w) / 3;
    fill(px, 193, 19, 19, colors[i]);
    label(names[i], px + 34, 212, 25, 600, white, w / 3 - 42);
  }
  for (let k = 0; k < 4; k++) fill(x, y + (h * k) / 3, w, 2, "#334f51");
  const big = Math.max(...d.bins.map((b) => b.bytes)),
    step = w / d.bins.length;
  d.bins.forEach((b, i) => {
    let edge = y + h;
    const start = x + i * step + Math.min(step * 0.12, 4),
      width = Math.max(1, step - 2 * Math.min(step * 0.12, 4));
    [b.bytes - b.first - b.repeat, b.first, b.repeat].forEach((v, k) => {
      const rise = (h * v) / big;
      fill(start, edge - rise, width, rise, colors[2 - k]);
      edge -= rise;
    });
    if (b.checkpoint) {
      g.fillStyle = white;
      g.beginPath();
      g.arc(x + (i + 0.5) * step, y + h + 15, 3, 0, 2 * Math.PI);
      g.fill();
    }
  });
  label(tr("文件起点", "Start of file"), x, 536, 23, 510, gray, 220);
  label(tr("●  压缩记录", "●  Checkpoint"), x + w * 0.5, 536, 23, 510, gray, 280, "center");
  label(tr("末尾", "End"), x + w, 536, 23, 510, gray, 160, "right");
  fill(64, 585, 1312, 2, "#3c5559");
  [m.count, m.unique, m.repeats, d.groups.checkpoint.count].forEach((value, i) => {
    label(num(value), 64 + i * 333, 680, 61, 700, white, 295);
    label(labels.facts[i], 64 + i * 333, 731, 28, 530, gray, 311);
  });
  fill(64, 785, 1312, 2, "#3c5559");
  const partial = d.groups.invalid.count || d.groups.other.count || m.excluded || d.imageReferences;
  const scope = partial
    ? tr("仅统计匹配的内嵌媒体", "Matched inline media only")
    : tr("按解压后的字节计算", "Share of logical bytes");
  label(
    scope + tr(" · 不能推算费用或可释放空间", " · No billing or savings estimate"),
    64,
    851,
    24,
    500,
    gray,
    833,
  );
  label("tryu-ai.github.io/rollout-weight", 1376, 851, 27, 650, mint, 460, "right");
}
function preview() {
  if (!last) return;
  postcard(last);
  by("reviewText").open = false;
  by("message").textContent = "";
  by("report").textContent =
    (last.mode === "file" ? "" : labels.demo + " / " + labels.names[last.mode] + "\n") +
    formatReport(last.data, zh ? "zh" : "en");
  by("review").showModal();
}
by("close").onclick = () => by("review").close();
by("export").onclick = preview;
// This fixed archive was built before the page loaded. It never reads scan data.
by("examplesZip").onclick = (e) => {
  const raw = atob(e.currentTarget.dataset.archive);
  const buf = Uint8Array.from(raw, (char) => char.charCodeAt(0));
  const a = node("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/zip" }));
  a.download = "rollout-weight-examples.zip";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
by("png").onclick = () => {
  by("card").toBlob((blob) => {
    if (!blob) {
      by("message").textContent = tr("无法生成图片。", "Could not create the image.");
      return;
    }
    const a = node("a");
    a.href = URL.createObjectURL(blob);
    a.download = "rollout-weight.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }, "image/png");
};
by("copy").onclick = async () => {
  const report = by("report").textContent;
  try {
    await navigator.clipboard.writeText(report);
    by("message").textContent = tr("已复制统计摘要。", "Summary copied.");
  } catch {
    by("reviewText").open = true;
    const r = document.createRange();
    r.selectNodeContents(by("report"));
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(r);
    by("message").textContent = tr("请手动复制选中的文字。", "Copy the selected text manually.");
  }
};
if (location.protocol === "file:") {
  const locale = document.querySelector("nav a[lang]");
  locale.href = document.querySelector('link[hreflang="' + locale.lang + '"]').href;
  locale.textContent += " ↗";
  by("offline").textContent = tr("当前为离线版", "Offline copy");
  by("offline").removeAttribute("download");
  by("offline").removeAttribute("href");
  by("offline").style.cursor = "auto";
}
by("choose").onclick = () => by("pick").click();
by("pick").onchange = () => {
  const f = by("pick").files[0];
  if (f) begin("file", f);
};
for (const action of actions) action.onclick = () => begin(action.dataset.case);
for (const id of ["clear", "cancel"])
  by(id).onclick = () => {
    reset();
    by("amount").textContent = "0%";
    by("choose").focus();
    by("status").textContent = tr("已清除本页统计。", "Results cleared.");
  };
for (const ev of ["dragover", "drop"]) window.addEventListener(ev, (e) => e.preventDefault());
const drop = by("drop");
drop.ondragover = (e) => {
  e.preventDefault();
  if (!worker) drop.classList.add("hovering");
};
drop.ondragleave = (e) => {
  if (!drop.contains(e.relatedTarget)) drop.classList.remove("hovering");
};
drop.ondrop = (e) => {
  e.preventDefault();
  drop.classList.remove("hovering");
  if (worker) return;
  const files = e.dataTransfer.files;
  if (files.length !== 1) return fail("one");
  begin("file", files[0]);
};
begin(location.hash === "#audio" ? "audio" : location.hash === "#distinct" ? "fresh" : "echo");
