/**
 * Offline acceptance & unit test suite for `dsh-progress-board-pro` (v3.0.0).
 *
 * Runs with any Node.js >= 18 (zero dependencies):
 * 1. Client acceptance & unit tests: registration, error boundary + retry,
 *    short-sentence outline distiller (action-chatter prefix stripping),
 *    automatic outline-phase grouping for action-heavy plans, clean simple-task
 *    waiting state (never echoes raw user prompt), redesigned right-sidebar
 *    workbench, filters, inspector, parallel/blocked/interrupted states,
 *    chat multi-round history recovery, JSON export, keyboard navigation,
 *    and anti-flicker dynamic stability.
 * 2. Host engine tests (`index.js`): turn-start `systemPrompt.section` outline
 *    policy injection (with Timeline yield), missing-outline rescue nudge,
 *    mid-turn stale sync reminder, and read-only turn end.
 *
 *   node test/board.test.cjs
 */
process.env.DSH_PROGRESS_BOARD_NO_DISK = '1'
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const source = path.join(__dirname, '..', 'client.js')
const code = fs.readFileSync(source, 'utf8')

let failures = 0
function check(name, condition, detail) {
  if (condition) {
    console.log(`  ok   ${name}`)
    return
  }
  failures += 1
  console.log(`  FAIL ${name}${detail === undefined ? '' : ` -> ${JSON.stringify(detail)}`}`)
}

// --- React shim -----------------------------------------------------------
let loaded = null
const effects = []
const cache = new Map()
let cursor = 0
class Component {
  constructor(props) { this.props = props; this.state = {} }
  setState(next) { this.state = { ...this.state, ...(typeof next === 'function' ? next(this.state) : next) } }
}
const React = {
  Component,
  createElement(type, props, ...children) { return { $$el: true, type, props: props || {}, children } },
  useState(initial) {
    const slot = cursor++
    if (!cache.has(slot)) cache.set(slot, typeof initial === 'function' ? initial() : initial)
    return [cache.get(slot), (next) => { cache.set(slot, typeof next === 'function' ? next(cache.get(slot)) : next) }]
  },
  useRef(initial) {
    const slot = 'ref' + cursor++
    if (!cache.has(slot)) cache.set(slot, { current: initial })
    return cache.get(slot)
  },
  useEffect(fn) { effects.push(fn) },
}
globalThis.localStorage = {
  data: new Map(),
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null },
  setItem(key, value) { this.data.set(key, String(value)) },
  removeItem(key) { this.data.delete(key) },
}

const mockWindow = { __ModuleLoader__: { load(definition) { loaded = definition } } }
new Function('window', 'require', code)(mockWindow)
const mod = loaded.factory((name) => {
  if (name === 'react') return React
  throw new Error('unexpected require: ' + name)
})

// --- helpers --------------------------------------------------------------
function render(Component_, props, keepState = false) {
  cursor = 0
  if (!keepState) cache.clear()
  effects.length = 0
  const tree = Component_(props)
  for (const effect of effects) effect()
  return tree
}
function flatten(node, out) {
  if (node === null || node === undefined || node === false) return
  if (Array.isArray(node)) { node.forEach((child) => flatten(child, out)); return }
  if (node && node.$$el) { node.children.forEach((child) => flatten(child, out)); return }
  out.push(node)
}
function texts(node) {
  if (!node) return []
  const out = []
  flatten(node, out)
  return out.filter((value) => typeof value === 'string' && !value.includes('.pb-root') && !value.startsWith('\n'))
}
function find(node, className) {
  let hit = null
  const walk = (current) => {
    if (hit || !current) return
    if (Array.isArray(current)) { current.forEach(walk); return }
    if (!current.$$el) return
    if (current.props.className === className) { hit = current; return }
    current.children.forEach(walk)
  }
  walk(node)
  return hit
}
function findAll(node, predicate, out = []) {
  if (!node) return out
  if (Array.isArray(node)) { node.forEach((c) => findAll(c, predicate, out)); return out }
  if (!node.$$el) return out
  if (predicate(node)) out.push(node)
  node.children.forEach((c) => findAll(c, predicate, out))
  return out
}

const TASK = '优化 NMIT-H1 报告模板与规范'
const plan = [
  { content: '定位 20 分钟延迟', status: 'completed' },
  { content: TASK, status: 'in_progress' },
  { content: '复测并交付', status: 'pending' },
]
const chat = {
  nodes: {
    values: () => [{
      kind: 'tool-call',
      anchorSeq: 3,
      data: { root: { kind: 'tool-result', name: 'todo_write', call: { name: 'todo_write', argsRaw: JSON.stringify({ todos: plan }) }, args: {} } },
    }],
  },
  legacy: { partial: null },
}
const noChat = { nodes: { values: () => [] }, legacy: { partial: null } }
const base = {
  t: (key) => 'T(' + key + ')',
  sessionId: 'test-session',
  useProjection: (key) => (key === 'todos' ? plan : undefined),
  useSession: (selector) => selector({ running: true }),
  useChat: (selector) => selector(chat),
}

// --- registration ---------------------------------------------------------
const registrations = []
mod.apply({
  effect(fn) { const disposable = fn(); return () => { if (typeof disposable === 'function') disposable() } },
  locale: { register() { return () => {} }, getLocale() { return { active: 'zh', locales: [], revision: 1 } } },
  slots: { inject(key, callback) { callback() }, register(options, C) { registrations.push({ options, C }) } },
})
const cell = registrations[0].options

console.log('registration')
check('registers dock and settings section', registrations.length === 2, registrations.length)
check('occupies the shipped todo cell', cell.id === 'todo', cell.id)
check('declares its locale namespace', cell.locale === 'progress-board', cell.locale)
check('label is Chinese for a Chinese reader', cell.label() === '工作进度', cell.label())
const settingsReg = registrations.find(r => r.options && r.options.name === 'settings.section')
check('registers native settings.section entry', Boolean(settingsReg) && settingsReg.options.id === 'progress-board')
check('settings section label is localized', Boolean(settingsReg) && settingsReg.options.label() === '工作进度')

// --- error boundary -------------------------------------------------------
console.log('error boundary')
delete globalThis.navigator
const entry = registrations[0].C(base)
const boundaryProps = { children: entry.children[0], sessionKey: 'test-session' }
const instance = new entry.type(boundaryProps)
check('registered entry wraps the board in a class boundary', entry.type.prototype instanceof Component)
check('boundary defines getDerivedStateFromError', typeof entry.type.getDerivedStateFromError === 'function')
check('healthy board renders its child', instance.render() === boundaryProps.children)
instance.state = { failed: true, detail: '', sessionKey: 'test-session' }
const fallback = instance.render()
check('failed board states the failure and offers retry', texts(fallback).join('|') === '工作进度|进度面板异常|重试', texts(fallback))
const retryBtn = find(fallback, 'pb-retry')
check('retry button resets error boundary', retryBtn !== null && (retryBtn.props.onClick(), instance.state.failed === false))

// --- short-sentence outline distiller & action folding --------------------
console.log('outline distiller & action folding')
const s1 = mod.summarizeStep({ content: '1. 定位 20 分钟延迟：检查 websocket 心跳与断连重试逻辑', status: 'in_progress' }, 0)
check('strips leading numbering and splits headline/detail', s1.title === '定位 20 分钟延迟' && s1.detail === '检查 websocket 心跳与断连重试逻辑', s1)
check('detects analyze phase', s1.phaseKey === 'analyze', s1.phaseKey)

const s2 = mod.summarizeStep({ content: 'Step 2: 更新样式规范（含深色模式变量与窄栏适配）', status: 'pending' }, 1)
check('splits parenthetical detail cleanly', s2.title === '更新样式规范' && s2.detail === '含深色模式变量与窄栏适配', s2)

const s3 = mod.summarizeStep({ content: TASK, status: 'in_progress' }, 1)
check('preserves short clean task intact', s3.title === TASK && s3.detail === '', s3)

const s4 = mod.summarizeStep({ content: '⚠️ 接口 500 阻塞：等待鉴权修复', status: 'in_progress' }, 2)
check('detects blocked/flagged step marker', s4.flagged === true, s4)

const s5 = mod.summarizeStep({ content: '编辑 client.js：重构侧边栏任务大纲视图', status: 'in_progress' }, 0)
check('promotes goal sentence over low-level action prefix', s5.title === '重构侧边栏任务大纲视图' && s5.detail === '编辑 client.js', s5)

const s6 = mod.summarizeStep({ content: '并行 A：核对客户端槽位注册契约', status: 'completed' }, 0)
check('promotes goal sentence over parallel placeholder prefix', s6.title === '核对客户端槽位注册契约' && s6.detail === '并行 A', s6)

const actionHeavyItems = [
  { content: '采集 Host guard 默认阈值与提醒文案', status: 'completed' },
  { content: '失败：访问不存在的运行时目录', status: 'completed' },
  { content: '⚠ 探测 GUI 端点可访问性', status: 'completed' },
  { content: '并行 A：统计 client.js 槽位注册点数量', status: 'completed' },
  { content: '并行 B：统计 index.js 导出面与注入点', status: 'completed' },
  { content: '阻塞：连续状态回写压抗闪屏缓存', status: 'in_progress' },
  { content: '空窗 12s 压 ETA 与久未更新提醒', status: 'pending' },
  { content: '汇总验证结论并交付', status: 'pending' },
].map((it, idx) => mod.summarizeStep(it, idx))
check('detects action-heavy granular todo list', mod.isActionHeavyPlan(actionHeavyItems) === true)
const phases = mod.groupIntoOutlinePhases(actionHeavyItems, k => k)
check('folds 8 granular actions into <= 4 clean outline phases', phases.length >= 2 && phases.length <= 4, phases.length)

check('normalizes status aliases safely',
  mod.normalizeStatus('done') === 'completed' &&
  mod.normalizeStatus('running') === 'in_progress' &&
  mod.normalizeStatus('in-progress') === 'in_progress' &&
  mod.normalizeStatus('todo') === 'pending')

// --- board states ---------------------------------------------------------
console.log('board')
const compactDock = render(entry.children[0].type, entry.children[0].props)
check('first launch starts compact and shows current task', find(compactDock, 'pb-steps') === null && texts(compactDock).join('').includes(TASK))
find(compactDock, 'pb-toggle').props.onClick()
const board = render(entry.children[0].type, entry.children[0].props)
const rowTexts = texts(find(board, 'pb-steps'))
check('plan rows are rendered', rowTexts.length === 9, rowTexts.length)
check('rows are numbered', ['1', '2', '3'].every((n) => rowTexts.includes(n)), rowTexts)
check('expanded dock shows percent without repeating the active step', texts(find(board,'pb-percent')).join('') === '33%' && !find(board,'pb-note') && texts(board).filter(v=>v===TASK).length===1)
check('unknown completed time stays empty', !find(board,'pb-duration'))
check('no tool names leak into the board', !texts(board).some((value) => value.startsWith('执行命令') || value.startsWith('修改文件')))
check('progress bar reports counts', find(board, 'pb-bar').props['aria-valuetext'] === '1/3 · 已完成', find(board, 'pb-bar').props['aria-valuetext'])

const idle = render(entry.children[0].type, { ...entry.children[0].props, useSession: (s) => s({ running: false }) })
check('idle dock keeps the rows without an extra footer', !!find(idle,'pb-steps') && !find(idle,'pb-note'))

const allDoneDock = render(entry.children[0].type, {
  ...entry.children[0].props,
  useProjection: () => plan.map(it => ({ ...it, status: 'completed' })),
  useSession: (s) => s({ running: false }),
})
check('completed dock displays 100% without another summary', texts(find(allDoneDock,'pb-percent')).join('')==='100%' && !find(allDoneDock,'pb-note'))

const reopened = render(entry.children[0].type, { ...entry.children[0].props, useProjection: () => null, useSession: f => f({running:false}) })
check('outline is recovered from the conversation', texts(find(reopened, 'pb-steps')).length === 9, texts(find(reopened, 'pb-steps')).length)
check('recovered outline is marked as previous', find(reopened, 'pb-stale') !== null)

const quiet = render(entry.children[0].type, { ...entry.children[0].props, sessionId: 'blank-store', useProjection: () => null, useSession: (s) => s({ running: false }), useChat: (s) => s(noChat) })
check('empty session keeps one compact row', quiet.props.className.indexOf('pb-quiet') >= 0, quiet.props.className)

const blank = render(entry.children[0].type, { ...entry.children[0].props, sessionId: 'new-session', useProjection: () => null, useSession: (s) => s({ running: false, blank: true }), useChat: (s) => s(noChat) })
check('brand-new session stays clean', blank === null)

// --- copy action ----------------------------------------------------------
console.log('copy')
const copyButton = find(board, 'pb-copy')
check('copy control exists beside the header', copyButton !== null)
check('copy control is labelled', copyButton && copyButton.props['aria-label'] === '复制大纲', copyButton && copyButton.props['aria-label'])
let threw = false
try { copyButton.props.onClick() } catch { threw = true }
check('copy is a no-op without a clipboard', threw === false)
let copied = null
globalThis.navigator = { clipboard: { writeText(value) { copied = value; return Promise.resolve() } } }
copyButton.props.onClick()
check('copy writes a numbered checklist', copied === '1. [x] 定位 20 分钟延迟\n2. [ ] 优化 NMIT-H1 报告模板与规范 (进行中)\n3. [ ] 复测并交付', copied)

// --- sidebar panel --------------------------------------------------------
console.log('sidebar panel')
const tabDefinitions = []
const navCalls = []
const secondRegistrations = []
mod.apply({
  effect(fn) { const disposable = fn(); return () => { if (typeof disposable === 'function') disposable() } },
  locale: { register() { return () => {} }, getLocale() { return { active: 'zh', locales: [], revision: 1 } } },
  inject(deps, callback) {
    callback({
      sidebarRightTabs: { register(definition) { tabDefinitions.push(definition); return () => {} } },
      sidebarRight: { openTab(kind) { navCalls.push(kind) } },
      effect(fn) { const disposable = fn(); return () => { if (typeof disposable === 'function') disposable() } },
    })
    return () => {}
  },
  slots: { inject(key, callback) { callback() }, register(options, C) { secondRegistrations.push({ options, C }) } },
})
const tabDefinition = tabDefinitions[0]
check('tab type is registered', tabDefinition && tabDefinition.id === 'dsh-progress-board-pro/panel' && tabDefinition.kind === 'progress-board', tabDefinition)
const guideEntry = tabDefinition.guide && tabDefinition.guide[0]
check('guide entry has the required shape', Boolean(guideEntry) && typeof guideEntry.id === 'string' && typeof guideEntry.order === 'number' && typeof guideEntry.title === 'function' && typeof guideEntry.description === 'function', tabDefinition.guide)
check('guide entry title is Chinese for a Chinese reader', guideEntry && guideEntry.title() === '工作进度', guideEntry && guideEntry.title())
const bodyRegistration = secondRegistrations.find((entry) => entry.options.name === 'sidebar.right.pane.tab')
check('panel body registers under the tab type id', bodyRegistration && bodyRegistration.options.key === tabDefinition.id)

const panelOuter = bodyRegistration.C(base)
const outerChild = panelOuter.children[0]
const panelElement = outerChild && outerChild.type && outerChild.type.name === 'BoardBoundary'
  ? outerChild.children[0]
  : outerChild
const panelBody = render(panelElement.type, panelElement.props)
const panelTexts = texts(panelBody)
check('panel lists every task', panelTexts.includes('定位 20 分钟延迟') && panelTexts.includes(TASK) && panelTexts.includes('复测并交付'), panelTexts)
check('panel labels every status', panelTexts.some((value) => value.includes('已完成')) && panelTexts.some((value) => value.includes('进行中')))
check('compact header shows one progress count', texts(find(panelBody,'pb-wp-title')).includes('已完成 1 / 3 项'))
check('no duplicate metrics card', !find(panelBody,'pb-wp-sum') && !find(panelBody,'pb-wp-kpi'))
const buttonFor = (node, name) => findAll(node, el => el.type === 'button' && el.props['aria-label'] === name)[0]
buttonFor(panelBody,'筛选步骤').props.onClick()
const withFilters = render(panelElement.type, panelElement.props, true)
check('filters open on demand', findAll(withFilters, n=>n.props.className==='pb-wp-filter').length===4)
mod.writeClientPrefs({focusOnly:true})
const focusPanel = render(panelElement.type, panelElement.props)
check('focus preserves done, current and next without a duplicate list',
  find(focusPanel, 'pb-wp-focus') !== null && findAll(focusPanel, n => n.props.className === 'pb-wp-relay-item').length === 2 && !find(focusPanel,'pb-wp-list'))
mod.writeClientPrefs({focusOnly:false})
render(panelElement.type, panelElement.props)

const activeRow = findAll(panelBody, n => n.props['aria-current'] === 'step' || n.props['data-active'] === 'true')[0] || null
check('panel marks the active task', activeRow !== null)

const stepRows = findAll(panelBody, n => n.props.className === 'pb-row pb-wp-step')
stepRows[1].props.onClick()
const panelExpanded = render(panelElement.type, panelElement.props, true)
check('clicking a step opens inline step inspector', find(panelExpanded, 'pb-wp-inspector') !== null)

// Action-heavy plan defaults to grouped Outline View with Outline/Detail switch
const heavyPanel = render(panelElement.type, {
  ...panelElement.props,
  sessionId: 'heavy-session',
  useProjection: () => actionHeavyItems.map(s => ({ content: s.raw, status: s.status })),
  useSession: s => s({ running: true }),
  useChat: s => s(noChat),
})
check('action-heavy plan auto-groups into outline phase cards', find(heavyPanel, 'pb-wp-phases') !== null && find(heavyPanel, 'pb-wp-segswitch') !== null)

// JSON snapshot export
let jsonCopied = null
globalThis.navigator = { clipboard: { writeText(value) { jsonCopied = value; return Promise.resolve() } } }
const beforeMenu = render(panelElement.type, panelElement.props)
buttonFor(beforeMenu,'更多操作').props.onClick()
const jsonBtn = findAll(render(panelElement.type, panelElement.props,true), n => n.type === 'button' && n.props['aria-label'] === '复制 JSON 快照')[0]
check('panel provides JSON snapshot export button', jsonBtn !== null && jsonBtn !== undefined)
if (jsonBtn) jsonBtn.props.onClick()
check('JSON snapshot is valid structured JSON', (() => {
  try {
    const obj = JSON.parse(jsonCopied)
    return obj && obj.version === require('../package.json').version && obj.metrics && obj.metrics.total === 3 && obj.steps.length === 3
  } catch { return false }
})())

// Parallel active + blocked + interrupted
const parallelPlan = [
  { content: '定位延迟', status: 'completed' },
  { content: '排查前端渲染', status: 'in_progress' },
  { content: '⚠️ 排查后端超时：接口返回 504', status: 'in_progress' },
]
const parallelPanel = render(panelElement.type, {
  ...panelElement.props,
  sessionId: 'parallel-session',
  useProjection: () => parallelPlan,
  useSession: s => s({ running: true }),
})
check('highlights all parallel active steps',
  findAll(parallelPanel, n => n.props.className === 'pb-row pb-wp-step' && n.props['data-active'] === 'true').length === 2)
check('flags blocked step with attention pill', find(parallelPanel, 'pb-wp-flag-pill') !== null)
check('focus card announces parallel active count', texts(find(parallelPanel, 'pb-wp-subline')).join(' ').includes('并行执行 · 2 项任务进行中'))

const interruptedPanel = render(panelElement.type, {
  ...panelElement.props,
  sessionId: 'interrupted-session',
  useProjection: () => parallelPlan,
  useSession: s => s({ running: false }),
})
check('detects interrupted turn when inactive with in_progress steps',
  interruptedPanel.props['data-state'] === 'paused' && find(interruptedPanel, 'pb-wp-note pb-wp-note-warn') !== null)

const dockRegistration = secondRegistrations.find((entry) => entry.options.name === 'conversation.input.dock')
check('composer board registers alongside the sidebar entry', dockRegistration !== undefined)

// --- simple-task clean outline (never echoes raw user prompt!) ------------
console.log('simple-task clean outline')
const rawUserPrompt = '已重启，进行空任务试运行'
const simpleZeroTodoPanel = render(panelElement.type, {
  ...panelElement.props,
  sessionId: 'simple-micro',
  useProjection: () => null,
  useSession: s => s({ running: true, blank: false }),
  useChat: s => s({
    nodes: {
      values: () => [{ kind: 'user', anchorSeq: 1, text: rawUserPrompt }],
    },
  }),
})
const microTexts = texts(simpleZeroTodoPanel)
check('no fabricated counts when no projection arrives',
  microTexts.includes('正在处理，尚无任务清单') && !find(simpleZeroTodoPanel, 'pb-wp-sum') && !find(simpleZeroTodoPanel, 'pb-handoff'))
check('never echoes raw user prompt as task title', !microTexts.some(v => v.includes(rawUserPrompt)))

const explicitSinglePanel = render(panelElement.type, {
  ...panelElement.props,
  sessionId: 'simple-explicit',
  useProjection: () => [{ content: '检查当前分支状态', status: 'in_progress' }],
  useSession: s => s({ running: true }),
  useChat: s => s(noChat),
})
check('1-item todo_write uses focused single-step card',
  explicitSinglePanel.props['data-mode'] === 'single' && find(explicitSinglePanel, 'pb-wp-single') !== null)

const afterOldRoundChat = {
  nodes: {
    values: () => [
      { kind: 'tool-call', anchorSeq: 2, data: { root: { name: 'todo_write', argsRaw: JSON.stringify({ todos: plan }) } } },
      { kind: 'user', anchorSeq: 5, text: '解释一下什么是闭包' },
    ],
  },
}
const newSimpleAfterOld = render(panelElement.type, {
  ...panelElement.props,
  sessionId: 'after-old-round',
  useProjection: () => null,
  useSession: s => s({ running: true }),
  useChat: s => s(afterOldRoundChat),
})
check('new turn does not report old plan as live',
  newSimpleAfterOld.props['data-stale'] === 'false' && newSimpleAfterOld.props['data-source'] === 'waiting')

// --- dynamic stability ----------------------------------------------------
console.log('dynamic stability')
render(panelElement.type, {
  ...panelElement.props,
  sessionId: 'flicker-test',
  useProjection: () => plan,
  useSession: s => s({ running: true }),
  useChat: s => s(noChat),
}, false)
const afterTransientNull = render(panelElement.type, {
  ...panelElement.props,
  sessionId: 'flicker-test',
  useProjection: () => null,
  useSession: s => s({ running: true }),
  useChat: s => s(noChat),
}, true)
check('anti-flicker buffer holds live plan across transient null projection',
  afterTransientNull.props['data-mode'] === 'multi' && afterTransientNull.props['data-stale'] === 'false')

// --- history --------------------------------------------------------------
console.log('history')
function storedHistory(sessionId) {
  const raw = globalThis.localStorage.getItem('dsh.progress-board.history.' + sessionId)
  return raw === null ? [] : JSON.parse(raw)
}
const dockProps = entry.children[0].props
const roundOne = [{ content: '第一轮甲', status: 'completed' }]
const roundTwo = [{ content: '第二轮乙', status: 'in_progress' }]
render(entry.children[0].type, { ...dockProps, sessionId: 'hist-a', useProjection: () => roundOne })
render(entry.children[0].type, { ...dockProps, sessionId: 'hist-a', useProjection: () => roundTwo })
const archived = storedHistory('hist-a')
check('the round a new plan replaced is archived', archived.length === 1 && archived[0].items[0].content === '第一轮甲', archived)
check('the archived round keeps its statuses', archived[0] && archived[0].items[0].status === 'completed', archived[0])

for (let round = 1; round <= 6; round += 1) {
  render(entry.children[0].type, { ...dockProps, sessionId: 'hist-b', useProjection: () => [{ content: '轮次' + round, status: 'pending' }] })
}
const capped = storedHistory('hist-b')
check('history keeps the newest five rounds', capped.length === 5, capped.length)
check('history is newest first', capped.map((round) => round.items[0].content).join(',') === '轮次5,轮次4,轮次3,轮次2,轮次1', capped.map((round) => round.items[0].content))

const multiRoundChat = {
  nodes: {
    values: () => [
      { kind: 'tool-call', anchorSeq: 1, data: { root: { name: 'todo_write', argsRaw: JSON.stringify({ todos: [{ content: '历史轮任务一', status: 'completed' }] }) } } },
      { kind: 'tool-call', anchorSeq: 2, data: { root: { name: 'todo_write', argsRaw: JSON.stringify({ todos: plan }) } } },
    ],
  },
}
const recoveredHistoryPanel = render(panelElement.type, {
  ...panelElement.props,
  sessionId: 'fresh-port-restart',
  useProjection: () => plan,
  useChat: s => s(multiRoundChat),
})
check('recovers prior rounds directly from chat history after port restart',
  find(recoveredHistoryPanel, 'pb-wp-btn pb-wp-histbtn') !== null)

globalThis.localStorage.setItem('dsh.progress-board.history.test-session', JSON.stringify([{ items: [{ content: '上一轮的旧任务', status: 'completed' }] }]))
const panelWithHistory = render(panelElement.type, panelElement.props)
const historyButton = find(panelWithHistory, 'pb-wp-btn pb-wp-histbtn')
check('panel offers the history entry', historyButton !== null && historyButton.type === 'button', historyButton && historyButton.type)
check('history entry carries the round count', historyButton !== null && texts(historyButton).join('').includes('1'), historyButton && texts(historyButton))
check('history entry starts collapsed', historyButton !== null && historyButton.props['aria-expanded'] === 'false', historyButton && historyButton.props['aria-expanded'])
let toggleThrew = false
try { historyButton.props.onClick() } catch { toggleThrew = true }
check('history toggle runs without throwing', toggleThrew === false)

const panelOnly = (p, sessionId) => render(panelElement.type, {
  ...panelElement.props,
  sessionId: sessionId || 'panel-only',
  useProjection: () => p,
  useChat: (selector) => selector(noChat),
})
panelOnly([{ content: '面板甲', status: 'pending' }])
const panelStored = globalThis.localStorage.getItem('dsh.progress-board.plan.panel-only')
check('panel keeps the plan it saw', panelStored !== null && JSON.parse(panelStored)[0].content === '面板甲', panelStored)
panelOnly([{ content: '面板乙', status: 'pending' }])
check('panel archives the round it replaced', storedHistory('panel-only').length === 1 && storedHistory('panel-only')[0].items[0].content === '面板甲', storedHistory('panel-only'))
panelOnly([{ content: '面板乙', status: 'pending' }])
check('rerendering the same plan archives nothing', storedHistory('panel-only').length === 1, storedHistory('panel-only'))
panelOnly([{ content: '面板乙', status: 'completed' }])
check('a status change is the same round', storedHistory('panel-only').length === 1, storedHistory('panel-only'))

// --- keyboard -------------------------------------------------------------
console.log('keyboard')
const liveList = find(panelWithHistory, 'pb-wp-list')
check('task list takes keyboard focus', liveList !== null && liveList.props.tabIndex === 0, liveList && liveList.props.tabIndex)
check('task list handles arrow keys', liveList !== null && typeof liveList.props.onKeyDown === 'function')
let keyThrew = false
try {
  for (const key of ['ArrowDown', 'ArrowUp', 'End', 'Home', ' ', 'Enter', 'Escape']) {
    liveList.props.onKeyDown({ key, preventDefault() {} })
  }
} catch { keyThrew = true }
check('keyboard handling never throws', keyThrew === false)

const finished = render(panelElement.type, { ...panelElement.props, useProjection: () => [{ content: '收尾', status: 'completed' }] })
const doneBadge = find(finished, 'pb-wp-badge')
check('finished round pops the badge once', doneBadge !== null && doneBadge.props.key === 'done' && doneBadge.props['data-tone'] === 'done', doneBadge && doneBadge.props)

const allDone = render(panelElement.type,{...base,useProjection:()=>plan.map(item=>({...item,status:'completed'}))})
check('complete state shows a single result with no progress chart, zero-count filters or focus prompt',
  texts(find(allDone,'pb-wp-title')).includes('已完成 3 项任务') && !find(allDone,'pb-wp-track') &&
  !find(allDone,'pb-wp-filters') && !find(allDone,'pb-wp-focus') && !texts(allDone).includes('聚焦'))
// --- history view ---------------------------------------------------------
console.log('history view')
const tx = (key, fallback, vars) => {
  let value = typeof key === 'string' ? fallback : fallback
  if (vars) for (const name of Object.keys(vars)) value = value.split('{' + name + '}').join(String(vars[name]))
  return value
}
const historyTree = render(mod.HistoryView, {
  history: [
    { items: [{ content: '旧甲', status: 'completed' }, { content: '旧乙', status: 'pending' }] },
    { items: [{ content: '更旧的丙', status: 'completed' }] },
  ],
  tx,
})
const historyCards = findAll(historyTree, n => n.props.className === 'pb-wp-histcard')
check('history view renders one card per round', historyCards.length === 2, historyCards.length)
const historyText = texts(historyTree)
check('history cards are numbered by round', historyText.includes('上 1 轮') && historyText.includes('上 2 轮'), historyText)
check('history cards carry their own count', historyText.includes('1 / 2'), historyText)
check('history cards summarize round theme', historyText.some(v => v.includes('旧甲 → 旧乙')), historyText)
check('history rows keep the task text', historyText.includes('旧甲') && historyText.includes('更旧的丙'), historyText)
const emptyHistory = render(mod.HistoryView, { history: [], tx })
check('empty history explains itself', texts(emptyHistory).join('').includes('还没有历史大纲'), texts(emptyHistory))
check('styles ship the history and cue rules', code.includes('.pb-wp-histcard') && code.includes('@keyframes pb-wp-cue'))

// --- host v3.0 outline policy + progress guard (index.js) -----------------
;(async () => {
  console.log('host v3.0 outline policy & progress guard')
  const hostMod = await import(pathToFileURL(path.join(__dirname, '..', 'index.js')).href)
  const handlers = new Map()
  const appended = []
  const registeredSections = []
  let projectedTodos = null
  let todoToolAvailable = true

  const fakeAgent = {
    tools: { has: name => (name === 'todo_write' ? todoToolAvailable : true) },
    ctx: {
      effect(fn) { return fn() },
      systemPrompt: {
        section(def) { registeredSections.push(def); return () => {} },
      },
    },
  }
  const fakeSession = {
    snapshotEvents: () => [],
    append(type, data) {
      appended.push({ type, data })
      if (type === 'todo/write') projectedTodos = data.todos
    },
  }
  const fakeScope = {
    agents: { list: () => [fakeAgent] },
    sessions: { list: () => [fakeSession] },
    sessionProjections: { stateOf: (_s, k) => (k === 'todos' ? projectedTodos : undefined) },
    on(evt, fn) { handlers.set(evt, fn) },
  }
  hostMod.apply({
    inject(deps, cb) {
      if (deps.includes('agents')) cb({ agents: fakeScope.agents, on: fakeScope.on })
      else if (deps.includes('sessions')) cb(fakeScope)
    },
  }, { stepThreshold: 2, callThreshold: 3, rescueCallThreshold: 2, autoCompleteOnTurnEnd: true })

  // 1. Turn-start systemPrompt.section injection
  check('registers Turn-Start outline policy via systemPrompt.section',
    registeredSections.length === 1 && registeredSections[0].name === 'progress-board-outline-policy')
  check('outline policy instructs short-sentence todo_write planning before work',
    registeredSections[0].text().includes('todo_write') && registeredSections[0].text().includes('6–16'))
  todoToolAvailable = false
  check('outline policy yields silently when todo_write is disabled (Timeline compat)',
    registeredSections[0].text() === '')
  todoToolAvailable = true

  const emit = (evt, ...args) => handlers.get(evt)?.(...args)

  // 2. Missing-outline rescue when model skips todo_write for 2 work calls
  emit('session/event', fakeSession, { seq: 1, type: 'turn/start', data: { turn: 1 } })
  emit('session/event', fakeSession, { seq: 2, type: 'step/start', data: { step: 1 } })
  emit('session/event', fakeSession, { seq: 3, type: 'assistant/message', data: { message: { content: [{ type: 'tool-call', name: 'read_file' }, { type: 'tool-call', name: 'grep' }] } } })
  emit('session/event', fakeSession, { seq: 4, type: 'tool/call', data: { name: 'read_file' } })
  emit('session/event', fakeSession, { seq: 5, type: 'tool/call', data: { name: 'grep' } })
  const r1 = await emit('tools/post-execute', { name: 'read_file', agent: { session: fakeSession, tools: fakeAgent.tools } }, {}, async () => ({ kind: 'allow' }))
  check('waits for batch end before missing-outline rescue', !r1.additionalContexts)
  const r2 = await emit('tools/post-execute', { name: 'grep', agent: { session: fakeSession, tools: fakeAgent.tools } }, {}, async () => ({ kind: 'allow' }))
  check('rescues missing outline once rescueCallThreshold is reached',
    Array.isArray(r2.additionalContexts) && r2.additionalContexts[0].source.kind === 'progress-board-outline-rescue')
  emit('session/event', fakeSession, { seq: 6, type: 'step/end', data: { step: 1 } })

  // 3. Stale-progress sync nudge & safe turn-end completion
  emit('session/event', fakeSession, { seq: 10, type: 'turn/start', data: { turn: 2 } })
  projectedTodos = [{ content: '排查配置差异', status: 'in_progress' }, { content: '回归验证生效', status: 'pending' }]
  emit('session/event', fakeSession, { seq: 11, type: 'todo/write', data: { todos: projectedTodos } })
  emit('session/event', fakeSession, { seq: 12, type: 'step/start', data: { step: 1 } })
  emit('session/event', fakeSession, { seq: 13, type: 'assistant/message', data: { message: { content: [{ type: 'tool-call', name: 'read_file' }] } } })
  emit('session/event', fakeSession, { seq: 14, type: 'tool/call', data: { name: 'read_file' } })
  const res1 = await emit('tools/post-execute', { name: 'read_file', agent: { session: fakeSession, tools: fakeAgent.tools } }, {}, async () => ({ kind: 'allow' }))
  check('does not nudge before threshold', !res1.additionalContexts || res1.additionalContexts.length === 0)
  emit('session/event', fakeSession, { seq: 15, type: 'step/end', data: { step: 1 } })

  emit('session/event', fakeSession, { seq: 16, type: 'step/start', data: { step: 2 } })
  emit('session/event', fakeSession, { seq: 17, type: 'assistant/message', data: { message: { content: [{ type: 'tool-call', name: 'bash' }] } } })
  emit('session/event', fakeSession, { seq: 18, type: 'tool/call', data: { name: 'bash' } })
  const res2 = await emit('tools/post-execute', { name: 'bash', agent: { session: fakeSession, tools: fakeAgent.tools } }, {}, async () => ({ kind: 'allow' }))
  check('injects compact progress reminder once stepThreshold is met', Array.isArray(res2.additionalContexts) && res2.additionalContexts.length === 1)
  emit('session/event', fakeSession, { seq: 19, type: 'step/end', data: { step: 2 } })

  emit('agent/turn-stopping', { agent: { session: fakeSession, inbox: { nextStep: [] } }, turn: 2, signal: { aborted: false } })
  check('preserves unfinished tasks even with the legacy auto-complete setting', appended.length === 0 && projectedTodos[1].status === 'pending')
  appended.length = 0
  emit('session/event', fakeSession, { seq: 20, type: 'turn/start', data: { turn: 3 } })
  projectedTodos = [{ content: '被中止的任务', status: 'in_progress' }]
  emit('session/event', fakeSession, { seq: 21, type: 'todo/write', data: { todos: projectedTodos } })
  emit('session/event', fakeSession, { seq: 22, type: 'tool/call', data: { name: 'bash' } })
  emit('agent/turn-stopping', { agent: { session: fakeSession, inbox: { nextStep: [] } }, turn: 3, signal: { aborted: true } })
  check('never auto-completes aborted turns', appended.length === 0)

  // --- v3.1 settings page, prefs, sound cues, subagents -------------------
  console.log('v3.1 settings, sound cues & subagents')
  mod.writeClientPrefs({ dockEnabled: true, showPrevious: true, soundEnabled: false, subagentsEnabled: true, autoGroupActions: true })
  const settingsTree = render(mod.SettingsPage, { t: k => k })
  check('SettingsPage renders native pb-set root and two config cards',
    find(settingsTree, 'pb-set') !== null && findAll(settingsTree, n => n.props.className === 'pb-set-card').length === 2)
  mod.writeClientPrefs({ dockEnabled: false })
  const hiddenDock = render(registrations[0].C, base)
  check('disabling dockEnabled hides composer dock immediately', hiddenDock === null || find(hiddenDock, 'pb-root') === null)
  mod.writeClientPrefs({ dockEnabled: true })

  // Web Audio sound cues
  const playedFreqs = []
  mockWindow.AudioContext = function MockAudioContext() {
    this.currentTime = 0
    this.destination = {}
    this.createOscillator = () => ({
      type: 'sine',
      frequency: { setValueAtTime: (f) => playedFreqs.push(f) },
      connect() {},
      start() {},
      stop() {},
    })
    this.createGain = () => ({
      gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect() {},
    })
    this.close = () => {}
  }
  check('playCue schedules 3 notes for completed chime', mod.playCue('completed') === true && playedFreqs.length === 3)
  playedFreqs.length = 0
  check('playCue schedules 2 notes for interrupted chime', mod.playCue('interrupted') === true && playedFreqs.length === 2)
  playedFreqs.length = 0
  check('playCue schedules 2 notes for blocked chime', mod.playCue('blocked') === true && playedFreqs.length === 2)
  // Render repeated frames on the same hook slots, not just the audio helper.
  mod.writeClientPrefs({soundEnabled:true})
  playedFreqs.length = 0
  const cueFrame = (todos, running, keep = true, sid = 'cue') => render(panelElement.type, {
    ...base, sessionId:sid, useProjection:()=>todos, useChat:f=>f(noChat), useSession:f=>f({running}),
  }, keep)
  const blocked = [{content:'阻塞：需要测试数据',status:'pending'}]
  const ready = [{content:'完成检查',status:'completed'}]
  cueFrame(blocked,false,false)
  check('reopening a stopped blocked plan stays silent', playedFreqs.length === 0)
  cueFrame(plan,true)
  cueFrame(blocked,true)
  cueFrame(blocked,true)
  check('blocking transition sounds once', playedFreqs.length === 2)
  cueFrame(blocked,false)
  check('stopping with pending items cues an incomplete turn', playedFreqs.length === 4)
  cueFrame(plan,true)
  cueFrame(ready,true)
  cueFrame(ready,false)
  cueFrame(ready,false)
  check('one completion cue even when todos settle before turn end', playedFreqs.length === 7)
  cueFrame(ready,true)
  cueFrame(ready,false,true,'other')
  check('switching sessions does not chime', playedFreqs.length === 7)
  const swapped = cueFrame(null,false,true,'fresh')
  check('session switch cannot leak a previous plan on the first render', swapped.props['data-source'] === 'empty' && !texts(swapped).includes('完成检查'))
  mod.writeClientPrefs({soundEnabled:false})
  delete mockWindow.AudioContext
  check('playCue fails silently when Web Audio is unavailable', mod.playCue('completed') === false)

  // Subagent collaboration strip
  const subChat = {
    nodes: {
      values: () => [
        { kind: 'tool-call', anchorSeq: 1, data: { root: { name: 'subagent', callId: 'old-sa', argsRaw: JSON.stringify({ Role: 'Old Turn Worker' }), status: 'completed' } } },
        { kind: 'user', anchorSeq: 2, data: { text: '开始 v3.1 升级' } },
        { kind: 'tool-call', anchorSeq: 3, data: { root: { name: 'todo_write', argsRaw: JSON.stringify({ todos: plan }) } } },
        { kind: 'tool-call', anchorSeq: 4, data: { root: { name: 'subagent', callId: 'sa-1', argsRaw: JSON.stringify({ Role: 'Visual QA Inspector' }), status: 'running' } } },
        { kind: 'tool-call', anchorSeq: 5, data: { root: { name: 'subagent_fork', callId: 'sa-2', argsRaw: JSON.stringify({ description: '核对宿主 API 签名' }), status: 'completed' } } },
        { kind: 'tool-call', anchorSeq: 6, data: { root: { name: 'task', callId: 'sa-3', argsRaw: JSON.stringify({ title: '检查离线包依赖' }), isError: true } } },
      ],
    },
  }
  const subPanel = render(panelElement.type, {
    ...panelElement.props,
    sessionId: 'subagent-session',
    useProjection: () => plan,
    useSession: s => s({ running: true }),
    useChat: s => s(subChat),
  })
  const subBox = find(subPanel, 'pb-wp-subbox')
  check('renders collapsible subagent collaboration strip for current turn only',
    subBox !== null && findAll(subBox, n => n.props.className === 'pb-wp-subrow').length === 3)
  check('subagent strip excludes prior-turn subagents and shows running count',
    !texts(subBox).join(' ').includes('Old Turn Worker') && texts(subBox).join(' ').includes('1/3'))
  mod.writeClientPrefs({ subagentsEnabled: false })
  const subHiddenPanel = render(panelElement.type, {
    ...panelElement.props,
    sessionId: 'subagent-session',
    useProjection: () => plan,
    useSession: s => s({ running: true }),
    useChat: s => s(subChat),
  })
  check('hides subagent strip cleanly when subagentsEnabled is false', find(subHiddenPanel, 'pb-wp-subbox') === null)
  mod.writeClientPrefs({ subagentsEnabled: true })

  const flagged = cueFrame(blocked,true,false)
  let handoff
  globalThis.navigator = { clipboard:{writeText:async text=>{ handoff=text }} }
  await find(flagged,'pb-wp-btn pb-handoff').props.onClick()
  check('handoff includes blockers and preserves unchecked status', handoff.includes('需要测试数据') && handoff.includes('[ ]') && !handoff.includes('[x]'))
  const cached = cueFrame(null,true)
  check('null projection indicates buffering', cached.props['data-source'] === 'buffered')
  const stopped = cueFrame(null,false)
  check('projection loss during stop keeps incomplete snapshot', stopped.props['data-state'] === 'paused' && stopped.props['data-source'] === 'snapshot')
  const nextTurn = cueFrame(null,true)
  check('new running turn clears snapshot even without chat', nextTurn.props['data-source'] === 'waiting' && !texts(nextTurn).join('').includes('测试数据'))
  const smooth = cueFrame(null,false)
  check('no automatic completion after a turn without todos', smooth.props['data-state'] !== 'done')
  const noId = render(panelElement.type,{ ...base, sessionId:undefined })
  check('anonymous clients never persist to a shared blank key', noId && !localStorage.getItem('dsh.progress-board.plan.'))
  const hidden = mod.selectChatSignal({nodes:new Map([[1,{kind:'tool-call',data:{root:{name:'subagent',argsRaw:'{"Prompt":"private content"}'}}}]])})
  check('subagent prompt never becomes task title', !hidden.includes('private content'))
  const failedWrite = mod.selectChatSignal({nodes:new Map([[1,{kind:'tool-call',data:{root:{name:'todo_write',isError:true,argsRaw:JSON.stringify({todos:plan})}}}]])})
  check('failed todo writes do not become chat history', !failedWrite.includes(TASK))
  const resultNode = (seq, name, args, text='', isError=false) => ({
    kind:'tool-call',anchorSeq:seq,data:{root:{
      name,kind:'tool-result',callId:'r'+seq,seq,isError,call:{argsRaw:JSON.stringify(args)},
      content:[{type:'text',text}],
    }},
  })
  const edit = (seq, command, path, failed=false) => resultNode(seq,'str_replace_editor',{command,path,file_text:'PRIVATE BODY'},'',failed)
  const run = (seq,command,text) => resultNode(seq,'bash',{command},text)
  const boundary = {kind:'user',anchorSeq:2,data:{text:'PRIVATE REQUEST'}}
  const facts = nodes => JSON.parse(mod.selectChatSignal({nodes:{values:()=>nodes}})).evidence
  const ops = [edit(1,'create','old.js'),boundary,edit(3,'create','./new.js'),edit(4,'insert','new.js'),
    edit(5,'view','read.js'),edit(6,'str_replace','edit.js'),edit(7,'create','bad.js',true)]
  const outcomes = facts(ops)
  check('files scoped to turn and distinct successful writes',outcomes.count===2 && outcomes.files[0].created && outcomes.files[1].path==='edit.js')
  check('failed writes counted separately',outcomes.failures===1 && outcomes.streak===1)
  check('no boundary means no inferred outcome',facts(ops.slice(2))===null)
  check('ignores arbitrary output with pass-like text',facts([boundary,run(3,'echo msg','Tests: 98 passed')])===null)
  const failRun=run(8,'npm test','PRIVATE LOG\nTests: 1 failed, 17 passed, 18 total\n[exit code: 1]')
  const passRun=run(9,'node --test','# pass 18\n# fail 0')
  const failedOut=facts([...ops,failRun])
  check('recognizes test count and nonzero exit',failedOut.tests.failed===1 && failedOut.tests.passed===17 && failedOut.tests.abnormal)
  const reran=facts([passRun,...ops,failRun])
  check('latest rerun supersedes prior failure even out of order',reran.tests.passed===18 && !reran.tests.abnormal && !reran.streak)
  check('edits after test require verification',facts([...ops,passRun,edit(10,'insert','new.js')]).afterTests)
  const nativeOps = [boundary,
    resultNode(3,'write',{file_path:'src\\sum.cjs',content:'PRIVATE'},'<content>\nCreated file\n</content>'),
    resultNode(4,'write',{file_path:'old.js'},'<content>\nUpdated file\n</content>'),
    resultNode(5,'edit',{file_path:'old.js',new_string:'PRIVATE'}),
    resultNode(6,'edit',{file_path:'bad.js'},'',true)]
  const native = facts(nativeOps)
  check('native write separates new files from replacements',native.count===2 && native.files[0].created && native.files[0].path==='src/sum.cjs' && !native.files[1].created)
  check('native edits deduplicate and exclude failed writes and bodies',native.failures===1 && !JSON.stringify(native).includes('PRIVATE'))
  const pwsh = (seq,text) => resultNode(seq,'pwsh',{command:'node --test sum.test.cjs'},text)
  const denied = pwsh(7,'ℹ pass 0\nℹ fail 1\nError: spawn EPERM\n[exit code: 1]')
  const retry = pwsh(8,'ℹ pass 2\nℹ fail 0')
  check('Windows test failure detected',facts([...nativeOps,denied]).tests.abnormal)
  check('Windows rerun and later edit',facts([boundary,denied,retry]).tests.passed===2 && facts([boundary,retry,resultNode(9,'edit',{file_path:'sum.cjs'})]).afterTests)
  check('unparsed test rerun invalidates previous pass',!facts([boundary,retry,pwsh(9,'[exit code: 1]')]).tests)
  check('pytest summary parsed',facts([boundary,run(4,'python -m pytest','=== 2 failed, 8 passed in 0.42s ===')]).tests.failed===2)
  const errors=facts([boundary,...[3,4,5].map(i=>run(i,'build','[timed out after 8000ms]'))])
  check('consecutive failures and timeout count',errors.streak===3 && errors.timeouts===3)
  const frameWithResults = render(panelElement.type,{...base,sessionId:'evidence',
    useProjection:()=>ready, useSession:f=>f({running:false}),
    useChat:f=>f({nodes:{values:()=>[...ops,failRun]}})})
  check('all checked with failed tests is not a clean success',frameWithResults.props['data-state']==='paused')
  await find(frameWithResults,'pb-wp-btn pb-handoff').props.onClick()
  check('handoff includes files and failures without logs, commands or body',handoff.includes('new.js') && handoff.includes('失败 1') && !/PRIVATE|npm test|old.js|bad.js/.test(handoff))
  const origTime = Date.now
  try {
    let time = 100000
    Date.now = () => time
    const timedDock = (states, keep=true) => render(entry.children[0].type, {
      ...entry.children[0].props, sessionId:'dock-clock', useSession:f=>f({running:true}),
      useProjection:()=>states.map((status,i)=>({content:'步骤'+i,status})),
    },keep)
    const active='in_progress', done='completed', pending='pending'
    const parallel = timedDock([active,active,pending],false)
    check('parallel rows omit duplicate footer', !find(parallel,'pb-note') && texts(parallel).includes('0%'))
    time+=4500
    const firstDone=timedDock([done,active,pending])
    check('completed row displays its duration', texts(firstDone).includes('4s'))
    time+=3000
    const bothDone=timedDock([done,done,pending])
    check('parallel durations freeze separately', texts(bothDone).includes('4s') && texts(bothDone).includes('7s'))
    timedDock([active,done,pending])
    time+=400
    check('reopened short task gets fresh time', texts(timedDock([done,done,pending])).includes('<1s'))
    const stages = n => Array.from({length:5},(_,i)=>({content:'阶段'+i,status:i<n?'completed':i===n?'in_progress':'pending'}))
    cueFrame(stages(1),true,false,'clock')
    time += 5000
    const early = cueFrame(stages(2),true,true,'clock')
    check('live changes distinguish step completion', texts(early).join('').includes('已完成 · 阶段1'))
    check('one observed completion does not justify ETA', !find(early,'pb-wp-eta'))
    time += 5000
    const enough = cueFrame(stages(3),true,true,'clock')
    check('two observed completions yield ETA', Boolean(find(enough,'pb-wp-eta')))
    time += 95000
    const quietFrame = cueFrame(stages(3),true,true,'clock')
    check('stale plan warns without claiming a failure', texts(quietFrame).some(text=>text.includes('未更新')) && !find(quietFrame,'pb-wp-eta'))
    const reopenedFrame = cueFrame(stages(2),true,true,'clock')
    check('reopened task is called out and ETA resets', texts(reopenedFrame).join('').includes('重新打开') && !find(reopenedFrame,'pb-wp-eta'))
    const unrelated = cueFrame(stages(2),true,true,'clock-other')
    check('change history does not cross sessions', !find(unrelated,'pb-changes'))
  } finally { Date.now = origTime }

  // --- v3.1 host live config HTTP & read-only progressAnchor ---------------
  console.log('v3.1 host live config & progressAnchor')
  const providedServices = new Map()
  const routes = new Map()
  const v31Handlers = new Map()
  const v31Sections = []
  const v31Session = { id: 'sess-anchor-1', snapshotEvents: () => [], append() {} }
  const v31Todos = [
    { content: '梳理宿主接口', status: 'completed' },
    { content: '实现热配置与锚点', status: 'in_progress' },
    { content: '补充测试并打包', status: 'pending' },
  ]
  const v31Agent = {
    session: v31Session,
    tools: { has: n => n === 'todo_write' },
    ctx: { systemPrompt: { section: def => v31Sections.push(def) } },
  }
  const v31Scope = {
    agents: { list: () => [v31Agent] },
    sessions: { list: () => [v31Session] },
    sessionProjections: { stateOf: (_s, k) => (k === 'todos' ? v31Todos : undefined) },
    webServer: { register: def => { routes.set(def.path, def.handler); return () => routes.delete(def.path) } },
    on(evt, fn) { v31Handlers.set(evt, fn) },
  }
  hostMod.apply({
    provide(key, val) { providedServices.set(key, val) },
    get(key) { return providedServices.get(key) },
    inject(deps, cb) {
      if (deps.includes('agents')) cb({ agents: v31Scope.agents, on: v31Scope.on })
      else if (deps.includes('sessions')) cb(v31Scope)
      else if (deps.includes('webServer')) cb({ webServer: v31Scope.webServer })
    },
  }, { persistConfig: false, stepThreshold: 2 })

  const {monitorState,monitorEvent,monitorView,peakRate}=await import('../src/host/monitor.js')
  const bj=clock=>Date.parse('2026-12-15T'+clock+':00+08:00')
  check('Beijing peak boundaries', ['09:00','11:59','14:00','17:59'].every(k=>peakRate(bj(k))) &&
    ['08:59','12:00','13:59','18:00'].every(k=>peakRate(bj(k))===false))
  check('holidays and weekends are off peak', ['2026-10-01','2026-12-19','2027-02-08'].every(d=>peakRate(Date.parse(d+'T10:00:00+08:00'))===false))
  check('unknown calendar and timestamp cannot produce charges',peakRate(0)===null&&peakRate(Date.UTC(2028,0,3))===null)
  const clock=monitorState()
  monitorEvent(clock,'turn/start',{},10000)
  monitorEvent(clock,'tool/call',{name:'write',callId:1},16000)
  monitorEvent(clock,'tool/call',{name:'read',callId:2},17000)
  check('wall timer includes planning without double counting concurrent tools',monitorView(clock,true,51000).elapsedMs===41000)
  monitorEvent(clock,'turn/end',{},78000)
  check('full duration stops on turn end even when board mounts later',monitorView(clock,false,100000).elapsedMs===68000)
  check('no fabricated total for a missing turn start',monitorView(monitorState(),false,100000).elapsedMs===null)
  const meter=monitorState()
  const usage={inputTokens:1000000,outputTokens:1000000,cacheReadTokens:1000000,cacheWriteTokens:0,reasoningTokens:34}
  const sample=(step,model='deepseek-flash',data=usage)=>({step,usage:data,message:{source:{model,provider:'deepseek-account'}}})
  const send=(type,data={},at=bj('12:02'))=>monitorEvent(meter,type,data,at)
  const report=()=>monitorView(meter,true)
  send('step/start',{},bj('11:59'))
  send('assistant/message',sample(1))
  check('peak request finishing off peak uses start time',report().usage.cny===10.04)
  send('assistant/message',sample(1))
  check('repeated settlement and reasoning are not counted twice',report().usage.total===3000000&&report().usage.requests===1)
  send('step/start')
  send('assistant/message',sample(2,'deepseek-v4-pro'))
  check('mixed rates aggregate by request before rounding',report().usage.cny===28.19&&mod.money(report().usage.cny)==='¥28.1900')
  send('llm/retry-started')
  send('assistant/message',sample(2))
  check('retry is counted once',report().usage.requests===3&&report().retries===1&&report().usage.cny===33.21)
  send('assistant/message',sample(3,'unknown'))
  check('unpriced model suppresses misleading total',report().usage.cny===null&&mod.money(null)==='')
  send('assistant/message',sample(3,'deepseek-flash',{inputTokens:4,outputTokens:2}))
  check('missing cache information does not imply no cache',report().usage.cny===null)
  send('tool/call',{callId:2,name:'write',arguments:'SECRET'})
  send('approval/asked',{id:1})
  check('pending permission overrides tool activity',mod.activityLabel(report()).includes('授权')&&!JSON.stringify(report()).includes('SECRET'))
  send('approval/decided',{id:1})
  check('approval resolution resumes tool activity',mod.activityLabel(report()).includes('写入'))
  send('tool/result',{message:{source:{callId:2}}})
  check('native tool result clears activity',report().tools.length===0)
  check('context and token alerts are independent',!!mod.budgetWarning(report(),{tokenLimit:100},0)&&!!mod.budgetWarning(null,{tokenLimit:0},90))
  check('no charge reported for invalid amount',mod.money(NaN)===''&&mod.money(0.000001)==='<¥0.0001')
  const repeat=facts([boundary,...[3,4,5].map(i=>run(i,'npm test','failed: bad import [x]\n[exit code: 1]'))])
  check('same error detected without exporting error text',repeat.same===3&&!JSON.stringify(repeat).includes('bad import'))
  const nativeDiff=resultNode(4,'edit',{file_path:'a.ts'})
  nativeDiff.data.root.meta={diffs:[{oldText:'PRIVATE BEFORE',newText:'PRIVATE AFTER'}]}
  const diffFacts=facts([boundary,nativeDiff])
  check('diff contents excluded from derived facts',diffFacts.files[0].hunks===1&&!JSON.stringify(diffFacts).includes('PRIVATE'))
  const noop=resultNode(5,'write',{file_path:'a.ts'})
  noop.data.root.meta={operation:'update',diffs:[]}
  check('unchanged overwrite is not a change',facts([boundary,noop])===null)
  const archiveView={steps:[{raw:'test'}],total:1,done:0,shown:[{content:'test',status:'pending'}],turn:5,source:'live',subagents:[]}
  for(let n=0;n<14;n++)mod.saveCard(archiveView,k=>k,'goal '+n,'QA'+n)
  check('bounded local snapshots across sessions',mod.savedCards().length===12&&mod.savedCards()[0].id==='QA13')
  check('historical snapshot cannot overwrite live state',!mod.saveCard({...archiveView,stale:true},k=>k,'','QA13'))
  check('overview distinguishes approval',mod.overviewStatus({monitor:{approval:true},board:{summary:{}}})==='approval')
  const anchorSvc = providedServices.get('progressAnchor')
  check('provides read-only progressAnchor Cordis service (v1)', Boolean(anchorSvc) && anchorSvc.version === 1)
  v31Handlers.get('session/event')(v31Session, { seq: 1, type: 'turn/start', data: { turn: 1 }, timestamp: 1000 })
  v31Handlers.get('session/event')(v31Session, { seq: 2, type: 'step/start', data: { step: 1 }, timestamp: 2000 })
  v31Handlers.get('session/event')(v31Session, { seq: 3, type: 'todo/write', data: { todos: v31Todos }, timestamp: 3000 })
  v31Handlers.get('session/event')(v31Session, { seq: 4, type: 'tool/call', data: { name: 'subagent', callId: 'c1', arguments: '{"Role":"Auditor"}' }, timestamp: 4000 })
  const anchor = anchorSvc.get('sess-anchor-1', 63000)
  check('progressAnchor exposes board summary, ETA and subagents',
    anchor && anchor.board.summary.total === 3 && anchor.board.summary.done === 1 && anchor.board.summary.percent === 33 && anchor.subagents.running === 1 && anchor.time.etaBasis === 'todo')
  check('formatAnchorLine produces compact compaction line',
    anchorSvc.formatLine(anchor).includes('33% 1/3') && anchorSvc.formatLine(anchor).includes('ETA'))

  // HTTP GET /progress-board/anchor & GET/POST /progress-board/config
  const callRoute = async (routePath, method, url, body) => {
    let status = 0
    let text = ''
    const handler = routes.get(routePath)
    await handler({ method, url: url || routePath, body }, {
      writeHead(s) { status = s },
      end(b) { text = b },
    })
    return { status, json: text ? JSON.parse(text) : null }
  }
  const anchorHttp = await callRoute('/progress-board/anchor', 'GET', '/progress-board/anchor?sessionId=sess-anchor-1&now=63000')
  check('GET /progress-board/anchor returns live session anchor JSON',
    anchorHttp.status === 200 && anchorHttp.json.sessionId === 'sess-anchor-1' && anchorHttp.json.board.summary.percent === 33)
  const anchorMethodErr = await callRoute('/progress-board/anchor', 'POST', '/progress-board/anchor')
  check('non-GET on /progress-board/anchor returns 405', anchorMethodErr.status === 405)

  const cfgGet = await callRoute('/progress-board/config', 'GET')
  check('GET /progress-board/config exposes live config', cfgGet.status === 200 && cfgGet.json.config.outlinePolicy === true)
  check('outline policy active before hot toggle', v31Sections[0].text().includes('todo_write'))
  const cfgPost = await callRoute('/progress-board/config', 'POST', '/progress-board/config', { patch: { outlinePolicy: false, stepThreshold: 5 } })
  check('POST /progress-board/config updates runtime config without restart',
    cfgPost.status === 200 && cfgPost.json.ok === true && cfgPost.json.config.outlinePolicy === false && cfgPost.json.config.stepThreshold === 5)
  check('disabling outlinePolicy via HTTP immediately silences systemPrompt.section', v31Sections[0].text() === '')
  const cfgReset = await callRoute('/progress-board/config', 'POST', '/progress-board/config', { reset: true })
  check('reset restores default Host config immediately', cfgReset.status === 200 && cfgReset.json.config.outlinePolicy === true && v31Sections[0].text().includes('todo_write'))

  v31Handlers.get('session/event')(v31Session, {seq:5,type:'turn/end',timestamp:65000})
  const ended = anchorSvc.get('sess-anchor-1',165000)
  check('elapsed freezes and ETA disappears after turn end', ended.time.elapsedSec === 64 && ended.time.etaBasis === 'none')
  const {createConfigStore} = await import('../src/host/config.js')
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'pb-config-'))
  const settingsFile = path.join(dir,'config.json')
  try {
    const load = () => createConfigStore({settingsFile,callThreshold:9})
    const config = load()
    config.update({outlinePolicy:false,callThreshold:15})
    check('disk settings survive restart', !load().get().outlinePolicy && load().get().callThreshold === 15)
    fs.writeFileSync(settingsFile,'{invalid')
    check('damaged settings fall back to deployment defaults', load().get().callThreshold === 9)
    config.reset()
    check('reset removes overrides', !fs.existsSync(settingsFile) && config.get().callThreshold === 9)
    fs.mkdirSync(settingsFile)
    let failed = false
    try { config.update({callThreshold:55}) } catch { failed = true }
    check('failed replacement preserves active policy and cleans temporary files', failed && config.get().callThreshold === 9 && fs.readdirSync(dir).length === 1)
  } finally { fs.rmSync(dir,{recursive:true,force:true}) }

  console.log(failures === 0 ? '\nPASS' : `\nFAILED (${failures})`)
  process.exit(failures === 0 ? 0 : 1)
})()
