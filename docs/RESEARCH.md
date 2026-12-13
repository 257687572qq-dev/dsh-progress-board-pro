# DSH 进度插件调研与产品选择

2026-12-13 · 查阅项目公开说明和 DSH 本机安装包源码。本表比较公开设计，未对竞品执行同机性能、准确率或用户留存测试。

| 参照 | 已公开的做法 | 本版取舍 |
| --- | --- | --- |
| [官方 Timeline](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/experimental/timeline/README.md) | 多层任务树、权重、阻塞记录、定时报告。启用后默认替换 Todo，定时报告可能单独调用模型。 | 保留原生 Todo，显示条目数。只做当前面板的变化回看，避免额外生成报告。需要跨轮树形项目管理时官方方案更合适。 |
| [Progress Board](https://github.com/l3j3y3/dsh-progress-board) | 输入框迷你条，按会话开关进度工具与规则。 | 沿用双入口，选择服务级引导或只看进度。按会话启停策略仍有差距。 |
| [Progress Tree](https://github.com/sayzwx/dsh-progress-tree) | 三个工具维护任务树，可显示产物、阻塞和当前动向。 | 以已有待办和失败标记生成接续文本，无需额外工具。rc.3 可列出原生编辑回执中的路径，尚未核对最终文件。 |
| [Todo Progress Guard](https://github.com/D0ubleChess/dsh-todo-progress-guard) | 中途提醒，正常结束时替遗留项收口。 | 留下中途提醒，移除代勾。尤其保护「代码已写，测试还没跑」的真实状态。 |
| [Progress Reporter](https://github.com/baiyuscc13724-max/dsh-progress-reporter) | 约 60 秒没有可见文字后，在后续步骤边界提醒模型简报。 | 面板以清单变化为观察对象，90 秒提示只显示在本地。它与可独立关闭的 Host 同步提醒分开。 |
| [Progress Union](https://github.com/drscrewdriver/dsh-progress-union) | 进度、ETA 和压缩插件互通，提供服务、HTTP 和投影。 | 保留只读 v1 服务及 HTTP，UI 估时排除挂载前完成项。没有复制其编辑回执和多会话投影。 |

## 值得验证的差异

轻度用户在默认折叠的进度条上能看到当前任务。开发者可以从异常直达原文、导出含来源的 JSON。反复调整需求的用户可以看到任务重新打开，再把未完成项和已标记的阻塞原因一起复制。三类用户都不必维护第二份计划。

这些是产品假设。下一轮可各邀请 3 位用户，分别完成「找出当前步骤」「定位失败并说明原因」「中断后交给下一轮」。记录首次成功用时、误判完成次数、是否需要提示、下次是否主动再用。没有实测数据前不宣传效率倍数或市场领先。
