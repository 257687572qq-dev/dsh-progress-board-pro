/**
 * Host half of `dsh-progress-board-pro` (v3.0.0).
 *
 * Solves the root cause of fragmented/missing progress outlines in DSH at the
 * source (BEFORE step 1 of every turn), with zero runtime dependencies:
 *
 * 1. Turn-Start Outline Policy (`systemPrompt.section`):
 *    Injects a concise, outcome-oriented `todo_write` planning discipline into
 *    the system prompt before the very first model step — covering BOTH complex
 *    tasks and simple tasks. Instructs the model to write short milestone
 *    sentences (6-16 chars) and forbids raw tool-action chatter (e.g.
 *    "读取/编辑/注入/采集/运行命令") or polluting visible chat text.
 *    Automatically yields (returns `''`) when `todo_write` is disabled (e.g. by
 *    the official Timeline plugin).
 *
 * 2. Missing-Outline Rescue & Stale-Sync Nudge (`tools/post-execute`):
 *    - If a turn runs 2+ work tools without having called `todo_write` yet,
 *      injects one concise notice asking for a 2-4 item short-sentence outline.
 *    - If an incomplete outline hasn't been updated after `stepThreshold` steps
 *      or `callThreshold` work tool calls, injects one compact sync reminder.
 *
 * 3. Safe Turn-End Completion (`agent/turn-stopping`):
 *    When a turn closes normally after real tool work, finalizes leftover
 *    `in_progress` / `pending` items as `completed` via a clean `todo/write`
 *    snapshot (strictly skipping aborted turns, interrupted replies, queued
 *    steering, interactive human-wait tools, or untouched plans).
 */

export const name = 'progress-board'

const REMINDER_SOURCE_KIND = 'progress-board-reminder'
const OUTLINE_RESCUE_KIND = 'progress-board-outline-rescue'
const INTERACTIVE_STOP_TOOLS = new Set(['ask_user_question', 'exit_plan_mode'])
const DEFAULT_STEP_THRESHOLD = 2
const DEFAULT_CALL_THRESHOLD = 4
const DEFAULT_RESCUE_CALL_THRESHOLD = 2

/**
 * Concise, high-compliance system prompt section injected via DSH's native
 * `systemPrompt.section` API before step 1 of every turn.
 */
export const OUTLINE_POLICY = [
  '【工作进度大纲规范】',
  '凡需要执行具体任务（含简单排查、修改、分析或带步骤的解答，纯寒暄闲聊除外），动工前第 1 步优先或并行调用 `todo_write` 给出清晰的任务规划大纲：',
  '1. 只写「任务目标与里程碑大纲」，严禁写底层工具动作流水（禁止出现「读取/编辑/注入/采集/探测/运行命令/并行 A」等碎片词）。',
  '2. 每条用 6–16 字简洁短句表达清晰阶段，例：「核查目标配置现状」「重构侧边栏大纲视图」「运行测试并确认生效」。',
  '3. 简单任务给 2–3 条精简短句大纲（如「核查目标现状」「完成修改并验证」）；复杂任务给 3–6 条核心阶段。',
  '4. 每推进或完成一个阶段，立刻调用 `todo_write` 更新状态（已完成标 `completed`，当前项标 `in_progress`），最终回复前全部标 `completed`。',
  '5. 不要在回复正文中复述本规范或额外输出「阶段 k/N」模板文字，进度统一由 `todo_write` 呈现。',
].join('\n')

function deepFreeze(value) {
  if (value === null || typeof value !== 'object') return value
  Object.freeze(value)
  for (const key of Object.keys(value)) deepFreeze(value[key])
  return value
}

function positiveInteger(value, fallback) {
  return Number.isInteger(value) && value >= 1 ? value : fallback
}

function hasIncompleteTodos(todos) {
  return Array.isArray(todos) && todos.some(item => item !== null && item.status !== 'completed')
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
    '进度大纲补全提醒：本轮已开始执行操作但尚未建立任务大纲。',
    '请在下一步并行调用 `todo_write`，用 2–4 条 6–16 字的清晰短句列出本轮规划大纲（只写任务阶段目标，不要写底层读写/命令动作），并标出当前 `in_progress` 项。',
  ].join('\n')
}

function formatReminderText(todos, stepsSince, callsSince) {
  const done = todos.filter(item => item && item.status === 'completed').length
  const lines = todos.map((item, idx) => `${idx + 1}. [${item.status}] ${item.content}`).join('\n')
  return [
    `进度同步提醒（已完成 ${done}/${todos.length}；距上次更新已过 ${stepsSince} 步 / ${callsSince} 次调用）：`,
    lines,
    '如有阶段已完成或切换，请在下一步并行调用 `todo_write` 更新完整大纲状态（保持简洁短句）；最终回复前请将已完成项全部标为 `completed`。',
  ].join('\n')
}

function formatReminderSummary(todos) {
  const done = todos.filter(item => item && item.status === 'completed').length
  const active = todos.find(item => item && item.status === 'in_progress')
  return active === undefined
    ? `${done}/${todos.length} 已完成`
    : `${done}/${todos.length} 已完成 · ${active.content}`
}

function createEmptyState() {
  return {
    lastSeq: -1,
    openTurn: null,
    openStep: null,
    lastTodos: null,
    workToolsBeforeTodo: 0,
    workToolsAfterFirstTodo: 0,
    stepsSinceTodoWrite: 0,
    callsSinceTodoWrite: 0,
    expectedToolCallsInStep: 0,
    seenPostExecuteInStep: 0,
    currentStepHasTodoWrite: false,
    currentStepReminded: false,
    outlineRescuedTurn: null,
    lastStepHadInteractiveStop: false,
    lastAssistantInterrupted: false,
  }
}

function resetForTurn(state, turn) {
  state.openTurn = turn
  state.openStep = null
  state.lastTodos = null
  state.workToolsBeforeTodo = 0
  state.workToolsAfterFirstTodo = 0
  state.stepsSinceTodoWrite = 0
  state.callsSinceTodoWrite = 0
  state.expectedToolCallsInStep = 0
  state.seenPostExecuteInStep = 0
  state.currentStepHasTodoWrite = false
  state.currentStepReminded = false
  state.lastStepHadInteractiveStop = false
  state.lastAssistantInterrupted = false
}

function advanceState(state, event) {
  if (!event || typeof event !== 'object') return
  if (typeof event.seq === 'number') {
    if (event.seq <= state.lastSeq) return
    state.lastSeq = event.seq
  }
  switch (event.type) {
    case 'turn/start':
      resetForTurn(state, event.data?.turn ?? null)
      break
    case 'turn/end':
      state.openTurn = null
      state.openStep = null
      break
    case 'step/start':
      state.openStep = event.data?.step ?? null
      state.expectedToolCallsInStep = 0
      state.seenPostExecuteInStep = 0
      state.currentStepHasTodoWrite = false
      state.currentStepReminded = false
      break
    case 'step/end':
      state.openStep = null
      break
    case 'assistant/message': {
      state.lastAssistantInterrupted = event.data?.interrupted === true
      const content = Array.isArray(event.data?.message?.content) ? event.data.message.content : []
      const toolCalls = content.filter(block => block !== null && block.type === 'tool-call')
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
      state.currentStepHasTodoWrite = true
      state.stepsSinceTodoWrite = 0
      state.callsSinceTodoWrite = 0
      break
    case 'tool/call':
    case 'tool/ptc-dispatch-start': {
      const toolName = event.data?.name
      if (toolName === 'todo_write') {
        state.currentStepHasTodoWrite = true
        state.stepsSinceTodoWrite = 0
        state.callsSinceTodoWrite = 0
      } else if (typeof toolName === 'string') {
        if (state.lastTodos === null) {
          state.workToolsBeforeTodo += 1
        } else {
          state.workToolsAfterFirstTodo += 1
          if (!state.currentStepHasTodoWrite && hasIncompleteTodos(state.lastTodos)) {
            state.callsSinceTodoWrite += 1
          }
        }
        if (INTERACTIVE_STOP_TOOLS.has(toolName)) {
          state.lastStepHadInteractiveStop = true
        }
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

/**
 * Attach the always-on Turn-Start Outline Policy via DSH's native
 * `systemPrompt.section` service (per-agent when `agents` is available, with
 * global `ctx.systemPrompt` fallback). Yields silently if `todo_write` is off.
 */
function attachOutlinePolicy(ctx, rawConfig = {}) {
  const policyEnabled = typeof rawConfig?.outlinePolicy === 'boolean' ? rawConfig.outlinePolicy : true
  if (!policyEnabled) return

  const boundAgents = new WeakSet()

  function bindOneAgent(agent) {
    if (!agent || boundAgents.has(agent)) return
    const sp = agent.ctx && agent.ctx.systemPrompt
    if (!sp || typeof sp.section !== 'function') return
    boundAgents.add(agent)
    const reg = () => sp.section({
      name: 'progress-board-outline-policy',
      order: 515,
      text: () => (hasTodoTool(agent) ? OUTLINE_POLICY : ''),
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

    // Fallback: global systemPrompt service if per-agent binding is absent.
    try {
      ctx.inject(['systemPrompt'], scope => {
        if (usedAgentScope) return
        if (scope.systemPrompt && typeof scope.systemPrompt.section === 'function') {
          const reg = () => scope.systemPrompt.section({
            name: 'progress-board-outline-policy',
            order: 515,
            text: () => OUTLINE_POLICY,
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
      text: () => OUTLINE_POLICY,
    })
  }
}

function attachProgressGuard(scope, rawConfig = {}) {
  if (!scope || !scope.sessions || typeof scope.on !== 'function') return
  const guardEnabled = typeof rawConfig?.guardEnabled === 'boolean' ? rawConfig.guardEnabled : true
  if (!guardEnabled) return

  const stepThreshold = positiveInteger(rawConfig?.stepThreshold, DEFAULT_STEP_THRESHOLD)
  const callThreshold = positiveInteger(rawConfig?.callThreshold, DEFAULT_CALL_THRESHOLD)
  const rescueCallThreshold = positiveInteger(rawConfig?.rescueCallThreshold, DEFAULT_RESCUE_CALL_THRESHOLD)
  const rescueMissingOutline = typeof rawConfig?.rescueMissingOutline === 'boolean'
    ? rawConfig.rescueMissingOutline
    : true
  const autoCompleteOnTurnEnd = typeof rawConfig?.autoCompleteOnTurnEnd === 'boolean'
    ? rawConfig.autoCompleteOnTurnEnd
    : true

  const states = new WeakMap()

  function stateFor(session) {
    let state = states.get(session)
    if (state === undefined) {
      state = seedSessionState(session)
      states.set(session, state)
    }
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
        states.set(session, seedSessionState(session))
      }
    }
  } catch { /* ignore */ }

  scope.on('session/created', session => {
    states.set(session, seedSessionState(session))
  })
  scope.on('session/disposed', session => {
    states.delete(session)
  })
  scope.on('session/event', (session, event) => {
    advanceState(stateFor(session), event)
  })

  scope.on('tools/post-execute', async (exec, _result, next) => {
    const downstream = await next()
    const agent = exec?.agent
    if (!agent || !agent.session) return downstream
    if (exec.parent !== undefined) return downstream
    if (!hasTodoTool(agent)) return downstream

    const session = agent.session
    const state = stateFor(session)
    state.seenPostExecuteInStep += 1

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
      if (rescueMissingOutline && !alreadyRescued && toolCount >= rescueCallThreshold) {
        state.outlineRescuedTurn = state.openTurn
        state.currentStepReminded = true
        const notice = createNoticeMessage(OUTLINE_RESCUE_KIND, formatOutlineRescueText(), '补全任务大纲')
        if (downstream && downstream.kind === 'block') {
          return {
            kind: 'block',
            feedback: downstream.feedback,
            additionalContexts: prependContext(notice, downstream.additionalContexts),
          }
        }
        return {
          ...(downstream || {}),
          additionalContexts: prependContext(notice, downstream?.additionalContexts),
        }
      }
      return downstream
    }

    // Case B: Outline exists and has incomplete items -> nudge sync once threshold hits.
    if (!hasIncompleteTodos(todos)) return downstream

    const hitStep = state.stepsSinceTodoWrite >= stepThreshold
    const hitCall = state.stepsSinceTodoWrite >= 1 && state.callsSinceTodoWrite >= callThreshold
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

    if (downstream && downstream.kind === 'block') {
      return {
        kind: 'block',
        feedback: downstream.feedback,
        additionalContexts: prependContext(reminder, downstream.additionalContexts),
      }
    }
    return {
      ...(downstream || {}),
      additionalContexts: prependContext(reminder, downstream?.additionalContexts),
    }
  })

  scope.on('agent/turn-stopping', ({ agent, turn, signal } = {}) => {
    if (!autoCompleteOnTurnEnd || signal?.aborted) return
    if (Array.isArray(agent?.inbox?.nextStep) && agent.inbox.nextStep.length > 0) return
    const session = agent?.session
    if (!session) return
    const state = stateFor(session)
    if (state.openTurn !== turn || state.openStep !== null) return
    if (state.lastAssistantInterrupted || state.lastStepHadInteractiveStop) return

    const todos = currentTodos(session, state)
    if (!hasIncompleteTodos(todos)) return
    const completedAny = todos.some(item => item && item.status === 'completed')
    if (state.workToolsAfterFirstTodo <= 0 && !completedAny) return

    const completedTodos = todos.map(item => ({
      content: String(item.content).trim(),
      status: 'completed',
    }))
    try {
      session.append('todo/write', { todos: completedTodos })
    } catch (error) {
      scope.logger?.warn?.(
        `progress-board guard: could not finalize todos at turn end: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  })
}

export function apply(ctx, rawConfig = {}) {
  if (!ctx || typeof ctx !== 'object') return
  attachOutlinePolicy(ctx, rawConfig)
  if (typeof ctx.inject === 'function') {
    ctx.inject(['sessions', 'sessionProjections'], scope => {
      attachProgressGuard(scope, rawConfig)
    })
  } else if (ctx.sessions) {
    attachProgressGuard(ctx, rawConfig)
  }
}
