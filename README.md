# dsh-progress-board-pro

[DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) 增强型实时工作进度面板（v3.0）：**开局短句大纲规范（`systemPrompt.section`）+ 碎片动作自动归组 + 简单任务零复读微大纲 + 右侧完整工作台 + Host 端守护**。

![工作进度面板预览](docs/preview.svg)

---

## 核心特性

- **开局第 0 秒短句大纲规范（Host `systemPrompt.section`）**：通过 DSH 原生系统提示注入服务在每轮第 1 步前生效，引导模型动工前优先调用 `todo_write` 规划 6–16 字的清晰阶段短句（覆盖复杂与简单任务），严禁输出「读取/编辑/注入/采集/探测/运行命令」等底层工具动作流水，且绝不污染聊天正文；检测到官方时间线插件接管 `todo_write` 时自动静默让位。
- **短句提炼与碎片自动归组**：自动剥离冗余编号（`1.`、`Step 2:`）及动作前缀（`编辑 ...：`、`并行 A：`）提炼清爽目标短句；遇到 6 条以上的细粒度动作清单时，自动折叠归组为 ≤4 个里程碑阶段，右侧工作台支持 **「大纲 / 明细」一键切换**。
- **简单任务零复读微大纲 / 单步聚焦**：无 `todo_write` 的极简回合绝不复读用户原话、绝不堆工具计数，自动展示清爽的 3 步微大纲（`理解任务目标 → 分析并处理当前任务 → 整理输出最终回复`），并在收到 `todo_write` 时零延迟切换；仅 1 项待办时展示专属单步聚焦卡。
- **双面分工、互不重复**：
  - **输入框上方折叠条**：极简实时进度条 + 精炼短句标题 + 折叠偏好本地记忆 + 一键跳转右侧完整面板。
  - **右侧边栏完整工作台（`开始 → 工作进度`）**：
    - 本轮智能总结 + 完成度 + **三态 KPI 指标**（已完成 / 进行中 / 待开始）+ 实时耗时与基于真实步速的 **ETA / 已超预估提示**；
    - 可点击跳转对应步骤的**分段进度条**；
    - **当前焦点与上下文接力卡**（`刚完成 → 当前执行 → 下一步`），支持多任务并行高亮；
    - **大纲 / 明细视图切换** + **状态筛选胶囊**（全部 / 进行中 / 待开始 / 已完成）+ 点击任意步骤（或按 `Space`）展开**内联详情检查器**；
    - 失败/阻塞标记识别（`⚠` / `✗` / `❌` / `阻塞：`）与回合中断提示；
    - 一键复制 **Markdown 进度报告** 或导出 **JSON 快照**；
    - **跨重启可恢复的 5 轮历史归档**（同时从 `localStorage` 与会话历史恢复，自动提炼每轮主题，支持单轮复制）。
- **动态稳定性与可选 Host 端守护（`index.js`）**：
  - 前端切会话自动隔离、活跃回合瞬态空投影抗闪屏、状态别名归一化、错误边界支持一键重试；
  - 后端零依赖守护：若跳过大纲连续执行 2 次工具，自动一次性提醒补齐 2–4 条短句大纲；久未同步状态时温和提醒；回合正常收尾时自动完成遗留未闭合项（严格避开中止、人工确认提问、排队续轮与未动工计划）。
- **原生主题与严格隐私**：100% 使用 DSH `--dsw-alias-*` 令牌适配浅色/深色主题与窄栏（≥260px）；零外部依赖、零网络请求、不展示工具名列表、不读取或翻译模型思考原文。

---

## 安装方式

> **兼容版本**：DSH `>= 0.2.2-rc.5`（已在桌面端 & Web 端 `0.2.2-rc.5` 实测通过），Node.js `>= 18`。

### 方式 1：直接从 GitHub 安装（推荐）

在 DSH 界面打开 **Plugins → Install / Add plugin**，直接填入：

```text
github:257687572qq-dev/dsh-progress-board-pro
```

或使用 DSH CLI（按实际使用的 profile 选择 `desktop` 或 `web`）：

```bash
# DSH 桌面端
dsh plugin --profile desktop add github:257687572qq-dev/dsh-progress-board-pro

# DSH Web 端
dsh plugin --profile web add github:257687572qq-dev/dsh-progress-board-pro
```

### 方式 2：从 GitHub Releases 下载 `.tgz` 离线安装包

前往本仓库 **Releases** 页面下载 `dsh-progress-board-pro-<version>.tgz`（无需解压）：

```bash
dsh plugin --profile desktop add ./dsh-progress-board-pro-3.0.0.tgz
```

或在 DSH 的 **Plugins → Add plugin** 中直接指向下载的 `.tgz` 路径。

### 方式 3：本地开发模式（`link:`）

```bash
git clone https://github.com/257687572qq-dev/dsh-progress-board-pro.git
dsh plugin --profile desktop add "link:$(pwd)/dsh-progress-board-pro"
```

> **注意**：`link:` 仅建议用于本地开发调试（修改 `client.js` 后刷新页面即生效）。**移动或删除源码目录会导致 DSH profile 解析失败**；日常稳定使用推荐方式 1 或方式 2。

安装完成后，在 **Plugins** 页面确认启用 `dsh-progress-board-pro`，重启 DSH 一次（或在已加载 Host 端后按 `Ctrl+R` 刷新），随后在右侧栏 **开始 → 工作进度** 打开面板。可在浏览器控制台输入 `window.__DSH_PROGRESS_BOARD` 确认已加载版本号。

---

## 常见问题与排查

### 1. Windows 桌面端安装插件报错 `Cannot find module '...\runtime\primary-runtime\dependencies\pnpm\bin\pnpm.mjs'`

- **原因**：部分 DSH Windows 桌面端安装包的 `resources\runtime\primary-runtime` 目录为空，导致宿主内置 `install_bundle` 无法调用 pnpm（非本插件问题）。
- **修复**：以管理员权限在 PowerShell 中将实际 runtime 目录链接过去，然后重新安装即可：
  ```powershell
  # 将 <DSH安装目录> 替换为你的实际路径
  New-Item -ItemType Junction `
    -Path "<DSH安装目录>\resources\runtime\primary-runtime" `
    -Target "$env:USERPROFILE\.dsh\dsh-runtimes\dsh-primary-runtime"
  ```

### 2. 卸载插件

在 **Plugins** 页面禁用或移除 `dsh-progress-board-pro`，或执行：

```bash
dsh plugin --profile desktop remove dsh-progress-board-pro
```

---

## 可调参数

### 前端配置（`client.js` 顶部常量）

| 常量 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `DOCK_ENABLED` | `true` | 是否同时在输入框上方显示轻量进度条；设为 `false` 仅保留右侧工作台 |
| `CELL_ID` | `'todo'` | 输入框上方槽位 ID（`'todo'` 替换内置清单，自定义 ID 则并排显示） |
| `SHOW_PREVIOUS` | `true` | 无新计划时是否保留上一轮大纲（标注 `上一轮`） |
| `DEFAULT_COLLAPSED` | `false` | 顶部栏首次默认是否折叠（点击后会记住个人偏好） |
| `COMPACT_LIMIT` | `22` | 顶部折叠态任务标题最大展示字符数 |
| `HISTORY_LIMIT` | `5` | 历史视图保留的最近轮次数 |
| `KEY_HINT_FROM` | `8` | 达到多少条步骤时显示键盘快捷键提示 |

### Host 端守护配置（可选，在 profile 的 `cordis.patch.yml` 覆盖）

```yaml
- id: progress-board
  config:
    outlinePolicy: true         # 设为 false 可关闭开局 systemPrompt.section 短句大纲规范
    guardEnabled: true          # 设为 false 可关闭 Host 端漏纲补救、进度提醒与自动收口
    rescueMissingOutline: true  # 跳过大纲执行工具后，是否一次性提醒补齐 2–4 条短句大纲
    rescueCallThreshold: 2      # 触发漏纲补救的工具调用次数阈值
    stepThreshold: 2            # 连续 N 步未更新未完成待办时温和提醒
    callThreshold: 4            # 累计 N 次工具调用未更新待办时温和提醒
    autoCompleteOnTurnEnd: true # 回合正常结束且执行过工具后，自动收口遗留未完成项
```

---

## 本地校验与开发

零构建步骤、零第三方依赖，仅需 Node.js ≥ 18：

```bash
npm test              # 87 项离线验收 + Host 守护与大纲规范单元测试
npm run audit         # CSS 零冗余类名审计
npm run check:release # 发布一致性闸门（包名 / patch / ModuleLoader / 版本 / 导出文件）
npm run pack:tgz      # 跑完发布闸门并生成可安装 .tgz 包
```

---

## 致谢与许可

本项目基于 [MIT License](LICENSE) 开源；详见 [NOTICE](NOTICE) 中对上游 `l3j3y3/dsh-progress-board` 及社区 MIT 项目的致谢声明。
