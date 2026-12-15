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
    if (typeof localStorage === 'undefined' || !sessionId) return EMPTY
    const raw = localStorage.getItem(STORAGE_PREFIX + String(sessionId))
    if (raw === null) return EMPTY
    return normalizeItems(JSON.parse(raw))
  } catch {
    return EMPTY
  }
}

function readStoredHistory(sessionId) {
  try {
    if (typeof localStorage === 'undefined' || !sessionId) return EMPTY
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
    if (typeof localStorage === 'undefined' || !sessionId) return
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
    if (typeof localStorage === 'undefined' || !sessionId) return
    const normalized = normalizeItems(items)
    if (normalized.length === 0) return
    const previous = readStoredPlan(sessionId)
    if (JSON.stringify(previous) === JSON.stringify(normalized)) return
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
  if (node.kind === 'steering' || node.data?.source?.form === 'notice') return false
  const kind = String(node.kind || '').toLowerCase()
  const role = String(node.role || (node.data && (node.data.role || node.data.author)) || '').toLowerCase()
  return kind === 'user' || kind === 'user-message' || kind === 'human' || role === 'user'
}

function extractSubagentTitleFromRaw(raw) {
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const args = JSON.parse(raw)
      if (args && typeof args === 'object') {
        const fields = [args.Role, args.role, args.description, args.title]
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
  if (root?.kind === 'tool-result') return 'completed'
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
    // Keep only the most recent candidates even for long, out-of-order chat stores.
    const results = []
    const tools = []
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
        if (root.phase==='start' && toolName && seq>latestUserSeq) tools.push({seq,name:toolName})
        if (root.kind === 'tool-result' && seq > latestUserSeq) results.push({seq, end:root.seq ?? seq, root})
        const raw = typeof root.argsRaw === 'string'
          ? root.argsRaw
          : (root.call && typeof root.call.argsRaw === 'string' ? root.call.argsRaw : '')
        if (toolName === 'todo_write' && resolveSubagentStatus(node, root) !== 'failed') {
          if (raw && (writes.length < 12 || seq >= writes[0].seq)) {
            let pos = writes.length
            while (pos > 0 && writes[pos - 1].seq > seq) pos--
            writes.splice(pos, 0, { seq, raw })
            if (writes.length > 12) writes.shift()
          }
          continue
        }
        if (SUBAGENT_TOOLS.has(toolName)) {
          if (subagentCalls.length === 8 && subagentCalls[0].seq > seq) continue
          subagentCalls.push({
            id: String(root.callId || root.id || node.id || ('sa-' + seq)),
            seq,
            raw,
            status: resolveSubagentStatus(node, root),
          })
          subagentCalls.sort((a,b) => a.seq - b.seq)
          if (subagentCalls.length > 8) subagentCalls.shift()
          continue
        }
      }
      if (isUserChatNode(node) && seq >= latestUserSeq) {
        latestUserSeq = seq
      }
    }
    const newest = writes.length > 0 ? writes[writes.length - 1] : null
    const latestPlanRaw = newest ? newest.raw : ''
    const latestPlanSeq = newest ? newest.seq : -Infinity
    const hasNewerUserTurn = latestUserSeq > latestPlanSeq && latestUserSeq !== -Infinity
    const recentRaws = writes.slice(-12).map(w => w.raw)
    const activeSubagents = subagentCalls
      .filter(item => latestUserSeq === -Infinity || item.seq >= latestUserSeq)
      .slice(-8)
      .map(({ id, raw, status }) => ({
        id, status,
        title: extractSubagentTitleFromRaw(raw) || (preferChinese() ? '协作子任务' : 'Subagent task'),
      }))
    return JSON.stringify({
      tools: Number.isFinite(latestUserSeq)?tools.filter(x=>x.seq>latestUserSeq).slice(-6).map(x=>x.name):[],
      evidence: collectEvidence(results,latestUserSeq),
      turnSeq: Number.isFinite(latestUserSeq) ? latestUserSeq : null,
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
      tools: parsed.tools,
      evidence: parsed.evidence,
      turnSeq: parsed.turnSeq,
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
