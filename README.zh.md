# Rollout Weight · Codex 会话文件体检

**一个会话为什么能占好几个 GB？** 选一份文件，看里面有多少重复的图片或音频编码，多少工具返回，哪些压缩记录保留了相同内容。无需安装，日志在本机只读处理。

[直接使用](https://tryu-ai.github.io/rollout-weight/zh/) · [English](README.md) · [统计口径与复现](METHOD.md)

**先试小模型，划算吗？** [看 288 条表单](https://tryu-ai.github.io/rollout-weight/fallback/zh/)，在一种价格假设下，账单少了 23%，答对一条贵 37%。[换 576 组商品检索试试](https://tryu-ai.github.io/rollout-weight/fallback/zh/#market)，或[在本机核对 CSV](https://tryu-ai.github.io/rollout-weight/fallback/zh/#mine)。附 [Qwen3 逐次实验及命令行](fallback/README.zh.md)。

**额度突然变了？** [核对两个读数](https://tryu-ai.github.io/rollout-weight/meters/zh/#pair)，或[查一份本地日志](https://tryu-ai.github.io/rollout-weight/meters/zh/#mine)。看哪里换了额度标识、重置时间，或漏了记录。两版客户端的[108 次本机固定回复](meters/study/README.md)解释了为什么只看已保存的读数，可能看不到另一组额度发生的变化。[离线与命令行](meters/README.zh.md)

**会话卡住了？** [读出最近的消息](https://tryu-ai.github.io/rollout-weight/last/zh/)。选一份已停止写入的本地日志，查一句旧话，勾选几条整理成可删改的纯文本。示例最后一行已损坏，前面三条仍能读出。原文可能含隐私，请先保存离线版。[支持范围与限制](last/README.zh.md)

**日志只记一次，几次请求带图？** [切换八组实际记录](https://tryu-ai.github.io/rollout-weight/turns/zh/)。把图附在第一、二、三轮，三份日志都只写一次，本机服务却分别收到 3、2、1 次带图请求。客户端为 0.159.2，使用固定回复，没有线上调用。[复现方法与限制](turns/README.zh.md)

**有好几份日志？** [把它们放在一起查重](https://tryu-ai.github.io/rollout-weight/together/zh/)。试试第一组，三份各自都没有重复，合起来却有 36 次图片写入、24 份重复。[命令行、独立复算与限制](together/README.zh.md)

[![两个一样大的合成会话，各有 52 次内嵌图片写入。一个重复了 43 次，另一个完全不重复。](cover-zh.png)](https://tryu-ai.github.io/rollout-weight/zh/)

## 先试 15 秒，不需要自己的日志

依次点 **图片重复** 和 **都不同**。两份文件都是 41 行、52 个图片字段，连文件大小都一样，橙色柱子却消失了。再点 **工具输出**，看大段工具返回会是什么样。四个示例都由网页在本机生成，里面只放测试字符串。

试试[音频重复](https://tryu-ai.github.io/rollout-weight/zh/#audio)。同样是 847.31 KiB，同样重复 43 次，这次 8 个图片编码全都不同，重复的是一段出现了 44 次的音频。查看两类媒体的明细，无需播放或显示媒体内容。

**测自己的读取工具。** 在前三个示例中，点图表下方的“下载三份合成日志与标准答案”。离线也可用。把 ZIP 里的三个 JSONL 分别交给你的工具，和 `expected.json` 对比。三个文件都恰好是 867,645 字节，但图片和音频的重复次数分别是 43/0、0/0 和 0/43。音频示例里第二张图片和音频的编码字符串完全相同，统计时仍要按种类分开。包里只有固定的测试数据和说明，不会加入你选的文件。也可以在源码目录用 `python3 examples.py samples.zip` 生成。

1. 日志可能包含私密信息。先点 **保存离线版**，断网后用信任的新版浏览器打开。单个网页已内置解码器。也可检查源码后使用命令行版。
2. 选一份已经停止写入、你有权检查的 `rollout-….jsonl`、`.jsonl.zst` 或 `.jsonl.gz` 文件。有些客户端按日期保存在 `~/.codex/sessions/` 或 `%USERPROFILE%\.codex\sessions\`。如果自定义了 `CODEX_HOME`，从该目录查找。无需提交文件或提供登录信息。
3. 点柱子或按方向键，核对最重的行段。白点表示含上下文压缩记录。表格把每行只算一次，图片可能就在这些行中。
4. 点 **预览分享卡**，先看统计图和文字摘要，再决定是否保存或复制。文件大小、次数和分布本身也可能敏感。

**请保留原始文件。** 统计结果不能证明给模型发了几次、花了多少钱、卡顿原因或能安全释放多少空间。恢复会话、创建分支可能仍需要这些记录。压缩文件在磁盘上的大小可能远小于逻辑大小。

## 命令行

在仓库目录使用 Node.js 24 或更新版本，无需安装 npm 依赖。第一行直接用小型合成数据试跑，后面几行请换成自己的文件路径。

```sh
node tests/scale.cjs | node weigh.cjs --zh -
node weigh.cjs --zh -- ./example.jsonl.zst
node weigh.cjs --zh -- ./example.jsonl
node weigh.cjs --json -- ./example.jsonl.gz
```

命令行按扩展名判断压缩格式，压缩管道输入请指定 `--zstd -` 或 `--gzip -`。网页读取文件头。`rollout-weight/2` 版 JSON 含按行分组的统计。`images` 和 `audio` 分别记录图片和音频，`media` 记录合计。正常完成返回 0，输入或运行出错返回 2，没有可识别记录返回 3，存在格式异常行时输出部分统计并返回 4。请留意未识别记录和跳过的字段。

## 如何复验大文件

一位用户在 [Codex 问题报告](https://github.com/openai/codex/issues/67805)里提到了约 2.7 GiB 的文件和 3,324 次内嵌图片。另有[工具输出和压缩记录过大](https://github.com/openai/codex/issues/24948)的反馈。这里从零生成测试字符串，刻意匹配前一份报告里的几项数字，没有使用当事人日志，不能据此确认故障或成因。

```sh
node tests/scale.cjs --large | node weigh.cjs --json -
```

这个管道生成 2,899,180,563 个字节，其中一行超过 133 MiB。应读出 **66 种编码、3,258 次重复、133 条压缩记录，7 种编码各出现 134 次**。样本重复度极高，压缩率没有代表性。详细计数和限制见[方法说明](METHOD.md)。

另有用户[描述过 WAV 和 PNG 同时重复](https://github.com/openai/codex/issues/67674)。用 `node tests/mixed.cjs | node weigh.cjs --zh -` 可测试图像和音频各占多少。生成器加 `--large` 后会产生超过 14 GB 的逻辑数据，建议用管道。混合样本的大小分配完全是人为构造，详见[测试说明](METHOD.md)。

## 隐私与边界

在支持的字段中，按文件顺序判断首次出现。对图片和音频分别比较编码长度和分块 SHA-256 指纹，不还原像素或声音。相同画面经过重新编码后可能不匹配。仅读取用户选择的单个文件，不扫描目录，不发送遥测，不持久保存结果。浏览页面或点外链仍有正常的联网请求。清除结果会终止读取线程，不能保证立即擦除物理内存。请使用可信的环境，勿分享原始日志。

[解码器的构建过程](codec/README.md) · [如何用合成数据反馈](CONTRIBUTING.md)

独立开源项目，与 OpenAI 无隶属关系。原创部分使用 [Apache 2.0](LICENSE)，内置的 Zstandard 解码器同时保留 [BSD 许可证](codec/ZSTD-LICENSE)。
