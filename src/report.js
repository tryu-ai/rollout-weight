// SPDX-License-Identifier: Apache-2.0
"use strict";
function formatReport(d, lang) {
  const z = lang === "zh",
    m = d.media,
    g = d.groups;
  const mib = (x) => (x === 0 ? "0" : x < 10486 ? "<0.01" : (x / 1048576).toFixed(2));
  const ratio = m.unique ? (m.count / m.unique).toFixed(2) + "×" : "—";
  return [
    "Rollout Weight · v2 · " + (z ? "本地扫描，未上传文件" : "local scan, no file upload"),
    z
      ? `逻辑大小 ${mib(d.bytes)} MiB，${d.lines} 行，识别 ${d.known} 行，格式异常 ${g.invalid.count} 行`
      : `Logical ${mib(d.bytes)} MiB · ${d.lines} lines · ${d.known} recognized · ${g.invalid.count} malformed`,
    z
      ? `压缩记录 ${g.checkpoint.count} 条，共 ${mib(g.checkpoint.bytes)} MiB。最长一行 ${mib(d.largest)} MiB`
      : `Checkpoints ${g.checkpoint.count} · ${mib(g.checkpoint.bytes)} MiB · largest line ${mib(d.largest)} MiB`,
    z
      ? `内嵌媒体载荷 ${m.count} 次，${m.unique} 种，重复 ${m.repeats} 次，平均 ${ratio}，最多 ${m.most} 次`
      : `Inline payloads ${m.count} · distinct ${m.unique} · repeats ${m.repeats} · mean ${ratio} · max ${m.most}`,
    z
      ? `媒体编码 ${mib(m.bytes)} MiB，重复 ${mib(m.repeatBytes)} MiB，其中替换历史占 ${mib(m.repeatHistoryBytes)} MiB`
      : `Encoded media ${mib(m.bytes)} MiB · repeated ${mib(m.repeatBytes)} MiB · of which in replacement history ${mib(m.repeatHistoryBytes)} MiB`,
    z
      ? `图片 ${d.images.count} 次，重复 ${d.images.repeats} 次（${mib(d.images.repeatBytes)} MiB）。音频 ${d.audio.count} 次，重复 ${d.audio.repeats} 次（${mib(d.audio.repeatBytes)} MiB）`
      : `Images ${d.images.count}, ${d.images.repeats} repeats (${mib(d.images.repeatBytes)} MiB) · audio ${d.audio.count}, ${d.audio.repeats} repeats (${mib(d.audio.repeatBytes)} MiB)`,
    z
      ? `达到最高出现次数的编码 ${m.tiedForMost} 种。替换历史中有内嵌媒体的压缩记录 ${m.historyRows} 条`
      : `Payloads at max frequency ${m.tiedForMost} · checkpoints with inline media in replacement history ${m.historyRows}`,
    z
      ? `未识别或空行 ${g.other.count + g.empty.count} 行。跳过的候选媒体字段 ${m.excluded} 个。`
      : `Unknown or blank ${g.other.count + g.empty.count} · excluded media candidates ${m.excluded}.`,
    ...(d.imageReferences
      ? [
          z
            ? `另有 ${d.imageReferences} 处图片文件引用，未获取或比较引用的图片。`
            : `Image file references: ${d.imageReferences}. No files fetched or IDs compared.`,
        ]
      : []),
    z
      ? "仅统计受支持字段内的编码。重复量不能推算请求、计费、可释放空间或故障原因。"
      : "Supported fields only. Repetition does not establish requests, charges, recoverable space or a cause.",
  ].join("\n");
}
if (typeof module !== "undefined" && module.exports) module.exports = { formatReport };
