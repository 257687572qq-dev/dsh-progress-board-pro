# 设计任务：DSH「实时工作进度」右侧栏面板 UI 重做

> 把这份文件整份交给设计/实现型 agent。它自带全部上下文，不需要读取其它对话记录。

## 0. 你的角色与目标

你是一名资深产品设计师 + 前端实现者。目标：**重做 DSH 右侧栏里的「工作进度」面板视觉与信息层级**，产出可直接落地的代码（React `createElement` + 一段 CSS 字符串），要求 **美观、清晰、实用**，并与宿主应用的视觉语言一致。

不改变产品范围：它只显示"智能体的任务规划与进度"，不显示模型思考内容，不发任何网络/模型请求。

## 1. 背景

- 宿主是 **DeepSeek Harness（DSH）** 的 Web GUI（Electron/Chromium）。
- 这是一个**第三方 Web 客户端插件**，全部 UI 在一个文件 `client.js` 里，通过 `window.__ModuleLoader__` 注册。
- 面板作为**右侧栏的一个标签页**存在（类似 VS Code 侧边栏面板）：可以停靠、拆分、浮动。

## 2. 面板在哪、有多大

- 容器：右侧栏一个标签页的身体区域，**无自己的 header**（标签条由宿主绘制）。
- 可用宽度：常规停靠 **约 320–560px**；左右分栏时可能只有 **约 300px**；浮动面板可宽可窄。
- 高度：视口高度减去顶部标签条，内部可滚动。
- 背景：面板直接坐在页面底色上（**不是一个浮起的卡片**），请不要设计"卡片套卡片"。
- 根节点建议：`height: 100%`、`overflow-y: auto`、`box-sizing: border-box`。

## 3. 数据（已就绪，直接用）

组件签名与可用数据如下，**不要自己再去请求数据**：

```js
function BoardPanel(props) {
  const t = makeT(props)          // t('key') → 当前语言文案（中/英）
  const view = usePlanData(props) // 见下
  // ...
}
```

`view` 结构：

```ts
{
  running: boolean,          // 本回合是否正在执行
  shown: Array<{ content: string, status: 'pending' | 'in_progress' | 'completed' }>,
  total: number,             // 任务总数
  done: number,              // 已完成数
  activeIndex: number,       // 进行中任务下标，-1 表示没有
  activeItem: { content, status } | null,
  stale: boolean,            // true = 这是一份"上一轮"的历史大纲（不属于当前回合）
  percent: number,           // 0–100，= round(done / total * 100)
}
```

现成工具函数（可调用，勿重写）：

- `planMarkdown(view.shown, t)` → 生成带序号的 Markdown 清单
- `copyText(text)` → 写剪贴板，返回 Promise 或 null
- `t('key')` → 文案；现有 key：`title statusPending statusActive statusDone thinkingNow idleLine working previous noPlan emptyHint current copy copied errorNotice expand collapse`
- 图标组件（可直接用）：`CheckGlyph`（✓）、`PendingGlyph`（空心圆）、`ActiveGlyph`（脉冲点，接收 `{ live }`）、`CopyGlyph`、`CopiedGlyph`、`BoardGlyph`
- 行容器已用 `data-status` / `data-active` 标注状态，便于纯 CSS 选择

## 4. 现在长什么样（待改进）

```
工作进度                        2/3   ⧉
▬▬▬▬▬▬▬▬▬▬▬░░░░░░░░░░░░░░░
1  ✓  定位 20 分钟延迟            已完成
2  ●  优化 NMIT-H1 报告模板与规范   进行中
3  ○  复测并交付                  待开始
───────────────────────────────
当前 · 优化 NMIT-H1 报告模板与规范
```

已知问题（用户反馈"有点丑"）：

1. 任务行右侧的状态文字与行内容**同样字号**，扫读时分不清主次；
2. 序号、图标、文案、状态四列等宽感，**节奏单调**；
3. 顶部标题与计数、进度条之间**层级不清**，看起来像三块拼在一起；
4. 空状态、`上一轮` 标签、底部"当前"行**风格不统一**；
5. 窄栏（≈300px）时右侧状态文字挤压任务名。

## 5. 必须传达的信息（按优先级）

1. **哪个任务正在做** —— 第一眼必须能看到，且不能只靠颜色；
2. **整体完成度** —— 一眼可读的进度（数量或比例，二者至少一个）；
3. **任务清单与各自状态** —— 可扫读，完成/进行中/未开始三者可区分；
4. **这是不是上一轮的旧大纲**（`stale`）—— 必须有清晰但不刺眼的标注；
5. **当前任务的原文**（长文本可换行，不截断）；
6. 次要操作：复制大纲、复制反馈（`copied`）。

## 6. 设计目标与硬约束

目标：**克制的企业级**（Linear / Stripe / Vercel 血统）——一个视觉焦点（任务清单），chrome 后退、内容前进；强调色只给"进行中"这一处。

硬约束（违反即不可交付）：

- **只用 CSS 变量**（见第 7 节白名单），**不得写死颜色**；必须同时适配浅色/深色主题。
- 不引入任何依赖，不 import 宿主的内部包，不写 JSX（只能用 `React.createElement`，可参考现有代码风格）。
- 类名统一前缀 `pb-`，新增类名不得与现有冲突（现有：`pb-panel* pb-row* pb-chip* pb-num* pb-foot* pb-copy pb-stale pb-bar pb-fill pb-mark pb-label pb-ordinal`）。
- 不改变数据来源、不新增网络请求、不写 `document.body`、不改宿主 DOM。
- 行高、字号遵循 4px 网格；面板内边距建议 16px，区块间距建议 12px。
- 文案必须走 `t('key')`；需要新文案时在交付里列出 `zh`/`en` 两份 key-value。

## 7. 主题令牌白名单

**颜色/表面**：`--dsw-alias-bg-base`、`--dsw-alias-bg-layer-1/2`、`--dsw-specific-menu`、`--dsw-alias-border-l1/l2`、`--dsw-alias-label-primary`、`--dsw-alias-label-secondary`、`--dsw-alias-state-business-primary`（DeepSeek 蓝，唯一强调色）、`--dsw-alias-state-success-primary`、`--dsw-alias-state-idle-primary`、`--dsw-alias-interactive-bg-hover`、`--dsw-alias-state-warn-primary`、`--dsw-alias-state-error-primary`

**形状/其它**：`--dsw-radius-sm|md|lg`（8/12/16px）、`--dsw-elevation-panel`、`--dsw-menu-backdrop-filter`

允许用 `color-mix(in srgb, var(--token) N%, transparent)` 调淡色。**禁止**手写 `#rrggbb`（图标 SVG 除外）。

## 8. 必须覆盖的状态矩阵

| 状态 | 要求 |
|---|---|
| 空（`total === 0`） | 标题 + 一句引导（`emptyHint`），不能像"坏了" |
| 单任务 | 不显得空旷 |
| 多任务（≥8） | 内部滚动；**进行中行进入视野**（已实现自动滚动，保留） |
| 全部完成 | 进度 100%，清单仍保持可读，不整块变灰 |
| 进行中 / 空闲（`running`） | 空闲时不要脉冲动画 |
| 上一轮（`stale`） | 有标注，但不要和"错误"混淆；建议弱化的次要标签 |
| 超长任务名（≥40 字） | 换行，不截断，不撑破行 |
| 窄栏（300px）/ 分栏 | 状态文字不能压扁任务名；必要时改为图标或行尾短标签 |
| 深色主题 | 所有对比度 ≥ 4.5:1（正文） |

## 9. 动效与无障碍

- 动效克制：仅"进行中"可脉冲；进度变化可 200–450ms 缓动；必须支持 `prefers-reduced-motion: reduce`。
- 语义：`<section aria-label>`；进度元素 `role="progressbar"` + `aria-valuenow/min/max`；纯装饰图标 `aria-hidden`；复制按钮有 `aria-label` 与键盘焦点样式；状态不能只靠颜色（同时有图标或文字）。
- 焦点样式用 `outline: 2px solid var(--dsw-alias-state-business-primary)`，`outline-offset: 2px`。

## 10. 交付格式（严格）

只交付三段，不要解释过程：

**A. 组件 JSX**（替换现有 `BoardPanel` 的 `return` 部分，可沿用 `h(...)` 风格）：

```js
return h('section', { className: 'pb-panel', 'aria-label': label },
  h('style', null, CSS),
  /* ...你的结构... */)
```

**B. CSS**（一段，插到现有 `CSS` 模板字符串末尾；只用白名单令牌）：

```css
.pb-panel { /* ... */ }
/* ... */
```

**C. 新增文案**（没有新增就给空对象）：

```json
{ "zh": { "yourKey": "…" }, "en": { "yourKey": "…" } }
```

## 11. 验收清单

- [ ] 浅色/深色都能读，无写死颜色
- [ ] 300px 宽度下任务名不被状态挤压
- [ ] 进行中行有非颜色线索（图标或左侧强调线/文字）
- [ ] `stale` 一眼可辨但不刺眼
- [ ] 8 条任务时滚动正常、无横向溢出
- [ ] 无新增依赖、无 JSX、类名 `pb-` 前缀
- [ ] 键盘可操作复制按钮，焦点可见

## 12. 反模式（不要做）

- 彩色填充胶囊堆满每一行；大号环形进度图 + 多条统计并排（抢焦点）
- 卡片套卡片、重阴影、渐变、玻璃拟态
- emoji 当图标；截图式装饰；大面积纯色块
- 每个状态一种颜色（超过 2 种强调色）

## 13. 参考资料

- Linear 风格：8px 网格、1px 低对比边框、强调色只给主操作、克制 hover；"一个视图一个焦点，chrome 后退"
- GOV.UK Design System · Task list：每行右侧用文字表达状态
- Low-stimulus UX：留白是功能性缓冲，不是浪费
