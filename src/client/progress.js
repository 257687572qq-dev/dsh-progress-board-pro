// Keep an in-memory trail of the last six changes observed in this view.
// Match by content, never by index alone: reordering is not completion.
function planChanges(before, after, at, recent) {
  if (!before.length || !after.length) return recent
  const groups = new Map()
  for (const item of before) {
    if (!groups.has(item.content)) groups.set(item.content, [])
    groups.get(item.content).push(item.status)
  }
  const edits = []
  let revised = before.length !== after.length
  for (const [index, item] of after.entries()) {
    const prior = groups.get(item.content)?.shift()
    if (!prior) { revised = true; continue }
    if (prior === item.status) continue
    const kind = prior === 'completed' ? 'reopened' :
      item.status === 'completed' ? 'statusDone' : item.status === 'in_progress' ? 'statusActive' : 'statusPending'
    edits.push({ at, kind, title: summarizeStep(item, index).title })
  }
  if (revised) edits.push({ at, kind: 'changedPlan', title: before.length + ' → ' + after.length })
  return [...edits, ...recent].slice(0, 6)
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
  const frame = useRef(null)
  const timerRef = useRef(null)
  const [nowTick, setNowTick] = useState(0)
  const chatInfo = parseChatSignal(chatSignalStr, chatCacheRef)
  const turn = chatInfo.turnSeq ?? null
  // Session and turn changes must invalidate a buffered projection BEFORE
  // rendering. A previous plan is never the active plan of a new turn.
  const liveAnchor=useMonitor(sessionKey,!!sessionKey&&!blank&&!sessionKey.startsWith('draft:')&&(!!props.panel||effectivePrefs.dockEnabled),running,turn)
  const monitor=liveAnchor?.monitor
  const context=props.useProjection('contextPressure')
  const used=context?.projectedTokens??context?.pressureTokens
  const pressure=Number.isFinite(used)&&context?.contextWindow>0?Math.round(100*used/context.contextWindow):null
  const previous = frame.current
  const changed = !previous || previous.sessionKey !== sessionKey
  const reset = changed || (running && !previous.running) ||
    (turn !== null && previous.turn !== null && previous.turn !== turn)
  const liveItems = normalizeItems(todos)
  const prior = reset || blank || (!running && !previous.running && !previous.observed) ? EMPTY : previous.items
  const items = liveItems.length ? liveItems : prior
  const cached = !running && !blank && !items.length && !chatInfo.latestPlan.length && showPrevEnabled
    ? readStoredPlan(sessionKey) : EMPTY
  const source = liveItems.length ? 'live'
    : items.length ? (running ? 'buffered' : 'snapshot')
    : running ? 'waiting'
    : !showPrevEnabled || blank || chatInfo.evidence ? 'empty'
    : chatInfo.latestPlan.length ? 'chat'
    : cached.length ? 'cache' : 'empty'
  const stale = source === 'chat' || source === 'cache'
  const shown = source === 'chat' ? chatInfo.latestPlan : source === 'cache' ? cached : items
  const total = shown.length
  const isSingleMode = total === 1
  const mode = total === 0 ? 'empty' : (isSingleMode ? 'single' : 'multi')
  const planKey = JSON.stringify(items)
  const nowMs = Date.now()
  const updated = reset || planKey !== previous.planKey ? nowMs : previous.updated
  const quietMs = running && total && liveItems.length ? Math.max(0, nowMs - updated) : 0
  const observedLive = running ? items.length > 0 : !reset && previous.observed
  const changes = reset ? EMPTY : planKey === previous.planKey ? previous.changes
    : planChanges(prior, items, nowMs, previous.changes)
  frame.current = { sessionKey, changes, observed: observedLive, turn: turn ?? (changed ? null : previous.turn), items, running, planKey, updated }
  if (reset) timerRef.current = { sig: '', startedAt: 0, finishedAt: 0, stepTimes: {}, initialDone: 0 }
  const [saved, setSaved] = useState(() => ({ sessionKey, history: showPrevEnabled ? readStoredHistory(sessionKey) : EMPTY }))
  useEffect(() => {
    if (sessionKey && showPrevEnabled && liveItems.length) writeStoredPlan(sessionKey, liveItems)
    setSaved({ sessionKey, history: showPrevEnabled ? readStoredHistory(sessionKey) : EMPTY })
  }, [sessionKey, planKey, showPrevEnabled])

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

  const actionHeavy = autoGroupEnabled && isActionHeavyPlan(steps)
  const outlinePhases = actionHeavy ? groupIntoOutlinePhases(steps, t) : EMPTY

  const sig = planSignature(shown)
  const tm = timerRef.current
  if (sig && sig !== tm.sig) {
    tm.sig = sig
    tm.initialDone = done
    tm.sampleStart = 0
    tm.lastDone = done
    tm.lastCompletion = 0
    tm.startedAt = running && !stale ? nowMs : 0
    tm.finishedAt = 0
    tm.stepTimes = {}
  }
  if (running && !stale && sig && tm.startedAt === 0) {
    tm.startedAt = nowMs
    tm.finishedAt = 0
  }
  if (!running && tm.startedAt > 0 && tm.finishedAt === 0) {
    tm.finishedAt = nowMs
  }
  for (let i = 0; i < steps.length; i += 1) {
    const st = steps[i]
    const key = `${i}:${st.raw}`
    const rec = tm.stepTimes[key] || { startedAt: 0, finishedAt: 0 }
    if (st.status === 'pending' || (st.status === 'in_progress' && rec.finishedAt)) {
      rec.startedAt = rec.finishedAt = 0
    }
    if (st.status === 'in_progress' && rec.startedAt === 0 && running && !stale) {
      rec.startedAt = nowMs
    } else if (st.status === 'completed' && rec.startedAt > 0 && rec.finishedAt === 0) {
      rec.finishedAt = nowMs
    }
    tm.stepTimes[key] = rec
    st.startedAt = rec.startedAt
    st.finishedAt = rec.finishedAt
    st.elapsedMs = rec.startedAt > 0
      ? ((rec.finishedAt > 0 ? rec.finishedAt : tm.finishedAt || nowMs) - rec.startedAt)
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
  // Estimate only from completions observed since mount, never from
  // tasks already checked off when reopening a long-running conversation.
  if (done !== tm.lastDone) {
    if (done < tm.lastDone) {
      tm.initialDone = done
      tm.sampleStart = nowMs
    }
    tm.lastCompletion = nowMs
    tm.lastDone = done
  }
  const observed = done - tm.initialDone
  const sampleMs = tm.lastCompletion - (tm.sampleStart || tm.startedAt)
  if (source === 'live' && running && !flaggedCount && activeIndex >= 0 &&
      observed >= 2 && done < total && sampleMs >= 3000) {
    const pace = sampleMs / observed
    etaMs = Math.round(pace * (total - done))
    if (quietMs >= 90000 || nowMs - tm.lastCompletion > 2.2 * pace) {
      etaOverrun = true
      etaMs = 0
    }
  }
  const interrupted = !running && !stale && total > done
  const history = showPrevEnabled ? mergeHistoryRounds(
    saved.sessionKey === sessionKey ? saved.history : EMPTY, chatInfo.historyRounds, sig,
  ) : EMPTY

  const activeItem = activeIndex >= 0 ? shown[activeIndex] : null
  const activeStep = activeIndex >= 0 ? steps[activeIndex] : null
  const prevDoneStep = lastCompletedIndex >= 0 ? steps[lastCompletedIndex] : null
  const nextPendingStep = nextPendingIndex >= 0 ? steps[nextPendingIndex] : null
  const percent = total > 0 ? Math.min(done === total ? 100 : 99, Math.round((done / total) * 100)) : 0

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
    source,
    evidence: blank || stale ? null : chatInfo.evidence,
    turn,
    changes,
    monitor, pressure, agents:liveAnchor?.agents||EMPTY,
    activity: running&&!stale ? activityLabel({running,approval:monitor?.approval,tools:chatInfo.tools?.length?chatInfo.tools:monitor?.tools}) : '',
    quietMs: monitor?.approval ? 0 : monitor?.activityAt ? Math.min(quietMs,Math.max(0,nowMs-monitor.activityAt)) : quietMs,
    updatedAt: stale || !total ? null : updated,
    mode,
    isSingleMode,
    percent,
    elapsedMs:!stale&&Number.isFinite(monitor?.elapsedMs)?monitor.elapsedMs:elapsedMs,
    etaMs,
    etaOverrun,
    history,
    subagents: effectivePrefs.subagentsEnabled ? chatInfo.subagents || EMPTY : EMPTY,
    nowTick,
  }
}
