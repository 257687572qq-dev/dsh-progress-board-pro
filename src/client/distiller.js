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

  const phase = detectPhase(title)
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
