# Changelog

All notable changes to this plugin are recorded here. Versions follow
[semantic versioning](https://semver.org/).

## 4.5.0 - 2026-12-15

- Added live tool and approval status, step clocks, progress percentages and repeated-error detection.
- Show turn token usage and estimated CNY charges by Beijing request time, model and cache bucket. Amounts are estimates only.
- Added optional notifications and local handoff snapshots, session overview and navigation, subagent call timing and on-demand native edit excerpts.
- Failed or unidentified test reruns and untested edits no longer qualify for a clean completion cue.

## 4.0.0 - 2026-12-14

- Track native DSH checklists in a compact dock with history, focus mode, failure review and user-controlled handoffs. Removed synthetic tasks and automatic completion.
- Recognize native write and edit receipts and Windows pwsh test summaries alongside legacy editor and bash calls. A new test command without a readable summary clears older counts.
- 新增原生文件写入和 Windows 测试结果识别。重跑后无法读取统计时，清除旧数字。进度跟随原生清单，支持聚焦、历史回看、异常复核和手动接续。

## 4.0.0-rc.3 - 2026-12-13

- Added per-turn file outcomes, recognized test summaries, timeout and failure indications, and a warning for edits after a test run.
- Added editable goal import on request, a handoff preview and suggested next action. Markdown and JSON exports include derived evidence.
- A completed checklist with outstanding execution warnings no longer triggers a clean completion cue.

## 4.0.0-rc.2 - 2026-12-13

- Local release candidate. The completed view now has a single result heading, a compact list and contextual actions. Filters, sound and JSON are available on demand.
- Breaking change. Removed automatic completion and synthetic three-step progress. Legacy autoCompleteOnTurnEnd is ignored. Choose Observe only to disable plugin prompts and reminders.
- Added blocker navigation, handoff copying, a six-change in-memory trail, explicit data sources, and confidence checks on UI estimates.
- Separated client sources and Host configuration. Added deterministic builds, atomic settings updates and browser regressions.

## 3.1.0 - 2026-12-13

- **Native Live Settings Page (`settings.section` + `/progress-board/config`)**: adds an in-app **Settings → 工作进度** page for instant client toggles (composer dock visibility, previous-round retention, auto-grouping, subagent strip, sound cues with preview button) and live hot-reloaded Host policy/threshold controls (takes effect on the very next turn/step with zero DSH restart and zero external dependencies).
- **Zero-Dependency Web Audio Light Sound Cues**: opt-in (default off) subtle Web Audio tones on genuine live transitions (round completion major triad, turn interruption chime, blocked/failed step alert), with a 1-click mute/unmute toggle in the right-sidebar header.
- **Collapsible Subagent / Teammate Progress Strip**: automatically aggregates spawned subagent tasks (`subagent` / `subagent_fork` / `subagent_claude_code` / `task`) for the active turn inside a collapsible right-sidebar card (zero clutter when unused).
- **Read-Only `progressAnchor` Dual-Plane Export (`ANCHOR_VERSION = 1`)**: exposes a frozen read-only progress snapshot via both Cordis service (`ctx.provide('progressAnchor', ...)`) and HTTP (`GET /progress-board/anchor`) so third-party context-compaction plugins preserve outline progress across compaction boundaries.
- **Authentic Light & Dark Theme Rendered Previews**: ships real component-rendered Dark & Light PNG previews (`docs/preview-dark.png`, `docs/preview-light.png`) alongside refreshed documentation.

## 3.0.0 - 2026-12-13

- **Turn-Start Short-Sentence Outline Policy (`index.js` via `systemPrompt.section`)**: injects a concise planning discipline before step 1 of every turn (covering both complex and simple tasks), guiding the model to emit 6–16 char goal-oriented milestones via `todo_write` while forbidding low-level tool-action chatter (`读取/编辑/注入/采集/探测/运行命令`) and chat-text pollution. Yields silently when official Timeline disables `todo_write`.
- **Missing-Outline Rescue & Tighter Sync Guard (`index.js`)**: if a turn runs 2+ work tools without calling `todo_write`, injects a one-shot reminder to establish a 2–4 item short-sentence outline; sync thresholds tightened to `stepThreshold: 2` / `callThreshold: 4` with safe turn-end auto-completion.
- **Short-Sentence Action Cleaning & Automatic Outline Phase Grouping (`client.js`)**: strips low-level action prefixes (`编辑 ...：` / `并行 A：`) to promote crisp outcome titles; long action-heavy lists (6+ granular actions) automatically fold into ≤4 clean milestone phases with a one-click `大纲 / 明细` switcher.
- **Simple-Task Clean Micro-Outline (Zero Prompt Echoing)**: turns without `todo_write` never echo the user's raw prompt and never dump tool counts — instead showing a clean 3-step micro-outline (`理解任务目标 → 分析并处理当前任务 → 整理输出最终回复`) that swaps seamlessly to the real task outline the instant `todo_write` arrives.

## 2.0.0 - 2026-12-11

- **Smart Step Summarization & Executive Overview**: strips noisy prefixes (`1.`, `Step 1:`), cleanly separates headline + execution detail (`：`/`:`/`—`/parenthetical/multi-clause), detects semantic phase tags (`排查分析`/`方案规划`/`开发实现`/`测试验证`/`整理交付`), and generates a clear 1-sentence executive summary for every session state.
- **Smart Single-Step Adaptive Mode**: simple tasks (1-item `todo_write` or running turns with no `todo_write`) automatically switch to a dedicated compact Single-Step Focus Card instead of showing an empty state or stale prior outline, and seamlessly upgrade to the full multi-step workflow if the agent expands the plan.
- **Redesigned Right Sidebar Workbench**: completely separated from the compact composer dock — adds Executive Summary card, 3-state KPI strip (`已完成`/`进行中`/`待开始`), honest step-pace ETA & elapsed timer, interactive clickable segmented progress bar, Focus + Context Relay card (`刚完成 → 当前焦点 → 下一步`), parallel active task highlighting, status filter pills (`全部`/`进行中`/`待开始`/`已完成`), clickable inline Step Inspector, Markdown report + JSON snapshot export, and merged multi-round history recovery across DSH restarts.
- **Dynamic Stability & Host Progress Guard**:
  - Client-side session switch isolation, anti-flicker sticky live buffer across transient empty projections, status alias normalization, blocked/failed marker detection (`⚠`/`✗`/`❌`/`阻塞`), interrupted-turn detection, persisted collapse preference, and recoverable error boundary with Retry.
  - Host-side optional progress guard in `index.js` (adapted from MIT `dsh-todo-progress-guard` pattern): nudges stalled multi-step runs and cleanly completes stranded tasks on normal turn end with strict safety guards.

## 1.3.1

- The sidebar panel now records the plan it sees, so the round history fills up
  even with the composer board turned off. Both surfaces may record: writing is
  idempotent.
- Removed every stylesheet rule no element could carry (v1/v2 panel leftovers).
  `test/css-audit.cjs` reports and fails on such rules.
- Release files: MIT license, CI workflow, changelog, package metadata.

## 1.3.0

- **Round history**: when a new plan replaces the old one, the old outline is
  archived. The panel header grows a `历史 N` button that opens up to three
  finished rounds — each with its own done count and bar — and `回到当前` switches
  back. Status changes never start a new round.
- **Keyboard navigation** for long lists: click the list, then `↑`/`↓` to move,
  `Home`/`End` to jump, `Enter` to copy that task, `Esc` to drop the cursor. The
  hint appears at ten tasks.
- **Completion cue**: the header badge pops once when a round completes.
- Extracted `HistoryView` so the offline test renders the history branch directly
  instead of leaving it unexecuted.

## 1.2.0

- v3 sidebar panel: restrained header, summary card with a percentage and a
  segmented progress bar, numbered timeline rows, one line naming the current
  task, and an empty state.
- Error boundary prints the failure instead of blanking the seat or tab.

## 1.1.0

- Numbered task rows in the composer board; the status line is the bare current
  task name.
- Outline recovery from the newest `todo_write` call in the loaded conversation,
  marked `上一轮`, surviving a reload and a session switch.
- Copy control writes a numbered Markdown checklist.
- Locale dictionaries (zh/en) and the `工作进度` sidebar guide card.

## 1.0.0

- First working version: sidebar tab plus composer board, plan projection,
  progress bar, numbered checklist.
