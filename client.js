/**
 * Live progress board (v3.0.0) — the Web half of `dsh-progress-board-pro`.
 *
 * Plan-First Outline Architecture:
 * - Paired with `index.js` (which injects a Turn-Start short-sentence outline
 *   policy via DSH's native `systemPrompt.section` BEFORE step 1), this UI
 *   focuses strictly on crisp, scannable task outlines — never echoing raw
 *   user prompts, never dumping low-level tool-call lists, and never scraping
 *   or displaying model reasoning.
 *
 * Two complementary surfaces powered by one shared state & stability engine:
 * 1. Composer dock (`conversation.input.dock`, lightweight live radar):
 *    concise headline (`已完成/总数 · 当前短句`), progress bar, compact step
 *    outline, persisted collapse preference, and 1-click jump to sidebar.
 * 2. Right sidebar (`sidebar.right.pane.tab`, full session outline workbench):
 *    executive 1-line summary, 3-state KPI strip, honest step-pace ETA,
 *    clickable segmented bar, Done -> Now -> Next context relay, automatic
 *    Outline/Detail grouping for action-heavy lists, filterable short-sentence
 *    steps with inline inspector, Markdown/JSON export, and 5-round history.
 */
window.__ModuleLoader__.load({
  id: 'dsh-progress-board-pro',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React

    /** Tunables — edit, save, and reload DSH to customize. */
    const CELL_ID = 'todo'
    const SHOW_PREVIOUS = true
    const DEFAULT_COLLAPSED = false
    const COMPACT_LIMIT = 20
    const TAB_KIND = 'progress-board'
    const TAB_ID = 'dsh-progress-board-pro/panel'
    const DOCK_ENABLED = true
    const NS = 'progress-board'
    const STORAGE_PREFIX = 'dsh.progress-board.plan.'
    const HISTORY_PREFIX = 'dsh.progress-board.history.'
    const COLLAPSED_KEY = 'dsh.progress-board.collapsed'
    const PREFS_KEY = 'dsh.progress-board.prefs.v1'
    const BUILD_VERSION = '3.1.0'
    const HISTORY_LIMIT = 5
    const KEY_HINT_FROM = 8
    const MAX_OUTLINE_PHASES = 4
    const HOST_CONFIG_ENDPOINT = '/progress-board/config'
    const SUBAGENT_TOOLS = new Set(['subagent', 'subagent_fork', 'subagent_claude_code', 'invoke_subagent', 'task'])
    const DEFAULT_PREFS = Object.freeze({
      dockEnabled: DOCK_ENABLED,
      showPrevious: SHOW_PREVIOUS,
      soundEnabled: false,
      subagentsEnabled: true,
      autoGroupActions: true,
    })
    const DEFAULT_HOST_CONFIG = Object.freeze({
      outlinePolicy: true,
      guardEnabled: true,
      rescueMissingOutline: true,
      rescueCallThreshold: 2,
      stepThreshold: 2,
      callThreshold: 4,
      autoCompleteOnTurnEnd: true,
    })

    /** Marker pattern for blocked/failed steps. */
    const FLAGGED_MARKER = /^(?:[\s]*[⚠✗❌]|\[(?:blocked|failed|error)\]|(?:阻塞|失败|异常)\s*[:：])/iu
    /** Low-level action-chatter prefix pattern (cleaned into concise outcome title). */
    const LOW_LEVEL_ACTION_PREFIX = /^(?:采集|探测|访问|编辑|写入|读取|统计|注入|运行命令|执行命令|回写|并行\s*[A-Za-z0-9]?|串行\s*[A-Za-z0-9]?|空窗\s*\d*[sm]?)\s*(?:[:：\-—]\s*|\s+)/iu

    const EMPTY = []

    const DICT = {
      en: {
        title: 'Work progress',
        statusPending: 'Pending',
        statusActive: 'In progress',
        statusDone: 'Completed',
        thinkingNow: 'Working through the current task',
        idleLine: 'Nothing running in this turn',
        working: 'Working',
        previous: 'Previous',
        noPlan: 'Ready for tasks',
        emptyHint: 'Task outlines appear here automatically for both quick and multi-step work.',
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
        staleNotice: 'Showing the previous round outline. No new task plan yet.',
        interruptedNotice: 'Turn ended with incomplete steps. Send a follow-up to continue.',
        flaggedBadge: 'Attention',
        etaPrefix: 'ETA ~{eta}',
        etaOverrun: 'Over ETA',
        parallelActive: 'Parallel · {n} active steps',
        singleBadge: 'Quick task',
        singleDefaultTitle: 'Handle current request',
        singleDoneTitle: 'Quick task completed',
        singleRunningHint: 'Focused single-step view. Expands automatically if the plan grows.',
        singleDoneHint: 'Task finished cleanly. Start a new request or check History.',
        singleKicker: 'Quick task · Focused step',
        microStep1: 'Understand goal & context',
        microStep2: 'Process current task',
        microStep3: 'Prepare final response',
        doneLabel: 'Done',
        activeLabel: 'Active',
        pendingLabel: 'Pending',
        currentStep: 'Active · Step {n} of {total}',
        nextUpStep: 'Next up · Step {n} of {total}',
        allDoneLine: 'All {total} steps completed',
        noActive: 'No active step right now',
        listTitle: 'Task outline',
        overviewTitle: 'Progress summary',
        prevDoneLabel: 'Just finished',
        nextPendingLabel: 'Up next',
        historyLabel: 'History',
        historyTitle: 'Round history',
        historyRound: 'Round -{n}',
        historyEmpty: 'No archived rounds yet. Previous task outlines are saved here automatically.',
        backToCurrent: 'Current',
        viewOutline: 'Outline',
        viewDetail: 'Details',
        outlineGroupedHint: 'Auto-grouped {total} granular items into {phases} clear milestones.',
        filterAll: 'All',
        filterActive: 'Active',
        filterPending: 'Pending',
        filterDone: 'Done',
        filterEmpty: 'No steps match this filter.',
        keyHint: '↑↓ Select · Space Detail · Enter Copy',
        detailOriginal: 'Full description',
        detailStepMeta: 'Step {n} of {total}',
        phaseAnalyze: 'Analyze',
        phasePlan: 'Plan',
        phaseBuild: 'Build',
        phaseVerify: 'Verify',
        phaseDeliver: 'Deliver',
        phaseGeneral: 'Execute',
        execMultiRunning: 'Step {n}/{total}: {task}',
        execMultiBetween: '{done}/{total} done · Next: {task}',
        execMultiDone: 'All {total} outline steps completed',
        execMultiIdlePartial: '{done}/{total} done · {remaining} remaining',
        execStale: 'Previous round ({done}/{total} completed)',
        execSingleRunning: 'Working on: {task}',
        execSingleDone: 'Completed: {task}',
        execSublineCounts: '{done} done · {active} active · {pending} pending',
        dockSingleRunning: 'Quick · {task}',
        dockSingleDone: 'Done · {task}',
        dockAllDone: 'All {total} steps completed',
        roundSummaryPrefix: '{done}/{total} done',
        showSteps: 'Show steps',
        hideSteps: 'Hide steps',
        soundOn: 'Sound cues on (click to mute)',
        soundOff: 'Sound cues off (click to enable)',
        subagentsTitle: 'Subagents',
        subagentsRunning: '{n} running',
        subagentDone: 'Done',
        subagentRunning: 'Running',
        subagentFailed: 'Failed',
        settingsTitle: 'Work Progress Board',
        settingsDesc: 'Configure live outline workbench display, subtle Web Audio cues, and hot-reloaded Host outline policy without restarting DSH.',
        settingsUiCard: 'Workbench & Cues (Instant)',
        settingsHostCard: 'Host Outline Policy & Guard (Live, No Restart)',
        prefDock: 'Show composer progress dock',
        prefDockHint: 'Keep the compact live progress bar above the input box. Turn off to use the right sidebar only.',
        prefPrev: 'Keep previous round outline',
        prefPrevHint: 'Show the previous round outline with a "Previous" tag when no new task has started.',
        prefAutoGroup: 'Auto-group action-heavy lists',
        prefAutoGroupHint: 'Fold 6+ granular items into ≤4 milestone phases with an Outline / Details switcher.',
        prefSubagents: 'Show subagent progress strip',
        prefSubagentsHint: 'Aggregate spawned subagent tasks in a collapsible section inside the right sidebar.',
        prefSound: 'Subtle completion & alert sound cues',
        prefSoundHint: 'Zero-dependency Web Audio tones on round completion, interruption, or blocked steps. Off by default.',
        testSound: 'Test sound',
        hostOutline: 'Turn-start short-sentence outline policy',
        hostOutlineHint: 'Injects concise milestone planning rules via systemPrompt.section before step 1.',
        hostGuard: 'Enable Host progress guard',
        hostGuardHint: 'Master switch for missing-outline rescue, stale-sync nudges, and safe turn-end completion.',
        hostRescue: 'Rescue missing outline',
        hostRescueHint: 'Remind once when tools run without calling todo_write first.',
        hostRescueCalls: 'Rescue trigger tool calls',
        hostStepTh: 'Sync nudge step threshold',
        hostCallTh: 'Sync nudge tool-call threshold',
        hostAutoComplete: 'Auto-complete stranded steps on turn end',
        hostAutoCompleteHint: 'Cleanly closes leftover items when a turn finishes normally after real tool work.',
        saveBtn: 'Save Host config',
        savingBtn: 'Saving…',
        resetBtn: 'Reset defaults',
        savedMsg: 'Saved and active immediately.',
        saveFailMsg: 'Could not reach Host config endpoint.',
        hostOfflineMsg: 'Host live config endpoint unavailable in this environment; client preferences still save locally.',
      },
      zh: {
        title: '工作进度',
        statusPending: '待开始',
        statusActive: '进行中',
        statusDone: '已完成',
        thinkingNow: '正在推进当前任务',
        idleLine: '本轮暂无进行中的动作',
        working: '正在处理',
        previous: '上一轮',
        noPlan: '等待任务开始',
        emptyHint: '无论是简单任务还是复杂规划，任务大纲与步骤进度都会自动清晰呈现。',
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
        staleNotice: '当前展示的是上一轮任务大纲，本轮尚未生成新规划。',
        interruptedNotice: '本轮在任务未全部完成时已停止，可继续发消息接着推进。',
        flaggedBadge: '阻塞/异常',
        etaPrefix: '预计剩 ~{eta}',
        etaOverrun: '已超预估',
        parallelActive: '并行执行 · {n} 项任务进行中',
        singleBadge: '单步',
        singleDefaultTitle: '处理当前任务目标',
        singleDoneTitle: '当前任务已完成',
        singleRunningHint: '精简单步聚焦视图；如任务拆分为多步大纲将自动无缝展开。',
        singleDoneHint: '任务已顺利完成。可发起新任务，或切换「历史」回看此前轮次。',
        singleKicker: '精简任务 · 单步目标',
        microStep1: '理解任务目标',
        microStep2: '分析并处理当前任务',
        microStep3: '整理输出最终回复',
        doneLabel: '已完成',
        activeLabel: '进行中',
        pendingLabel: '待开始',
        currentStep: '当前执行 · 第 {n}/{total} 步',
        nextUpStep: '待执行 · 第 {n}/{total} 步',
        allDoneLine: '全部 {total} 项步骤已完成',
        noActive: '暂无进行中的步骤',
        listTitle: '任务大纲',
        overviewTitle: '本轮总览',
        prevDoneLabel: '刚完成',
        nextPendingLabel: '下一步',
        historyLabel: '历史',
        historyTitle: '历史轮次',
        historyRound: '上 {n} 轮',
        historyEmpty: '还没有历史轮次。完成或被替换的任务大纲会自动归档到这里。',
        backToCurrent: '回到当前',
        viewOutline: '大纲',
        viewDetail: '明细',
        outlineGroupedHint: '已自动将 {total} 条细粒度动作归组为 {phases} 个清晰大纲阶段。',
        filterAll: '全部',
        filterActive: '进行中',
        filterPending: '待开始',
        filterDone: '已完成',
        filterEmpty: '当前筛选下没有步骤。',
        keyHint: '↑↓ 选择 · 空格详情 · Enter 复制',
        detailOriginal: '完整描述',
        detailStepMeta: '第 {n} 步 / 共 {total} 步',
        phaseAnalyze: '排查分析',
        phasePlan: '方案规划',
        phaseBuild: '实施构建',
        phaseVerify: '测试验证',
        phaseDeliver: '整理交付',
        phaseGeneral: '推进执行',
        execMultiRunning: '正推进第 {n}/{total} 步：{task}',
        execMultiBetween: '已完成 {done}/{total} 步，下一步：{task}',
        execMultiDone: '本轮 {total} 项任务大纲已全部完成',
        execMultiIdlePartial: '已完成 {done}/{total} 步，尚余 {remaining} 步待处理',
        execStale: '上一轮大纲回顾（已完成 {done}/{total} 步）',
        execSingleRunning: '正在推进：{task}',
        execSingleDone: '已完成：{task}',
        execSublineCounts: '已完成 {done} · 进行中 {active} · 待开始 {pending}',
        dockSingleRunning: '单步 · {task}',
        dockSingleDone: '已完成 · {task}',
        dockAllDone: '全部 {total} 项任务已完成',
        roundSummaryPrefix: '完成 {done}/{total}',
        showSteps: '展开步骤',
        hideSteps: '收起步骤',
        soundOn: '提示音已开启（点击静音）',
        soundOff: '提示音已关闭（点击开启）',
        subagentsTitle: '协作子任务',
        subagentsRunning: '{n} 个运行中',
        subagentDone: '已完成',
        subagentRunning: '运行中',
        subagentFailed: '异常',
        settingsTitle: '工作进度面板',
        settingsDesc: '配置工作台展示、零依赖轻提示音，以及免重启即时生效的 Host 端大纲规范与守护阈值。',
        settingsUiCard: '界面与提示音（即时生效）',
        settingsHostCard: 'Host 端大纲规范与守护（热更新，免重启）',
        prefDock: '显示输入框上方轻量进度条',
        prefDockHint: '关闭后仅保留右侧边栏完整工作台，释放输入框上方空间。',
        prefPrev: '保留上一轮任务大纲',
        prefPrevHint: '本轮未开始新规划时展示上一轮大纲并标注「上一轮」。',
        prefAutoGroup: '长动作清单自动归组',
        prefAutoGroupHint: '6 条以上细粒度动作自动折叠为 ≤4 个阶段，支持「大纲 / 明细」一键切换。',
        prefSubagents: '显示协作子代理进度区',
        prefSubagentsHint: '当会话派发子代理（subagent）时，在右侧工作台自动折叠展示各子任务状态。',
        prefSound: '启用完成 / 中断 / 阻塞轻提示音',
        prefSoundHint: '基于浏览器原生 Web Audio 零依赖合成轻柔提示音，默认关闭。',
        testSound: '试听提示音',
        hostOutline: '开局短句大纲规范（systemPrompt.section）',
        hostOutlineHint: '每轮第 1 步前注入目标导向短句规划规范，引导模型输出清晰里程碑。',
        hostGuard: '启用 Host 端进度守护总开关',
        hostGuardHint: '控制漏纲补救、久未同步提醒与回合正常结束自动收口。',
        hostRescue: '漏立大纲一次性补救提醒',
        hostRescueHint: '模型跳过大纲直接连续执行工具时，温和提醒补齐 2–4 条短句大纲。',
        hostRescueCalls: '触发漏纲补救的工具调用数',
        hostStepTh: '久未更新提醒步数阈值',
        hostCallTh: '久未更新提醒工具调用阈值',
        hostAutoComplete: '回合正常结束自动收口遗留项',
        hostAutoCompleteHint: '仅在正常完成且执行过工具后收口，严格避开中止与人工提问。',
        saveBtn: '保存 Host 配置',
        savingBtn: '保存中…',
        resetBtn: '恢复默认',
        savedMsg: '已保存并即时生效（无需重启）。',
        saveFailMsg: '保存失败，请确认 Host 端已加载。',
        hostOfflineMsg: '当前环境未连接 Host 热配置接口，上方界面与提示音设置仍可本地即时生效。',
      },
    }

    let openSidebarTab = null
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
     * Normalization, Short-Sentence Outline Distiller & Action Folding
     * ===================================================================== */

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

    const PHASE_RULES = [
      {
        key: 'verify',
        labelKey: 'phaseVerify',
        pattern: /(测试|复测|单测|验证|回归|校验|验收|压测|自测|lint|typecheck|test|verify|validate|assert|audit|qa\b)/i,
      },
      {
        key: 'deliver',
        labelKey: 'phaseDeliver',
        pattern: /(交付|发布|打包|上线|归档|文档|说明|总结|报告|汇总|提交|合并|release|deliver|package|deploy|readme|changelog|document|summary|publish)/i,
      },
      {
        key: 'plan',
        labelKey: 'phasePlan',
        pattern: /(规划|设计|架构|方案|拆解|蓝图|选型|定义|规范|模板|design|plan|architect|spec|outline|structure)/i,
      },
      {
        key: 'analyze',
        labelKey: 'phaseAnalyze',
        pattern: /(排查|定位|分析|检查|核查|调研|审查|诊断|探查|阅读|梳理|核对|追踪|理解|debug|diagnose|investigate|analyze|inspect|explore|check|read|review|trace|profile|understand)/i,
      },
      {
        key: 'build',
        labelKey: 'phaseBuild',
        pattern: /(实现|编写|开发|重构|重做|修改|优化|修复|新增|创建|更新|调整|完善|接入|集成|构建|配置|处理|implement|build|refactor|redesign|fix|update|create|add|edit|optimize|write|integrate|setup|handle|process)/i,
      },
    ]

    function detectPhase(text) {
      const source = cleanSpaces(text)
      if (!source) return null
      for (let i = 0; i < PHASE_RULES.length; i += 1) {
        if (PHASE_RULES[i].pattern.test(source)) return PHASE_RULES[i]
      }
      return null
    }

    function stripLeadingNoise(text) {
      let s = cleanSpaces(text)
      s = s.replace(/^[-*•]\s*\[[ xX]\]\s*/, '')
      s = s.replace(/^(?:step\s*\d+|步骤\s*\d+|阶段\s*\d+(?:\/\d+)?|第\s*\d+\s*步)\s*[:：\-—.)、·]?\s*/i, '')
      const numStripped = s.replace(/^\d{1,2}[.)、]\s+/, '')
      if (numStripped.length >= 2) s = numStripped
      return s.trim() || cleanSpaces(text)
    }

    /**
     * Distill one step into a clean, short outline sentence (`title`), optional
     * secondary execution detail (`detail`), semantic phase, and attention flag.
     *
     * Key v3.0 upgrade: when an item starts with a low-level action prefix
     * followed by a delimiter (e.g. `并行 A：统计槽位注册点` or
     * `编辑 client.js：重构侧边栏大纲`), the crisp goal sentence is promoted to
     * `title` while keeping the raw phrasing available in `detail`/inspector.
     */
    function summarizeStep(item, index) {
      const raw = cleanSpaces(item && item.content)
      const status = normalizeStatus(item && item.status)
      const flagged = status !== 'completed' && FLAGGED_MARKER.test(raw)
      const cleaned = stripLeadingNoise(raw)
      let title = cleaned
      let detail = ''

      // 1) Explicit delimiter split: "Headline：detail" / "Headline: detail" / "Headline — detail"
      const delimMatch = cleaned.match(/^(.{2,38}?)\s*(?:：|:\s+|—\s*|\s+-\s+|\s+–\s+)(.{4,})$/)
      if (delimMatch) {
        const left = delimMatch[1].trim()
        const right = delimMatch[2].trim()
        // If left side is a generic low-level action tag (e.g. "并行 A", "编辑 client.js", "运行命令"),
        // promote the right-hand goal phrase as the crisp headline!
        const leftIsChatter = /^(?:并行|串行|编辑|读取|运行|执行|注入|采集|探测|检查文件|修改文件)\b/i.test(left)
          || (/^(?:并行|串行|编辑|读取|运行|执行|注入)\s*[A-Za-z0-9._/-]*$/i.test(left) && left.length <= 18)
        if (leftIsChatter && right.length >= 4 && right.length <= 36) {
          title = right
          detail = left
        } else {
          title = left
          detail = right
        }
      } else {
        // 2) Trailing parenthetical detail: "Headline（detail）" or "Headline (detail)"
        const parenMatch = cleaned.match(/^(.{4,36}?)\s*[（(]([^）)]{4,})[）)]\s*$/)
        if (parenMatch) {
          title = parenMatch[1].trim()
          detail = parenMatch[2].trim()
        } else if (cleaned.length > 26) {
          // 3) Long multi-clause sentence: break cleanly into short headline + detail
          const clauseMatch = cleaned.match(/^(.{6,26}?)(?:；|;\s*|，并|，同时|，然后|，且|，以便|，用于|,\s+(?:and|then|to|with)\s+)(.{4,})$/i)
          if (clauseMatch) {
            title = clauseMatch[1].trim()
            detail = clauseMatch[2].trim()
          }
        }
      }

      const phase = detectPhase(cleaned)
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

    /**
     * Detect whether a long todo list (>= 6 items) looks like granular low-level
     * execution actions rather than a concise high-level outline. When true, the
     * Right Sidebar automatically offers a grouped 2–4 phase Outline View by
     * default while keeping full Details one click away.
     */
    function isActionHeavyPlan(steps) {
      if (!Array.isArray(steps) || steps.length < 6) return false
      let actionScore = 0
      for (let i = 0; i < steps.length; i += 1) {
        const st = steps[i]
        const raw = st ? (st.raw || st.title || '') : ''
        if (FLAGGED_MARKER.test(raw)) actionScore += 1.5
        else if (LOW_LEVEL_ACTION_PREFIX.test(raw)) actionScore += 1.2
        else if ((st.title || '').length <= 5) actionScore += 0.8
      }
      return steps.length >= 8 || actionScore >= Math.max(3, Math.ceil(steps.length * 0.45))
    }

    /**
     * Group granular steps into at most 4 coherent milestone outline phases,
     * preserving chronological order and real completion/active states.
     */
    function groupIntoOutlinePhases(steps, t) {
      if (!Array.isArray(steps) || steps.length === 0) return EMPTY
      const groups = []
      for (let i = 0; i < steps.length; i += 1) {
        const st = steps[i]
        const key = st.phaseKey || 'general'
        const prev = groups.length > 0 ? groups[groups.length - 1] : null
        if (prev && (prev.key === key || key === 'general')) {
          prev.steps.push(st)
          continue
        }
        groups.push({ key, labelKey: st.phaseLabelKey || 'phaseGeneral', steps: [st] })
      }
      if (groups.length > 1 && groups[0].key === 'general') {
        groups[1].steps.unshift(...groups[0].steps)
        groups.shift()
      }
      while (groups.length > MAX_OUTLINE_PHASES) {
        // Merge the two smallest adjacent groups to keep phase balance crisp.
        let mergeAt = 0
        let bestSize = Infinity
        for (let i = 0; i < groups.length - 1; i += 1) {
          const combined = groups[i].steps.length + groups[i + 1].steps.length
          if (combined < bestSize) {
            bestSize = combined
            mergeAt = i
          }
        }
        const a = groups[mergeAt]
        const b = groups[mergeAt + 1]
        groups.splice(mergeAt, 2, {
          key: b.key !== 'general' ? b.key : a.key,
          labelKey: b.key !== 'general' ? b.labelKey : a.labelKey,
          steps: [...a.steps, ...b.steps],
        })
      }

      return groups.map((g, idx) => {
        let done = 0
        let active = 0
        let flagged = 0
        let activeTitle = ''
        for (let j = 0; j < g.steps.length; j += 1) {
          const s = g.steps[j]
          if (s.status === 'completed') done += 1
          else if (s.status === 'in_progress') {
            active += 1
            if (!activeTitle) activeTitle = s.title
          }
          if (s.flagged) flagged += 1
        }
        const total = g.steps.length
        const status = done === total ? 'completed' : (active > 0 || done > 0 ? 'in_progress' : 'pending')
        const phaseName = t(g.labelKey || 'phaseGeneral')
        const leadTitle = activeTitle || g.steps[0].title
        const tailTitle = g.steps[total - 1].title
        const summary = total === 1
          ? clip(leadTitle, 28)
          : (activeTitle
            ? clip(activeTitle, 28)
            : `${clip(leadTitle, 16)} → ${clip(tailTitle, 14)}`)
        return {
          index: idx,
          key: g.key,
          phaseName,
          summary,
          status,
          done,
          total,
          active,
          flagged,
          percent: total > 0 ? Math.round((done / total) * 100) : 0,
          steps: g.steps,
        }
      })
    }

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

    const PREF_LISTENERS = new Set()

    function readClientPrefs() {
      try {
        if (typeof localStorage === 'undefined') return { ...DEFAULT_PREFS }
        const raw = localStorage.getItem(PREFS_KEY)
        if (!raw) return { ...DEFAULT_PREFS }
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_PREFS }
        return {
          dockEnabled: typeof parsed.dockEnabled === 'boolean' ? parsed.dockEnabled : DEFAULT_PREFS.dockEnabled,
          showPrevious: typeof parsed.showPrevious === 'boolean' ? parsed.showPrevious : DEFAULT_PREFS.showPrevious,
          soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : DEFAULT_PREFS.soundEnabled,
          subagentsEnabled: typeof parsed.subagentsEnabled === 'boolean' ? parsed.subagentsEnabled : DEFAULT_PREFS.subagentsEnabled,
          autoGroupActions: typeof parsed.autoGroupActions === 'boolean' ? parsed.autoGroupActions : DEFAULT_PREFS.autoGroupActions,
        }
      } catch {
        return { ...DEFAULT_PREFS }
      }
    }

    function writeClientPrefs(patch) {
      const next = { ...readClientPrefs(), ...(patch && typeof patch === 'object' ? patch : {}) }
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(PREFS_KEY, JSON.stringify(next))
        }
      } catch { /* ignore quota errors */ }
      for (const listener of PREF_LISTENERS) {
        try { listener(next) } catch { /* ignore */ }
      }
      return next
    }

    function useClientPrefs() {
      const [prefs, setPrefs] = useState(readClientPrefs)
      useEffect(() => {
        const onUpdate = next => setPrefs(next)
        PREF_LISTENERS.add(onUpdate)
        const onStorage = event => {
          if (event && event.key && event.key !== PREFS_KEY) return
          setPrefs(readClientPrefs())
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('storage', onStorage)
        }
        return () => {
          PREF_LISTENERS.delete(onUpdate)
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('storage', onStorage)
          }
        }
      }, [])
      return [prefs, writeClientPrefs]
    }

    /**
     * Zero-dependency subtle Web Audio synthesizer for live turn cues.
     * Supports 'completed' | 'interrupted' | 'blocked'. Silently no-ops
     * when Web Audio is unavailable or blocked by autoplay policy.
     */
    function playCue(kind) {
      try {
        if (typeof window === 'undefined') return false
        const AudioCtx = window.AudioContext || window.webkitAudioContext
        if (typeof AudioCtx !== 'function') return false
        const ctx = new AudioCtx()
        const now = ctx.currentTime
        const sequences = {
          completed: [
            { freq: 523.25, offset: 0, dur: 0.11, gain: 0.05 },
            { freq: 659.25, offset: 0.08, dur: 0.12, gain: 0.05 },
            { freq: 783.99, offset: 0.16, dur: 0.18, gain: 0.055 },
          ],
          interrupted: [
            { freq: 392.0, offset: 0, dur: 0.13, gain: 0.05 },
            { freq: 311.13, offset: 0.11, dur: 0.18, gain: 0.045 },
          ],
          blocked: [
            { freq: 440.0, offset: 0, dur: 0.1, gain: 0.05 },
            { freq: 349.23, offset: 0.13, dur: 0.14, gain: 0.05 },
          ],
        }
        const notes = sequences[kind] || sequences.completed
        let maxEnd = 0
        for (let i = 0; i < notes.length; i += 1) {
          const n = notes[i]
          const osc = ctx.createOscillator()
          const amp = ctx.createGain()
          osc.type = 'sine'
          osc.frequency.setValueAtTime(n.freq, now + n.offset)
          amp.gain.setValueAtTime(0.0001, now + n.offset)
          amp.gain.exponentialRampToValueAtTime(n.gain, now + n.offset + 0.015)
          amp.gain.exponentialRampToValueAtTime(0.0001, now + n.offset + n.dur)
          osc.connect(amp)
          amp.connect(ctx.destination)
          osc.start(now + n.offset)
          osc.stop(now + n.offset + n.dur + 0.02)
          if (n.offset + n.dur > maxEnd) maxEnd = n.offset + n.dur
        }
        if (typeof ctx.close === 'function') {
          setTimeout(() => { try { ctx.close() } catch { /* ignore */ } }, Math.ceil((maxEnd + 0.15) * 1000))
        }
        return true
      } catch {
        return false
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
      } catch { /* ignore */ }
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
      } catch { /* ignore */ }
    }

    function isUserChatNode(node) {
      if (!node || typeof node !== 'object') return false
      const kind = String(node.kind || '').toLowerCase()
      const role = String(node.role || (node.data && (node.data.role || node.data.author)) || '').toLowerCase()
      return kind === 'user' || kind === 'steering' || kind === 'user-message' || kind === 'human' || role === 'user'
    }

    function extractSubagentTitleFromRaw(raw) {
      if (typeof raw === 'string' && raw.trim()) {
        try {
          const args = JSON.parse(raw)
          if (args && typeof args === 'object') {
            const fields = [args.Role, args.role, args.description, args.title, args.task, args.Prompt, args.prompt]
            for (let i = 0; i < fields.length; i += 1) {
              const val = cleanSpaces(fields[i])
              if (val) return clip(val, 28)
            }
          }
        } catch { /* ignore malformed args */ }
      }
      return ''
    }

    function resolveSubagentStatus(node, root) {
      const rawStatus = String(
        (root && (root.status || root.state))
        || (node && node.data && (node.data.status || node.data.state))
        || '',
      ).toLowerCase()
      const isErr = Boolean(
        (root && (root.isError || root.error))
        || (node && node.data && (node.data.isError || node.data.error)),
      )
      if (isErr || rawStatus === 'error' || rawStatus === 'failed' || rawStatus === 'aborted') return 'failed'
      if (rawStatus === 'done' || rawStatus === 'completed' || rawStatus === 'success' || rawStatus === 'finished') return 'completed'
      if (root && (root.result !== undefined || root.output !== undefined)) return 'completed'
      if (node && node.data && node.data.result !== undefined) return 'completed'
      return 'in_progress'
    }

    /**
     * Select durable `todo_write` history, turn-boundary signal, and subagent
     * collaboration status from the loaded Chat snapshot. Never reads assistant
     * reasoning or exposes raw low-level tool lists.
     */
    function selectChatSignal(snapshot) {
      try {
        if (!snapshot) return ''
        const store = snapshot.nodes
        if (!store || typeof store.values !== 'function') return ''
        const writes = []
        const subagentCalls = []
        let latestUserSeq = -Infinity
        let idx = 0
        for (const node of store.values()) {
          idx += 1
          if (!node) continue
          const seq = typeof node.anchorSeq === 'number' ? node.anchorSeq : idx
          if (node.kind === 'tool-call' && node.data && node.data.root) {
            const root = node.data.root
            const toolName = String(root.name || '')
            const raw = typeof root.argsRaw === 'string'
              ? root.argsRaw
              : (root.call && typeof root.call.argsRaw === 'string' ? root.call.argsRaw : '')
            if (toolName === 'todo_write') {
              writes.push({ seq, raw })
              continue
            }
            if (SUBAGENT_TOOLS.has(toolName)) {
              const title = extractSubagentTitleFromRaw(raw)
              subagentCalls.push({
                id: String(root.callId || root.id || node.id || ('sa-' + seq)),
                seq,
                title: title || (preferChinese() ? '协作子任务' : 'Subagent task'),
                status: resolveSubagentStatus(node, root),
              })
              continue
            }
          }
          if (isUserChatNode(node) && seq >= latestUserSeq) {
            latestUserSeq = seq
          }
        }
        writes.sort((a, b) => a.seq - b.seq)
        const newest = writes.length > 0 ? writes[writes.length - 1] : null
        const latestPlanRaw = newest ? newest.raw : ''
        const latestPlanSeq = newest ? newest.seq : -Infinity
        const hasNewerUserTurn = latestUserSeq > latestPlanSeq && latestUserSeq !== -Infinity
        const recentRaws = writes.slice(-12).map(w => w.raw)
        const activeSubagents = subagentCalls
          .filter(item => latestUserSeq === -Infinity || item.seq >= latestUserSeq)
          .slice(-8)
          .map(({ id, title, status }) => ({ id, title, status }))
        return JSON.stringify({
          latestPlanRaw,
          hasNewerUserTurn,
          recentRaws,
          subagents: activeSubagents,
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
        return { latestPlan: EMPTY, historyRounds: EMPTY, hasNewerUserTurn: false, subagents: EMPTY }
      }
      if (cacheRef.current.raw === signalStr) return cacheRef.current.value
      let value = { latestPlan: EMPTY, historyRounds: EMPTY, hasNewerUserTurn: false, subagents: EMPTY }
      try {
        const parsed = JSON.parse(signalStr)
        const latestPlan = parseTodoRaw(parsed.latestPlanRaw)
        const latestSig = planSignature(latestPlan)
        const recentRaws = Array.isArray(parsed.recentRaws) ? parsed.recentRaws : EMPTY
        const bySig = new Map()
        for (let i = 0; i < recentRaws.length; i += 1) {
          const items = parseTodoRaw(recentRaws[i])
          if (items.length === 0) continue
          const sig = planSignature(items)
          if (!sig) continue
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
        const subagents = Array.isArray(parsed.subagents)
          ? parsed.subagents.filter(s => s && typeof s.title === 'string')
          : EMPTY
        value = {
          latestPlan,
          historyRounds: historyRounds.length > 0 ? historyRounds : EMPTY,
          hasNewerUserTurn: Boolean(parsed.hasNewerUserTurn),
          subagents: subagents.length > 0 ? subagents : EMPTY,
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
     * Unified Work Progress State & Stability Hook (v3.0)
     * ===================================================================== */

    /**
     * Build a clean, honest 3-step micro-outline for simple zero-todo turns.
     * Never echoes the user's raw prompt and never dumps tool-call counts.
     */
    function buildSimpleMicroOutline(running, t) {
      if (running) {
        return [
          { content: t('microStep1'), status: 'completed', synthetic: true },
          { content: t('microStep2'), status: 'in_progress', synthetic: true },
          { content: t('microStep3'), status: 'pending', synthetic: true },
        ]
      }
      return [
        { content: t('microStep1'), status: 'completed', synthetic: true },
        { content: t('microStep2'), status: 'completed', synthetic: true },
        { content: t('microStep3'), status: 'completed', synthetic: true },
      ]
    }

    function useWorkProgress(props, t, prefs) {
      const effectivePrefs = prefs || DEFAULT_PREFS
      const showPrevEnabled = effectivePrefs.showPrevious !== false
      const autoGroupEnabled = effectivePrefs.autoGroupActions !== false
      const todos = props.useProjection('todos')
      const running = props.useSession(snapshot => (snapshot ? snapshot.running === true : false))
      const blank = props.useSession(snapshot => (snapshot ? snapshot.blank === true : true))
      const chatSignalStr = typeof props.useChat === 'function' ? props.useChat(selectChatSignal) : ''
      const sessionKey = props.sessionId === undefined || props.sessionId === null ? '' : String(props.sessionId)

      const chatCacheRef = useRef({ raw: '', value: null })
      const savedPlanRef = useRef('')
      const lastSessionRef = useRef(sessionKey)
      const liveBufferRef = useRef({
        items: EMPTY,
        wasRunning: false,
        interrupted: false,
        syntheticActive: false,
        syntheticDone: false,
      })
      const timerRef = useRef({ sig: '', startedAt: 0, finishedAt: 0, stepTimes: {} })
      const [storedPlan, setStoredPlan] = useState(() => readStoredPlan(sessionKey))
      const [nowTick, setNowTick] = useState(0)

      if (lastSessionRef.current !== sessionKey) {
        lastSessionRef.current = sessionKey
        savedPlanRef.current = ''
        liveBufferRef.current = {
          items: EMPTY,
          wasRunning: false,
          interrupted: false,
          syntheticActive: false,
          syntheticDone: false,
        }
        timerRef.current = { sig: '', startedAt: 0, finishedAt: 0, stepTimes: {} }
      }

      useEffect(() => {
        setStoredPlan(readStoredPlan(sessionKey))
      }, [sessionKey])

      const liveItems = normalizeItems(todos)
      const hasLiveProjection = liveItems.length > 0
      const chatInfo = parseChatSignal(chatSignalStr, chatCacheRef)

      const buf = liveBufferRef.current
      if (hasLiveProjection) {
        buf.items = liveItems
        buf.syntheticActive = false
        buf.syntheticDone = false
        if (running) buf.interrupted = false
      } else if (running && !buf.wasRunning) {
        buf.items = EMPTY
        buf.interrupted = false
        buf.syntheticDone = false
        if (chatInfo.hasNewerUserTurn || (chatInfo.latestPlan.length === 0 && storedPlan.length === 0)) {
          buf.syntheticActive = true
        }
      } else if (!running && buf.wasRunning) {
        if (buf.syntheticActive && buf.items.length === 0) {
          buf.syntheticActive = false
          buf.syntheticDone = true
        } else if (buf.items.some(it => it && it.status === 'in_progress')) {
          buf.interrupted = true
        }
        buf.items = EMPTY
      }
      buf.wasRunning = running

      const effectiveLive = hasLiveProjection
        ? liveItems
        : (running && buf.items.length > 0 ? buf.items : EMPTY)
      const hasPlan = effectiveLive.length > 0

      const hasPriorPlan = showPrevEnabled && (chatInfo.latestPlan.length > 0 || storedPlan.length > 0)
      const isSimpleMicroRunning = !hasPlan && running && (!hasPriorPlan || chatInfo.hasNewerUserTurn || buf.syntheticActive)
      const isSimpleMicroDone = !hasPlan && !running && buf.syntheticDone && !hasPriorPlan

      let shown = EMPTY
      let stale = false
      let synthetic = false

      if (hasPlan) {
        shown = effectiveLive
      } else if (isSimpleMicroRunning) {
        synthetic = true
        shown = buildSimpleMicroOutline(true, t)
      } else if (isSimpleMicroDone) {
        synthetic = true
        shown = buildSimpleMicroOutline(false, t)
      } else if (showPrevEnabled) {
        shown = chatInfo.latestPlan.length > 0 ? chatInfo.latestPlan : storedPlan
        stale = shown.length > 0
      }

      const total = shown.length
      const isSingleMode = total === 1
      const mode = total === 0 ? 'empty' : (isSingleMode ? 'single' : 'multi')

      const planKey = hasLiveProjection
        ? liveItems.map(item => `${item.content}\u0000${item.status}`).join('\u0001')
        : ''
      useEffect(() => {
        if (!showPrevEnabled || !hasLiveProjection || planKey === savedPlanRef.current) return
        savedPlanRef.current = planKey
        writeStoredPlan(sessionKey, liveItems)
        setStoredPlan(liveItems)
      }, [planKey, hasLiveProjection, sessionKey, showPrevEnabled])

      const steps = []
      const activeSteps = []
      let done = 0
      let activeCount = 0
      let pendingCount = 0
      let flaggedCount = 0
      let activeIndex = -1
      let lastCompletedIndex = -1
      let nextPendingIndex = -1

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
      }

      const actionHeavy = autoGroupEnabled && !synthetic && isActionHeavyPlan(steps)
      const outlinePhases = actionHeavy ? groupIntoOutlinePhases(steps, t) : EMPTY

      const sig = synthetic ? '__micro__' : planSignature(shown)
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

      useEffect(() => {
        if (!running || stale || total === 0) return
        if (typeof window === 'undefined' || typeof document === 'undefined') return
        const id = window.setInterval(() => setNowTick(v => (v + 1) % 100000), 1000)
        return () => window.clearInterval(id)
      }, [running, stale, total])

      const elapsedMs = tm.startedAt > 0
        ? ((tm.finishedAt > 0 ? tm.finishedAt : nowMs) - tm.startedAt)
        : 0

      let etaMs = 0
      let etaOverrun = false
      if (running && !stale && !synthetic && total > 1 && done > 0 && done < total && elapsedMs >= 3000) {
        const avgPerStep = elapsedMs / done
        const activeStepObj = activeIndex >= 0 ? steps[activeIndex] : null
        if (activeStepObj && activeStepObj.elapsedMs > avgPerStep * 2.2) {
          etaOverrun = true
        } else {
          etaMs = Math.round(avgPerStep * (total - done))
        }
      }

      const interrupted = !running && !stale && !synthetic && activeCount > 0 && (buf.interrupted || hasPlan)
      const storedHist = readStoredHistory(sessionKey)
      const activeSig = synthetic ? '' : planSignature(shown)
      const history = mergeHistoryRounds(storedHist, chatInfo.historyRounds, activeSig)

      const activeItem = activeIndex >= 0 ? shown[activeIndex] : null
      const activeStep = activeIndex >= 0 ? steps[activeIndex] : null
      const prevDoneStep = lastCompletedIndex >= 0 ? steps[lastCompletedIndex] : null
      const nextPendingStep = nextPendingIndex >= 0 ? steps[nextPendingIndex] : null
      const percent = total > 0 ? Math.round((done / total) * 100) : 0

      return {
        running,
        blank,
        shown,
        steps,
        activeSteps,
        actionHeavy,
        outlinePhases,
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
        history,
        subagents: chatInfo.subagents || EMPTY,
        nowTick,
      }
    }

    function buildExecutiveSummary(view, t) {
      const tx = (k, fb, vars) => formatCopy(t, k, fb, vars)
      const { total, done, activeCount, pendingCount, activeStep, nextPendingStep, stale, running, isSingleMode, synthetic } = view
      const complete = total > 0 && done === total

      if (total === 0) {
        return { headline: t('noPlan'), subline: t('emptyHint') }
      }

      if (isSingleMode) {
        const step = view.steps[0]
        const displayTask = step && step.title
          ? clip(step.title, 34)
          : (complete ? t('singleDoneTitle') : t('singleDefaultTitle'))
        return {
          headline: complete
            ? tx('execSingleDone', '已完成：{task}', { task: displayTask })
            : tx('execSingleRunning', '正在推进：{task}', { task: displayTask }),
          subline: complete ? t('singleDoneHint') : t('singleRunningHint'),
        }
      }

      const countsLine = tx('execSublineCounts', '已完成 {done} · 进行中 {active} · 待开始 {pending}', {
        done,
        active: activeCount,
        pending: pendingCount,
      })

      if (stale) {
        return {
          headline: tx('execStale', '上一轮大纲回顾（已完成 {done}/{total} 步）', { done, total }),
          subline: countsLine,
        }
      }

      if (complete) {
        return {
          headline: synthetic
            ? t('singleDoneTitle')
            : tx('execMultiDone', '本轮 {total} 项任务大纲已全部完成', { total }),
          subline: countsLine,
        }
      }

      if (running && activeStep) {
        return {
          headline: tx('execMultiRunning', '正推进第 {n}/{total} 步：{task}', {
            n: activeStep.index + 1,
            total,
            task: clip(activeStep.title, 24),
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

    function planReportMarkdown(view, t) {
      const exec = buildExecutiveSummary(view, t)
      return [
        `### ${t('title')} (${view.done}/${view.total} · ${view.percent}%)`,
        `> ${exec.headline}`,
        '',
        planMarkdown(view.shown, t),
      ].join('\n')
    }

    function planJsonSnapshot(view, sessionId, t) {
      const exec = buildExecutiveSummary(view, t)
      return JSON.stringify({
        version: BUILD_VERSION,
        sessionId: sessionId || null,
        exportedAt: new Date().toISOString(),
        mode: view.mode,
        stale: view.stale,
        interrupted: view.interrupted,
        actionHeavy: view.actionHeavy,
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
     * Inline SVG Glyphs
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

    function SoundGlyph(props) {
      return h('svg', {
        width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none',
        'aria-hidden': true, focusable: 'false',
      },
      h('path', {
        d: 'M3 6.2h2.4L8.6 3.5v9l-3.2-2.7H3z',
        stroke: 'currentColor', strokeWidth: 1.35, strokeLinejoin: 'round',
      }),
      props.enabled
        ? h('path', {
          d: 'M10.8 5.6a3.2 3.2 0 0 1 0 4.8M12.5 3.9a5.6 5.6 0 0 1 0 8.2',
          stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round',
        })
        : h('path', {
          d: 'M11 6l3 4M14 6l-3 4',
          stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round',
        }))
    }

    /* =====================================================================
     * Resilient Error Boundary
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
.pb-wp p, .pb-wp h2, .pb-wp ol { margin: 0; padding: 0; }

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

/* ---------- Notices ---------- */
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

/* ---------- Executive Summary & KPI Card ---------- */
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
.pb-wp-eta { color: var(--dsw-alias-label-secondary); }
.pb-wp-eta-over { color: var(--dsw-alias-state-warn-primary); font-weight: 600; }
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
.pb-wp-kpi-val { font-weight: 600; color: var(--dsw-alias-label-primary); }
.pb-wp-kpi[data-kind="done"] .pb-wp-kpi-val { color: var(--dsw-alias-state-success-primary); }
.pb-wp-kpi[data-kind="active"] .pb-wp-kpi-val { color: var(--dsw-alias-state-business-primary); }

.pb-wp-track { display: flex; gap: 4px; height: 8px; }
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

/* ---------- Single-Step Focus Card ---------- */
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
.pb-wp[data-state="done"] .pb-wp-single-kicker { color: var(--dsw-alias-state-success-primary); }
.pb-wp-single-main { display: flex; align-items: flex-start; gap: 12px; }
.pb-wp-single-body { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.pb-wp-single-title { font-size: 15px; line-height: 22px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.pb-wp-single-detail { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.pb-wp-single-bar {
  position: relative;
  height: 6px;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
}
.pb-wp-single-fill { height: 100%; border-radius: inherit; background: var(--dsw-alias-state-success-primary); transition: width 320ms ease; }
.pb-wp-single-hint { font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); padding-top: 8px; border-top: 1px solid var(--dsw-alias-border-l1); }

/* ---------- Active Focus & Context Relay Card ---------- */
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
.pb-wp[data-state="running"] .pb-wp-focus { border-left-color: var(--dsw-alias-state-business-primary); }
.pb-wp[data-state="done"] .pb-wp-focus { border-left-color: var(--dsw-alias-state-success-primary); }
.pb-wp-focus-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.pb-wp-focus-k { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; line-height: 16px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.pb-wp[data-state="running"] .pb-wp-focus-k { color: var(--dsw-alias-state-business-primary); }
.pb-wp[data-state="done"] .pb-wp-focus-k { color: var(--dsw-alias-state-success-primary); }
.pb-wp-focus-title { font-size: 14px; line-height: 20px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.pb-wp-focus-title[data-muted="true"] { font-weight: 400; color: var(--dsw-alias-label-secondary); }
.pb-wp-focus-detail { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.pb-wp-parallel-list { display: flex; flex-direction: column; gap: 3px; margin-top: 2px; }
.pb-wp-parallel-item { font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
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
.pb-wp-relay-k { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-secondary); }
.pb-wp-relay-v { font-size: 12px; line-height: 17px; font-weight: 500; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* ---------- Step Workspace, View Toggle & Filter Bar ---------- */
.pb-wp-workspace { display: flex; flex-direction: column; gap: 8px; }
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
.pb-wp-segswitch {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  gap: 2px;
}
.pb-wp-segopt {
  height: 20px;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 20px;
  font-weight: 500;
  cursor: pointer;
}
.pb-wp-segopt[data-active="true"] {
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
}
.pb-wp-filters { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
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
.pb-wp-filter:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.pb-wp-filter:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.pb-wp-filter[data-active="true"] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 42%, transparent);
  color: var(--dsw-alias-state-business-primary);
}
.pb-wp-filter-n { opacity: 0.78; font-variant-numeric: tabular-nums; }
.pb-wp-filter-empty {
  padding: 16px 12px;
  border: 1px dashed var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 12px);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  text-align: center;
}

/* ---------- Grouped Outline Phases (for Action-Heavy Plans) ---------- */
.pb-wp-phases { display: flex; flex-direction: column; gap: 8px; }
.pb-wp-phasecard {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease;
}
.pb-wp-phasecard:hover { background: var(--dsw-alias-interactive-bg-hover); }
.pb-wp-phasecard[data-status="in_progress"] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 34%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 6%, var(--dsw-alias-bg-layer-1));
}
.pb-wp-phasehead {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pb-wp-phasetitle {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 13px;
  line-height: 18px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.pb-wp-phasemeta {
  flex: none;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}
.pb-wp-phasesum {
  padding-left: 32px;
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.pb-wp-phasesubs {
  list-style: none;
  margin: 4px 0 0 32px;
  padding: 6px 0 0 10px;
  border-left: 2px solid var(--dsw-alias-border-l1);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pb-wp-phasesub {
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary);
}
.pb-wp-phasesub[data-status="in_progress"] { color: var(--dsw-alias-label-primary); font-weight: 500; }

/* ---------- Timeline Step List ---------- */
.pb-wp-list { list-style: none; display: flex; flex-direction: column; gap: 4px; }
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
.pb-wp .pb-wp-list > .pb-wp-step:hover { background: var(--dsw-alias-interactive-bg-hover); }
.pb-wp .pb-wp-list > .pb-wp-step::after {
  content: "";
  position: absolute;
  left: 17px;
  top: 34px;
  bottom: -8px;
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
  flex: none;
}
.pb-wp-node svg { width: 12px; height: 12px; display: block; }
.pb-wp-step[data-status="completed"] .pb-wp-node,
.pb-wp-phasecard[data-status="completed"] .pb-wp-node {
  background: var(--dsw-alias-state-success-primary);
  border-color: var(--dsw-alias-state-success-primary);
  color: var(--dsw-alias-bg-base);
}
.pb-wp-step[data-status="in_progress"] .pb-wp-node,
.pb-wp-phasecard[data-status="in_progress"] .pb-wp-node {
  border-color: var(--dsw-alias-state-business-primary);
  color: var(--dsw-alias-state-business-primary);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent);
}
.pb-wp[data-state="running"] .pb-wp-step[data-status="in_progress"] .pb-wp-node {
  animation: pb-wp-ring 2s ease-out infinite;
}

.pb-wp-body { min-width: 0; display: flex; flex-direction: column; gap: 3px; padding-top: 1px; }
.pb-wp-row-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.pb-wp-text { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; white-space: normal; color: var(--dsw-alias-label-primary); }
.pb-wp-detail { font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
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
.pb-wp-step[data-status="completed"] .pb-wp-text { color: var(--dsw-alias-label-secondary); }
.pb-wp-step[data-status="pending"] .pb-wp-text { color: var(--dsw-alias-label-primary); }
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
.pb-wp-insp-label { font-size: 11px; line-height: 15px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.pb-wp-insp-text { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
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
.pb-wp[data-stale="true"] .pb-wp-step[data-active="true"] .pb-wp-status { color: var(--dsw-alias-label-secondary); }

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
.pb-wp-histhead { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.pb-wp-histhead-left { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.pb-wp-histtitle { font-size: 12px; line-height: 16px; font-weight: 600; color: var(--dsw-alias-label-primary); white-space: nowrap; }
.pb-wp-histmeta { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.pb-wp-histpct { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); opacity: 0.78; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pb-wp-histtheme { font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.pb-wp-histbar {
  display: block;
  height: 4px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
  overflow: hidden;
}
.pb-wp-histbar i { display: block; height: 100%; border-radius: inherit; background: var(--dsw-alias-state-success-primary); opacity: .8; }
.pb-wp-histlist .pb-wp-step { padding: 4px 6px; cursor: default; }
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

/* ---------- Subagent / Teammate Collaboration Strip ---------- */
.pb-wp-subbox {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-1);
}
.pb-wp-subhead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.pb-wp-subtoggle {
  all: unset;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 auto;
  min-width: 0;
  cursor: pointer;
  font-size: 12px;
  line-height: 16px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.pb-wp-submeta {
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pb-wp-sublist {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-top: 6px;
  border-top: 1px dashed var(--dsw-alias-border-l1);
}
.pb-wp-subrow {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-primary);
}
.pb-wp-subdot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dsw-alias-state-business-primary);
}
.pb-wp-subrow[data-status="completed"] .pb-wp-subdot { background: var(--dsw-alias-state-success-primary); }
.pb-wp-subrow[data-status="failed"] .pb-wp-subdot { background: var(--dsw-alias-state-error-primary, var(--dsw-alias-state-warning-primary)); }
.pb-wp-subtitle {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pb-wp-substatus {
  flex: none;
  font-size: 10px;
  line-height: 15px;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent);
  color: var(--dsw-alias-label-secondary);
}
.pb-wp-subrow[data-status="in_progress"] .pb-wp-substatus {
  color: var(--dsw-alias-state-business-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, transparent);
}
.pb-wp-subrow[data-status="completed"] .pb-wp-substatus {
  color: var(--dsw-alias-state-success-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent);
}
.pb-wp-subrow[data-status="failed"] .pb-wp-substatus {
  color: var(--dsw-alias-state-error-primary, var(--dsw-alias-state-warning-primary));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, var(--dsw-alias-state-warning-primary)) 14%, transparent);
}

/* ---------- Native Settings Section ---------- */
.pb-set {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 680px;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
}
.pb-set-head { display: flex; flex-direction: column; gap: 4px; }
.pb-set-title { margin: 0; font-size: 18px; line-height: 24px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.pb-set-desc { margin: 0; font-size: 13px; line-height: 19px; color: var(--dsw-alias-label-secondary); }
.pb-set-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-1);
}
.pb-set-cardhead {
  margin: 0;
  font-size: 13px;
  line-height: 18px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.pb-set-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding-top: 10px;
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 70%, transparent);
}
.pb-set-info { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 auto; }
.pb-set-label { font-size: 13px; line-height: 18px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.pb-set-hint { font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); }
.pb-set-num {
  width: 72px;
  padding: 5px 8px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2, transparent);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-variant-numeric: tabular-nums;
  text-align: center;
}
.pb-set-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding-top: 8px; }
.pb-set-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
.pb-set-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }
.pb-set-btn-primary {
  border-color: var(--dsw-alias-state-business-primary);
  background: var(--dsw-alias-state-business-primary);
  color: var(--dsw-alias-label-inverse, var(--dsw-alias-bg-layer-1));
}
.pb-set-btn-primary:hover { opacity: 0.92; background: var(--dsw-alias-state-business-primary); }
.pb-set-status { font-size: 12px; color: var(--dsw-alias-label-secondary); }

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
     * Surface 1: Composer Dock (`ProgressBoard`) — Lightweight Outline Radar
     * ===================================================================== */

    function ProgressBoard(props) {
      const t = makeT(props)
      const [prefs] = useClientPrefs()
      const view = useWorkProgress(props, t, prefs)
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

      if (!prefs.dockEnabled) return null

      const { shown, steps, actionHeavy, outlinePhases, total, done, activeItem, activeStep, running, blank, stale, percent, isSingleMode, synthetic } = view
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

      const statusKey = { pending: 'statusPending', in_progress: 'statusActive', completed: 'statusDone' }

      const singleTitle = isSingleMode && steps[0] && steps[0].title
        ? steps[0].title
        : (complete ? t('singleDoneTitle') : t('singleDefaultTitle'))

      let summary = ''
      if (isSingleMode) {
        summary = complete
          ? formatCopy(t, 'dockSingleDone', '已完成 · {task}', { task: clip(singleTitle, COMPACT_LIMIT) })
          : formatCopy(t, 'dockSingleRunning', '单步 · {task}', { task: clip(singleTitle, COMPACT_LIMIT) })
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

      // In the composer dock, if a list is action-heavy (6+ granular actions),
      // render the crisp grouped outline phases so the dock always stays clean!
      const dockRows = actionHeavy && outlinePhases.length > 0
        ? outlinePhases.map((ph, idx) => ({
          key: `p${idx}:${ph.key}`,
          ordinal: String(idx + 1),
          title: `${ph.phaseName} · ${ph.summary}`,
          detail: `${ph.done}/${ph.total}`,
          status: ph.status,
          active: ph.status === 'in_progress',
          flagged: ph.flagged > 0 && ph.status !== 'completed',
        }))
        : steps.map((step, index) => ({
          key: `${index}:${step.raw}`,
          ordinal: String(index + 1),
          title: step.title,
          detail: step.detail,
          status: step.status,
          active: step.status === 'in_progress',
          flagged: step.flagged,
        }))

      const stepList = total > 1 && open
        ? h('ul', { className: 'pb-steps', ref: listRef },
          dockRows.map(row => {
            const live = row.active && running && !stale
            return h('li', {
              key: row.key,
              className: 'pb-step',
              'data-status': row.status,
              'data-active': row.active ? 'true' : undefined,
              'data-flagged': row.flagged ? 'true' : undefined,
            },
            h('div', { className: 'pb-step-main' },
              h('span', { className: 'pb-ordinal', 'aria-hidden': true }, row.ordinal),
              h('span', { className: 'pb-mark' },
                row.status === 'completed'
                  ? h(CheckGlyph)
                  : row.active ? h(ActiveGlyph, { live }) : h(PendingGlyph)),
              h('span', { className: 'pb-label-wrap' },
                h('span', { className: 'pb-label' }, row.title),
                row.detail ? h('span', { className: 'pb-subdetail' }, row.detail) : null),
              live
                ? h('span', { className: 'pb-chip' }, t('statusActive'))
                : h('span', { className: 'pb-sr' }, t(statusKey[row.status] || 'statusPending'))))
          }))
        : null

      let taskLine = ''
      if (isSingleMode) {
        taskLine = complete ? singleTitle : (running ? singleTitle : t('idleLine'))
      } else if (complete && !running) {
        taskLine = synthetic
          ? t('singleDoneTitle')
          : formatCopy(t, 'dockAllDone', '全部 {total} 项任务已完成', { total })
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

    function BoardPanel(props) {
      const t = makeT(props)
      const [prefs, updatePrefs] = useClientPrefs()
      const view = useWorkProgress(props, t, prefs)
      const sessionKey = props && props.sessionId !== undefined ? String(props.sessionId) : ''

      const [historyOpen, setHistoryOpen] = useState(false)
      const [subagentsOpen, setSubagentsOpen] = useState(true)
      const [cursor, setCursor] = useState(-1)
      const [inspectedIdx, setInspectedIdx] = useState(-1)
      const [expandedPhase, setExpandedPhase] = useState(-1)
      const [listViewMode, setListViewMode] = useState('auto') // auto | outline | detail
      const [statusFilter, setStatusFilter] = useState('all')
      const [copyState, setCopyState] = useState('idle')
      const [jsonCopyState, setJsonCopyState] = useState('idle')
      const [stepCopyIdx, setStepCopyIdx] = useState(-1)

      const copyTimer = useRef(0)
      const jsonCopyTimer = useRef(0)
      const stepCopyTimer = useRef(0)
      const prevSessionRef = useRef(sessionKey)
      const prevCueStateRef = useRef({ running: false, complete: false, interrupted: false, flagged: 0, session: sessionKey })
      const listRef = useRef(null)

      if (prevSessionRef.current !== sessionKey) {
        prevSessionRef.current = sessionKey
        if (historyOpen) setHistoryOpen(false)
        if (cursor !== -1) setCursor(-1)
        if (inspectedIdx !== -1) setInspectedIdx(-1)
        if (expandedPhase !== -1) setExpandedPhase(-1)
        if (listViewMode !== 'auto') setListViewMode('auto')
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

      useEffect(() => {
        const box = listRef.current
        if (!box) return
        const row = box.querySelector('[data-cursor="true"]') || box.querySelector('[data-active="true"]')
        if (!row || typeof row.scrollIntoView !== 'function') return
        const reduce = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        row.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
      }, [view.activeIndex, view.total, cursor, statusFilter])

      const label = t('title')
      const { total, done, activeCount, pendingCount, flaggedCount, steps, actionHeavy, outlinePhases, history, subagents, isSingleMode, synthetic } = view
      const empty = total === 0
      const complete = !empty && done === total

      // Subtle Web Audio cues on genuine live transitions (opt-in, never fires on history/reload).
      useEffect(() => {
        const prev = prevCueStateRef.current
        const sameSession = prev.session === sessionKey
        if (prefs.soundEnabled && sameSession && !view.stale && !synthetic) {
          if (prev.running && !view.running && complete && !prev.complete) {
            playCue('completed')
          } else if (prev.running && view.interrupted && !prev.interrupted) {
            playCue('interrupted')
          } else if (flaggedCount > prev.flagged && flaggedCount > 0) {
            playCue('blocked')
          }
        }
        prevCueStateRef.current = {
          running: view.running,
          complete,
          interrupted: view.interrupted,
          flagged: flaggedCount,
          session: sessionKey,
        }
      }, [prefs.soundEnabled, sessionKey, view.running, view.stale, view.interrupted, complete, flaggedCount, synthetic])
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

      const showingGroupedOutline = actionHeavy && outlinePhases.length > 0 && (listViewMode === 'auto' || listViewMode === 'outline')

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

      const onSegmentSelect = idx => {
        setListViewMode('detail')
        setStatusFilter('all')
        setCursor(idx)
        setInspectedIdx(prev => (prev === idx ? -1 : idx))
      }

      let focusKicker = ''
      let focusTitle = ''
      let focusDetail = ''
      let focusPhase = ''
      let focusMuted = false
      if (complete) {
        focusKicker = stateText
        focusTitle = synthetic ? t('singleDoneTitle') : tx('allDoneLine', '全部 {total} 项步骤已完成', { total })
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

      const showFilters = !showingGroupedOutline && !synthetic && total >= 3
      const filterDefs = [
        { id: 'all', label: tx('filterAll', '全部'), count: total },
        { id: 'in_progress', label: tx('filterActive', '进行中'), count: activeCount },
        { id: 'pending', label: tx('filterPending', '待开始'), count: pendingCount },
        { id: 'completed', label: tx('filterDone', '已完成'), count: done },
      ]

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
              tx('singleKicker', '精简任务 · 单步目标')),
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

      const renderGroupedPhases = () => h('div', { className: 'pb-wp-phases' },
        h('p', { className: 'pb-wp-note' },
          h(PbWpInfoGlyph),
          h('span', null, tx('outlineGroupedHint', '已自动将 {total} 条细粒度动作归组为 {phases} 个清晰大纲阶段。', {
            total,
            phases: outlinePhases.length,
          }))),
        outlinePhases.map(ph => {
          const isOpen = expandedPhase === ph.index
          return h('div', {
            key: 'ph' + ph.index,
            className: 'pb-wp-phasecard',
            'data-status': ph.status,
            onClick: () => setExpandedPhase(prev => (prev === ph.index ? -1 : ph.index)),
          },
          h('div', { className: 'pb-wp-phasehead' },
            h('span', { className: 'pb-wp-node', 'aria-hidden': 'true' },
              ph.status === 'completed'
                ? h(CheckGlyph)
                : ph.status === 'in_progress'
                  ? h(ActiveGlyph, { live })
                  : String(ph.index + 1)),
            h('span', { className: 'pb-wp-phasetitle' }, ph.phaseName),
            h('span', { className: 'pb-wp-phasemeta' }, `${ph.done}/${ph.total}`)),
          h('p', { className: 'pb-wp-phasesum' }, ph.summary),
          isOpen
            ? h('ol', { className: 'pb-wp-phasesubs' },
              ph.steps.map(st => h('li', {
                key: 'sub' + st.index,
                className: 'pb-wp-phasesub',
                'data-status': st.status,
              }, `${st.index + 1}. ${st.title}`)))
            : null)
        }))

      const renderStepRow = (step, visiblePos) => {
        const isActive = step.status === 'in_progress'
        const isInspected = inspectedIdx === step.index
        const isCursor = visiblePos === safeCursor
        const stepElapsed = formatDuration(step.elapsedMs)
        const phaseText = !step.synthetic && step.phaseLabelKey ? t(step.phaseLabelKey) : ''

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
          h('button', {
            type: 'button',
            className: 'pb-wp-btn',
            'data-active': prefs.soundEnabled ? 'true' : 'false',
            'aria-pressed': prefs.soundEnabled ? 'true' : 'false',
            'aria-label': prefs.soundEnabled ? tx('soundOn', '提示音已开启（点击静音）') : tx('soundOff', '提示音已关闭（点击开启）'),
            title: prefs.soundEnabled ? tx('soundOn', '提示音已开启（点击静音）') : tx('soundOff', '提示音已关闭（点击开启）'),
            onClick: () => {
              const nextOn = !prefs.soundEnabled
              updatePrefs({ soundEnabled: nextOn })
              if (nextOn) playCue('completed')
            },
          }, h('span', { className: 'pb-wp-btn-ico', 'aria-hidden': 'true' }, h(SoundGlyph, { enabled: prefs.soundEnabled }))),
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
        h('span', null, tx('staleNotice', '当前展示的是上一轮任务大纲，本轮尚未生成新规划。'))),
      view.interrupted && !empty && !historyOpen && h('p', { className: 'pb-wp-note pb-wp-note-warn' },
        h(PbWpInfoGlyph),
        h('span', null, tx('interruptedNotice', '本轮在任务未全部完成时已停止，可继续发消息接着推进。'))),

      // 3A. Single-Step Focused View
      !empty && !historyOpen && isSingleMode && renderSingleCard(),

      // 3B. Multi-Step Executive Summary & KPI Card
      !empty && !historyOpen && !isSingleMode && h('div', { className: 'pb-wp-sum' },
        h('div', { className: 'pb-wp-exec' },
          h('div', { className: 'pb-wp-exec-kicker' },
            h('span', null, tx('overviewTitle', '本轮总览')),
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

      // 4. Focus & Context Relay Card (Done -> Now -> Next)
      !empty && !historyOpen && !isSingleMode && h('div', { className: 'pb-wp-focus' },
        h('div', { className: 'pb-wp-focus-head' },
          h('span', { className: 'pb-wp-focus-k' }, focusKicker),
          focusPhase && !synthetic ? h('span', { className: 'pb-wp-phase' }, focusPhase) : null),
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

      // 5. Task Outline Workspace (with automatic Outline/Detail switch for action-heavy lists)
      !empty && !historyOpen && !isSingleMode && h('div', { className: 'pb-wp-workspace' },
        h('div', { className: 'pb-wp-listhead' },
          h('span', null, tx('listTitle', '任务大纲')),
          h('span', { className: 'pb-wp-listcount' }, showingGroupedOutline
            ? `${outlinePhases.length}`
            : (filteredSteps.length === total ? total : `${filteredSteps.length}/${total}`)),
          h('span', { className: 'pb-wp-grow', 'aria-hidden': 'true' }),
          actionHeavy && outlinePhases.length > 0 && h('div', { className: 'pb-wp-segswitch', role: 'group' },
            h('button', {
              type: 'button',
              className: 'pb-wp-segopt',
              'data-active': showingGroupedOutline ? 'true' : 'false',
              onClick: () => setListViewMode('outline'),
            }, tx('viewOutline', '大纲')),
            h('button', {
              type: 'button',
              className: 'pb-wp-segopt',
              'data-active': !showingGroupedOutline ? 'true' : 'false',
              onClick: () => setListViewMode('detail'),
            }, tx('viewDetail', '明细'))),
          !showingGroupedOutline && total >= KEY_HINT_FROM && h('span', { className: 'pb-wp-kbd' },
            tx('keyHint', '↑↓ 选择 · 空格详情 · Enter 复制'))),
        showFilters && h('div', { className: 'pb-wp-filters', role: 'group', 'aria-label': tx('listTitle', '任务大纲') },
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
        showingGroupedOutline
          ? renderGroupedPhases()
          : (filteredSteps.length === 0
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
              'aria-label': tx('listTitle', '任务大纲'),
            },
            filteredSteps.map((step, pos) => renderStepRow(step, pos))))),

      // 5B. Collapsible Subagent / Teammate Collaboration Strip
      !historyOpen && prefs.subagentsEnabled && Array.isArray(subagents) && subagents.length > 0 && h('div', { className: 'pb-wp-subbox' },
        h('div', { className: 'pb-wp-subhead' },
          h('button', {
            type: 'button',
            className: 'pb-wp-subtoggle',
            'aria-expanded': subagentsOpen ? 'true' : 'false',
            onClick: () => setSubagentsOpen(v => !v),
          },
          h(ChevronGlyph, { open: subagentsOpen }),
          h('span', null, tx('subagentsTitle', '协作子任务'))),
          h('span', { className: 'pb-wp-submeta' }, (() => {
            const subRun = subagents.filter(s => s.status === 'in_progress').length
            const subDone = subagents.filter(s => s.status === 'completed').length
            return subRun > 0
              ? `${subDone}/${subagents.length} · ${tx('subagentsRunning', '{n} 个运行中', { n: subRun })}`
              : `${subDone}/${subagents.length}`
          })())),
        subagentsOpen && h('div', { className: 'pb-wp-sublist' },
          subagents.map((sa, idx) => h('div', {
            key: sa.id || String(idx),
            className: 'pb-wp-subrow',
            'data-status': sa.status,
          },
          h('span', { className: 'pb-wp-subdot', 'aria-hidden': 'true' }),
          h('span', { className: 'pb-wp-subtitle', title: sa.title }, sa.title),
          h('span', { className: 'pb-wp-substatus' },
            sa.status === 'completed'
              ? tx('subagentDone', '已完成')
              : (sa.status === 'failed' ? tx('subagentFailed', '异常') : tx('subagentRunning', '运行中'))))))),

      // 6. Session History View
      historyOpen && h(HistoryView, { history, tx, t }),

      // 7. Empty Standby State
      empty && !historyOpen && h('div', { className: 'pb-wp-empty' },
        h('span', { className: 'pb-wp-empty-ico', 'aria-hidden': 'true' }, h(BoardGlyph)),
        h('p', { className: 'pb-wp-empty-title' }, t('noPlan')),
        h('p', { className: 'pb-wp-empty-hint' }, t('emptyHint')),
        h('div', { className: 'pb-wp-ghost', 'aria-hidden': 'true' },
          [0, 1, 2].map(i => h('span', { key: i, className: 'pb-wp-ghost-row' }, h('i'), h('b'))))),

      // Screen reader live announcement
      h('span', { className: 'pb-wp-sr', role: 'status', 'aria-live': 'polite' },
        copyState === 'idle' ? '' : copyLabel))
    }

    function PanelEntry(props) {
      const sk = props && props.sessionId !== undefined ? String(props.sessionId) : ''
      return h(BoardBoundary, { sessionKey: sk }, h(BoardPanel, props))
    }

    /* =====================================================================
     * Surface 3: Native Settings Page (`settings.section`) — Hot Config UI
     * ===================================================================== */

    function SettingsPage(props) {
      const t = makeT(props || {})
      const tx = (key, fallback, vars) => formatCopy(t, key, fallback, vars)
      const [prefs, updatePrefs] = useClientPrefs()
      const [hostCfg, setHostCfg] = useState(() => ({ ...DEFAULT_HOST_CONFIG }))
      const [hostReady, setHostReady] = useState(false)
      const [saving, setSaving] = useState(false)
      const [statusMsg, setStatusMsg] = useState('')

      useEffect(() => {
        if (typeof fetch !== 'function') return
        let alive = true
        fetch(HOST_CONFIG_ENDPOINT, { method: 'GET', cache: 'no-store' })
          .then(res => (res && res.ok ? res.json() : null))
          .then(data => {
            if (!alive || !data || !data.config) return
            setHostCfg({ ...DEFAULT_HOST_CONFIG, ...data.config })
            setHostReady(true)
          })
          .catch(() => { /* Host route optional in offline/test environments */ })
        return () => { alive = false }
      }, [])

      const saveHost = resetFlag => {
        if (typeof fetch !== 'function') {
          setStatusMsg(tx('hostOfflineMsg', '当前环境未连接 Host 热配置接口'))
          return
        }
        setSaving(true)
        setStatusMsg('')
        fetch(HOST_CONFIG_ENDPOINT, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(resetFlag ? { reset: true } : { patch: hostCfg }),
        })
          .then(res => (res && res.ok ? res.json() : null))
          .then(data => {
            setSaving(false)
            if (data && data.ok && data.config) {
              setHostCfg({ ...DEFAULT_HOST_CONFIG, ...data.config })
              setHostReady(true)
              setStatusMsg(tx('savedMsg', '已保存并即时生效（无需重启）。'))
            } else {
              setStatusMsg(tx('saveFailMsg', '保存失败，请确认 Host 端已加载。'))
            }
          })
          .catch(() => {
            setSaving(false)
            setStatusMsg(tx('saveFailMsg', '保存失败，请确认 Host 端已加载。'))
          })
      }

      const toggleRow = (labelText, hintText, checked, onChange, extra) => h('div', { className: 'pb-set-row' },
        h('div', { className: 'pb-set-info' },
          h('span', { className: 'pb-set-label' }, labelText),
          hintText ? h('span', { className: 'pb-set-hint' }, hintText) : null),
        extra || null,
        h('input', {
          type: 'checkbox',
          checked: Boolean(checked),
          onChange: event => onChange(Boolean(event && event.target && event.target.checked)),
        }))

      const numberRow = (labelText, value, min, max, onChange) => h('div', { className: 'pb-set-row' },
        h('div', { className: 'pb-set-info' },
          h('span', { className: 'pb-set-label' }, labelText)),
        h('input', {
          type: 'number',
          className: 'pb-set-num',
          min,
          max,
          step: 1,
          value: String(value),
          onChange: event => {
            const n = Number(event && event.target ? event.target.value : value)
            if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, Math.round(n))))
          },
        }))

      return h('section', { className: 'pb-set', 'aria-label': tx('settingsTitle', '工作进度面板') },
        h('style', null, PB_WP_CSS),
        h('div', { className: 'pb-set-head' },
          h('h2', { className: 'pb-set-title' }, tx('settingsTitle', '工作进度面板')),
          h('p', { className: 'pb-set-desc' }, tx('settingsDesc', '配置工作台展示、轻提示音与 Host 端大纲规范。'))),
        h('div', { className: 'pb-set-card' },
          h('h3', { className: 'pb-set-cardhead' }, tx('settingsUiCard', '界面与提示音（即时生效）')),
          toggleRow(tx('prefDock', '显示输入框上方轻量进度条'), tx('prefDockHint', ''), prefs.dockEnabled, v => updatePrefs({ dockEnabled: v })),
          toggleRow(tx('prefPrev', '保留上一轮任务大纲'), tx('prefPrevHint', ''), prefs.showPrevious, v => updatePrefs({ showPrevious: v })),
          toggleRow(tx('prefAutoGroup', '长动作清单自动归组'), tx('prefAutoGroupHint', ''), prefs.autoGroupActions, v => updatePrefs({ autoGroupActions: v })),
          toggleRow(tx('prefSubagents', '显示协作子代理进度区'), tx('prefSubagentsHint', ''), prefs.subagentsEnabled, v => updatePrefs({ subagentsEnabled: v })),
          toggleRow(
            tx('prefSound', '启用完成 / 中断 / 阻塞轻提示音'),
            tx('prefSoundHint', ''),
            prefs.soundEnabled,
            v => updatePrefs({ soundEnabled: v }),
            h('button', {
              type: 'button',
              className: 'pb-set-btn',
              onClick: () => playCue('completed'),
            }, tx('testSound', '试听提示音')),
          )),
        h('div', { className: 'pb-set-card' },
          h('h3', { className: 'pb-set-cardhead' }, tx('settingsHostCard', 'Host 端大纲规范与守护（热更新，免重启）')),
          toggleRow(tx('hostOutline', '开局短句大纲规范'), tx('hostOutlineHint', ''), hostCfg.outlinePolicy, v => setHostCfg(c => ({ ...c, outlinePolicy: v }))),
          toggleRow(tx('hostGuard', '启用 Host 端进度守护总开关'), tx('hostGuardHint', ''), hostCfg.guardEnabled, v => setHostCfg(c => ({ ...c, guardEnabled: v }))),
          toggleRow(tx('hostRescue', '漏立大纲一次性补救提醒'), tx('hostRescueHint', ''), hostCfg.rescueMissingOutline, v => setHostCfg(c => ({ ...c, rescueMissingOutline: v }))),
          numberRow(tx('hostRescueCalls', '触发漏纲补救的工具调用数'), hostCfg.rescueCallThreshold, 1, 20, v => setHostCfg(c => ({ ...c, rescueCallThreshold: v }))),
          numberRow(tx('hostStepTh', '久未更新提醒步数阈值'), hostCfg.stepThreshold, 1, 50, v => setHostCfg(c => ({ ...c, stepThreshold: v }))),
          numberRow(tx('hostCallTh', '久未更新提醒工具调用阈值'), hostCfg.callThreshold, 1, 100, v => setHostCfg(c => ({ ...c, callThreshold: v }))),
          toggleRow(tx('hostAutoComplete', '回合正常结束自动收口遗留项'), tx('hostAutoCompleteHint', ''), hostCfg.autoCompleteOnTurnEnd, v => setHostCfg(c => ({ ...c, autoCompleteOnTurnEnd: v }))),
          h('div', { className: 'pb-set-actions' },
            h('button', {
              type: 'button',
              className: 'pb-set-btn pb-set-btn-primary',
              disabled: saving,
              onClick: () => saveHost(false),
            }, saving ? tx('savingBtn', '保存中…') : tx('saveBtn', '保存 Host 配置')),
            h('button', {
              type: 'button',
              className: 'pb-set-btn',
              disabled: saving,
              onClick: () => saveHost(true),
            }, tx('resetBtn', '恢复默认')),
            statusMsg
              ? h('span', { className: 'pb-set-status' }, statusMsg)
              : (!hostReady ? h('span', { className: 'pb-set-status' }, tx('hostOfflineMsg', '')) : null))))
    }

    /* =====================================================================
     * Module Exports & Host Registration
     * ===================================================================== */

    return {
      name: 'progress-board',
      inject: ['slots', 'locale'],
      HistoryView,
      SettingsPage,
      summarizeStep,
      summarizeRound,
      normalizeStatus,
      buildExecutiveSummary,
      planJsonSnapshot,
      isActionHeavyPlan,
      groupIntoOutlinePhases,
      playCue,
      readClientPrefs,
      writeClientPrefs,
      selectChatSignal,
      parseChatSignal,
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
                  ? '清晰任务大纲、简单任务步骤展示、右侧完整工作台与历史轮次'
                  : 'Clear task outlines, simple-task steps, full right-sidebar workbench, and round history'),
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

        if (ctx.slots && typeof ctx.slots.inject === 'function') {
          try {
            ctx.slots.inject('settings.section', () => ctx.slots.register({
              name: 'settings.section',
              id: 'progress-board',
              order: 35,
              label: () => (preferChinese() ? DICT.zh.title : DICT.en.title),
            }, SettingsPage))
          } catch { /* settings slot optional on minimal profiles */ }
        }
      },
    }
  },
})
