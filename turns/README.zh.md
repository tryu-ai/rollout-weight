# 日志只记了一次，几次请求带上这张图？

[回放八组实测](https://tryu-ai.github.io/rollout-weight/turns/zh/) · [English](README.md) · [原始计数](observed.json) · [会话体检](../README.zh.md)

三轮对话，只有一轮附图。把同一张图放在第一轮、第二轮或第三轮，**每份日志都只记一次，本机接收端却分别在 3、2、1 次请求里收到这张图。** 因此，单看文件中图片写了几次，无法推断有多少次请求带图。

[![在第一轮、第二轮、第三轮附图，日志各记录一次，本机收到的带图请求为 3、2、1 次。](cover-zh.png)](https://tryu-ai.github.io/rollout-weight/turns/zh/)

## 实际观察

在 macOS 上运行 Codex CLI 0.159.2。A、B、C 分别是三张自制的 12 × 12 PNG。短横表示没有图。每一行使用独立临时目录。“同一会话”是第一轮后恢复同一个会话两次，“分开”是每轮另开会话。日志栏的斜线分隔不同文件。请求栏列出本机 HTTP 接收端实际收到的图片字段，顺序保持不变。

| 组别 | 会话 | 各轮新附 | 日志 | 请求 1 | 请求 2 | 请求 3 | 请求内图片字段合计 |
|---|---|---|---|---|---|---|---:|
| 首轮 | 同一会话 | A · – · – | A | A | A | A | 3 |
| 次轮 | 同一会话 | – · A · – | A | – | A | A | 2 |
| 末轮 | 同一会话 | – · – · A | A | – | – | A | 1 |
| 重复 | 同一会话 | A · A · A | AAA | A | AA | AAA | 6 |
| 换图 | 同一会话 | A · B · C | ABC | A | AB | ABC | 6 |
| 新开 | 分开 | A · A · A | A / A / A | A | A | A | 3 |
| 混合 | 分开 | A · B · AB | A / B / AB | A | B | AB | 4 |
| 无图 | 同一会话 | – · – · – | – | – | – | – | 0 |

对照[每轮都发 A](https://tryu-ai.github.io/rollout-weight/turns/zh/#repeat)和[每轮换图](https://tryu-ai.github.io/rollout-weight/turns/zh/#distinct)。两者的三次请求里都有六个图片字段，前者只有一种编码，后者有三种。[混合组](https://tryu-ai.github.io/rollout-weight/turns/zh/#mix)每份日志内都没有重复，[放在一起比较](../together/README.zh.md)才能看见两份重复。

## 方法与边界

[实验程序](tests/probe.py)用[生成器](../together/fixtures.py)制作三张 PNG。在本机收到的请求体 `input` 数组和客户端写出的 JSONL 文件中，分别找 `input_image` 对象并比对完整编码。程序核对会话是否真的延续、文件数、单份和多份读取结果。公开记录只含 A、B、C 标记、实验配置和自制图片的哈希值。这里没有任何原始请求或会话文件。

本机测试服务用固定文字和模拟的用量字段结束每轮。**没有使用线上模型。** 由此无法推断真实服务收到的内容、缓存、用量、费用、删除后果或模型看到了什么。更换客户端、传输方式、会话设置、压缩策略或文件上传方式都可能改变结果。文件引用可以没有内嵌图片，单份和多份工具都会另列 `imageReferences` 次数。[统计规则](../METHOD.md)

## 无需客户端即可复算

在仓库根目录用 Python 3.10 及以上版本运行，无需账号或密钥。

```sh
python3 -I turns/build.py --check
```

检查[汇总 JSON](observed.json)和三张图片的哈希、八组记录的字段序列，以及两份离线页的完整字节。此步骤只复核已发布的数据。网页用汇总记录回放，不会运行客户端或选择用户的文件。去掉 `--check` 可重建页面。另有使用 Python Playwright 的[网页测试](tests/browser.py)和[封面生成器](tests/cover.py)。

## 可选的独立复现

这一步会真正启动客户端。先审阅脚本。只适用于有 `sandbox-exec` 的 macOS 测试环境，命令搜索路径中需要 Node.js 24 或更高版本。需要已有且可信的 **0.159.2 原生可执行文件**，不要传包管理器的启动脚本。版本不同会停止。使用空白临时目录、只读客户端沙箱和本机测试服务，限制客户端只能向本机测试端口发起网络连接。无需密钥或历史会话。请用干净的测试环境和新的输出文件名。

```sh
python3 -I turns/tests/probe.py --codex-bin /path/to/trusted/native/codex > replay-new.json
python3 -I turns/build.py --check --verify replay-new.json
```

新结果会与公开记录逐字节核对。出现差异应先查原因。请勿公开任何原始会话内容。独立开源项目，采用 [Apache 2.0](../LICENSE)。
