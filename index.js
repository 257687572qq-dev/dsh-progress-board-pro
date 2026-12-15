import { monitorState, monitorEvent, monitorView } from './src/host/monitor.js'
// DSH host entry. Observes native plans and never writes completion events.
import { createConfigStore } from './src/host/config.js'
export { DEFAULT_CONFIG, normalizeConfig } from './src/host/config.js'

export const name = 'progress-board'
export const HOST_VERSION = '4.5.0'
export const ANCHOR_VERSION = 1

export const ROUTES = Object.freeze({
  anchor: '/progress-board/anchor',
  config: '/progress-board/config',
})

const REMINDER_SOURCE_KIND = 'progress-board-reminder'
const OUTLINE_RESCUE_KIND = 'progress-board-outline-rescue'
const INTERACTIVE_STOP_TOOLS = new Set(['ask_user_question', 'exit_plan_mode'])
const SUBAGENT_TOOLS = new Set(['subagent', 'subagent_fork', 'subagent_claude_code', 'invoke_subagent', 'task'])
const FLAGGED_MARKER = /^(?:[\s]*[⚠✗❌]|\[(?:blocked|failed|error)\]|(?:阻塞|失败|异常)\s*[:：])/iu

/**
 * Concise, high-compliance system prompt section injected via DSH's native
 * `systemPrompt.section` API before step 1 of every turn.
 */
export const OUTLINE_POLICY = [
  '执行多步任务前，用 `todo_write` 规划 2–6 个可验证的里程碑，每项用 6–16 字描述目标，不列工具操作。闲聊和直接回答无需建计划。',
  '阶段变化时同步状态。当前项用 in_progress，仅确认完成的项用 completed。受阻项保留未完成状态并以「阻塞：」注明原因。无需在正文重复大纲。',
].join('\n')

function deepFreeze(value) {
  if (value === null || typeof value !== 'object') return value
  Object.freeze(value)
  for (const key of Object.keys(value)) deepFreeze(value[key])
  return value
}

function hasIncompleteTodos(todos) {
  return Array.isArray(todos) && todos.some(item => item && item.status !== 'completed')
}

function createNoticeMessage(kind, text, summary) {
  const id = (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function')
    ? globalThis.crypto.randomUUID()
    : `pb-rem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  return deepFreeze({
    id,
    role: 'user',
    content: [{ type: 'text', text }],
    source: {
      kind,
      form: 'notice',
      summary,
    },
  })
}

function formatOutlineRescueText() {
  return [
    '你已开始执行工具，但尚未通过 `todo_write` 给出本轮任务规划大纲。',
    '请立刻调用 `todo_write` 用 2–4 条简洁短句（6–16 字，面向目标里程碑，不写工具动作词）列出清晰步骤，随后继续推进任务。',
  ].join('\n')
}

function formatReminderText(todos, stepsSince, callsSince) {
  const done = todos.filter(item => item && item.status === 'completed').length
  const active = todos.find(item => item && item.status === 'in_progress')
  const pending = todos.find(item => item && item.status === 'pending')
  const lines = [
    `距离上次更新任务进度已过去 ${stepsSince} 步（${callsSince} 次工具调用），当前已完成 ${done}/${todos.length} 项。`,
    active ? `当前标注的进行中阶段：${active.content}` : (pending ? `下一待开始阶段：${pending.content}` : ''),
    '请调用 `todo_write` 同步最新阶段状态（仍保持 6–16 字目标短句，不写底层工具流水）。',
  ].filter(Boolean)
  return lines.join('\n')
}

function formatReminderSummary(todos) {
  const done = todos.filter(item => item && item.status === 'completed').length
  const active = todos.find(item => item && item.status === 'in_progress')
  return !active
    ? `${done}/${todos.length} 已完成`
    : `${done}/${todos.length} 已完成 · ${active.content}`
}

function createEmptyState() {
  return {
    lastSeq: -1,
    monitor: monitorState(),
    openTurn: null,
    openStep: null,
    turnStartedAt: 0,
    updatedAt: 0,
    revision: 0,
    stepsInTurn: 0,
    lastTodos: null,
    workToolsBeforeTodo: 0,
    stepsSinceTodoWrite: 0,
    callsSinceTodoWrite: 0,
    expectedToolCallsInStep: 0,
    seenPostExecuteInStep: 0,
    currentStepHasTodoWrite: false,
    currentStepReminded: false,
    outlineRescuedTurn: null,
    lastStepHadInteractiveStop: false,
    subagents: new Map(),
  }
}

function resetForTurn(state, turn, atMs = Date.now()) {
  state.openTurn = turn
  state.outlineRescuedTurn = null
  state.openStep = null
  state.turnStartedAt = atMs
  state.updatedAt = atMs
  state.stepsInTurn = 0
  state.lastTodos = null
  state.workToolsBeforeTodo = 0
  state.stepsSinceTodoWrite = 0
  state.callsSinceTodoWrite = 0
  state.expectedToolCallsInStep = 0
  state.seenPostExecuteInStep = 0
  state.currentStepHasTodoWrite = false
  state.currentStepReminded = false
  state.lastStepHadInteractiveStop = false
  state.subagents = new Map()
}

function eventTimestamp(event, fallback=Date.now()) {
  const raw = event?.time ?? event?.timestamp ?? event?.ts ?? event?.at ?? event?.data?.timestamp
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw)
    if (Number.isFinite(parsed) && parsed > 0) return parsed
  }
  return fallback
}

function advanceState(state, event) {
  if (!event || typeof event !== 'object') return
  if (typeof event.seq === 'number') {
    if (event.seq <= state.lastSeq) return
    state.lastSeq = event.seq
  }
  const observedAt = eventTimestamp(event,0)
  const atMs = observedAt || Date.now()
  if (event.type === 'turn/start') state.monitor = monitorState()
  monitorEvent(state.monitor,event.type,event.data || {},observedAt)
  switch (event.type) {
    case 'turn/start':
      resetForTurn(state, event.data?.turn ?? null, atMs)
      break
    case 'turn/end':
      for (const agent of state.subagents.values()) {
        if (agent.status === 'running') { agent.status = 'stopped'; agent.endedAt = atMs }
      }
      state.openTurn = null
      state.openStep = null
      state.updatedAt = atMs
      break
    case 'step/start':
      state.openStep = event.data?.step ?? null
      state.stepsInTurn += 1
      state.expectedToolCallsInStep = 0
      state.seenPostExecuteInStep = 0
      state.currentStepHasTodoWrite = false
      state.currentStepReminded = false
      if (!state.turnStartedAt) state.turnStartedAt = atMs
      state.updatedAt = atMs
      break
    case 'step/end':
      state.openStep = null
      state.updatedAt = atMs
      break
    case 'assistant/message': {
      state.updatedAt = atMs
      const content = Array.isArray(event.data?.message?.content) ? event.data.message.content : []
      const toolCalls = content.filter(block => block && block.type === 'tool-call')
      state.expectedToolCallsInStep = toolCalls.length
      state.seenPostExecuteInStep = 0
      if (toolCalls.length > 0) {
        const hasTodoWrite = toolCalls.some(block => block.name === 'todo_write')
        state.currentStepHasTodoWrite = hasTodoWrite
        state.lastStepHadInteractiveStop = toolCalls.some(block => INTERACTIVE_STOP_TOOLS.has(block.name))
        if (hasTodoWrite) {
          state.stepsSinceTodoWrite = 0
          state.callsSinceTodoWrite = 0
        } else if (hasIncompleteTodos(state.lastTodos)) {
          state.stepsSinceTodoWrite += 1
        }
      }
      break
    }
    case 'todo/write':
      state.lastTodos = Array.isArray(event.data?.todos) ? event.data.todos : null
      state.revision += 1
      if (!state.turnStartedAt) state.turnStartedAt = atMs
      state.updatedAt = atMs
      state.currentStepHasTodoWrite = true
      state.stepsSinceTodoWrite = 0
      state.callsSinceTodoWrite = 0
      break
    case 'tool/call':
    case 'tool/ptc-dispatch-start': {
      const toolName = event.data?.name
      state.updatedAt = atMs
      if (toolName === 'todo_write') {
        state.currentStepHasTodoWrite = true
        state.stepsSinceTodoWrite = 0
        state.callsSinceTodoWrite = 0
      } else if (typeof toolName === 'string') {
        if (state.lastTodos === null) {
          state.workToolsBeforeTodo += 1
        } else {
          if (!state.currentStepHasTodoWrite && hasIncompleteTodos(state.lastTodos)) {
            state.callsSinceTodoWrite += 1
          }
        }
        if (INTERACTIVE_STOP_TOOLS.has(toolName)) {
          state.lastStepHadInteractiveStop = true
        }
        if (SUBAGENT_TOOLS.has(toolName)) {
          const callId = String(event.data?.callId || `sa-${state.subagents.size + 1}`)
          state.subagents.set(callId, {
            callId,
            name: toolName,
            status: 'running',
            startedAt: atMs,
            endedAt: null,
          })
          state.revision += 1
        }
      }
      break
    }
    case 'tool/result': {
      const msg = event.data?.message
      const callId = event.data?.callId ?? msg?.toolCallId ?? msg?.source?.callId
      if (callId !== undefined && state.subagents.has(String(callId))) {
        const entry = state.subagents.get(String(callId))
        const isErr = event.data?.isError === true || msg?.isError === true || event.data?.status === 'error'
        entry.status = isErr ? 'failed' : 'done'
        entry.endedAt = atMs
        state.updatedAt = atMs
        state.revision += 1
      }
      break
    }
    default:
      break
  }
}

function seedSessionState(session) {
  const state = createEmptyState()
  try {
    const events = typeof session?.snapshotEvents === 'function' ? session.snapshotEvents() : []
    let startIndex = 0
    for (let i = events.length - 1; i >= 0; i -= 1) {
      if (events[i]?.type === 'turn/start') {
        startIndex = i
        break
      }
    }
    for (let i = startIndex; i < events.length; i += 1) {
      advanceState(state, events[i])
    }
  } catch {
    // Cold or disposed session: start clean.
  }
  return state
}

function prependContext(ours, theirs) {
  return [ours, ...(Array.isArray(theirs) ? theirs : [])]
}

function hasTodoTool(agent) {
  if (!agent || !agent.tools || typeof agent.tools.has !== 'function') return true
  try {
    return agent.tools.has('todo_write')
  } catch {
    return true
  }
}

function sessionIdOf(session) {
  if (!session || typeof session !== 'object') return ''
  return String(session.id ?? session.sessionId ?? '')
}

/**
 * Pure builder for the read-only `progressAnchor` contract (`ANCHOR_VERSION = 1`).
 * Compatible with third-party context-compaction plugins so long sessions retain
 * accurate outline state across compaction boundaries.
 */
export function buildProgressAnchor(sessionId, state, todos, nowMs = Date.now()) {
  const list = Array.isArray(todos) ? todos.filter(item => item && typeof item.content === 'string') : []
  const total = list.length
  let done = 0
  let doing = 0
  let todo = 0
  let blocked = 0
  const inFlight = []

  for (let i = 0; i < list.length; i += 1) {
    const item = list[i]
    const content = String(item.content).trim()
    const flagged = FLAGGED_MARKER.test(content)
    const status = String(item.status || 'pending').toLowerCase()
    if (status === 'completed' || status === 'done') {
      done += 1
    } else if (flagged) {
      blocked += 1
      inFlight.push({
        id: `todo-${i + 1}`,
        title: content,
        status: 'blocked',
        percent: 0,
        current: content,
        next: '',
      })
    } else if (status === 'in_progress' || status === 'active' || status === 'running') {
      doing += 1
      const nextItem = list.slice(i + 1).find(x => x && String(x.status || '').toLowerCase() === 'pending')
      inFlight.push({
        id: `todo-${i + 1}`,
        title: content,
        status: 'doing',
        percent: 50,
        current: content,
        next: nextItem ? String(nextItem.content).trim() : '',
      })
    } else {
      todo += 1
    }
  }

  const percent = total > 0 ? Math.round((done / total) * 100) : 0
  const startedAt = Number(state?.turnStartedAt || 0)
  const updatedAt = Number(state?.updatedAt || 0)
  const stopped = state?.openTurn === null
  const end = stopped && updatedAt > 0 ? Math.min(updatedAt, nowMs) : nowMs
  const elapsedSec = startedAt > 0 ? Math.max(0, Math.round((end - startedAt) / 1000)) : 0
  const remaining = Math.max(0, total - done)
  let etaMin = 0
  let etaBasis = 'none'
  if (!stopped && !blocked && doing > 0 && done > 0 && remaining > 0 && elapsedSec >= 4) {
    const secPerStep = elapsedSec / done
    etaMin = Math.round(((secPerStep * remaining) / 60) * 10) / 10
    etaBasis = 'todo'
  }
  const staleMin = updatedAt > 0 && nowMs > updatedAt
    ? Math.floor((nowMs - updatedAt) / 60000)
    : 0

  const subList = state?.subagents instanceof Map ? Array.from(state.subagents.values()) : []
  const subagents = {
    total: subList.length,
    running: subList.filter(s => s.status === 'running').length,
    done: subList.filter(s => s.status === 'done').length,
    failed: subList.filter(s => s.status === 'failed').length,
  }

  return deepFreeze({
    version: ANCHOR_VERSION,
    source: 'dsh-progress-board-pro',
    sessionId: String(sessionId || ''),
    label: String(list[0]?.content||'').slice(0,60),
    revision: Number(state?.revision || 0),
    updatedAt,
    board: {
      enabled: total > 0 || state?.openTurn !== null,
      summary: { total, done, doing, todo, blocked, percent },
      inFlight,
      pendingUserChanges: 0,
    },
    time: {
      startedAt,
      elapsedSec,
      steps: Number(state?.stepsInTurn || 0),
      etaMin,
      etaBasis,
      staleMin,
      todoDone: done,
      todoTotal: total,
    },
    subagents,
    monitor: monitorView(state?.monitor, !stopped, nowMs),
    agents: subList.slice(-8).map(s => ({id:s.callId,status:s.status,elapsedMs:Math.max(0,(s.endedAt||nowMs)-s.startedAt)})),
    userEdits: [],
    persistent: false,
    slotTrail: null,
  })
}

/** Compact one-line summary for compaction prompts (e.g. `50% 2/4 · ETA 1.2m`). */
export function formatAnchorLine(anchor) {
  if (!anchor || typeof anchor !== 'object' || !anchor.board?.summary) return ''
  const s = anchor.board.summary
  const bits = [`${s.percent}% ${s.done}/${s.total}`]
  const active = Array.isArray(anchor.board.inFlight) ? anchor.board.inFlight[0] : null
  if (active && active.title) bits.push(active.title)
  const eta = Number(anchor.time?.etaMin || 0)
  if (Number.isFinite(eta) && eta > 0) bits.push(`ETA ${eta}m`)
  const stale = Number(anchor.time?.staleMin || 0)
  if (Number.isFinite(stale) && stale > 0) bits.push(`stale ${stale}m`)
  return bits.join(' · ')
}

/**
 * Attach the live Turn-Start Outline Policy via DSH's native
 * `systemPrompt.section` service. Reads `configStore.get().outlinePolicy`
 * dynamically so Settings toggles apply on the very next turn without restart.
 */
function attachOutlinePolicy(ctx, configStore) {
  const boundAgents = new WeakSet()

  function sectionText(agent) {
    if (!configStore.get().outlinePolicy) return ''
    if (agent && !hasTodoTool(agent)) return ''
    return OUTLINE_POLICY
  }

  function bindOneAgent(agent) {
    if (!agent || boundAgents.has(agent)) return
    const sp = agent.ctx && agent.ctx.systemPrompt
    if (!sp || typeof sp.section !== 'function') return
    boundAgents.add(agent)
    const reg = () => sp.section({
      name: 'progress-board-outline-policy',
      order: 515,
      text: () => sectionText(agent),
    })
    try {
      if (typeof agent.ctx.effect === 'function') agent.ctx.effect(reg)
      else reg()
    } catch { /* ignore duplicate or disposed agent */ }
  }

  let usedAgentScope = false
  if (typeof ctx.inject === 'function') {
    try {
      ctx.inject(['agents'], scope => {
        usedAgentScope = true
        try {
          if (typeof scope.agents?.list === 'function') {
            for (const agent of scope.agents.list()) bindOneAgent(agent)
          }
        } catch { /* ignore */ }
        if (typeof scope.on === 'function') {
          scope.on('agent/created', payload => {
            bindOneAgent(payload && payload.agent ? payload.agent : payload)
          })
        }
      })
    } catch { /* optional service */ }

    try {
      ctx.inject(['systemPrompt'], scope => {
        if (usedAgentScope) return
        if (scope.systemPrompt && typeof scope.systemPrompt.section === 'function') {
          const reg = () => scope.systemPrompt.section({
            name: 'progress-board-outline-policy',
            order: 515,
            text: () => sectionText(null),
          })
          if (typeof scope.effect === 'function') scope.effect(reg)
          else reg()
        }
      })
    } catch { /* optional service */ }
  } else if (ctx.systemPrompt && typeof ctx.systemPrompt.section === 'function') {
    ctx.systemPrompt.section({
      name: 'progress-board-outline-policy',
      order: 515,
      text: () => sectionText(null),
    })
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  if (typeof res.writeHead === 'function') {
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    })
  }
  if (typeof res.end === 'function') res.end(body)
}

function readJsonBody(req, limitBytes = 16384) {
  return new Promise((resolve, reject) => {
    if (req && typeof req.body === 'object' && req.body !== null) {
      resolve(req.body)
      return
    }
    if (!req || typeof req.on !== 'function') {
      resolve({})
      return
    }
    let size = 0
    const chunks = []
    req.on('data', chunk => {
      size += chunk.length
      if (size > limitBytes) {
        reject(new Error('Body too large'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (!raw) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(raw))
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

function attachWebRoutes(ctx, configStore, anchorApi) {
  function mount(webServer) {
    if (!webServer || typeof webServer.register !== 'function') return () => {}
    const disposers = []
    try {
      disposers.push(webServer.register({
        kind: 'exact',
        path: ROUTES.anchor,
        handler: (req, res) => {
          if (req.method !== 'GET') {
            sendJson(res, 405, { error: 'Method Not Allowed' })
            return
          }
          try {
            const url = new URL(req.url || ROUTES.anchor, 'http://localhost')
            const sid = url.searchParams.get('sessionId')
            const nowParam = Number(url.searchParams.get('now'))
            const atMs = Number.isFinite(nowParam) && nowParam > 0 ? nowParam : Date.now()
            if (sid) {
              const anchor = anchorApi.get(sid, atMs)
              if (!anchor) {
                sendJson(res, 404, { error: 'Session not found', sessionId: sid })
                return
              }
              sendJson(res, 200, anchor)
              return
            }
            sendJson(res, 200, { version: ANCHOR_VERSION, anchors: anchorApi.list(atMs) })
          } catch (error) {
            sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) })
          }
        },
      }))
    } catch { /* ignore route conflict */ }

    try {
      disposers.push(webServer.register({
        kind: 'exact',
        path: ROUTES.config,
        handler: async (req, res) => {
          if (req.method === 'GET') {
            sendJson(res, 200, {
              version: HOST_VERSION,
              config: configStore.get(),
              defaults: configStore.defaults(),
              writable: true, persistent: configStore.persistent,
            })
            return
          }
          if (req.method === 'POST') {
            try {
              const body = await readJsonBody(req)
              const next = body && body.reset === true
                ? configStore.reset()
                : configStore.update(body && typeof body.patch === 'object' ? body.patch : body)
              sendJson(res, 200, { ok: true, config: next, persistent: configStore.persistent })
            } catch (error) {
              sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
            }
            return
          }
          sendJson(res, 405, { error: 'Method Not Allowed' })
        },
      }))
    } catch { /* ignore route conflict */ }

    return () => {
      for (const dispose of disposers) {
        if (typeof dispose === 'function') {
          try { dispose() } catch { /* ignore */ }
        }
      }
    }
  }

  if (typeof ctx.inject === 'function') {
    try {
      ctx.inject(['webServer'], scope => {
        const dispose = mount(scope.webServer)
        if (typeof scope.effect === 'function') scope.effect(() => dispose)
      })
    } catch { /* optional service */ }
  } else if (ctx.webServer) {
    mount(ctx.webServer)
  }
}

function attachProgressGuard(scope, configStore, sessionRegistry) {
  if (!scope || !scope.sessions || typeof scope.on !== 'function') return

  const states = new WeakMap()

  function stateFor(session) {
    let state = states.get(session)
    if (state === undefined) {
      state = seedSessionState(session)
      states.set(session, state)
    }
    const sid = sessionIdOf(session)
    if (sid && sessionRegistry.get(sid)?.session !== session) sessionRegistry.set(sid, { session, state, scope })
    return state
  }

  function currentTodos(session, state) {
    try {
      const projected = scope.sessionProjections?.stateOf?.(session, 'todos')
      if (projected !== undefined) return projected
    } catch {
      // Fallback to folded event state.
    }
    return state.lastTodos
  }

  try {
    if (typeof scope.sessions.list === 'function') {
      for (const session of scope.sessions.list()) {
        stateFor(session)
      }
    }
  } catch { /* ignore */ }

  scope.on('session/created', session => {
    stateFor(session)
  })
  scope.on('session/disposed', session => {
    states.delete(session)
    const sid = sessionIdOf(session)
    if (sid && sessionRegistry.get(sid)?.session === session) sessionRegistry.delete(sid)
  })
  scope.on('session/event', (session, event) => {
    advanceState(stateFor(session), event)
  })

  scope.on('tools/post-execute', async (exec, _result, next) => {
    const downstream = await next()
    const cfg = configStore.get()
    if (!cfg.guardEnabled) return downstream
    const agent = exec?.agent
    if (!agent || !agent.session) return downstream
    if (exec.parent !== undefined || agent.signal?.aborted) return downstream
    if (!hasTodoTool(agent)) return downstream

    const session = agent.session
    const state = stateFor(session)
    if (state.openTurn === null) return downstream
    state.seenPostExecuteInStep += 1
    if (downstream?.kind === 'block') return downstream

    if (exec.name === 'todo_write' || state.currentStepHasTodoWrite) return downstream
    if (state.currentStepReminded || state.lastStepHadInteractiveStop) return downstream
    if (state.expectedToolCallsInStep > 0 && state.seenPostExecuteInStep < state.expectedToolCallsInStep) {
      return downstream
    }

    const todos = currentTodos(session, state)

    // Case A: Model started executing tools without writing any outline yet -> rescue once per turn.
    if (!Array.isArray(todos) || todos.length === 0) {
      const alreadyRescued = state.openTurn !== null && state.outlineRescuedTurn === state.openTurn
      const toolCount = Math.max(state.workToolsBeforeTodo, state.seenPostExecuteInStep)
      if (cfg.rescueMissingOutline && !alreadyRescued && toolCount >= cfg.rescueCallThreshold) {
        state.outlineRescuedTurn = state.openTurn
        state.currentStepReminded = true
        const notice = createNoticeMessage(OUTLINE_RESCUE_KIND, formatOutlineRescueText(), '补全任务大纲')
        return {
          ...(downstream || {}),
          additionalContexts: prependContext(notice, downstream?.additionalContexts),
        }
      }
      return downstream
    }

    // Case B: Outline exists and has incomplete items -> nudge sync once threshold hits.
    if (!hasIncompleteTodos(todos)) return downstream

    const hitStep = state.stepsSinceTodoWrite >= cfg.stepThreshold
    const hitCall = state.stepsSinceTodoWrite >= 1 && state.callsSinceTodoWrite >= cfg.callThreshold
    if (!hitStep && !hitCall) return downstream

    const stepsSince = state.stepsSinceTodoWrite
    const callsSince = state.callsSinceTodoWrite
    state.currentStepReminded = true
    state.stepsSinceTodoWrite = 0
    state.callsSinceTodoWrite = 0

    const reminder = createNoticeMessage(
      REMINDER_SOURCE_KIND,
      formatReminderText(todos, stepsSince, callsSince),
      formatReminderSummary(todos),
    )

    return {
      ...(downstream || {}),
      additionalContexts: prependContext(reminder, downstream?.additionalContexts),
    }
  })

}

export function apply(ctx, rawConfig = {}) {
  if (!ctx || typeof ctx !== 'object') return
  const allowDisk = typeof ctx.inject === 'function' || Boolean(rawConfig && rawConfig.settingsFile)
  const configStore = createConfigStore(rawConfig, allowDisk)
  const sessionRegistry = new Map()

  const anchorApi = Object.freeze({
    version: ANCHOR_VERSION,
    get(sessionId, nowMs = Date.now()) {
      const entry = sessionRegistry.get(String(sessionId || ''))
      if (!entry) return null
      let todos = entry.state.lastTodos
      try {
        const projected = entry.scope?.sessionProjections?.stateOf?.(entry.session, 'todos')
        if (projected !== undefined) todos = projected
      } catch { /* fallback to folded state */ }
      return buildProgressAnchor(sessionId, entry.state, todos, nowMs)
    },
    list(nowMs = Date.now()) {
      const out = []
      for (const sid of sessionRegistry.keys()) {
        const item = anchorApi.get(sid, nowMs)
        if (item) out.push(item)
      }
      return out
    },
    formatLine: formatAnchorLine,
  })

  // Expose read-only progressAnchor Cordis service (silently skip if already provided).
  if (typeof ctx.provide === 'function') {
    try {
      const hasExisting = typeof ctx.get === 'function' && ctx.get('progressAnchor') !== undefined
      if (!hasExisting) {
        const dispose = ctx.provide('progressAnchor', anchorApi)
        if (typeof dispose === 'function' && typeof ctx.effect === 'function') {
          ctx.effect(() => dispose)
        }
      }
    } catch { /* optional service registration */ }
  }

  attachOutlinePolicy(ctx, configStore)
  if (typeof ctx.inject === 'function') {
    ctx.inject(['sessions', 'sessionProjections'], scope => {
      attachProgressGuard(scope, configStore, sessionRegistry)
    })
  } else if (ctx.sessions) {
    attachProgressGuard(ctx, configStore, sessionRegistry)
  }
  attachWebRoutes(ctx, configStore, anchorApi)
}
