# Rollout Weight · 多份文件一起查重

[试试三份日志](https://tryu-ai.github.io/rollout-weight/together/zh/) · [English](README.md) · [只查一份](../README.zh.md)

**每份日志有 12 张图，逐份看都没重复。三份放在一起呢？** 第一组多出 24 份，第二组一份都没多。六个文件的字节数完全相同。

[![三份日志中的 12 张图只有顺序不同。逐份看没有重复，合起来多出 24 份。](cover-zh.png)](https://tryu-ai.github.io/rollout-weight/together/zh/)

有人报告[多份会话里保留了相同媒体](https://github.com/openai/codex/issues/35470)，还有人遇到[几份相关文件都很大](https://github.com/openai/codex/issues/42518)。先查清选定文件里的编码到底有没有重合，再决定要排查哪一份。我们没有接触报告者的日志。这里的结果无法证明谁复制了谁、模型看到了什么、如何计费或哪些文件可以删除。

## 不用自己的文件，先验证工具

点 **下载三组样例与答案**，解压后一次选同一组里的三份 JSONL。每份 9,925 字节，内嵌 12 张真实可解码的 12 × 12 PNG。`shared` 和 `separate` 的第一份完全相同，作为对照。日志为合成记录，请勿用它恢复会话。

| 组别 | 写入次数 | 不同编码 | 文件内重复 | 各文件先去重后仍多出的份数 | 在别的文件有匹配的全部写入 |
|---|---:|---:|---:|---:|---:|
| [同一批图](https://tryu-ai.github.io/rollout-weight/together/zh/) | 36 | 12 | 0 | 24 | 36 |
| [全都不同](https://tryu-ai.github.io/rollout-weight/together/zh/#separate) | 36 | 36 | 0 | 0 | 0 |
| [两种重复](https://tryu-ai.github.io/rollout-weight/together/zh/#both) | 36 | 12 | 18 | 6 | 18 |

一种编码写了 *n* 次，分布在 *f* 个文件中。全局留一份，文件内部多出 *n − f* 份，各文件先去重后跨文件再多出 *f − 1* 份。三者相加正好是 *n*。最后一列单看。例如同一张图在两份文件里各写了 100 次，200 次都能在另一份找到匹配，分解为 **1 + 198 + 1**。文件顺序不影响这些数字。

## 在本机复核自己的记录

1. **存离线版**，断网后用信任的新版浏览器打开 HTML。只选 2 至 512 份有权检查、已停止写入的 Codex 会话。不扫描目录，浏览器也无法可靠识别硬链接、手工备份和漏选文件，每份仅选一个副本。
2. 点 **开始比较**，分开看图片、音频和覆盖范围。结果不完整时，先检查未知行、未支持的编码、外部引用或仍在写入的文件。要定位行段和压缩记录可再用[单文件版](https://tryu-ai.github.io/rollout-weight/zh/)。
3. 可导出只含格式版本与汇总计数的 JSON。数量和大小也可能敏感，分享前请检查。请勿公开真实日志、路径或含私密信息的截图。任务结束或取消时会终止工作线程。应用不持久保存日志，不打开记录里的链接。访问网站、主动点击链接、浏览器扩展、系统选择器和下载历史由本机和浏览器管理。

### 命令行

用 Node.js 24 或更高版本，在项目根目录运行，无需安装 npm 包。`--` 后面都按文件名处理。路径可能进入命令历史或被本机其他进程看到。

```sh
node together/compare.cjs --zh -- a.jsonl b.jsonl.gz c.jsonl.zst
node together/compare.cjs --json -- a.jsonl b.jsonl.zst
```

只接受显式列出的普通文件。命令行检查重复文件标识和文件元数据变化。请在可信文件系统中使用已停止写入的文件。退出码 **0** 表示完成，**4** 表示已生成报告但跳过了格式异常行，**2** 表示没有可用报告。即使返回 0，也请检查 `noMatches`（未匹配到媒体的文件数）、`other`（未知记录行数）、`excluded`（略过的媒体候选）和 `unclassified`（其他候选字符串，可能含文件引用）。任一文件没有一条能识别的记录，整组停止。

另列 `imageReferences`，表示 `input_image` 对象具有非空字符串 `file_id` 的出现次数，不计入内嵌编码，不按编号比较或导出编号。[请求实验](../turns/README.zh.md)还展示了日志次数与请求次数的差别。

### 怎么读结果

- [解析规则](../METHOD.md)覆盖已识别记录 `payload` 里的 `image_url`、`audio_url` 和 `images` 数组直接包含的字符串。对支持的数据网址，按媒体类别、JSON 反转义后的 Base64 长度和有序的分块 SHA-256 摘要匹配。同一类别内不区分 MIME 子类型。转码或改变填充都可能导致不匹配。工具不解码验证媒体内容。
- `stored` 是所选文件的字节总数，顶层 `bytes` 是解压后的总字节。`images`、`audio` 和 `media` 里的各项字节数统计 Base64 字符数，反转义后每个占一个 ASCII 字节。不能把它当作实际图像、音频或可释放的磁盘空间。
- `shared` 是至少出现在两份文件中的编码种类数。`sharedCount` 和 `sharedBytes` 覆盖这些编码的**全部**写入。`inEveryFile` 要求每份所选文件都有。`most` 和 `maxFiles` 分别是最大出现次数和最大覆盖文件数，可能来自不同编码。
- 解压前后均要求单份不超过 64 GiB，整组不超过 512 GiB。每份最多匹配一百万次，单行最多五万个候选。整组最多二十万个不同的键，键总长度不超过 50,331,648 字符。Zstd 窗口最多 32 MiB。大文件耗时可能较长，内存取决于不同编码的种类与大小，建议先试一小组。

## 自己复算

在项目根目录用 Python 3.10 以上和 Node.js 执行。样例包请选择尚不存在的输出文件名。验证脚本和压力测试另需本机 `zstd` 命令。[独立 Python 计数器](tests/verify.py)在已知的小样本上直接比较完整字符串，覆盖生成的 WAV、PNG、混合压缩、未分类字段和坏行。

```sh
python3 together/fixtures.py examples.zip
node --test tests/scan.cjs together/tests/check.cjs
python3 together/tests/verify.py
python3 together/tests/scale.py
python3 build.py --check
python3 together/build.py --check
```

修改共享代码后，分别去掉 `--check` 重建页面。不同环境的 ZIP 压缩结果可能有差异，解压后请用 `expected.json` 核对 JSONL 的哈希值。已安装 Python Playwright 和对应引擎时，运行 `python3 together/tests/browser.py --engine webkit`，或替换成 `firefox`、`chromium`。测试从本机网页保存离线副本，断网检查导出、取消、键盘操作、失败处理和布局。[封面脚本](tests/cover.py)使用相同的样例。

### 可选的大规模测试

默认测试仅 8 MiB。只有确定要处理 **417,000,000,000 个逻辑字节** 时才运行 `python3 together/tests/scale.py --full`。它构造 143 份文件，每份都有 1,049 个相同的人工 Base64 字符串。用 Node 26 和 Zstd 1.5.7 实测，压缩后共 56,712,942 字节，得到 **150,007 = 1 + 149,864 + 142**。这段测试字符串极容易压缩，不能解码成真实图片。它仅检查单种编码下命令行版的流式处理能力，不能推断实际目录大小、浏览器性能或日常读取速度。

独立开源项目，采用 [Apache 2.0](../LICENSE)，附 [Zstandard 解码器声明](../codec/ZSTD-LICENSE)。
