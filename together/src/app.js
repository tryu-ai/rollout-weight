// SPDX-License-Identifier: Apache-2.0
const zh = document.documentElement.lang.startsWith("zh"),
  t = (a, b) => (zh ? a : b),
  $ = (id) => document.getElementById(id);
const set = (id, s) => ($(id).textContent = s);
const hide = (id, value = true) => ($(id).hidden = value);
const num = (n) => n.toLocaleString("en-US");
function fileSize(n) {
  let k = 0;
  while (n >= 1024 && k < 4) {
    n /= 1024;
    k++;
  }
  return n.toFixed(k ? 2 : 0) + " " + ["B", "KiB", "MiB", "GiB", "TiB"][k];
}
function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function save(content, mime, name) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = el("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
const warnings = {
  selection: t("请选择 2 至 512 份文件。", "Select 2 to 512 files."),
  empty: t("含空文件，请检查选择范围。", "An input is empty. Check your selection."),
  changed: t(
    "文件变化或读取不完整。请使用停止写入的副本。",
    "File changed or incomplete. Use closed files.",
  ),
  unknown: t(
    "至少一份文件没有可识别的记录，整组未出结果。",
    "At least one file has no recognized records. No group report produced.",
  ),
  limit: t(
    "超过大小、匹配数或指纹限制。请减少选择范围。",
    "Size, match or fingerprint limit reached. Try fewer inputs.",
  ),
  crypto: t(
    "浏览器不支持所需的 SHA-256。请使用最新浏览器。",
    "SHA-256 unavailable. Use a current browser.",
  ),
  compressed: t("压缩格式与文件扩展名不符。", "Compression does not match an expected extension."),
  zstd: t(
    "无法完整解压 Zstd 文件，请检查内容和窗口大小。",
    "Could not decode Zstd. Check the file and window size.",
  ),
  gzip: t("Gzip 读取不完整或当前浏览器不支持。", "Could not fully read Gzip in this browser."),
  worker: t("浏览器无法运行本机工作线程，请尝试命令行。", "Worker unavailable. Try the CLI."),
  count: t("计数核对失败，未提供部分结果。", "Count check failed. No partial report produced."),
  read: t(
    "读取失败。请检查文件、权限和格式。",
    "Could not read the input. Check permissions and format.",
  ),
};
function run(files, ok, fail, progress) {
  let job,
    url,
    done = false;
  function close() {
    done = true;
    if (job) job.terminate();
    if (url) URL.revokeObjectURL(url);
    files = [];
  }
  function error(code) {
    if (done) return;
    close();
    fail(warnings[code] || warnings.read);
  }
  try {
    url = URL.createObjectURL(new Blob([$("worker").textContent], { type: "text/javascript" }));
    job = new Worker(url);
    job.onerror = (e) => {
      e.preventDefault();
      error("worker");
    };
    job.onmessageerror = () => error("worker");
    job.onmessage = async (e) => {
      if (done) return;
      const d = e.data;
      if (d.kind === "ok") {
        close();
        ok(d.data);
        return;
      }
      if (d.kind === "error") {
        error(d.code);
        return;
      }
      if (d.kind === "progress") {
        if (progress) progress(d);
        return;
      }
      const { index, from, to } = d;
      if (
        d.kind !== "pull" ||
        ![index, from, to].every(Number.isSafeInteger) ||
        index < 0 ||
        index >= files.length ||
        from < 0 ||
        to <= from ||
        to > files[index].size ||
        to - from > 1048576
      )
        return error("read");
      try {
        const buf = await files[index].slice(from, to).arrayBuffer();
        if (done) return;
        if (buf.byteLength !== to - from) return error("changed");
        job.postMessage(buf, [buf]);
      } catch {
        error("changed");
      }
    };
    const data = files.map((f) => ({
      size: f.size,
      expects: /\.gz$/i.test(f.name || "") ? "gzip" : /\.zst(d)?$/i.test(f.name || "") ? "zstd" : null,
    }));
    job.postMessage(data);
  } catch {
    queueMicrotask(() => error("worker"));
  }
  return close;
}
let demoCancel;
const buttons = [...document.querySelectorAll("[data-sample]")];
function showDemo(key) {
  if (demoCancel) demoCancel();
  buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sample === key)));
  const layout = DEMOS.layout[key];
  const seen = new Set(),
    parts = { unique: 0, within: 0, across: 0 };
  const rows = layout.map((v, i) => {
    const row = el("div", undefined, "fileRow"),
      local = new Set();
    row.append(el("b", "ABC"[i]));
    const tiles = el("div", undefined, "tiles");
    for (const id of v) {
      const cls = local.has(id) ? "within" : seen.has(id) ? "across" : "unique";
      seen.add(id);
      local.add(id);
      parts[cls]++;
      tiles.append(el("span", String(id + 1).padStart(2, "0"), cls));
    }
    row.append(tiles);
    return row;
  });
  $("matrix").replaceChildren(...rows);
  const fixtures = layout.map((v) => new Blob([DEMOS.prefix, ...v.map((id) => DEMOS.lines[id])]));
  set("before", "…");
  set("after", "…");
  set("explain", t("正在复算三份样例…", "Checking three fixtures…"));
  const failed = (s) => {
    set("explain", s);
    set("before", "–");
    set("after", "–");
  };
  demoCancel = run(
    fixtures,
    (r) => {
      const m = r.images;
      if (
        m.count !== 36 ||
        parts.within !== m.within ||
        parts.unique !== m.distinct ||
        parts.across !== m.across ||
        r.stored !== 3 * 9925 ||
        m.bytes !== 36 * 684 ||
        r.invalid ||
        r.imageReferences ||
        r.unclassified
      )
        return failed(warnings.count);
      set("before", num(m.within));
      set("after", num(m.across + m.within));
      const head = el(
        "h3",
        t(
          "36 次写入，" + m.distinct + " 种图片编码。",
          "36 writes, " + m.distinct + " distinct images.",
        ),
      );
      const body = el(
        "p",
        key === "separate"
          ? t(
              "每张图都只出现一次。文件仍然一样大。",
              "Every image appears once. File sizes have not changed.",
            )
          : key === "shared"
            ? t(
                "每份内部都没有重复。B 和 C 用的 12 张图，在 A 里都能找到。放一起多出 24 份。",
                "No repeats within any file. Every image in B and C also occurs in A. That adds 24 copies.",
              )
            : t(
                "每份有 6 次内部重复，共 18 次。各文件每种只计一次后，跨文件又多出 6 份。",
                "Six repeats per file give 18. Keeping one of each per file leaves 6 more across files.",
              ),
      );
      $("explain").replaceChildren(head, body);
    },
    failed,
  );
}
buttons.forEach((b) => (b.onclick = () => showDemo(b.dataset.sample)));
$("fixtures").onclick = () =>
  save(
    Uint8Array.from(atob($("fixtures").dataset.pack), (c) => c.charCodeAt(0)),
    "application/zip",
    "rollout-overlap-examples.zip",
  );
function metric(label, value, hint, cls) {
  const n = el("div", undefined, cls);
  n.append(el("span", label), el("b", num(value)), el("small", hint));
  return n;
}
function field(a, label) {
  const panel = el("div", undefined, "panel");
  panel.append(el("h4", label));
  const dl = el("dl");
  for (const [key, n] of [
    [t("出现次数", "Occurrences"), a.count],
    [t("不同编码", "Distinct payloads"), a.distinct],
    [t("文件内重复", "Within files"), a.within],
    [t("跨文件新增重复", "Additional across files"), a.across],
    [t("多份都有的种类", "In multiple files"), a.shared],
    [t("每份都有的种类", "In every file"), a.inEveryFile],
    [t("同一种最多涉及文件数", "Widest reach in files"), a.maxFiles],
    [t("同一种最多出现次数", "Most copies of one"), a.most],
    [t("文件内重复字符", "Repeated chars within"), a.withinBytes],
    [t("跨文件新增重复字符", "Extra chars across"), a.acrossBytes],
  ]) {
    dl.append(el("dt", key), el("dd", num(n)));
  }
  panel.append(dl);
  return panel;
}
function paint(r) {
  const a = r.media;
  const unit = (n) => num(n) + t(" 个编码字符", " encoded chars");
  $("totals").replaceChildren(
    metric(t("每种只计一次", "Distinct in set"), a.distinct, unit(a.distinctBytes), "unique"),
    metric(t("文件内重复", "Within files"), a.within, unit(a.withinBytes), "within"),
    metric(t("跨文件新增重复", "Additional across files"), a.across, unit(a.acrossBytes), "across"),
  );
  $("panels").replaceChildren(field(r.images, t("图片", "Images")), field(r.audio, t("音频", "Audio")));
  const recap = t(
    "匹配到 " +
      num(a.count) +
      " 次，共 " +
      num(a.bytes) +
      " 个编码字符。其中 " +
      num(a.sharedCount) +
      " 次在其他文件也有匹配，共 " +
      num(a.sharedBytes) +
      " 个字符。",
    num(a.count) +
      " matches, " +
      num(a.bytes) +
      " encoded characters. " +
      num(a.sharedCount) +
      " occurrences also have a match in another file, covering " +
      num(a.sharedBytes) +
      " characters.",
  );
  const note = a.count
    ? t("重合范围不另加到下面三项。", "Do not add that overlap to the three parts below.")
    : t("无法由此排除文件引用和其他媒体。", "This cannot rule out references or other media.");
  set("scope", recap + " " + note);
  const warning = !!(
    r.imageReferences ||
    r.noMatches ||
    r.other ||
    r.invalid ||
    r.excluded ||
    r.unclassified
  );
  const details = el("div", undefined, warning ? "attention" : "");
  const caption = t(
    "共 " +
      num(r.lines) +
      " 行，识别 " +
      num(r.known) +
      " 行，未识别 " +
      num(r.other) +
      " 行，格式错误 " +
      num(r.invalid) +
      " 行，空白 " +
      num(r.blank) +
      " 行。",
    num(r.lines) +
      " lines. " +
      num(r.known) +
      " recognized, " +
      num(r.other) +
      " unknown, " +
      num(r.invalid) +
      " invalid, " +
      num(r.blank) +
      " blank.",
  );
  const gaps = t(
    "无匹配的文件 " +
      r.noMatches +
      " 份，排除的内嵌编码 " +
      num(r.excluded) +
      " 个，其他未分类候选字符串 " +
      num(r.unclassified) +
      " 个。",
    "Files without matches " +
      r.noMatches +
      ". Excluded data URLs " +
      num(r.excluded) +
      ". Other unclassified candidate strings " +
      num(r.unclassified) +
      ".",
  );
  details.append(
    el("b", warning ? t("先检查覆盖范围", "Check coverage first") : t("统计范围", "Coverage")),
    el("p", caption + " " + gaps),
  );
  if (r.imageReferences)
    details.append(
      el(
        "p",
        t(
          "另有 " +
            num(r.imageReferences) +
            " 处图片文件引用。只统计了引用次数，未获取或比较这些图片。",
          "Image file references: " +
            num(r.imageReferences) +
            ". Only occurrences were counted. No files were fetched or compared by ID.",
        ),
        "refs",
      ),
    );
  if (warning && (r.noMatches || r.unclassified || r.invalid || r.other || r.excluded))
    details.append(
      el(
        "p",
        t(
          "未识别的行和字段没有参与媒体比较。未分类字符串可能是路径、网址或其他内容。读数不能代表未选和未匹配的部分。",
          "Unknown lines and unmatched fields do not contribute. Unclassified strings may be paths, URLs or other content. Results cover matched fields in the selection only.",
        ),
      ),
    );
  $("coverage").replaceChildren(details);
  $("download").onclick = () =>
    save(JSON.stringify(r, null, 2) + "\n", "application/json", "rollout-overlap.json");
  hide("result", false);
}
let pending = [],
  stop = null;
function reset() {
  if (stop) stop();
  stop = null;
  pending = [];
  $("pick").value = "";
  $("download").onclick = null;
  for (const k of ["totals", "coverage", "panels", "scope", "status", "error"]) $(k).replaceChildren();
  for (const k of ["result", "progress", "begin", "clear", "error"]) hide(k);
  $("progress").value = 0;
  set("clear", t("清空", "Clear"));
}
function showError(note) {
  reset();
  set("error", note);
  hide("error", false);
  set("status", t("没有生成汇总。", "No group report produced."));
}
$("clear").onclick = () => {
  reset();
  set("status", t("文件选择和结果已清空。", "Selection and results cleared."));
  $("choose").focus();
};
$("choose").onclick = () => $("pick").click();
$("pick").onchange = () => {
  const all = Array.from($("pick").files);
  if (!all.length) return;
  reset();
  if (all.length < 2 || all.length > 512) return showError(warnings.selection);
  if (all.some((f) => !f.size)) return showError(warnings.empty);
  const sum = all.reduce((n, f) => n + f.size, 0);
  if (all.some((f) => f.size > 64 * 1024 ** 3) || sum > 512 * 1024 ** 3)
    return showError(warnings.limit);
  pending = all;
  set(
    "status",
    t(
      "已选 " +
        all.length +
        " 份，共 " +
        fileSize(sum) +
        "。尚未读取内容。请排除同一份文件的多个副本。",
      all.length +
        " selected, " +
        fileSize(sum) +
        ". Contents have not been read. Exclude copies of the same file.",
    ),
  );
  hide("begin", false);
  hide("clear", false);
  $("begin").focus();
};
$("begin").onclick = () => {
  if (stop || !pending.length) return;
  hide("begin");
  hide("progress", false);
  set("clear", t("取消", "Cancel"));
  $("clear").focus();
  set("status", t("开始在本机复核…", "Starting local check…"));
  const n = pending.length;
  stop = run(
    pending,
    (r) => {
      reset();
      set(
        "status",
        t(
          "已复核 " +
            r.files +
            " 份。文件合计 " +
            fileSize(r.stored) +
            "，解压后 " +
            fileSize(r.bytes) +
            "。",
          r.files +
            " compared. File sizes total " +
            fileSize(r.stored) +
            ", " +
            fileSize(r.bytes) +
            " after decompression.",
        ),
      );
      hide("clear", false);
      paint(r);
    },
    showError,
    ({ index, total, amount }) => {
      const percent = Math.min(99, Math.floor((100 * amount) / total));
      $("progress").value = percent;
      set(
        "status",
        t(
          "正在读取第 " + (index + 1) + " / " + n + " 份，已读输入 " + percent + "%。",
          "Reading file " + (index + 1) + " of " + n + ". " + percent + "% of input read.",
        ),
      );
    },
  );
  pending = [];
};
for (const type of ["drop", "dragover"]) window.addEventListener(type, (e) => e.preventDefault());
window.addEventListener("pagehide", () => reset());
if (location.protocol === "file:") {
  hide("offline");
  $("other").href = "https://tryu-ai.github.io/rollout-weight/together/" + (zh ? "" : "zh/");
  $("other").append(" ↗");
}
function openSample() {
  const k = location.hash.slice(1);
  if (["both", "shared", "separate"].includes(k)) showDemo(k);
}
window.addEventListener("hashchange", openSample);
if (["both", "separate"].includes(location.hash.slice(1))) openSample();
else showDemo("shared");
