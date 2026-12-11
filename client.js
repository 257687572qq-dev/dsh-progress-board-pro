/**
 * Live progress board (v2.0) — the Web half of `dsh-progress-board-pro`.
 *
 * Two complementary surfaces powered by one shared state & stability engine:
 * 1. Composer dock (`conversation.input.dock`, lightweight radar):
 *    compact progress bar, concise step titles, clear single-line status
 *    summary, and smart single-step collapse for simple tasks.
 * 2. Right sidebar (`sidebar.right.pane.tab`, full session work console):
 *    executive progress summary, 3-state KPI metrics & elapsed timer,
 *    interactive segmented bar, adaptive Single-Step Focus Card vs. Multi-Step
 *    Focus + Context Relay (Done -> Now -> Next), filterable structured step
 *    timeline with inline step inspector, and merged multi-round history.
 *
 * Data comes strictly from state the Client already owns:
 * - `useProjection('todos')` — live durable plan projection (`todo_write`).
 * - `useSession(...)`        — whether a Turn is running, and whether blank.
 * - `useChat(...)`           — loaded conversation nodes for recovering prior
 *                              plans/rounds and detecting a new simple turn.
 *
 * Guardrails: never renders tool-name lists, never reads/displays/translates
 * model reasoning, adds zero network or model requests, and uses only DSH
 * design tokens so Light & Dark themes remain native.
 */
window.__ModuleLoader__.load({
  id: 'dsh-progress-board-pro',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React

    /**
     * Tunables — edit, save, and reload DSH to customize.
     */
    /** Cell occupied above composer (`'todo'` replaces shipped checklist). */
    const CELL_ID = 'todo'
    /** Keep the finished outline on screen (marked 上一轮) until a new turn/plan lands. */
    const SHOW_PREVIOUS = true
    /** Render the composer dock collapsed on mount. */
    const DEFAULT_COLLAPSED = false
    /** Longest headline kept in the collapsed composer dock header. */
    const COMPACT_LIMIT = 22
    /** Right-sidebar tab type & id contributed by this bundle. */
    const TAB_KIND = 'progress-board'
    const TAB_ID = 'dsh-progress-board-pro/panel'
    /** Also render the compact radar above the composer. */
    const DOCK_ENABLED = true
    /** Client locale namespace. */
    const NS = 'progress-board'
    /** Storage keys (scoped per session). */
    const STORAGE_PREFIX = 'dsh.progress-board.plan.'
    const HISTORY_PREFIX = 'dsh.progress-board.history.'
    const COLLAPSED_KEY = 'dsh.progress-board.collapsed'
    const BUILD_VERSION = '2.0.0'
    /** Maximum finished rounds archived in localStorage / shown in history. */
    const HISTORY_LIMIT = 5
    /** List length from which the keyboard shortcut hint is shown. */
    const KEY_HINT_FROM = 8
    /** Marker pattern for blocked/failed steps (adapted from dsh-todo-progress-hud). */
    const FLAGGED_MARKER = /^(?:[\s]*[⚠✗❌]|\[(?:blocked|failed|error)\]|(?:阻塞|失败|异常)\s*[:：])/iu

    /** Frozen empty array fallback. */
    const EMPTY = []

    /** Bilingual copy dictionary. */
    const DICT = {
      en: {
        title: 'Work progress',
        statusPending: 'Pending',
        statusActive: 'In progress',
        statusDone: 'Completed',
        thinkingNow: 'Working on the current request',
        idleLine: 'Nothing running in this turn',
        working: 'Working',
        previous: 'Previous',
        noPlan: 'Ready for tasks',
        emptyHint: 'Simple tasks automatically appear as a single live step; multi-step plans expand into a full workflow.',
        current: 'Current',
        copy: 'Copy outline',
        copyReport: 'Copy report',
        copyJson: 'JSON',
        copyJsonTitle: 'Copy JSON snapshot',
        copyStep: 'Copy step',
        copyRound: 'Copy round',
        copied: 'Copied',
        errorNotice: 'Progress board unavailable',
        retry: 'Retry',
        expand: 'Expand work progress',
        collapse: 'Collapse work progress',
        openSidebar: 'Open full panel in sidebar',
        stateRunning: 'Running',
        stateIdle: 'Idle',
        statePaused: 'Interrupted',
        stateDone: 'All done',
        stateStale: 'Previous',
        stateSingle: 'Single step',
        staleNotice: 'Showing the previous round outline. No new plan has been recorded yet.',
        interruptedNotice: 'Turn ended with incomplete steps. You can ask the agent to continue from where it stopped.',
        flaggedBadge: 'Attention',
        etaPrefix: 'ETA ~{eta}',
        etaOverrun: 'Over ETA',
        parallelActive: 'Parallel · {n} active steps',
        singleBadge: 'Single step',
        singleDefaultTitle: 'Handling current request',
        singleDoneTitle: 'Current single-step task completed',
        singleRunningHint: 'Auto-switched to single-step focus for a quick task. If the agent expands into multiple steps, the full workflow appears automatically.',
        singleDoneHint: 'Single-step task finished cleanly. Start a new prompt or switch to History to review earlier rounds.',
        singleKicker: 'Quick task · Single-step mode',
        doneLabel: 'Done',
        activeLabel: 'Active',
        pendingLabel: 'Pending',
        elapsedLabel: 'Elapsed',
        currentStep: 'Active · Step {n} of {total}',
        nextUpStep: 'Next up · Step {n} of {total}',
        allDoneLine: 'All {total} steps completed',
        noActive: 'No active step right now',
        listTitle: 'Workflow steps',
        overviewTitle: 'Session summary',
        focusTitle: 'Current focus',
        prevDoneLabel: 'Just finished',
        nextPendingLabel: 'Up next',
        viewCurrent: 'Current',
        historyLabel: 'History',
        historyTitle: 'Round history',
        historyRound: 'Round -{n}',
        historyEmpty: 'No archived rounds yet. Completed multi-step plans are kept here automatically.',
        backToCurrent: 'Current',
        filterAll: 'All',
        filterActive: 'Active',
        filterPending: 'Pending',
        filterDone: 'Done',
        filterEmpty: 'No steps match this filter.',
        keyHint: '↑↓ Select · Space Detail · Enter Copy',
        detailOriginal: 'Full description',
        detailSubtitle: 'Execution detail',
        detailStepMeta: 'Step {n} of {total}',
        phaseAnalyze: 'Analyze',
        phasePlan: 'Plan',
        phaseBuild: 'Build',
        phaseVerify: 'Verify',
        phaseDeliver: 'Deliver',
        execMultiRunning: 'Step {n}/{total} in progress: {task}',
        execMultiBetween: '{done}/{total} done · Next: {task}',
        execMultiDone: 'All {total} steps completed cleanly',
        execMultiIdlePartial: '{done}/{total} done · {remaining} remaining',
        execStale: 'Previous round ({done}/{total} completed)',
        execSingleRunning: 'Running single-step task: {task}',
        execSingleDone: 'Single-step task completed: {task}',
        execSublineCounts: '{done} done · {active} active · {pending} pending',
        dockSingleRunning: 'Single step · {task}',
        dockSingleDone: 'Single step done · {task}',
        dockAllDone: 'All {total} steps completed',
        dockPausedPartial: 'Paused · {done}/{total} completed',
        roundSummaryPrefix: '{done}/{total} done',
        showSteps: 'Show steps',
        hideSteps: 'Hide steps',
      },
      zh: {
        title: '工作进度',
        statusPending: '待开始',
        statusActive: '进行中',
        statusDone: '已完成',
        thinkingNow: '正在处理当前请求',
        idleLine: '本轮暂无进行中的动作',
        working: '正在工作',
        previous: '上一轮',
        noPlan: '等待任务开始',
        emptyHint: '简单任务会自动切换为单步执行视图；复杂多步规划将自动展开完整工作流面板。',
        current: '当前',
        copy: '复制大纲',
        copyReport: '复制报告',
        copyJson: 'JSON',
        copyJsonTitle: '复制 JSON 快照',
        copyStep: '复制此步',
        copyRound: '复制本轮',
        copied: '已复制',
        errorNotice: '进度面板异常',
        retry: '重试',
        expand: '展开工作进度',
        collapse: '收起工作进度',
        openSidebar: '在右侧栏打开完整工作面板',
        stateRunning: '执行中',
        stateIdle: '空闲',
        statePaused: '已中断',
        stateDone: '全部完成',
        stateStale: '上一轮',
        stateSingle: '单步模式',
        staleNotice: '当前展示的是上一轮任务大纲，本轮尚未生成新的多步计划。',
        interruptedNotice: '本轮在任务未全部完成时已停止，可继续发消息让智能体接着推进。',
        flaggedBadge: '阻塞/异常',
        etaPrefix: '预计剩 ~{eta}',
        etaOverrun: '已超预估',
        parallelActive: '并行执行 · {n} 项任务进行中',
        singleBadge: '单步',
        singleDefaultTitle: '处理当前请求',
        singleDoneTitle: '当前单步任务已完成',
        singleRunningHint: '已为简单任务自动切换至单步聚焦模式；若后续拆分为多步规划，面板将无缝升级为完整步骤清单。',
        singleDoneHint: '单步任务已顺利结束。可继续发起新指令，或切换「历史」回看此前轮次。',
        singleKicker: '简单任务 · 单步执行',
        doneLabel: '已完成',
        activeLabel: '进行中',
        pendingLabel: '待开始',
        elapsedLabel: '耗时',
        currentStep: '当前执行 · 第 {n}/{total} 步',
        nextUpStep: '待执行 · 第 {n}/{total} 步',
        allDoneLine: '全部 {total} 项步骤已完成',
        noActive: '暂无进行中的步骤',
        listTitle: '工作步骤',
        overviewTitle: '本轮总结',
        focusTitle: '当前焦点',
        prevDoneLabel: '刚完成',
        nextPendingLabel: '下一步',
        viewCurrent: '当前',
        historyLabel: '历史',
        historyTitle: '历史轮次',
        historyRound: '上 {n} 轮',
        historyEmpty: '还没有历史轮次。完成或被新计划替换的多步工作流会自动归档到这里。',
        backToCurrent: '回到当前',
        filterAll: '全部',
        filterActive: '进行中',
        filterPending: '待开始',
        filterDone: '已完成',
        filterEmpty: '当前筛选下没有步骤。',
        keyHint: '↑↓ 选择 · 空格详情 · Enter 复制',
        detailOriginal: '完整描述',
        detailSubtitle: '执行要点',
        detailStepMeta: '第 {n} 步 / 共 {total} 步',
        phaseAnalyze: '排查分析',
        phasePlan: '方案规划',
        phaseBuild: '开发实现',
        phaseVerify: '测试验证',
        phaseDeliver: '整理交付',
        execMultiRunning: '正推进第 {n}/{total} 步：{task}',
        execMultiBetween: '已完成 {done}/{total} 步，下一步：{task}',
        execMultiDone: '本轮 {total} 项工作步骤已全部完成',
        execMultiIdlePartial: '已完成 {done}/{total} 步，尚余 {remaining} 步待处理',
        execStale: '上一轮结果回顾（已完成 {done}/{total} 步）',
        execSingleRunning: '正在执行单步任务：{task}',
        execSingleDone: '单步任务已完成：{task}',
        execSublineCounts: '已完成 {done} · 进行中 {active} · 待开始 {pending}',
        dockSingleRunning: '单步执行 · {task}',
        dockSingleDone: '单步已完成 · {task}',
        dockAllDone: '全部 {total} 项任务已完成',
        dockPausedPartial: '已暂停 · 已完成 {done}/{total}',
        roundSummaryPrefix: '完成 {done}/{total}',
        showSteps: '展开步骤',
        hideSteps: '收起步骤',
      },
    }

    /** Optional host sidebar navigation hook captured during `apply`. */
    let openSidebarTab = null

    /** Read active locale from host context, set during `apply`. */
    let readLocale = () => 'en'

    function fallbackT(key) {
      return DICT.en[key] !== undefined ? DICT.en[key] : key
    }

    function preferChinese() {
      let active = ''
      try { active = String(readLocale() || '').toLowerCase() } catch { active = '' }
      if (active.indexOf('zh') === 0) return true
      if (active !== '' && active.indexOf('en') !== 0) return false
      try {
        if (typeof navigator === 'undefined') return false
        return String(navigator.language || '').toLowerCase().indexOf('zh') === 0
      } catch {
        return false
      }
    }

    function makeT(props) {
      return key => {
        if (preferChinese()) return DICT.zh[key] !== undefined ? DICT.zh[key] : fallbackT(key)
        if (props && typeof props.t === 'function') {
          const value = props.t(key)
          if (typeof value === 'string' && value !== key) return value
        }
        return DICT.en[key] !== undefined ? DICT.en[key] : fallbackT(key)
      }
    }

    function formatCopy(t, key, fallback, vars) {
      let text = typeof t === 'function' ? t(key) : ''
      if (!text || text === key) text = fallback
      if (vars) {
        for (const k in vars) {
          text = text.split('{' + k + '}').join(String(vars[k]))
        }
      }
      return text
    }

    function cleanSpaces(value) {
      return String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim()
    }

    function clip(value, limit) {
      const text = cleanSpaces(value)
      return text.length > limit ? `${text.slice(0, limit)}…` : text
    }

    function formatDuration(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 1000) return ''
      const totalSec = Math.floor(ms / 1000)
      const hours = Math.floor(totalSec / 3600)
      const mins = Math.floor((totalSec % 3600) / 60)
      const secs = totalSec % 60
      if (hours > 0) return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`
      return `${secs}s`
    }

    /* =====================================================================
     * Normalization, Smart Step Summarizer & Phase Detection
     * ===================================================================== */

    /**
     * Canonicalize any todo status string so noisy/variant agent payloads
     * never corrupt counts, styling, or progress math.
     */
    function normalizeStatus(raw) {
      if (typeof raw !== 'string') return 'pending'
      const s = raw.trim().toLowerCase().replace(/[\s-]+/g, '_')
      if (s === 'completed' || s === 'complete' || s === 'done' || s === 'finished' || s === 'resolved' || s === 'success') {
        return 'completed'
      }
      if (s === 'in_progress' || s === 'inprogress' || s === 'active' || s === 'running' || s === 'doing' || s === 'working' || s === 'started') {
        return 'in_progress'
      }
      return 'pending'
    }

    /**
     * Normalize an array of raw todo entries into safe, immutable step records.
     */
    function normalizeItems(rawList) {
      if (!Array.isArray(rawList) || rawList.length === 0) return EMPTY
      const items = []
      for (let i = 0; i < rawList.length; i += 1) {
        const entry = rawList[i]
        if (!entry || typeof entry.content !== 'string') continue
        const content = cleanSpaces(entry.content)
        if (!content) continue
        items.push({
          content,
          status: normalizeStatus(entry.status),
        })
      }
      return items.length > 0 ? items : EMPTY
    }

    /** Phase keyword rules (ordered by specificity). */
    const PHASE_RULES = [
      {
        key: 'verify',
        labelKey: 'phaseVerify',
        pattern: /(测试|复测|单测|验证|回归|校验|验收|压测|自测|lint|typecheck|test|verify|validate|assert|audit|qa\b)/i,
      },
      {
        key: 'deliver',
        labelKey: 'phaseDeliver',
        pattern: /(交付|发布|打包|上线|归档|文档|说明|总结|报告|提交|合并|release|deliver|package|deploy|readme|changelog|document|summary|publish)/i,
      },
      {
        key: 'plan',
        labelKey: 'phasePlan',
        pattern: /(规划|设计|架构|方案|拆解|蓝图|选型|定义|规范|模板|design|plan|architect|spec|outline|structure)/i,
      },
      {
        key: 'analyze',
        labelKey: 'phaseAnalyze',
        pattern: /(排查|定位|分析|检查|调研|审查|诊断|探查|阅读|梳理|核对|追踪|debug|diagnose|investigate|analyze|inspect|explore|check|read|review|trace|profile)/i,
      },
      {
        key: 'build',
        labelKey: 'phaseBuild',
        pattern: /(实现|编写|开发|重构|重做|修改|优化|修复|新增|创建|更新|调整|完善|接入|集成|构建|配置|implement|build|refactor|redesign|fix|update|create|add|edit|optimize|write|integrate|setup)/i,
      },
    ]

    function detectPhase(text) {
      const source = cleanSpaces(text)
      if (!source) return null
      for (let i = 0; i < PHASE_RULES.length; i += 1) {
        if (PHASE_RULES[i].pattern.test(source)) {
          return PHASE_RULES[i]
        }
      }
      return null
    }

    /**
     * Strip redundant leading step numbering / markdown checkbox noise that
     * models occasionally embed inside `todo_write` strings.
     */
    function stripLeadingNoise(text) {
      let s = cleanSpaces(text)
      // Remove markdown checkbox prefix: "- [ ] ", "* [x] "
      s = s.replace(/^[-*•]\s*\[[ xX]\]\s*/, '')
      // Remove leading "Step 1: ", "步骤 1：", "第1步："
      s = s.replace(/^(?:step\s*\d+|步骤\s*\d+|第\s*\d+\s*步)\s*[:：\-—.)、]?\s*/i, '')
      // Remove leading numeric index like "1. " or "01) " or "1、" (only when followed by real text)
      const numStripped = s.replace(/^\d{1,2}[.)、]\s+/, '')
      if (numStripped.length >= 2) s = numStripped
      return s.trim() || cleanSpaces(text)
    }

    /**
     * Parse one step into a crystal-clear headline (`title`), optional
     * secondary execution detail (`detail`), and lightweight semantic phase.
     * Short, already-clean steps remain intact without artificial truncation.
     */
    function summarizeStep(item, index) {
      const raw = cleanSpaces(item && item.content)
      const status = normalizeStatus(item && item.status)
      const cleaned = stripLeadingNoise(raw)
      let title = cleaned
      let detail = ''

      // 1) Explicit structural delimiter: "Headline：detail", "Headline: detail", "Headline — detail", "Headline - detail"
      const delimMatch = cleaned.match(/^(.{3,38}?)\s*(?:：|:\s+|—\s*|\s+-\s+|\s+–\s+)(.{4,})$/)
      if (delimMatch) {
        title = delimMatch[1].trim()
        detail = delimMatch[2].trim()
      } else {
        // 2) Trailing parenthetical detail: "Headline（detail）" or "Headline (detail)"
        const parenMatch = cleaned.match(/^(.{4,36}?)\s*[（(]([^）)]{4,})[）)]\s*$/)
        if (parenMatch) {
          title = parenMatch[1].trim()
          detail = parenMatch[2].trim()
        } else if (cleaned.length > 28) {
          // 3) Long multi-clause sentence: split at first natural clause boundary
          const clauseMatch = cleaned.match(/^(.{6,28}?)(?:；|;\s*|，并|，同时|，然后|，且|，以便|，用于|,\s+(?:and|then|to|with)\s+)(.{4,})$/i)
          if (clauseMatch) {
            title = clauseMatch[1].trim()
            detail = clauseMatch[2].trim()
          }
        }
      }

      const phase = detectPhase(cleaned)
      const flagged = status !== 'completed' && FLAGGED_MARKER.test(raw)
      return {
        index: typeof index === 'number' ? index : 0,
        raw,
        cleaned,
        title: title || raw,
        detail,
        status,
        flagged,
        phaseKey: phase ? phase.key : null,
        phaseLabelKey: phase ? phase.labelKey : null,
      }
    }

    function readCollapsedPref() {
      try {
        if (typeof localStorage === 'undefined') return DEFAULT_COLLAPSED
        const v = localStorage.getItem(COLLAPSED_KEY)
        if (v === '1') return true
        if (v === '0') return false
        return DEFAULT_COLLAPSED
      } catch {
        return DEFAULT_COLLAPSED
      }
    }

    function writeCollapsedPref(collapsed) {
      try {
        if (typeof localStorage === 'undefined') return
        localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0')
      } catch { /* ignore */ }
    }

    /**
     * Summarize a whole round into a concise human-readable theme & metrics.
     */
    function summarizeRound(items, t) {
      const list = Array.isArray(items) ? items : EMPTY
      const total = list.length
      let done = 0
      let active = 0
      let pending = 0
      const parsed = []
      for (let i = 0; i < total; i += 1) {
        const s = summarizeStep(list[i], i)
        parsed.push(s)
        if (s.status === 'completed') done += 1
        else if (s.status === 'in_progress') active += 1
        else pending += 1
      }
      const percent = total > 0 ? Math.round((done / total) * 100) : 0
      let theme = ''
      if (parsed.length === 1) {
        theme = clip(parsed[0].title, 34)
      } else if (parsed.length > 1) {
        const first = clip(parsed[0].title, 18)
        const last = clip(parsed[parsed.length - 1].title, 16)
        theme = first === last ? first : `${first} → ${last}`
      }
      return {
        total,
        done,
        active,
        pending,
        percent,
        theme,
        steps: parsed,
        summaryLine: formatCopy(t, 'roundSummaryPrefix', '{done}/{total}', { done, total }),
      }
    }

    /* =====================================================================
     * Persistence & Chat Multi-Round Recovery
     * ===================================================================== */

    function planSignature(items) {
      if (!Array.isArray(items) || items.length === 0) return ''
      const parts = []
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i]
        parts.push(item && typeof item.content === 'string' ? cleanSpaces(item.content) : '')
      }
      return parts.join('\u0001')
    }

    function readStoredPlan(sessionId) {
      try {
        if (typeof localStorage === 'undefined' || sessionId === undefined || sessionId === null) return EMPTY
        const raw = localStorage.getItem(STORAGE_PREFIX + String(sessionId))
        if (raw === null) return EMPTY
        return normalizeItems(JSON.parse(raw))
      } catch {
        return EMPTY
      }
    }

    function readStoredHistory(sessionId) {
      try {
        if (typeof localStorage === 'undefined' || sessionId === undefined || sessionId === null) return EMPTY
        const raw = localStorage.getItem(HISTORY_PREFIX + String(sessionId))
        if (raw === null) return EMPTY
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return EMPTY
        const rounds = []
        for (let i = 0; i < parsed.length; i += 1) {
          const round = parsed[i]
          if (!round || !Array.isArray(round.items)) continue
          const items = normalizeItems(round.items)
          if (items.length > 0) {
            rounds.push({
              items,
              archivedAt: typeof round.archivedAt === 'number' ? round.archivedAt : 0,
            })
          }
          if (rounds.length >= HISTORY_LIMIT) break
        }
        return rounds.length > 0 ? rounds : EMPTY
      } catch {
        return EMPTY
      }
    }

    function archivePlan(sessionId, items) {
      try {
        if (typeof localStorage === 'undefined' || sessionId === undefined || sessionId === null) return
        const normalized = normalizeItems(items)
        const signature = planSignature(normalized)
        if (signature === '') return
        const kept = []
        const existing = readStoredHistory(sessionId)
        for (let i = 0; i < existing.length; i += 1) {
          if (planSignature(existing[i].items) === signature) continue
          kept.push(existing[i])
        }
        kept.unshift({
          items: normalized.map(item => ({ content: item.content, status: item.status })),
          archivedAt: Date.now(),
        })
        localStorage.setItem(
          HISTORY_PREFIX + String(sessionId),
          JSON.stringify(kept.slice(0, HISTORY_LIMIT)),
        )
      } catch {
        // History is a convenience; never break the live panel.
      }
    }

    function writeStoredPlan(sessionId, items) {
      try {
        if (typeof localStorage === 'undefined' || sessionId === undefined || sessionId === null) return
        const normalized = normalizeItems(items)
        if (normalized.length === 0) return
        const previous = readStoredPlan(sessionId)
        if (previous.length > 0 && planSignature(previous) !== planSignature(normalized)) {
          archivePlan(sessionId, previous)
        }
        localStorage.setItem(
          STORAGE_PREFIX + String(sessionId),
          JSON.stringify(normalized.map(item => ({ content: item.content, status: item.status }))),
        )
      } catch {
        // Ignore storage quota or disabled storage.
      }
    }

    /**
     * Extract a short safe cue from a user-role chat node (never assistant
     * reasoning and never tool names) so a simple single-step task can display
     * a meaningful headline instead of generic boilerplate.
     */
    function extractSafeUserCue(node) {
      if (!node || typeof node !== 'object') return ''
      const kind = String(node.kind || '').toLowerCase()
      const role = String(
        node.role || (node.data && (node.data.role || node.data.author)) || '',
      ).toLowerCase()
      const isUserNode = kind === 'user' || kind === 'user-message' || kind === 'human' || role === 'user'
      if (!isUserNode) return ''
      const candidates = [
        node.text,
        node.content,
        node.data && node.data.text,
        node.data && node.data.content,
        node.data && node.data.message && node.data.message.content,
      ]
      for (let i = 0; i < candidates.length; i += 1) {
        const val = candidates[i]
        if (typeof val === 'string') {
          const firstLine = cleanSpaces(val.split(/\r?\n/)[0] || val)
          if (firstLine) return clip(firstLine, 44)
        }
      }
      return ''
    }

    /**
     * Select durable plan telemetry from the loaded Chat snapshot.
     * Returns a compact string key so `useChat` selector stability is preserved
     * and React never re-renders unnecessarily on unrelated chat chunks.
     */
    function selectChatSignal(snapshot) {
      try {
        if (!snapshot) return ''
        const store = snapshot.nodes
        if (!store || typeof store.values !== 'function') return ''
        const writes = []
        let latestUserSeq = -Infinity
        let latestUserCue = ''
        let idx = 0
        for (const node of store.values()) {
          idx += 1
          if (!node) continue
          const seq = typeof node.anchorSeq === 'number' ? node.anchorSeq : idx
          if (node.kind === 'tool-call' && node.data && node.data.root && node.data.root.name === 'todo_write') {
            const root = node.data.root
            const raw = typeof root.argsRaw === 'string'
              ? root.argsRaw
              : (root.call && typeof root.call.argsRaw === 'string' ? root.call.argsRaw : '')
            writes.push({ seq, raw })
            continue
          }
          const cue = extractSafeUserCue(node)
          if (cue || node.kind === 'user' || node.kind === 'user-message') {
            if (seq >= latestUserSeq) {
              latestUserSeq = seq
              if (cue) latestUserCue = cue
            }
          }
        }
        writes.sort((a, b) => a.seq - b.seq)
        const newest = writes.length > 0 ? writes[writes.length - 1] : null
        const latestPlanRaw = newest ? newest.raw : ''
        const latestPlanSeq = newest ? newest.seq : -Infinity
        const hasNewerUserTurn = latestUserSeq > latestPlanSeq && latestUserSeq !== -Infinity
        // Keep only the last 12 write payloads to bound work on huge chats.
        const recentRaws = writes.slice(-12).map(w => w.raw)
        return JSON.stringify({
          latestPlanRaw,
          hasNewerUserTurn,
          latestUserCue,
          recentRaws,
        })
      } catch {
        return ''
      }
    }

    function parseTodoRaw(raw) {
      if (typeof raw !== 'string' || raw === '') return EMPTY
      try {
        const args = JSON.parse(raw)
        const list = args && Array.isArray(args.todos) ? args.todos : null
        return list ? normalizeItems(list) : EMPTY
      } catch {
        return EMPTY
      }
    }

    function parseChatSignal(signalStr, cacheRef) {
      if (typeof signalStr !== 'string' || signalStr === '') {
        return { latestPlan: EMPTY, historyRounds: EMPTY, hasNewerUserTurn: false, latestUserCue: '' }
      }
      if (cacheRef.current.raw === signalStr) return cacheRef.current.value
      let value = { latestPlan: EMPTY, historyRounds: EMPTY, hasNewerUserTurn: false, latestUserCue: '' }
      try {
        const parsed = JSON.parse(signalStr)
        const latestPlan = parseTodoRaw(parsed.latestPlanRaw)
        const latestSig = planSignature(latestPlan)
        // Reconstruct distinct historical rounds from newest to oldest,
        // keeping the latest status snapshot per distinct plan signature.
        const recentRaws = Array.isArray(parsed.recentRaws) ? parsed.recentRaws : EMPTY
        const bySig = new Map()
        for (let i = 0; i < recentRaws.length; i += 1) {
          const items = parseTodoRaw(recentRaws[i])
          if (items.length === 0) continue
          const sig = planSignature(items)
          if (!sig) continue
          // Overwrite with later occurrence so we keep the final status of that round.
          bySig.delete(sig)
          bySig.set(sig, items)
        }
        const historyRounds = []
        const allDistinct = Array.from(bySig.entries()).reverse()
        for (let i = 0; i < allDistinct.length; i += 1) {
          const [sig, items] = allDistinct[i]
          if (sig === latestSig && !parsed.hasNewerUserTurn) continue
          historyRounds.push({ items, archivedAt: 0 })
          if (historyRounds.length >= HISTORY_LIMIT) break
        }
        value = {
          latestPlan,
          historyRounds: historyRounds.length > 0 ? historyRounds : EMPTY,
          hasNewerUserTurn: Boolean(parsed.hasNewerUserTurn),
          latestUserCue: typeof parsed.latestUserCue === 'string' ? parsed.latestUserCue : '',
        }
      } catch {
        // Keep safe empty fallback.
      }
      cacheRef.current = { raw: signalStr, value }
      return value
    }

    function mergeHistoryRounds(storedRounds, chatRounds, excludeSig) {
      const merged = []
      const seen = new Set()
      if (excludeSig) seen.add(excludeSig)
      const pushAll = list => {
        if (!Array.isArray(list)) return
        for (let i = 0; i < list.length; i += 1) {
          const round = list[i]
          if (!round || !Array.isArray(round.items) || round.items.length === 0) continue
          const sig = planSignature(round.items)
          if (!sig || seen.has(sig)) continue
          seen.add(sig)
          merged.push(round)
          if (merged.length >= HISTORY_LIMIT) return
        }
      }
      pushAll(storedRounds)
      if (merged.length < HISTORY_LIMIT) pushAll(chatRounds)
      return merged.length > 0 ? merged : EMPTY
    }

    /* =====================================================================
     * Unified Work Progress State & Stability Hook
     * ===================================================================== */

    /**
     * Core data, smart single-step switching, and anti-flicker stability engine
     * shared by both the composer dock and the right sidebar workbench.
     */
    function useWorkProgress(props) {
      const todos = props.useProjection('todos')
      const running = props.useSession(snapshot => (snapshot ? snapshot.running === true : false))
      const blank = props.useSession(snapshot => (snapshot ? snapshot.blank === true : true))
      const chatSignalStr = typeof props.useChat === 'function' ? props.useChat(selectChatSignal) : ''
      const sessionKey = props.sessionId === undefined || props.sessionId === null ? '' : String(props.sessionId)

      const chatCacheRef = useRef({ raw: '', value: null })
      const savedPlanRef = useRef('')
      const lastSessionRef = useRef(sessionKey)
      // Anti-flicker live buffer: remembers the last live multi/single plan seen
      // during the current running turn so transient empty projections never flash.
      const liveBufferRef = useRef({ items: EMPTY, wasRunning: false, interrupted: false, syntheticActive: false, syntheticDone: false, syntheticLabel: '' })
      // Client-side elapsed timer state for the current round.
      const timerRef = useRef({ sig: '', startedAt: 0, finishedAt: 0, stepTimes: {} })
      const [storedPlan, setStoredPlan] = useState(() => readStoredPlan(sessionKey))
      const [nowTick, setNowTick] = useState(0)

      // Reset session-scoped caches immediately on session switch.
      if (lastSessionRef.current !== sessionKey) {
        lastSessionRef.current = sessionKey
        savedPlanRef.current = ''
        liveBufferRef.current = { items: EMPTY, wasRunning: false, interrupted: false, syntheticActive: false, syntheticDone: false, syntheticLabel: '' }
        timerRef.current = { sig: '', startedAt: 0, finishedAt: 0, stepTimes: {} }
      }

      useEffect(() => {
        setStoredPlan(readStoredPlan(sessionKey))
      }, [sessionKey])

      const liveItems = normalizeItems(todos)
      const hasLiveProjection = liveItems.length > 0
      const chatInfo = parseChatSignal(chatSignalStr, chatCacheRef)

      // Update anti-flicker & synthetic single-step transition tracker.
      const buf = liveBufferRef.current
      if (hasLiveProjection) {
        buf.items = liveItems
        buf.syntheticActive = false
        buf.syntheticDone = false
        if (running) buf.interrupted = false
      } else if (running && !buf.wasRunning) {
        // Fresh turn just started without a live projection yet.
        buf.items = EMPTY
        buf.interrupted = false
        buf.syntheticDone = false
        if (chatInfo.hasNewerUserTurn || (chatInfo.latestPlan.length === 0 && storedPlan.length === 0)) {
          buf.syntheticActive = true
          buf.syntheticLabel = chatInfo.latestUserCue
        }
      } else if (!running && buf.wasRunning) {
        // Turn just ended: check if multi-step tasks were left stranded/interrupted.
        if (buf.syntheticActive && buf.items.length === 0) {
          buf.syntheticActive = false
          buf.syntheticDone = true
        } else if (buf.items.some(it => it && it.status === 'in_progress')) {
          buf.interrupted = true
        }
        buf.items = EMPTY
      }
      if (running && chatInfo.latestUserCue && buf.syntheticActive) {
        buf.syntheticLabel = chatInfo.latestUserCue
      }
      buf.wasRunning = running

      // Determine effective current items with anti-flicker guard during active run.
      const effectiveLive = hasLiveProjection
        ? liveItems
        : (running && buf.items.length > 0 ? buf.items : EMPTY)
      const hasPlan = effectiveLive.length > 0

      // Decide whether to activate Smart Single-Step Mode for a simple task
      // without `todo_write`:
      // - Case A: Turn is running, no live plan, and either no prior plan exists
      //   OR a newer user turn started after the previous round's plan.
      // - Case B: A synthetic simple task just finished in this session and no
      //   new plan has replaced it yet.
      const hasPriorPlan = SHOW_PREVIOUS && (chatInfo.latestPlan.length > 0 || storedPlan.length > 0)
      const isImplicitSingleRunning = !hasPlan && running && (!hasPriorPlan || chatInfo.hasNewerUserTurn || buf.syntheticActive)
      const isImplicitSingleDone = !hasPlan && !running && buf.syntheticDone && !hasPriorPlan

      let shown = EMPTY
      let stale = false
      let synthetic = false

      if (hasPlan) {
        shown = effectiveLive
      } else if (isImplicitSingleRunning) {
        synthetic = true
        const labelText = buf.syntheticLabel || chatInfo.latestUserCue || ''
        shown = [{ content: labelText, status: 'in_progress', synthetic: true }]
      } else if (isImplicitSingleDone) {
        synthetic = true
        const labelText = buf.syntheticLabel || ''
        shown = [{ content: labelText, status: 'completed', synthetic: true }]
      } else if (SHOW_PREVIOUS) {
        shown = chatInfo.latestPlan.length > 0 ? chatInfo.latestPlan : storedPlan
        stale = shown.length > 0
      }

      const total = shown.length
      const isSingleMode = total === 1
      const mode = total === 0 ? 'empty' : (isSingleMode ? 'single' : 'multi')

      // Persist live plans (and archive previous plans cleanly).
      const planKey = hasLiveProjection
        ? liveItems.map(item => `${item.content}\u0000${item.status}`).join('\u0001')
        : ''
      useEffect(() => {
        if (!SHOW_PREVIOUS || !hasLiveProjection || planKey === savedPlanRef.current) return
        savedPlanRef.current = planKey
        writeStoredPlan(sessionKey, liveItems)
        setStoredPlan(liveItems)
      }, [planKey, hasLiveProjection, sessionKey])

      // Compute rich metrics & step summaries.
      const steps = []
      const activeSteps = []
      let done = 0
      let activeCount = 0
      let pendingCount = 0
      let flaggedCount = 0
      let activeIndex = -1
      let lastCompletedIndex = -1
      let nextPendingIndex = -1
      const phaseCounts = {}

      for (let i = 0; i < total; i += 1) {
        const rawItem = shown[i] || {}
        const step = summarizeStep(rawItem, i)
        step.synthetic = Boolean(rawItem.synthetic)
        steps.push(step)
        if (step.flagged) flaggedCount += 1
        if (step.status === 'completed') {
          done += 1
          lastCompletedIndex = i
        } else if (step.status === 'in_progress') {
          activeCount += 1
          activeSteps.push(step)
          if (activeIndex < 0) activeIndex = i
        } else {
          pendingCount += 1
          if (nextPendingIndex < 0) nextPendingIndex = i
        }
        if (step.phaseKey) {
          phaseCounts[step.phaseKey] = (phaseCounts[step.phaseKey] || 0) + 1
        }
      }

      // Track lightweight timing (browser-safe; never leaks timers in Node tests).
      const sig = synthetic ? '__synthetic__' : planSignature(shown)
      const nowMs = Date.now()
      const tm = timerRef.current
      if (sig && sig !== tm.sig) {
        tm.sig = sig
        tm.startedAt = running && !stale ? nowMs : 0
        tm.finishedAt = 0
        tm.stepTimes = {}
      }
      if (running && !stale && sig && tm.startedAt === 0) {
        tm.startedAt = nowMs
        tm.finishedAt = 0
      }
      if (!running && tm.startedAt > 0 && tm.finishedAt === 0 && (done === total || synthetic)) {
        tm.finishedAt = nowMs
      }
      for (let i = 0; i < steps.length; i += 1) {
        const st = steps[i]
        const key = `${i}:${st.raw}`
        const rec = tm.stepTimes[key] || { startedAt: 0, finishedAt: 0 }
        if (st.status === 'in_progress' && rec.startedAt === 0 && running && !stale) {
          rec.startedAt = nowMs
        } else if (st.status === 'completed' && rec.startedAt > 0 && rec.finishedAt === 0) {
          rec.finishedAt = nowMs
        }
        tm.stepTimes[key] = rec
        st.elapsedMs = rec.startedAt > 0
          ? ((rec.finishedAt > 0 ? rec.finishedAt : nowMs) - rec.startedAt)
          : 0
      }

      // Tick 1s elapsed display only inside a real browser DOM while running.
      useEffect(() => {
        if (!running || stale || total === 0) return
        if (typeof window === 'undefined' || typeof document === 'undefined') return
        const id = window.setInterval(() => setNowTick(v => (v + 1) % 100000), 1000)
        return () => window.clearInterval(id)
      }, [running, stale, total])

      const elapsedMs = tm.startedAt > 0
        ? ((tm.finishedAt > 0 ? tm.finishedAt : nowMs) - tm.startedAt)
        : 0

      // Honest step-pace ETA (only after >= 1 step finishes, avoiding word-count guess error).
      let etaMs = 0
      let etaOverrun = false
      if (running && !stale && total > 1 && done > 0 && done < total && elapsedMs >= 3000) {
        const avgPerStep = elapsedMs / done
        const activeStepObj = activeIndex >= 0 ? steps[activeIndex] : null
        if (activeStepObj && activeStepObj.elapsedMs > avgPerStep * 2.2) {
          etaOverrun = true
        } else {
          etaMs = Math.round(avgPerStep * (total - done))
        }
      }

      const interrupted = !running && !stale && activeCount > 0 && (buf.interrupted || hasPlan)

      // Merge stored history + conversation-recovered history so restarts keep history.
      const storedHist = readStoredHistory(sessionKey)
      const activeSig = synthetic ? '' : planSignature(shown)
      const history = mergeHistoryRounds(storedHist, chatInfo.historyRounds, activeSig)

      const activeItem = activeIndex >= 0 ? shown[activeIndex] : null
      const activeStep = activeIndex >= 0 ? steps[activeIndex] : null
      const prevDoneStep = lastCompletedIndex >= 0 ? steps[lastCompletedIndex] : null
      const nextPendingStep = nextPendingIndex >= 0 ? steps[nextPendingIndex] : null
      const percent = total > 0
        ? Math.round((done / total) * 100)
        : 0

      return {
        running,
        blank,
        shown,
        steps,
        activeSteps,
        total,
        done,
        activeCount,
        pendingCount,
        flaggedCount,
        activeIndex,
        activeItem,
        activeStep,
        prevDoneStep,
        nextPendingStep,
        stale,
        interrupted,
        synthetic,
        mode,
        isSingleMode,
        percent,
        elapsedMs,
        etaMs,
        etaOverrun,
        phaseCounts,
        history,
        nowTick,
      }
    }

    /**
     * Build a crisp, human-readable executive summary for the current state.
     */
    function buildExecutiveSummary(view, t) {
      const tx = (k, fb, vars) => formatCopy(t, k, fb, vars)
      const { total, done, activeCount, pendingCount, activeStep, nextPendingStep, stale, running, isSingleMode, synthetic } = view
      const complete = total > 0 && done === total

      if (total === 0) {
        return {
          headline: t('noPlan'),
          subline: t('emptyHint'),
        }
      }

      if (isSingleMode) {
        const step = view.steps[0]
        const displayTask = step && step.title
          ? clip(step.title, 36)
          : (complete ? t('singleDoneTitle') : t('singleDefaultTitle'))
        if (complete) {
          return {
            headline: synthetic && !step.title
              ? t('singleDoneTitle')
              : tx('execSingleDone', '单步任务已完成：{task}', { task: displayTask }),
            subline: t('singleDoneHint'),
          }
        }
        return {
          headline: synthetic && !step.title
            ? t('thinkingNow')
            : tx('execSingleRunning', '正在执行单步任务：{task}', { task: displayTask }),
          subline: t('singleRunningHint'),
        }
      }

      const countsLine = tx('execSublineCounts', '已完成 {done} · 进行中 {active} · 待开始 {pending}', {
        done,
        active: activeCount,
        pending: pendingCount,
      })

      if (stale) {
        return {
          headline: tx('execStale', '上一轮结果回顾（已完成 {done}/{total} 步）', { done, total }),
          subline: countsLine,
        }
      }

      if (complete) {
        return {
          headline: tx('execMultiDone', '本轮 {total} 项工作步骤已全部完成', { total }),
          subline: countsLine,
        }
      }

      if (running && activeStep) {
        return {
          headline: tx('execMultiRunning', '正推进第 {n}/{total} 步：{task}', {
            n: activeStep.index + 1,
            total,
            task: clip(activeStep.title, 26),
          }),
          subline: countsLine,
        }
      }

      if (running && nextPendingStep) {
        return {
          headline: tx('execMultiBetween', '已完成 {done}/{total} 步，下一步：{task}', {
            done,
            total,
            task: clip(nextPendingStep.title, 24),
          }),
          subline: countsLine,
        }
      }

      return {
        headline: tx('execMultiIdlePartial', '已完成 {done}/{total} 步，尚余 {remaining} 步待处理', {
          done,
          total,
          remaining: total - done,
        }),
        subline: countsLine,
      }
    }

    /**
     * Render a clean numbered Markdown checklist (compatible with existing copy action).
     */
    function planMarkdown(shown, t) {
      return shown
        .map((item, index) => {
          const text = cleanSpaces(item && item.content) || t('singleDefaultTitle')
          const status = normalizeStatus(item && item.status)
          const mark = status === 'completed' ? 'x' : ' '
          const note = status === 'in_progress' ? ` (${t('statusActive')})` : ''
          return `${index + 1}. [${mark}] ${text}${note}`
        })
        .join('\n')
    }

    /**
     * Render a structured Markdown progress report for the right sidebar panel.
     */
    function planReportMarkdown(view, t) {
      const exec = buildExecutiveSummary(view, t)
      const lines = [
        `### ${t('title')} (${view.done}/${view.total} · ${view.percent}%)`,
        `> ${exec.headline}`,
        '',
        planMarkdown(view.shown, t),
      ]
      return lines.join('\n')
    }

    /**
     * Render a structured JSON snapshot for power-user export / debugging.
     */
    function planJsonSnapshot(view, sessionId, t) {
      const exec = buildExecutiveSummary(view, t)
      return JSON.stringify({
        version: BUILD_VERSION,
        sessionId: sessionId || null,
        exportedAt: new Date().toISOString(),
        mode: view.mode,
        stale: view.stale,
        interrupted: view.interrupted,
        summary: exec.headline,
        metrics: {
          total: view.total,
          done: view.done,
          active: view.activeCount,
          pending: view.pendingCount,
          flagged: view.flaggedCount,
          percent: view.percent,
          elapsedMs: view.elapsedMs,
        },
        steps: view.steps.map(st => ({
          index: st.index + 1,
          title: st.title,
          detail: st.detail || undefined,
          raw: st.raw,
          status: st.status,
          flagged: st.flagged || undefined,
          phase: st.phaseKey || undefined,
        })),
      }, null, 2)
    }

    function copyText(text) {
      try {
        const clipboard = typeof navigator === 'undefined' ? null : navigator.clipboard
        if (!clipboard || typeof clipboard.writeText !== 'function') return null
        const written = clipboard.writeText(text)
        return written && typeof written.then === 'function' ? written : null
      } catch {
        return null
      }
    }

    /* =====================================================================
     * Inline SVG Glyphs (minimal monochrome, inherits currentColor)
     * ===================================================================== */

    function CopyGlyph() {
      return h('svg', {
        width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none',
        'aria-hidden': true, focusable: 'false',
      },
      h('rect', { x: 5.5, y: 5.5, width: 8, height: 8, rx: 2, stroke: 'currentColor', strokeWidth: 1.3 }),
      h('path', {
        d: 'M10.6 5.5V4.2c0-.9-.7-1.6-1.6-1.6H4.2c-.9 0-1.6.7-1.6 1.6v4.8c0 .9.7 1.6 1.6 1.6h1.3',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round',
      }))
    }

    function CopiedGlyph() {
      return h('svg', {
        width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none',
        'aria-hidden': true, focusable: 'false',
      }, h('path', {
        d: 'M3.4 8.5l3 3 6.2-6.6',
        stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    function CheckGlyph() {
      return h('svg', {
        width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none',
        'aria-hidden': true, focusable: 'false',
      }, h('path', {
        d: 'M3.4 8.5l3 3 6.2-6.6',
        stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    function PendingGlyph() {
      return h('svg', {
        width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none',
        'aria-hidden': true, focusable: 'false',
      }, h('circle', { cx: 8, cy: 8, r: 5.4, stroke: 'currentColor', strokeWidth: 1.5 }))
    }

    function ActiveGlyph(props) {
      return h('span', {
        className: props.live ? 'pb-dot pb-dot-live' : 'pb-dot',
        'aria-hidden': true,
      })
    }

    function BoardGlyph() {
      return h('svg', {
        width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none',
        'aria-hidden': true, focusable: 'false',
      },
      h('rect', { x: 1.6, y: 1.6, width: 12.8, height: 12.8, rx: 3.6, stroke: 'currentColor', strokeWidth: 1.3, opacity: 0.78 }),
      h('path', { d: 'M4.7 8.2l2.1 2.1 4.5-4.7', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function ChevronGlyph(props) {
      return h('svg', {
        width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none',
        'aria-hidden': true, focusable: 'false',
        style: { transform: props.open ? 'rotate(180deg)' : 'none', transition: 'transform .18s ease' },
      }, h('path', {
        d: 'M4 6.5L8 10.5l4-4',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    function PbWpInfoGlyph() {
      return h('svg', {
        viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.5, strokeLinecap: 'round',
        width: 14, height: 14, 'aria-hidden': true, focusable: 'false',
      },
      h('circle', { cx: 8, cy: 8, r: 6.25 }),
      h('path', { d: 'M8 7.25v3.5M8 5.1v.01' }))
    }

    function SidebarGlyph() {
      return h('svg', {
        width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none',
        'aria-hidden': true, focusable: 'false',
      },
      h('rect', { x: 2, y: 2.5, width: 12, height: 11, rx: 2, stroke: 'currentColor', strokeWidth: 1.3 }),
      h('path', { d: 'M10 2.5v11', stroke: 'currentColor', strokeWidth: 1.3 }))
    }

    function ClockGlyph() {
      return h('svg', {
        width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none',
        'aria-hidden': true, focusable: 'false',
      },
      h('circle', { cx: 8, cy: 8, r: 6, stroke: 'currentColor', strokeWidth: 1.4 }),
      h('path', { d: 'M8 4.6V8l2.4 1.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function SingleFocusGlyph() {
      return h('svg', {
        width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none',
        'aria-hidden': true, focusable: 'false',
      },
      h('circle', { cx: 8, cy: 8, r: 6, stroke: 'currentColor', strokeWidth: 1.4 }),
      h('circle', { cx: 8, cy: 8, r: 2.3, fill: 'currentColor' }))
    }

    /* =====================================================================
     * Resilient Error Boundary (auto-resets on session switch + manual retry)
     * ===================================================================== */

    class BoardBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { failed: false, detail: '', sessionKey: props && props.sessionKey ? props.sessionKey : '' }
      }

      static getDerivedStateFromError(error) {
        return {
          failed: true,
          detail: error && error.message ? String(error.message) : String(error),
        }
      }

      componentDidCatch(error) {
        try { console.warn('[progress-board]', error) } catch { /* optional */ }
      }

      render() {
        const currentKey = this.props && this.props.sessionKey ? this.props.sessionKey : ''
        if (this.state.failed && currentKey && currentKey !== this.state.sessionKey) {
          this.state = { failed: false, detail: '', sessionKey: currentKey }
        }
        if (!this.state.failed) return this.props.children
        const dict = preferChinese() ? DICT.zh : DICT.en
        return h('section', { className: 'pb-root pb-quiet', 'aria-label': dict.title },
          h('style', null, CSS),
          h('div', { className: 'pb-head' },
            h('span', { className: 'pb-lead' }, h(BoardGlyph)),
            h('span', { className: 'pb-title' }, dict.title),
            h('span', { className: 'pb-count' }, this.state.detail
              ? `${dict.errorNotice} · ${this.state.detail}`
              : dict.errorNotice),
            h('button', {
              type: 'button',
              className: 'pb-retry',
              onClick: () => {
                if (typeof this.setState === 'function') {
                  this.setState({ failed: false, detail: '', sessionKey: currentKey })
                }
              },
            }, dict.retry)))
      }
    }

    /* =====================================================================
     * Stylesheets (100% DSH Theme Tokens — Zero Hardcoded Colors)
     * ===================================================================== */

    const CSS = `
.pb-root {
  box-sizing: border-box;
  flex: none;
  overflow: hidden;
  margin: 0 auto;
  width: calc(
    100% -
    var(--dsh-composer-side-clearance) - var(--dsh-composer-side-clearance) -
    var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) -
    var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset)
  );
  max-width: calc(
    var(--dsh-composer-card-max-width) -
    var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) -
    var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset)
  );
  border: 0;
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg, 16px);
  background: var(--dsw-specific-menu);
  backdrop-filter: var(--dsw-menu-backdrop-filter);
  box-shadow: var(--dsw-elevation-panel);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
}
.pb-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px 0;
}
.pb-toggle {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.pb-toggle:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}
.pb-lead {
  display: grid;
  flex: none;
  place-items: center;
  color: var(--dsw-alias-state-business-primary);
}
.pb-title {
  flex: none;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.pb-count {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pb-stale {
  flex: none;
  padding: 0 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
}
.pb-single-pill {
  flex: none;
  padding: 0 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, transparent);
  color: var(--dsw-alias-state-business-primary);
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  white-space: nowrap;
}
.pb-chev {
  display: grid;
  flex: none;
  place-items: center;
  color: var(--dsw-alias-label-secondary);
}
.pb-copy {
  display: grid;
  flex: none;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.pb-copy:hover {
  background: var(--dsw-alias-interactive-bg-hover, transparent);
  color: var(--dsw-alias-label-primary);
}
.pb-copy:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 1px;
}
.pb-retry {
  flex: none;
  padding: 2px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  cursor: pointer;
}
.pb-retry:hover {
  background: var(--dsw-alias-interactive-bg-hover, transparent);
}
.pb-bar {
  position: relative;
  height: 6px;
  margin: 6px 12px 8px;
  overflow: hidden;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-secondary) 22%, transparent);
  box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l1);
}
.pb-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  border-radius: 999px;
  background: var(--dsw-alias-state-business-primary);
  transition: width .42s cubic-bezier(.22, .61, .36, 1);
}
.pb-fill-done {
  background: var(--dsw-alias-state-success-primary);
}
.pb-live {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 999px;
  background: linear-gradient(
    90deg,
    transparent,
    color-mix(in srgb, var(--dsw-alias-state-business-primary) 62%, transparent),
    transparent
  );
  background-size: 220% 100%;
  animation: pb-sweep 1.5s linear infinite;
}
@keyframes pb-sweep {
  from { background-position: 220% 0; }
  to { background-position: -220% 0; }
}
.pb-steps {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 176px;
  margin: 0;
  padding: 0 8px;
  overflow-y: auto;
  list-style: none;
}
.pb-step {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  padding: 4px 6px;
  border-radius: 8px;
  transition: background-color .2s ease, opacity .25s ease, color .25s ease;
}
.pb-step-main {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}
.pb-step[data-status="completed"] {
  color: var(--dsw-alias-label-secondary);
  opacity: .88;
}
.pb-step[data-status="pending"] {
  color: var(--dsw-alias-label-primary);
}
.pb-step[data-status="in_progress"] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent);
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}
.pb-step[data-flagged="true"] {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
  color: var(--dsw-alias-state-error-primary);
}
.pb-mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 16px;
  height: 20px;
  color: var(--dsw-alias-state-idle-primary);
}
.pb-ordinal {
  flex: none;
  width: 15px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.pb-step[data-status="completed"] .pb-mark {
  color: var(--dsw-alias-state-success-primary);
  opacity: .9;
}
.pb-step[data-status="in_progress"] .pb-mark {
  color: var(--dsw-alias-state-business-primary);
}
.pb-label-wrap {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.pb-label {
  min-width: 0;
  overflow-wrap: anywhere;
}
.pb-subdetail {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  font-weight: 400;
  overflow-wrap: anywhere;
}
.pb-chip {
  flex: none;
  align-self: center;
  padding: 0 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 16%, transparent);
  color: var(--dsw-alias-state-business-primary);
  font-size: 11px;
  line-height: 18px;
  font-weight: 500;
  white-space: nowrap;
}
.pb-dot {
  display: block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}
.pb-dot-live {
  animation: pb-pulse 1.6s ease-out infinite;
}
@keyframes pb-pulse {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--dsw-alias-state-business-primary) 45%, transparent); }
  70% { box-shadow: 0 0 0 6px transparent; }
  100% { box-shadow: 0 0 0 0 transparent; }
}
.pb-note {
  margin: 7px 12px 9px;
  padding-top: 7px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.pb-quiet {
  padding-bottom: 7px;
}
.pb-quiet .pb-head {
  padding-bottom: 1px;
}
.pb-note-live {
  display: block;
  flex: none;
  width: 6px;
  height: 6px;
  margin-top: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-state-business-primary);
  animation: pb-pulse 1.6s ease-out infinite;
}
.pb-note-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 2px;
  padding-left: 8px;
  border-left: 2px solid var(--dsw-alias-border-l2);
}
.pb-line {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  overflow-wrap: anywhere;
}
.pb-line-run {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}
.pb-line-text {
  flex: 1 1 auto;
  min-width: 0;
}
.pb-line-strong {
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}
.pb-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}
@media (prefers-reduced-motion: reduce) {
  .pb-fill, .pb-step, .pb-chev svg { transition: none; }
  .pb-live, .pb-dot, .pb-note-live { animation: none; }
}
`

    const PB_WP_CSS = `
.pb-panel.pb-wp {
  container: pbwp / inline-size;
  position: relative;
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  box-sizing: border-box;
  margin: 0;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: transparent;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
  font-weight: 400;
  scrollbar-gutter: stable;
}
.pb-wp *, .pb-wp *::before, .pb-wp *::after { box-sizing: border-box; }
.pb-wp p, .pb-wp h2, .pb-wp h3, .pb-wp ol { margin: 0; padding: 0; }

/* ---------- Workbench Header ---------- */
.pb-wp-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  flex-wrap: wrap;
}
.pb-wp-head-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.pb-wp-head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}
.pb-wp-logo {
  flex: none;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-state-business-primary);
}
.pb-wp-logo svg { width: 14px; height: 14px; display: block; }
.pb-wp-title {
  font-size: 14px;
  line-height: 20px;
  font-weight: 600;
  white-space: nowrap;
  color: var(--dsw-alias-label-primary);
}
.pb-wp-grow { flex: 1 1 auto; }

.pb-wp-badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  white-space: nowrap;
  color: var(--dsw-alias-label-secondary);
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent);
  border: 1px solid transparent;
}
.pb-wp-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: none; }
.pb-wp-badge[data-tone="running"] {
  color: var(--dsw-alias-state-business-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, transparent);
}
.pb-wp-badge[data-tone="running"] .pb-wp-dot { animation: pb-wp-breathe 1.6s ease-in-out infinite; }
.pb-wp-badge[data-tone="done"] {
  color: var(--dsw-alias-state-success-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent);
}
.pb-wp-badge[data-tone="idle"] .pb-wp-dot { background: var(--dsw-alias-state-idle-primary); }
.pb-wp-badge[data-tone="paused"] {
  color: var(--dsw-alias-state-warn-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent);
}
.pb-wp-badge[data-tone="stale"] {
  background: transparent;
  border: 1px dashed var(--dsw-alias-border-l2);
}
.pb-wp-badge[data-tone="stale"] .pb-wp-dot { background: var(--dsw-alias-state-idle-primary); }

.pb-wp-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm, 8px);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 16px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease;
}
.pb-wp-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
  border-color: var(--dsw-alias-border-l2);
}
.pb-wp-btn:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}
.pb-wp-btn[data-state="copied"] { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 40%, transparent); }
.pb-wp-btn[data-state="error"] { color: var(--dsw-alias-state-error-primary); }
.pb-wp-btn-ico, .pb-wp-btn-ico svg { display: block; width: 13px; height: 13px; }
.pb-wp-btn-sm {
  height: 24px;
  padding: 0 8px;
  font-size: 11px;
}

/* ---------- Stale Notice ---------- */
.pb-wp-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px dashed var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 16px;
}
.pb-wp-note svg { flex: none; width: 14px; height: 14px; margin-top: 1px; }
.pb-wp-note-warn {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 45%, var(--dsw-alias-border-l2));
  color: var(--dsw-alias-state-warn-primary);
}

/* ---------- Executive Summary & KPI Overview Card ---------- */
.pb-wp-sum {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px;
  border-radius: var(--dsw-radius-lg, 16px);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
}
.pb-wp-exec {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pb-wp-exec-kicker {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  line-height: 16px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--dsw-alias-label-secondary);
}
.pb-wp-elapsed {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
}
.pb-wp-eta {
  color: var(--dsw-alias-label-secondary);
}
.pb-wp-eta-over {
  color: var(--dsw-alias-state-warn-primary);
  font-weight: 600;
}
.pb-wp-exec-headline {
  font-size: 14px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.pb-wp-exec-sub {
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}

.pb-wp-metrics-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.pb-wp-pct {
  display: flex;
  align-items: baseline;
  gap: 2px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}
.pb-wp-pct-num {
  font-size: 28px;
  line-height: 32px;
  font-weight: 600;
  letter-spacing: -0.02em;
}
.pb-wp-pct-unit {
  font-size: 13px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}
.pb-wp-kpi-grid {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.pb-wp-kpi {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}
.pb-wp-kpi-val {
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.pb-wp-kpi[data-kind="done"] .pb-wp-kpi-val { color: var(--dsw-alias-state-success-primary); }
.pb-wp-kpi[data-kind="active"] .pb-wp-kpi-val { color: var(--dsw-alias-state-business-primary); }

/* Segmented interactive progress bar */
.pb-wp-track {
  display: flex;
  gap: 4px;
  height: 8px;
}
.pb-wp-seg {
  flex: 1 1 0;
  min-width: 4px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
  cursor: pointer;
  transition: background-color 280ms ease, transform 160ms ease;
}
.pb-wp-seg:hover { transform: scaleY(1.25); }
.pb-wp-seg:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.pb-wp-seg[data-status="completed"] { background: var(--dsw-alias-state-success-primary); }
.pb-wp-seg[data-status="in_progress"] { background: var(--dsw-alias-state-business-primary); }
.pb-wp[data-state="running"] .pb-wp-seg[data-status="in_progress"] { animation: pb-wp-breathe 1.6s ease-in-out infinite; }
.pb-wp[data-stale="true"] .pb-wp-seg[data-status="in_progress"] { background: var(--dsw-alias-state-idle-primary); }
.pb-wp-track[data-mode="bar"] {
  gap: 0;
  border-radius: 4px;
  overflow: hidden;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
}
.pb-wp-track-fill {
  height: 100%;
  border-radius: inherit;
  background: var(--dsw-alias-state-success-primary);
  transition: width 320ms cubic-bezier(0.2, 0, 0, 1);
}

/* ---------- Single-Step Adaptive Focus Card ---------- */
.pb-wp-single {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: var(--dsw-radius-lg, 16px);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
}
.pb-wp[data-state="running"] .pb-wp-single {
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 40%, var(--dsw-alias-border-l1));
}
.pb-wp[data-state="done"] .pb-wp-single {
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 35%, var(--dsw-alias-border-l1));
}
.pb-wp-single-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.pb-wp-single-kicker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  line-height: 16px;
  font-weight: 600;
  color: var(--dsw-alias-state-business-primary);
}
.pb-wp[data-state="done"] .pb-wp-single-kicker {
  color: var(--dsw-alias-state-success-primary);
}
.pb-wp-single-main {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.pb-wp-single-body {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pb-wp-single-title {
  font-size: 15px;
  line-height: 22px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.pb-wp-single-detail {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.pb-wp-single-bar {
  position: relative;
  height: 6px;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
}
.pb-wp-single-fill {
  height: 100%;
  border-radius: inherit;
  background: var(--dsw-alias-state-success-primary);
  transition: width 320ms ease;
}
.pb-wp-single-hint {
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary);
  padding-top: 8px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}

/* ---------- Active Focus & Context Relay Card (Multi-Step) ---------- */
.pb-wp-focus {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  border-radius: var(--dsw-radius-lg, 16px);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-left: 3px solid var(--dsw-alias-border-l2);
}
.pb-wp[data-state="running"] .pb-wp-focus {
  border-left-color: var(--dsw-alias-state-business-primary);
}
.pb-wp[data-state="done"] .pb-wp-focus {
  border-left-color: var(--dsw-alias-state-success-primary);
}
.pb-wp-focus-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.pb-wp-focus-k {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  line-height: 16px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
}
.pb-wp[data-state="running"] .pb-wp-focus-k { color: var(--dsw-alias-state-business-primary); }
.pb-wp[data-state="done"] .pb-wp-focus-k { color: var(--dsw-alias-state-success-primary); }
.pb-wp-focus-title {
  font-size: 14px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.pb-wp-focus-title[data-muted="true"] {
  font-weight: 400;
  color: var(--dsw-alias-label-secondary);
}
.pb-wp-focus-detail {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.pb-wp-relay {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.pb-wp-relay-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 6px 8px;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-2);
}
.pb-wp-relay-k {
  font-size: 11px;
  line-height: 15px;
  color: var(--dsw-alias-label-secondary);
}
.pb-wp-relay-v {
  font-size: 12px;
  line-height: 17px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ---------- Step Workspace & Filter Bar ---------- */
.pb-wp-workspace {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pb-wp-listhead {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 2px;
  font-size: 12px;
  line-height: 16px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
}
.pb-wp-listcount {
  min-width: 20px;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  font-size: 11px;
  line-height: 18px;
  font-weight: 500;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.pb-wp-filters {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.pb-wp-filter {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}
.pb-wp-filter:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.pb-wp-filter:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}
.pb-wp-filter[data-active="true"] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 42%, transparent);
  color: var(--dsw-alias-state-business-primary);
}
.pb-wp-filter-n {
  opacity: 0.78;
  font-variant-numeric: tabular-nums;
}
.pb-wp-filter-empty {
  padding: 16px 12px;
  border: 1px dashed var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 12px);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  text-align: center;
}

/* ---------- Timeline Step List ---------- */
.pb-wp-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.pb-wp .pb-wp-list > .pb-wp-step {
  position: relative;
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  column-gap: 10px;
  align-items: start;
  margin: 0;
  padding: 8px 10px 8px 6px;
  border: 1px solid transparent;
  border-radius: var(--dsw-radius-md, 12px);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
  cursor: pointer;
  scroll-margin-block: 16px;
  transition: background-color 180ms ease, border-color 180ms ease;
}
.pb-wp .pb-wp-list > .pb-wp-step:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
/* Vertical timeline connector */
.pb-wp .pb-wp-list > .pb-wp-step::after {
  content: "";
  position: absolute;
  left: 17px;
  top: 32px;
  bottom: -10px;
  width: 2px;
  border-radius: 1px;
  background: var(--dsw-alias-border-l1);
}
.pb-wp .pb-wp-list > .pb-wp-step:last-child::after { display: none; }
.pb-wp .pb-wp-list > .pb-wp-step[data-status="completed"]::after {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 42%, transparent);
}

.pb-wp-node {
  position: relative;
  z-index: 1;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--dsw-alias-bg-base);
  border: 1.5px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.pb-wp-node svg { width: 12px; height: 12px; display: block; }
.pb-wp-step[data-status="completed"] .pb-wp-node {
  background: var(--dsw-alias-state-success-primary);
  border-color: var(--dsw-alias-state-success-primary);
  color: var(--dsw-alias-bg-base);
}
.pb-wp-step[data-status="in_progress"] .pb-wp-node {
  border-color: var(--dsw-alias-state-business-primary);
  color: var(--dsw-alias-state-business-primary);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent);
}
.pb-wp[data-state="running"] .pb-wp-step[data-status="in_progress"] .pb-wp-node {
  animation: pb-wp-ring 2s ease-out infinite;
}

.pb-wp-body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding-top: 1px;
}
.pb-wp-row-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.pb-wp-text {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
  white-space: normal;
  color: var(--dsw-alias-label-primary);
}
.pb-wp-detail {
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.pb-wp-phase {
  flex: none;
  padding: 0 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  font-size: 10px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}
.pb-wp-status {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}
.pb-wp-idx { opacity: 0.8; }
.pb-wp-sep { width: 3px; height: 3px; border-radius: 50%; background: currentColor; opacity: 0.55; }
.pb-wp-step[data-status="completed"] .pb-wp-text {
  color: var(--dsw-alias-label-secondary);
}
.pb-wp-step[data-status="pending"] .pb-wp-text {
  color: var(--dsw-alias-label-primary);
}
.pb-wp .pb-wp-list > .pb-wp-step[data-active="true"],
.pb-wp .pb-wp-list > .pb-wp-step[data-active="true"]:hover {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 8%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 26%, transparent);
}
.pb-wp-step[data-active="true"] .pb-wp-text { font-weight: 600; color: var(--dsw-alias-label-primary); }
.pb-wp-step[data-active="true"] .pb-wp-status { color: var(--dsw-alias-state-business-primary); font-weight: 600; }
.pb-wp .pb-wp-list > .pb-wp-step[data-flagged="true"] {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 34%, transparent);
}
.pb-wp-step[data-flagged="true"] .pb-wp-node {
  border-color: var(--dsw-alias-state-error-primary);
  color: var(--dsw-alias-state-error-primary);
}
.pb-wp-flag-pill {
  flex: none;
  padding: 0 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, transparent);
  color: var(--dsw-alias-state-error-primary);
  font-size: 10px;
  line-height: 18px;
  font-weight: 600;
  white-space: nowrap;
}
.pb-wp-parallel-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 2px;
}
.pb-wp-parallel-item {
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}

/* Inline Step Inspector */
.pb-wp-inspector {
  margin-top: 8px;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pb-wp-insp-label {
  font-size: 11px;
  line-height: 15px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
}
.pb-wp-insp-text {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.pb-wp-insp-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}

/* Stale outline de-emphasis */
.pb-wp[data-stale="true"] .pb-wp-list > .pb-wp-step[data-active="true"],
.pb-wp[data-stale="true"] .pb-wp-list > .pb-wp-step[data-active="true"]:hover {
  background: color-mix(in srgb, var(--dsw-alias-state-idle-primary) 10%, transparent);
  border-color: transparent;
}
.pb-wp[data-stale="true"] .pb-wp-step[data-status="in_progress"] .pb-wp-node {
  border-color: var(--dsw-alias-state-idle-primary);
  color: var(--dsw-alias-state-idle-primary);
  box-shadow: none;
}
.pb-wp[data-stale="true"] .pb-wp-step[data-active="true"] .pb-wp-status {
  color: var(--dsw-alias-label-secondary);
}

/* ---------- Empty State ---------- */
.pb-wp-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 6px;
  padding: 28px 16px 24px;
  border: 1px dashed var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg, 16px);
  background: var(--dsw-alias-bg-layer-1);
}
.pb-wp-empty-ico {
  width: 40px;
  height: 40px;
  margin-bottom: 6px;
  display: grid;
  place-items: center;
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
}
.pb-wp-empty-ico svg { width: 20px; height: 20px; display: block; }
.pb-wp-empty-title { font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.pb-wp-empty-hint { max-width: 260px; font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); }
.pb-wp-ghost { width: 100%; max-width: 240px; display: flex; flex-direction: column; gap: 10px; margin-top: 16px; }
.pb-wp-ghost-row { display: flex; align-items: center; gap: 10px; }
.pb-wp-ghost-row i { flex: none; width: 16px; height: 16px; border-radius: 50%; border: 1.5px dashed var(--dsw-alias-border-l2); }
.pb-wp-ghost-row b { flex: 1 1 auto; height: 8px; border-radius: 4px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); }
.pb-wp-ghost-row:nth-child(2) b { flex: 0 0 72%; }
.pb-wp-ghost-row:nth-child(3) b { flex: 0 0 50%; }

.pb-wp-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

/* ---------- History View ---------- */
.pb-wp-histbtn[data-active="true"] {
  color: var(--dsw-alias-state-business-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 45%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 8%, transparent);
}
.pb-wp-hist { display: flex; flex-direction: column; gap: 10px; }
.pb-wp-histcard {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-1);
}
.pb-wp-histhead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.pb-wp-histhead-left {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}
.pb-wp-histtitle { font-size: 12px; line-height: 16px; font-weight: 600; color: var(--dsw-alias-label-primary); white-space: nowrap; }
.pb-wp-histmeta { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.pb-wp-histpct { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); opacity: 0.78; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pb-wp-histtheme {
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.pb-wp-histbar {
  display: block;
  height: 4px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
  overflow: hidden;
}
.pb-wp-histbar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--dsw-alias-state-success-primary);
  opacity: .8;
}
.pb-wp-histlist .pb-wp-step {
  padding: 4px 6px;
  cursor: default;
}
.pb-wp-histlist .pb-wp-step::after { display: none; }
.pb-wp-histlist .pb-wp-node { width: 20px; height: 20px; font-size: 10px; }
.pb-wp-histlist .pb-wp-text { font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); }
.pb-wp-histlist .pb-wp-step[data-status="completed"] .pb-wp-text { text-decoration: line-through; opacity: .75; }
.pb-wp-histlist .pb-wp-step[data-status="in_progress"] .pb-wp-text { color: var(--dsw-alias-label-primary); font-weight: 500; }

/* ---------- Keyboard Focus & Cursor ---------- */
.pb-wp-list:focus { outline: none; }
.pb-wp-list:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--dsw-alias-state-business-primary) 55%, transparent);
  outline-offset: 2px;
  border-radius: 8px;
}
.pb-wp .pb-wp-list > .pb-wp-step[data-cursor="true"] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 9%, transparent);
  box-shadow: inset 2px 0 0 var(--dsw-alias-state-business-primary);
}
.pb-wp-kbd {
  font-size: 10px;
  line-height: 16px;
  font-weight: 400;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  white-space: nowrap;
}

/* ---------- Narrow Sidebar Responsive Layout ---------- */
@container pbwp (max-width: 320px) {
  .pb-wp-relay { grid-template-columns: minmax(0, 1fr); }
  .pb-wp-kbd { display: none; }
}
@container pbwp (max-width: 280px) {
  .pb-wp-logo { display: none; }
  .pb-wp-btn { padding: 0 7px; }
  .pb-wp-btn-txt { display: none; }
  .pb-wp-sum { padding: 12px; }
  .pb-wp-pct-num { font-size: 24px; line-height: 28px; }
}

/* ---------- Subtle Animations ---------- */
@keyframes pb-wp-breathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }
@keyframes pb-wp-ring {
  0%   { box-shadow: 0 0 0 0 color-mix(in srgb, var(--dsw-alias-state-business-primary) 40%, transparent); }
  70%  { box-shadow: 0 0 0 8px transparent; }
  100% { box-shadow: 0 0 0 4px color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent); }
}
.pb-wp:not([data-state="running"]) * { animation: none !important; }
@keyframes pb-wp-cue {
  0%   { transform: scale(1); }
  45%  { transform: scale(1.07); }
  100% { transform: scale(1); }
}
@media (prefers-reduced-motion: no-preference) {
  .pb-wp-badge[data-tone="done"] {
    animation: pb-wp-cue .5s ease-out 1 !important;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-success-primary) 18%, transparent);
  }
}
@media (prefers-reduced-motion: reduce) {
  .pb-wp *, .pb-wp *::before, .pb-wp *::after { animation: none !important; transition: none !important; }
}
`

    /* =====================================================================
     * Surface 1: Composer Dock (`ProgressBoard`) — Compact Live Radar
     * ===================================================================== */

    function ProgressBoard(props) {
      const t = makeT(props)
      const view = useWorkProgress(props)
      const noteRef = useRef(null)
      const listRef = useRef(null)
      const [open, setOpen] = useState(() => !readCollapsedPref())
      const [copied, setCopied] = useState(false)
      const copyTimerRef = useRef(null)

      useEffect(() => () => {
        if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      }, [])

      useEffect(() => {
        const container = listRef.current
        if (!container || !open) return
        const row = container.querySelector('[data-active="true"]')
        if (!row) return
        const top = row.offsetTop
        const bottom = top + row.offsetHeight
        if (top < container.scrollTop) container.scrollTop = top
        else if (bottom > container.scrollTop + container.clientHeight) {
          container.scrollTop = bottom - container.clientHeight
        }
      }, [view.activeIndex, view.total, open])

      const { shown, steps, total, done, activeIndex, activeItem, activeStep, running, blank, stale, percent, isSingleMode, synthetic } = view
      const quiet = total === 0 && !running
      const complete = total > 0 && done === total
      const label = t('title')
      const doneLabel = t('statusDone')

      if (quiet) {
        if (blank) return null
        return h('section', { className: 'pb-root pb-quiet', 'aria-label': label },
          h('style', null, CSS),
          h('div', { className: 'pb-head' },
            h('span', { className: 'pb-lead' }, h(BoardGlyph)),
            h('span', { className: 'pb-title' }, label),
            h('span', { className: 'pb-count' }, t('noPlan'))))
      }

      const statusKey = {
        pending: 'statusPending',
        in_progress: 'statusActive',
        completed: 'statusDone',
      }

      const singleTitle = isSingleMode && steps[0] && steps[0].title
        ? steps[0].title
        : (complete ? t('singleDoneTitle') : t('singleDefaultTitle'))

      let summary = ''
      if (isSingleMode) {
        summary = complete
          ? formatCopy(t, 'dockSingleDone', '单步已完成 · {task}', { task: clip(singleTitle, COMPACT_LIMIT) })
          : formatCopy(t, 'dockSingleRunning', '单步执行 · {task}', { task: clip(singleTitle, COMPACT_LIMIT) })
      } else if (total > 0) {
        const compactTask = !open && running && activeStep
          ? ` · ${clip(activeStep.title, COMPACT_LIMIT)}`
          : (!open && complete ? ` · ${t('stateDone')}` : '')
        summary = `${done}/${total}${compactTask}`
      } else {
        summary = t('working')
      }

      const barText = total > 0 ? `${done}/${total} · ${doneLabel}` : t('working')

      const copyOutline = () => {
        const written = copyText(planMarkdown(shown, t))
        if (!written) return
        written.then(() => {
          setCopied(true)
          if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
          copyTimerRef.current = setTimeout(() => setCopied(false), 1600)
        }).catch(() => { /* clipboard denied */ })
      }

      const copyButton = total > 0 && open && !synthetic
        ? h('button', {
          type: 'button',
          className: 'pb-copy',
          'aria-label': copied ? t('copied') : t('copy'),
          title: copied ? t('copied') : t('copy'),
          onClick: copyOutline,
        }, copied ? h(CopiedGlyph) : h(CopyGlyph))
        : null

      const openSidebarButton = typeof openSidebarTab === 'function'
        ? h('button', {
          type: 'button',
          className: 'pb-copy',
          'aria-label': t('openSidebar'),
          title: t('openSidebar'),
          onClick: () => {
            try { openSidebarTab(TAB_KIND) } catch { /* host optional */ }
          },
        }, h(SidebarGlyph))
        : null

      const head = h('div', { className: 'pb-head' },
        h('button', {
          type: 'button',
          className: 'pb-toggle',
          'aria-expanded': open,
          'aria-label': open ? t('collapse') : t('expand'),
          onClick: () => setOpen(value => {
            const next = !value
            writeCollapsedPref(!next)
            return next
          }),
        },
        h('span', { className: 'pb-lead' }, h(BoardGlyph)),
        h('span', { className: 'pb-title' }, label),
        isSingleMode && !stale ? h('span', { className: 'pb-single-pill' }, t('singleBadge')) : null,
        stale ? h('span', { className: 'pb-stale' }, t('previous')) : null,
        h('span', {
          className: 'pb-count',
          'aria-live': 'polite',
          'aria-atomic': 'true',
        }, summary),
        h('span', { className: 'pb-chev' }, h(ChevronGlyph, { open }))),
      openSidebarButton,
      copyButton)

      const bar = h('div', {
        className: 'pb-bar',
        role: 'progressbar',
        'aria-label': label,
        'aria-valuemin': 0,
        'aria-valuemax': total > 0 ? total : 100,
        'aria-valuenow': total > 0 ? done : 0,
        'aria-valuetext': barText,
      },
      total > 0 ? h('div', {
        className: complete ? 'pb-fill pb-fill-done' : 'pb-fill',
        style: { width: `${percent}%` },
      }) : null,
      !stale && running && (activeItem || total === 0)
        ? h('div', {
          className: 'pb-live',
          style: total > 0
            ? { left: `${(done / total) * 100}%`, width: `${Math.max(100 / total, 6)}%` }
            : { left: '0%', width: '100%' },
        })
        : null)

      // In Single-Step Mode, keep the composer dock ultra-clean (no multi-row list chrome).
      const stepList = total > 1 && open
        ? h('ul', { className: 'pb-steps', ref: listRef },
          steps.map((step, index) => {
            const active = step.status === 'in_progress'
            const live = active && running && !stale
            return h('li', {
              key: `${index}:${step.raw}`,
              className: 'pb-step',
              'data-status': step.status,
              'data-active': active ? 'true' : undefined,
              'data-flagged': step.flagged ? 'true' : undefined,
            },
            h('div', { className: 'pb-step-main' },
              h('span', { className: 'pb-ordinal', 'aria-hidden': true }, String(index + 1)),
              h('span', { className: 'pb-mark' },
                step.status === 'completed'
                  ? h(CheckGlyph)
                  : active ? h(ActiveGlyph, { live }) : h(PendingGlyph)),
              h('span', { className: 'pb-label-wrap' },
                h('span', { className: 'pb-label' }, step.title),
                step.detail ? h('span', { className: 'pb-subdetail' }, step.detail) : null),
              live
                ? h('span', { className: 'pb-chip' }, t('statusActive'))
                : h('span', { className: 'pb-sr' }, t(statusKey[step.status] || 'statusPending'))))
          }))
        : null

      // Clear, accurate bottom status line.
      let taskLine = ''
      if (isSingleMode) {
        taskLine = complete ? singleTitle : (running ? singleTitle : t('idleLine'))
      } else if (complete && !running) {
        taskLine = formatCopy(t, 'dockAllDone', '全部 {total} 项任务已完成', { total })
      } else if (!running) {
        taskLine = t('idleLine')
      } else if (activeStep) {
        taskLine = activeStep.title
      } else if (view.nextPendingStep) {
        taskLine = formatCopy(t, 'nextUpStep', '待执行 · 第 {n}/{total} 步', {
          n: view.nextPendingStep.index + 1,
          total,
        }) + ' · ' + view.nextPendingStep.title
      } else {
        taskLine = t('thinkingNow')
      }

      const note = open
        ? h('div', { className: 'pb-note' },
          h('div', { className: 'pb-note-body', ref: noteRef },
            h('div', { className: 'pb-line pb-line-strong pb-line-run' },
              running && !complete ? h('span', { className: 'pb-note-live', 'aria-hidden': true }) : null,
              h('span', { className: 'pb-line-text' }, taskLine))))
        : null

      return h('section', {
        className: 'pb-root',
        'aria-label': label,
        'data-mode': view.mode,
      },
      h('style', null, CSS),
      head,
      bar,
      stepList,
      note)
    }

    function BoardEntry(props) {
      const sk = props && props.sessionId !== undefined ? String(props.sessionId) : ''
      return h(BoardBoundary, { sessionKey: sk }, h(ProgressBoard, props))
    }

    /* =====================================================================
     * Surface 2: Right Sidebar Workbench (`BoardPanel` & `HistoryView`)
     * ===================================================================== */

    /**
     * Read-only session history archive with auto-generated round summaries
     * and one-click round copy.
     */
    function HistoryView(props) {
      const history = Array.isArray(props.history) ? props.history : EMPTY
      const tx = props.tx
      const t = props.t || (key => tx(key, fallbackT(key)))
      const [copiedRound, setCopiedRound] = useState(-1)
      const [expandedMap, setExpandedMap] = useState({})
      const timerRef = useRef(0)

      useEffect(() => () => clearTimeout(timerRef.current), [])

      if (history.length === 0) {
        return h('div', { className: 'pb-wp-hist' },
          h('p', { className: 'pb-wp-note' }, h(PbWpInfoGlyph),
            h('span', null, tx('historyEmpty', '还没有历史大纲。'))))
      }

      const onCopyRound = (items, r) => {
        const p = copyText(planMarkdown(items, t))
        if (!p) return
        const markCopied = () => {
          setCopiedRound(r)
          clearTimeout(timerRef.current)
          timerRef.current = setTimeout(() => setCopiedRound(-1), 1500)
        }
        if (typeof p.then === 'function') p.then(markCopied, () => {})
        else markCopied()
      }

      return h('div', { className: 'pb-wp-hist' },
        history.map((round, r) => {
          const items = Array.isArray(round && round.items) ? round.items : EMPTY
          const rs = summarizeRound(items, t)
          const collapsible = rs.steps.length > 6
          const isOpen = !collapsible || expandedMap[r] === true
          const visibleSteps = isOpen ? rs.steps : rs.steps.slice(0, 4)

          return h('section', { key: 'r' + r, className: 'pb-wp-histcard' },
            h('div', { className: 'pb-wp-histhead' },
              h('div', { className: 'pb-wp-histhead-left' },
                h('span', { className: 'pb-wp-histtitle' }, tx('historyRound', '上 {n} 轮', { n: r + 1 })),
                h('span', { className: 'pb-wp-histmeta' }, rs.done + ' / ' + rs.total),
                h('span', { className: 'pb-wp-histpct' }, rs.percent + '%')),
              h('button', {
                type: 'button',
                className: 'pb-wp-btn pb-wp-btn-sm',
                'data-state': copiedRound === r ? 'copied' : 'idle',
                'aria-label': copiedRound === r ? tx('copied', '已复制') : tx('copyRound', '复制本轮'),
                onClick: () => onCopyRound(items, r),
              },
              h('span', { className: 'pb-wp-btn-ico', 'aria-hidden': true },
                h(copiedRound === r ? CopiedGlyph : CopyGlyph)),
              h('span', { className: 'pb-wp-btn-txt' },
                copiedRound === r ? tx('copied', '已复制') : tx('copyRound', '复制本轮')))),
            rs.theme ? h('p', { className: 'pb-wp-histtheme' }, rs.theme) : null,
            h('span', { className: 'pb-wp-histbar', 'aria-hidden': 'true' },
              h('i', { style: { width: rs.percent + '%' } })),
            h('ol', { className: 'pb-wp-list pb-wp-histlist' },
              visibleSteps.map((step, i) => h('li', {
                key: 'h' + i,
                className: 'pb-row pb-wp-step',
                'data-status': step.status,
                'data-active': 'false',
              },
              h('span', { className: 'pb-wp-node', 'aria-hidden': 'true' },
                step.status === 'completed' ? h(CheckGlyph) : String(i + 1)),
              h('div', { className: 'pb-wp-body' },
                h('p', { className: 'pb-wp-text' }, step.title))))),
            collapsible
              ? h('button', {
                type: 'button',
                className: 'pb-wp-btn pb-wp-btn-sm',
                onClick: () => setExpandedMap(prev => ({ ...prev, [r]: !isOpen })),
              }, isOpen ? tx('hideSteps', '收起步骤') : `${tx('showSteps', '展开步骤')} (${rs.steps.length})`)
              : null)
        }))
    }

    /**
     * Full right-sidebar workbench panel.
     */
    function BoardPanel(props) {
      const t = makeT(props)
      const view = useWorkProgress(props)
      const sessionKey = props && props.sessionId !== undefined ? String(props.sessionId) : ''

      const [historyOpen, setHistoryOpen] = useState(false)
      const [cursor, setCursor] = useState(-1)
      const [inspectedIdx, setInspectedIdx] = useState(-1)
      const [statusFilter, setStatusFilter] = useState('all') // all | in_progress | pending | completed
      const [copyState, setCopyState] = useState('idle') // idle | copied | error
      const [jsonCopyState, setJsonCopyState] = useState('idle')
      const [stepCopyIdx, setStepCopyIdx] = useState(-1)

      const copyTimer = useRef(0)
      const jsonCopyTimer = useRef(0)
      const stepCopyTimer = useRef(0)
      const prevSessionRef = useRef(sessionKey)
      const listRef = useRef(null)

      // Reset interactive view state cleanly when switching sessions.
      if (prevSessionRef.current !== sessionKey) {
        prevSessionRef.current = sessionKey
        if (historyOpen) setHistoryOpen(false)
        if (cursor !== -1) setCursor(-1)
        if (inspectedIdx !== -1) setInspectedIdx(-1)
        if (statusFilter !== 'all') setStatusFilter('all')
      }

      useEffect(() => () => {
        clearTimeout(copyTimer.current)
        clearTimeout(jsonCopyTimer.current)
        clearTimeout(stepCopyTimer.current)
      }, [])

      const tx = (key, fallback, vars) => formatCopy(t, key, fallback, vars)

      const flash = s => {
        setCopyState(s)
        clearTimeout(copyTimer.current)
        copyTimer.current = setTimeout(() => setCopyState('idle'), 1600)
      }

      const flashJson = s => {
        setJsonCopyState(s)
        clearTimeout(jsonCopyTimer.current)
        jsonCopyTimer.current = setTimeout(() => setJsonCopyState('idle'), 1600)
      }

      const onCopyReport = () => {
        let p = null
        try { p = copyText(planReportMarkdown(view, t)) } catch { p = null }
        if (!p) return flash('error')
        if (typeof p.then !== 'function') return flash('copied')
        p.then(() => flash('copied'), () => flash('error'))
      }

      const onCopyJson = () => {
        let p = null
        try { p = copyText(planJsonSnapshot(view, props.sessionId, t)) } catch { p = null }
        if (!p) return flashJson('error')
        if (typeof p.then !== 'function') return flashJson('copied')
        p.then(() => flashJson('copied'), () => flashJson('error'))
      }

      const onCopyStep = step => {
        if (!step) return
        const mark = step.status === 'completed' ? 'x' : ' '
        const p = copyText(`${step.index + 1}. [${mark}] ${step.raw || step.title}`)
        if (!p) return flash('error')
        const doneMark = () => {
          setStepCopyIdx(step.index)
          clearTimeout(stepCopyTimer.current)
          stepCopyTimer.current = setTimeout(() => setStepCopyIdx(-1), 1500)
          flash('copied')
        }
        if (typeof p.then !== 'function') return doneMark()
        p.then(doneMark, () => flash('error'))
      }

      // Auto-scroll active or cursor row into view.
      useEffect(() => {
        const box = listRef.current
        if (!box) return
        const row = box.querySelector('[data-cursor="true"]') || box.querySelector('[data-active="true"]')
        if (!row || typeof row.scrollIntoView !== 'function') return
        const reduce = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        row.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
      }, [view.activeIndex, view.total, cursor, statusFilter])

      const label = t('title')
      const { total, done, activeCount, pendingCount, steps, history, isSingleMode, synthetic } = view
      const empty = total === 0
      const complete = !empty && done === total
      const live = view.running && !view.stale
      const state = view.stale ? 'stale' : complete ? 'done' : view.running ? 'running' : view.interrupted ? 'paused' : 'idle'
      const stateText = {
        stale: tx('stateStale', '上一轮'),
        done: tx('stateDone', '全部完成'),
        running: tx('stateRunning', '执行中'),
        paused: tx('statePaused', '已中断'),
        idle: tx('stateIdle', '空闲'),
      }[state]

      const statusKey = { pending: 'statusPending', in_progress: 'statusActive', completed: 'statusDone' }
      const copyLabel = copyState === 'copied' ? t('copied') : copyState === 'error' ? t('errorNotice') : tx('copyReport', '复制报告')
      const segmented = steps.length === total && total <= 20
      const execSummary = buildExecutiveSummary(view, t)
      const elapsedText = formatDuration(view.elapsedMs)
      const etaText = formatDuration(view.etaMs)

      // Filter steps for the interactive multi-step workspace.
      const filteredSteps = statusFilter === 'all'
        ? steps
        : steps.filter(s => s.status === statusFilter)
      const safeCursor = filteredSteps.length > 0 ? Math.min(cursor, filteredSteps.length - 1) : -1

      const onListKey = event => {
        const key = event && event.key
        if (typeof key !== 'string') return
        if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Home' && key !== 'End' && key !== 'Enter' && key !== 'Escape' && key !== ' ') return
        if (typeof event.preventDefault === 'function') event.preventDefault()
        if (key === 'Escape') { setCursor(-1); setInspectedIdx(-1); return }
        if (key === 'Enter') {
          if (safeCursor >= 0 && filteredSteps[safeCursor]) onCopyStep(filteredSteps[safeCursor])
          return
        }
        if (key === ' ') {
          if (safeCursor >= 0 && filteredSteps[safeCursor]) {
            const targetIdx = filteredSteps[safeCursor].index
            setInspectedIdx(prev => (prev === targetIdx ? -1 : targetIdx))
          }
          return
        }
        if (filteredSteps.length === 0) return
        if (key === 'Home') setCursor(0)
        else if (key === 'End') setCursor(filteredSteps.length - 1)
        else if (key === 'ArrowDown') setCursor(Math.min(filteredSteps.length - 1, safeCursor + 1))
        else setCursor(Math.max(0, safeCursor - 1))
      }

      // Jump from segmented progress bar directly to a step.
      const onSegmentSelect = idx => {
        setStatusFilter('all')
        setCursor(idx)
        setInspectedIdx(prev => (prev === idx ? -1 : idx))
      }

      // Focus card data for multi-step mode.
      let focusKicker = ''
      let focusTitle = ''
      let focusDetail = ''
      let focusPhase = ''
      let focusMuted = false
      if (complete) {
        focusKicker = stateText
        focusTitle = tx('allDoneLine', '全部 {total} 项步骤已完成', { total })
      } else if (view.activeSteps.length > 1) {
        focusKicker = tx('parallelActive', '并行执行 · {n} 项任务进行中', { n: view.activeSteps.length })
        focusTitle = view.activeSteps[0].title
        focusDetail = view.activeSteps[0].detail
        focusPhase = view.activeSteps[0].phaseLabelKey ? t(view.activeSteps[0].phaseLabelKey) : ''
      } else if (view.activeStep) {
        focusKicker = tx('currentStep', '当前执行 · 第 {n}/{total} 步', { n: view.activeStep.index + 1, total })
        focusTitle = view.activeStep.title
        focusDetail = view.activeStep.detail
        focusPhase = view.activeStep.phaseLabelKey ? t(view.activeStep.phaseLabelKey) : ''
      } else if (view.nextPendingStep) {
        focusKicker = tx('nextUpStep', '待执行 · 第 {n}/{total} 步', { n: view.nextPendingStep.index + 1, total })
        focusTitle = view.nextPendingStep.title
        focusDetail = view.nextPendingStep.detail
        focusPhase = view.nextPendingStep.phaseLabelKey ? t(view.nextPendingStep.phaseLabelKey) : ''
      } else {
        focusKicker = t('current')
        focusTitle = tx('noActive', '暂无进行中的步骤')
        focusMuted = true
      }

      const showFilters = total >= 3
      const filterDefs = [
        { id: 'all', label: tx('filterAll', '全部'), count: total },
        { id: 'in_progress', label: tx('filterActive', '进行中'), count: activeCount },
        { id: 'pending', label: tx('filterPending', '待开始'), count: pendingCount },
        { id: 'completed', label: tx('filterDone', '已完成'), count: done },
      ]

      /** Single-step dedicated focus card. */
      const renderSingleCard = () => {
        const singleStep = steps[0]
        const titleText = singleStep && singleStep.title
          ? singleStep.title
          : (complete ? t('singleDoneTitle') : t('singleDefaultTitle'))
        const detailText = singleStep && singleStep.detail ? singleStep.detail : ''
        const phaseText = singleStep && singleStep.phaseLabelKey ? t(singleStep.phaseLabelKey) : ''
        return h('div', { className: 'pb-wp-single' },
          h('div', { className: 'pb-wp-single-top' },
            h('span', { className: 'pb-wp-single-kicker' },
              h(SingleFocusGlyph),
              tx('singleKicker', '简单任务 · 单步执行')),
            elapsedText
              ? h('span', { className: 'pb-wp-elapsed' }, h(ClockGlyph), elapsedText)
              : null),
          h('div', { className: 'pb-wp-single-main' },
            h('span', { className: 'pb-wp-node', 'aria-hidden': 'true' },
              complete ? h(CheckGlyph) : h(ActiveGlyph, { live })),
            h('div', { className: 'pb-wp-single-body' },
              h('div', { className: 'pb-wp-row-top' },
                h('p', { className: 'pb-wp-single-title' }, titleText),
                phaseText ? h('span', { className: 'pb-wp-phase' }, phaseText) : null),
              detailText ? h('p', { className: 'pb-wp-single-detail' }, detailText) : null,
              h('span', { className: 'pb-wp-status' },
                h('span', { className: 'pb-wp-idx' }, '01 / 01'),
                h('i', { className: 'pb-wp-sep', 'aria-hidden': 'true' }),
                t(statusKey[singleStep ? singleStep.status : 'in_progress'])))),
          h('div', {
            className: 'pb-wp-single-bar',
            role: 'progressbar',
            'aria-label': label,
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': view.percent,
            'aria-valuetext': `${done} / ${total}`,
          },
          complete
            ? h('div', { className: 'pb-wp-single-fill', style: { width: '100%' } })
            : (live ? h('div', { className: 'pb-live', style: { left: '0%', width: '100%' } }) : null)),
          h('p', { className: 'pb-wp-single-hint' },
            complete ? t('singleDoneHint') : t('singleRunningHint')))
      }

      /** Multi-step timeline row with inline expandable inspector. */
      const renderStepRow = (step, visiblePos) => {
        const isActive = step.status === 'in_progress'
        const isInspected = inspectedIdx === step.index
        const isCursor = visiblePos === safeCursor
        const stepElapsed = formatDuration(step.elapsedMs)
        const phaseText = step.phaseLabelKey ? t(step.phaseLabelKey) : ''

        return h('li', {
          key: 's' + step.index,
          className: 'pb-row pb-wp-step',
          'data-status': step.status,
          'data-active': isActive ? 'true' : 'false',
          'data-flagged': step.flagged ? 'true' : 'false',
          'data-cursor': isCursor ? 'true' : 'false',
          'data-expanded': isInspected ? 'true' : 'false',
          'aria-current': step.index === view.activeIndex ? 'step' : undefined,
          onClick: () => {
            setCursor(visiblePos)
            setInspectedIdx(prev => (prev === step.index ? -1 : step.index))
          },
        },
        h('span', { className: 'pb-wp-node', 'aria-hidden': 'true' },
          step.status === 'completed'
            ? h(CheckGlyph)
            : step.status === 'in_progress'
              ? h(ActiveGlyph, { live })
              : String(step.index + 1)),
        h('div', { className: 'pb-wp-body' },
          h('div', { className: 'pb-wp-row-top' },
            h('p', { className: 'pb-wp-text' }, step.title),
            step.flagged
              ? h('span', { className: 'pb-wp-flag-pill' }, tx('flaggedBadge', '阻塞/异常'))
              : (phaseText ? h('span', { className: 'pb-wp-phase' }, phaseText) : null)),
          step.detail ? h('p', { className: 'pb-wp-detail' }, step.detail) : null,
          h('span', { className: 'pb-wp-status' },
            h('span', { className: 'pb-wp-idx' }, String(step.index + 1).padStart(2, '0')),
            h('i', { className: 'pb-wp-sep', 'aria-hidden': 'true' }),
            t(statusKey[step.status]),
            stepElapsed ? h('i', { className: 'pb-wp-sep', 'aria-hidden': 'true' }) : null,
            stepElapsed ? h('span', null, stepElapsed) : null),
          isInspected
            ? h('div', {
              className: 'pb-wp-inspector',
              onClick: event => { if (event && typeof event.stopPropagation === 'function') event.stopPropagation() },
            },
            h('span', { className: 'pb-wp-insp-label' }, tx('detailOriginal', '完整描述')),
            h('p', { className: 'pb-wp-insp-text' }, step.raw || step.title),
            h('div', { className: 'pb-wp-insp-foot' },
              h('span', null, tx('detailStepMeta', '第 {n} 步 / 共 {total} 步', { n: step.index + 1, total })),
              h('button', {
                type: 'button',
                className: 'pb-wp-btn pb-wp-btn-sm',
                'data-state': stepCopyIdx === step.index ? 'copied' : 'idle',
                onClick: () => onCopyStep(step),
              },
              h('span', { className: 'pb-wp-btn-ico', 'aria-hidden': 'true' },
                h(stepCopyIdx === step.index ? CopiedGlyph : CopyGlyph)),
              stepCopyIdx === step.index ? tx('copied', '已复制') : tx('copyStep', '复制此步'))))
            : null))
      }

      return h('section', {
        className: 'pb-panel pb-wp',
        'aria-label': label,
        'data-state': state,
        'data-mode': view.mode,
        'data-running': String(view.running),
        'data-stale': String(view.stale),
      },
      h('style', null, (typeof CSS === 'string' ? CSS : '') + PB_WP_CSS),

      // 1. Workbench Header
      h('header', { className: 'pb-wp-head' },
        h('div', { className: 'pb-wp-head-left' },
          h('span', { className: 'pb-wp-logo', 'aria-hidden': 'true' }, h(BoardGlyph)),
          h('h2', { className: 'pb-wp-title' }, label),
          !empty && h('span', { className: 'pb-wp-badge', 'data-tone': state, key: complete ? 'done' : 'live' },
            h('i', { className: 'pb-wp-dot', 'aria-hidden': 'true' }), stateText)),
        h('div', { className: 'pb-wp-head-actions' },
          history.length > 0 && h('button', {
            type: 'button',
            className: 'pb-wp-btn pb-wp-histbtn',
            'data-active': historyOpen ? 'true' : 'false',
            'aria-expanded': historyOpen ? 'true' : 'false',
            'aria-label': tx('historyTitle', '历史轮次'),
            title: tx('historyTitle', '历史轮次'),
            onClick: () => { setHistoryOpen(value => !value); setCursor(-1); setInspectedIdx(-1) },
          },
          h('span', { className: 'pb-wp-btn-ico', 'aria-hidden': 'true' }, h(ChevronGlyph, { open: historyOpen })),
          h('span', { className: 'pb-wp-btn-txt' },
            historyOpen
              ? tx('backToCurrent', '回到当前')
              : tx('historyLabel', '历史') + ' ' + history.length)),
          !empty && !synthetic && !historyOpen && h('button', {
            type: 'button',
            className: 'pb-wp-btn',
            onClick: onCopyJson,
            'data-state': jsonCopyState,
            'aria-label': tx('copyJsonTitle', '复制 JSON 快照'),
            title: tx('copyJsonTitle', '复制 JSON 快照'),
          },
          h('span', { className: 'pb-wp-btn-txt' },
            jsonCopyState === 'copied' ? t('copied') : tx('copyJson', 'JSON'))),
          !empty && !synthetic && !historyOpen && h('button', {
            type: 'button',
            className: 'pb-wp-btn',
            onClick: onCopyReport,
            'data-state': copyState,
            'aria-label': copyLabel,
            title: copyLabel,
          },
          h('span', { className: 'pb-wp-btn-ico', 'aria-hidden': 'true' },
            h(copyState === 'copied' ? CopiedGlyph : CopyGlyph)),
          h('span', { className: 'pb-wp-btn-txt' }, copyLabel)))),

      // 2. Stale / Interrupted Notices
      view.stale && !empty && !historyOpen && h('p', { className: 'pb-wp-note' },
        h(PbWpInfoGlyph),
        h('span', null, tx('staleNotice', '当前展示的是上一轮任务大纲，本轮尚未生成新的多步计划。'))),
      view.interrupted && !empty && !historyOpen && h('p', { className: 'pb-wp-note pb-wp-note-warn' },
        h(PbWpInfoGlyph),
        h('span', null, tx('interruptedNotice', '本轮在任务未全部完成时已停止，可继续发消息让智能体接着推进。'))),

      // 3A. Single-Step Adaptive Focus View
      !empty && !historyOpen && isSingleMode && renderSingleCard(),

      // 3B. Multi-Step Executive Summary & KPI Card
      !empty && !historyOpen && !isSingleMode && h('div', { className: 'pb-wp-sum' },
        h('div', { className: 'pb-wp-exec' },
          h('div', { className: 'pb-wp-exec-kicker' },
            h('span', null, tx('overviewTitle', '本轮总结')),
            (elapsedText || etaText || view.etaOverrun)
              ? h('span', { className: 'pb-wp-elapsed' },
                elapsedText ? h(ClockGlyph) : null,
                elapsedText || null,
                view.etaOverrun
                  ? h('span', { className: 'pb-wp-eta-over' }, tx('etaOverrun', '已超预估'))
                  : (etaText ? h('span', { className: 'pb-wp-eta' }, tx('etaPrefix', '预计剩 ~{eta}', { eta: etaText })) : null))
              : null),
          h('p', { className: 'pb-wp-exec-headline' }, execSummary.headline),
          h('p', { className: 'pb-wp-exec-sub' }, execSummary.subline)),
        h('div', { className: 'pb-wp-metrics-row' },
          h('div', { className: 'pb-wp-pct', 'aria-hidden': 'true' },
            h('span', { className: 'pb-wp-pct-num' }, view.percent),
            h('span', { className: 'pb-wp-pct-unit' }, '%')),
          h('div', { className: 'pb-wp-kpi-grid' },
            h('span', { className: 'pb-wp-kpi', 'data-kind': 'done' },
              tx('doneLabel', '已完成'), h('span', { className: 'pb-wp-kpi-val' }, done)),
            h('span', { className: 'pb-wp-kpi', 'data-kind': 'active' },
              tx('activeLabel', '进行中'), h('span', { className: 'pb-wp-kpi-val' }, activeCount)),
            h('span', { className: 'pb-wp-kpi', 'data-kind': 'pending' },
              tx('pendingLabel', '待开始'), h('span', { className: 'pb-wp-kpi-val' }, pendingCount)))),
        h('div', {
          className: 'pb-wp-track',
          'data-mode': segmented ? 'seg' : 'bar',
          role: 'progressbar',
          'aria-label': label,
          'aria-valuemin': 0,
          'aria-valuemax': 100,
          'aria-valuenow': view.percent,
          'aria-valuetext': done + ' / ' + total,
        },
        segmented
          ? steps.map((st, i) => h('button', {
            key: i,
            type: 'button',
            className: 'pb-wp-seg',
            'data-status': st.status,
            title: `${i + 1}. ${st.title}`,
            'aria-label': `${i + 1}. ${st.title}`,
            onClick: () => onSegmentSelect(i),
          }))
          : h('span', { className: 'pb-wp-track-fill', style: { width: view.percent + '%' } }))),

      // 4. Multi-Step Focus & Context Relay Card (Done -> Now -> Next)
      !empty && !historyOpen && !isSingleMode && h('div', { className: 'pb-wp-focus' },
        h('div', { className: 'pb-wp-focus-head' },
          h('span', { className: 'pb-wp-focus-k' }, focusKicker),
          focusPhase ? h('span', { className: 'pb-wp-phase' }, focusPhase) : null),
        h('p', { className: 'pb-wp-focus-title', 'data-muted': String(focusMuted) }, focusTitle),
        focusDetail ? h('p', { className: 'pb-wp-focus-detail' }, focusDetail) : null,
        view.activeSteps.length > 1 && !complete && h('div', { className: 'pb-wp-parallel-list' },
          view.activeSteps.slice(1).map(st => h('p', { key: 'pa' + st.index, className: 'pb-wp-parallel-item' },
            `+${st.index + 1}. ${st.title}`))),
        (view.prevDoneStep || view.nextPendingStep) && !complete && h('div', { className: 'pb-wp-relay' },
          view.prevDoneStep && h('div', { className: 'pb-wp-relay-item' },
            h('span', { className: 'pb-wp-relay-k' }, tx('prevDoneLabel', '刚完成')),
            h('span', { className: 'pb-wp-relay-v', title: view.prevDoneStep.title }, view.prevDoneStep.title)),
          view.nextPendingStep && h('div', { className: 'pb-wp-relay-item' },
            h('span', { className: 'pb-wp-relay-k' }, tx('nextPendingLabel', '下一步')),
            h('span', { className: 'pb-wp-relay-v', title: view.nextPendingStep.title }, view.nextPendingStep.title)))),

      // 5. Interactive Filterable Step Workspace
      !empty && !historyOpen && !isSingleMode && h('div', { className: 'pb-wp-workspace' },
        h('div', { className: 'pb-wp-listhead' },
          h('span', null, tx('listTitle', '工作步骤')),
          h('span', { className: 'pb-wp-listcount' }, filteredSteps.length === total ? total : `${filteredSteps.length}/${total}`),
          h('span', { className: 'pb-wp-grow', 'aria-hidden': 'true' }),
          total >= KEY_HINT_FROM && h('span', { className: 'pb-wp-kbd' },
            tx('keyHint', '↑↓ 选择 · 空格详情 · Enter 复制'))),
        showFilters && h('div', { className: 'pb-wp-filters', role: 'group', 'aria-label': tx('listTitle', '工作步骤') },
          filterDefs.map(fd => h('button', {
            key: fd.id,
            type: 'button',
            className: 'pb-wp-filter',
            'data-active': statusFilter === fd.id ? 'true' : 'false',
            'aria-pressed': statusFilter === fd.id ? 'true' : 'false',
            onClick: () => { setStatusFilter(fd.id); setCursor(-1) },
          },
          fd.label,
          h('span', { className: 'pb-wp-filter-n' }, fd.count)))),
        filteredSteps.length === 0
          ? h('p', { className: 'pb-wp-filter-empty' }, tx('filterEmpty', '当前筛选下没有步骤。'))
          : h('ol', {
            className: 'pb-wp-list',
            ref: listRef,
            tabIndex: 0,
            onKeyDown: onListKey,
            onClick: event => {
              const box = event && event.currentTarget
              if (box && typeof box.focus === 'function') box.focus()
            },
            'aria-label': tx('listTitle', '工作步骤'),
          },
          filteredSteps.map((step, pos) => renderStepRow(step, pos)))),

      // 6. Session History View
      historyOpen && h(HistoryView, { history, tx, t }),

      // 7. Empty Standby State (when idle & no history view open)
      empty && !historyOpen && h('div', { className: 'pb-wp-empty' },
        h('span', { className: 'pb-wp-empty-ico', 'aria-hidden': 'true' }, h(BoardGlyph)),
        h('p', { className: 'pb-wp-empty-title' }, t('noPlan')),
        h('p', { className: 'pb-wp-empty-hint' }, t('emptyHint')),
        h('div', { className: 'pb-wp-ghost', 'aria-hidden': 'true' },
          [0, 1, 2].map(i => h('span', { key: i, className: 'pb-wp-ghost-row' }, h('i'), h('b'))))),

      // Live copy announcement for screen readers
      h('span', { className: 'pb-wp-sr', role: 'status', 'aria-live': 'polite' },
        copyState === 'idle' ? '' : copyLabel))
    }

    function PanelEntry(props) {
      const sk = props && props.sessionId !== undefined ? String(props.sessionId) : ''
      return h(BoardBoundary, { sessionKey: sk }, h(BoardPanel, props))
    }

    /* =====================================================================
     * Module Exports & Host Registration
     * ===================================================================== */

    return {
      name: 'progress-board',
      inject: ['slots', 'locale'],
      // Exported for direct offline acceptance & unit testing.
      HistoryView,
      summarizeStep,
      summarizeRound,
      normalizeStatus,
      buildExecutiveSummary,
      planJsonSnapshot,
      apply(ctx) {
        if (typeof window !== 'undefined') {
          window.__DSH_PROGRESS_BOARD = { version: BUILD_VERSION }
        }
        function registerDictionary(locale, dict) {
          try {
            return ctx.locale.register(NS, locale, dict)
          } catch {
            return () => {}
          }
        }
        ctx.effect(() => registerDictionary('en', DICT.en))
        ctx.effect(() => registerDictionary('zh', DICT.zh))
        readLocale = () => {
          try {
            return String(ctx.locale.getLocale().active || 'en')
          } catch {
            return 'en'
          }
        }

        if (typeof ctx.inject === 'function') {
          ctx.inject(['sidebarRightTabs', 'sidebarRight'], scope => {
            const tabs = scope.sidebarRightTabs
            const sidebar = scope.sidebarRight
            if (sidebar && typeof sidebar.openTab === 'function') {
              openSidebarTab = kind => sidebar.openTab(kind)
              scope.effect(() => () => { openSidebarTab = null })
            }
            if (!tabs || typeof tabs.register !== 'function') return
            const tabTitle = () => (preferChinese() ? DICT.zh.title : DICT.en.title)
            const definition = {
              id: TAB_ID,
              kind: TAB_KIND,
              title: tabTitle,
              guide: [{
                id: 'progress-board',
                order: 20,
                title: tabTitle,
                description: () => (preferChinese()
                  ? '工作总结、单步/多步进度面板、步骤详情与历史轮次'
                  : 'Work summary, single/multi-step progress, step inspector, and round history'),
              }],
            }
            scope.effect(() => {
              try {
                return tabs.register(definition)
              } catch {
                try {
                  return tabs.register({ id: TAB_ID, kind: TAB_KIND, title: tabTitle })
                } catch {
                  return () => {}
                }
              }
            })
          })
          ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
            name: 'sidebar.right.pane.tab',
            key: TAB_ID,
          }, PanelEntry))
        }

        if (DOCK_ENABLED) {
          const cell = {
            name: 'conversation.input.dock',
            id: CELL_ID,
            order: 0,
            label: () => (preferChinese() ? DICT.zh.title : DICT.en.title),
          }
          ctx.slots.inject('conversation.input.dock', () => {
            try {
              return ctx.slots.register({ ...cell, locale: NS }, BoardEntry)
            } catch {
              return ctx.slots.register(cell, BoardEntry)
            }
          })
        }
      },
    }
  },
})
