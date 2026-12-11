# Changelog

All notable changes to this plugin are recorded here. Versions follow
[semantic versioning](https://semver.org/).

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
