# 两块表

[查一份日志](https://tryu-ai.github.io/rollout-weight/meters/zh/#mine) · [只填两个数](https://tryu-ai.github.io/rollout-weight/meters/zh/#pair) · [重现实验](https://tryu-ai.github.io/rollout-weight/meters/zh/) · [English](README.md)

[![两份记录的已用读数都是 12%、14%、18%。哪一组的主额度涨了 41 个点？](cover-zh.png)](https://tryu-ai.github.io/rollout-weight/meters/zh/)

**Codex 额度突然变化，先核对是不是在看同一组数字。** 单页离线使用。只有截图就填两个数，手上有文件可以直接核对日志。无需账号、凭据或上传。

### 最快的用法

1. [填两个读数](https://tryu-ai.github.io/rollout-weight/meters/zh/#pair)。同一时刻显示剩余 35% 和已用 65%，差值为零。[这份 63% 到 0% 的记录](https://github.com/openai/codex/issues/67082)里，前后重置日期不同，不能用来断定返还了 63 个百分点。
2. [点「试用虚构日志」](https://tryu-ai.github.io/rollout-weight/meters/zh/#mine)。10 条事件里有 18 个读数和 2 种额度标识。第 4、5 行都按五小时计，标识却变了。切换到「最大相邻升幅」，第 3、4 行从 13% 到 33%，差 20 个百分点。
3. 处理自己的记录时，先按「保存离线版」，断网打开。选择停止写入的单份 JSONL 本机副本。支持 gzip 和 Zstd。默认目录通常为 `~/.codex/sessions/` 或 `%USERPROFILE%\.codex\sessions\` 下的日期文件夹。云端、自定义路径及版本可能不同。不要选择配置、密钥或凭证。
4. 展开逐条读数，按文件顺序选 A 和 B。P 和 S 表示 `primary`、`secondary`，两者都不能直接等同于固定的周期长度。额外标识显示成「其他 1」等本文件内的编号，不可跨文件对号。
5. 预览 Markdown 摘要，默认隐藏绝对时间。即便勾选加入精确时间，也不含路径、原文、真实额度标识、账号、会话号或文件名。数字仍可能透露使用模式，公开前应检查。工具不负责发送或投稿。

### 计量边界

- 读取 `event_msg` 中的 `token_count`。一条记录里可以有两个周期，也可以完全没有百分比。缺失不会补零。[协议](https://github.com/openai/codex/blob/50c90d2e9294930c2a5ee77eb106498f1e2a096e/codex-rs/protocol/src/protocol.rs#L2779-L2789)允许已用比例超过 100%。
- 只有标识、位置、周期长度、档位字段、名称字段和下一次重置时间一致，且两端与中间记录均可核对时才列出差值。时间必须在重置前，按文件顺序精确到毫秒递增。会话标记、坏行、跳行、缺失和中途换表会打断比较。读数有回落时额外提示。「最大相邻升幅」只在每个位置的相邻可比事件里取最大值。较长时段总增幅可以更大。
- token 只算 `total_token_usage` 累计数之差。缓存输入包含在输入里，推理输出包含在输出里。数据缺失、计数器不自洽或中途回落时省略。客户端可能调整累计计数，不能直接折算费用。
- 日志不能证明是否切换账号、所有设备都在做什么、计费是否有误、或某项任务花掉多少。显示可能延迟、重复、取整。[官方使用说明](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits)提供真实账户的查询入口。手填例子按你确认的同一账号、额度和重置条件计算。

单行超过 8 MiB 时跳过并提示。压缩前后上限各 2 GiB，最多 60,000 个用量事件，标识表有上限。时间按带时区的 ISO 格式解析。压缩流须完整解码，文件应采用标准 Codex JSONL，同一对象不应有重名字段。读取、解码和计算都在本机。未添加统计、历史记录或上传接口。浏览器扩展、缓存、下载文件和主动点击的外部链接另行管理。

### 命令行和复现

在源码根目录运行。终端版使用 Node.js 26 测试，只读点名的一个本机文件。JSON 汇总包括事件数、同区间最大相邻正向变化和一个复核断点，优先显示额度标识变化。不写原始名称、路径和绝对时间。

```sh
node meters/report.cjs -- path/to/closed-copy.jsonl
node meters/tests/math.cjs
python3 meters/study/verify.py
python3 meters/build.py --check
```

[两版各 18 组](study/README.md) · [108 行实测](study/observations.csv) · [计算代码](src/core.js) · [浏览器测试](tests/browser.py) · [软件许可](../LICENSE) · [解码器说明](../NOTICE)

独立开源工具，与 OpenAI 无隶属关系。所有实验回复和响应头均为本地构造。
