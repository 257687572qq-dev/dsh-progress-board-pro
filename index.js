/**
 * Host half of `dsh-progress-board-pro` (v2.0).
 *
 * Mounts the bundle so the Web client module (`./client`) is discovered, AND
 * optionally activates a lightweight, zero-dependency Todo Progress Guard
 * (adapted from the MIT-licensed `dsh-todo-progress-guard` pattern):
 *
 * 1. Mid-turn sync reminder (`tools/post-execute`): when a long tool-heavy turn
 *    owns an incomplete todo list and runs several steps/calls without calling
 *    `todo_write`, injects one compact collapsible reminder so the UI panel
 *    never freezes on step 1.
 * 2. Turn-end stranded-task completion (`agent/turn-stopping`): when a turn
 *    finishes normally after real tool work, finalizes leftover `in_progress` /
 *    `pending` items as `completed` via a clean `todo/write` event.
 *
 * Safety & compatibility guarantees:
 * - Zero runtime dependencies (works identically from `link:` or npm install).
 * - Optional service injection (`ctx.inject(['sessions', 'sessionProjections'], ...)`):
 *   gracefully no-ops in minimal compositions or if disabled via config.
 * - Never auto-completes aborted turns, interrupted replies, queued nextStep
 *   steering, interactive human-wait tools (`ask_user_question`, `exit_plan_mode`),
 *   or untouched plans that never ran any work tools.
 * - Yields automatically if a step fails to find `todo_write` (e.g. when
 *   official Timeline plugin replaces todo tools).
 */

export const name = 'progress-board'

const REMINDER_SOURCE_KIND = 'progress-board-reminder'
const INTERACTIVE_STOP_TOOLS = new Set(['ask_user_question', 'exit_plan_mode'])
const DEFAULT_STEP_THRESHOLD = 3
const DEFAULT_CALL_THRESHOLD = 6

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

function createReminderMessage(text, summary) {
  const id = (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function')
    ? globalThis.crypto.randomUUID()
    : `pb-rem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  return deepFreeze({
    id,
    role: 'user',
    content: [{ type: 'text', text }],
    source: {
      kind: REMINDER_SOURCE_KIND,
      form: 'notice',
      summary,
    },
  })
}

function formatReminderText(todos, stepsSince, callsSince) {
  const done = todos.filter(item => item && item.status === 'completed').length
  const lines = todos.map((item, idx) => `${idx + 1}. [${item.status}] ${item.content}`).join('\n')
  return [
    `Progress sync reminder (${done}/${todos.length} completed; ${stepsSince} step(s) / ${callsSince} tool call(s) since last todo_write):`,
    lines,
    'If any item above is now completed or in progress, call `todo_write` with the COMPLETE updated list alongside your next tool call, or mark completed tasks before your final reply.',
  ].join('\n')
}

function formatReminderSummary(todos) {
  const done = todos.filter(item => item && item.status === 'completed').length
  const active = todos.find(item => item && item.status === 'in_progress')
  return active === undefined
    ? `${done}/${todos.length} completed`
    : `${done}/${todos.length} completed · ${active.content}`
}

function createEmptyState() {
  return {
    lastSeq: -1,
    openTurn: null,
    openStep: null,
    lastTodos: null,
    workToolsAfterFirstTodo: 0,
    stepsSinceTodoWrite: 0,
    callsSinceTodoWrite: 0,
    expectedToolCallsInStep: 0,
    seenPostExecuteInStep: 0,
    currentStepHasTodoWrite: false,
    currentStepReminded: false,
    lastStepHadInteractiveStop: false,
    lastAssistantInterrupted: false,
  }
}

function resetForTurn(state, turn) {
  state.openTurn = turn
  state.openStep = null
  state.lastTodos = null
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
      } else if (typeof toolName === 'string' && state.lastTodos !== null) {
        state.workToolsAfterFirstTodo += 1
        if (!state.currentStepHasTodoWrite && hasIncompleteTodos(state.lastTodos)) {
          state.callsSinceTodoWrite += 1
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

function attachProgressGuard(scope, rawConfig = {}) {
  if (!scope || !scope.sessions || typeof scope.on !== 'function') return
  const guardEnabled = typeof rawConfig?.guardEnabled === 'boolean' ? rawConfig.guardEnabled : true
  if (!guardEnabled) return

  const stepThreshold = positiveInteger(rawConfig?.stepThreshold, DEFAULT_STEP_THRESHOLD)
  const callThreshold = positiveInteger(rawConfig?.callThreshold, DEFAULT_CALL_THRESHOLD)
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
    // Yield if todo_write is unavailable (e.g. official Timeline replaced todo tools).
    if (typeof agent.tools?.has === 'function' && !agent.tools.has('todo_write')) {
      return downstream
    }

    const session = agent.session
    const state = stateFor(session)
    state.seenPostExecuteInStep += 1

    if (exec.name === 'todo_write' || state.currentStepHasTodoWrite) return downstream
    if (state.currentStepReminded || state.lastStepHadInteractiveStop) return downstream
    if (state.expectedToolCallsInStep > 0 && state.seenPostExecuteInStep < state.expectedToolCallsInStep) {
      return downstream
    }

    const todos = currentTodos(session, state)
    if (!hasIncompleteTodos(todos)) return downstream

    const hitStep = state.stepsSinceTodoWrite >= stepThreshold
    const hitCall = state.stepsSinceTodoWrite >= 1 && state.callsSinceTodoWrite >= callThreshold
    if (!hitStep && !hitCall) return downstream

    const stepsSince = state.stepsSinceTodoWrite
    const callsSince = state.callsSinceTodoWrite
    state.currentStepReminded = true
    state.stepsSinceTodoWrite = 0
    state.callsSinceTodoWrite = 0

    const reminder = createReminderMessage(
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
  if (typeof ctx.inject === 'function') {
    ctx.inject(['sessions', 'sessionProjections'], scope => {
      attachProgressGuard(scope, rawConfig)
    })
  } else if (ctx.sessions) {
    attachProgressGuard(ctx, rawConfig)
  }
}
