// Only retain small derived facts. Never stringify commands, logs or file bodies.
const factCache = new WeakMap()

function testCounts(output) {
  const text = output.replace(/\x1b\[[0-9;]*m/g, '').replace(/\r/g, '')
  const pass = text.match(/^[#ℹ]\s+pass\s+(\d+)\s*$/m)
  const fail = text.match(/^[#ℹ]\s+fail\s+(\d+)\s*$/m)
  if (pass && fail) return { passed: Number(pass[1]), failed: Number(fail[1]) }
  const lines = text.split('\n').reverse()
  for (const row of lines) {
    if (!/^\s*(?:Tests:?\s+|=*\s*\d+ (?:passed|failed|errors?)\b.* in [\d.]+s)/i.test(row)) continue
    const count = word => Number(row.match(new RegExp('(\\d+)\\s+' + word + '\\b', 'i'))?.[1] || 0)
    const passed = count('passed')
    const failed = count('failed') + count('errors?')
    if (passed || failed) return { passed, failed }
  }
  return null
}

function resultFact(root) {
  if (factCache.has(root)) return factCache.get(root)
  const fact = { failed: !!(root.isError || root.error) }
  const shell = root.name === 'bash' || root.name === 'pwsh'
  const native = root.name === 'write' || root.name === 'edit'
  if (native || shell || root.name === 'str_replace_editor') {
    let args
    try { args = JSON.parse(root.call?.argsRaw || root.argsRaw || '{}') } catch { args = {} }
    const legacy = root.name === 'str_replace_editor' && ['create','insert','str_replace'].includes(args?.command)
    const rawPath = native ? args?.file_path : args?.path
    if ((legacy || native) && !fact.failed && typeof rawPath === 'string') {
      const path = rawPath.replace(/\\/g, '/').replace(/^\.\//, '')
      // write can replace an existing file. Only a creation receipt proves a new file.
      const created = legacy ? args.command === 'create' : root.name === 'write' &&
        Array.isArray(root.content) && root.content.some(b => b?.type === 'text' &&
          /<content>\s*Created file\s*<\/content>/.test(b.text))
      if (path && !/[\r\n\0]/.test(path)) fact.file = { path, created }
    }
    if (shell && Array.isArray(root.content) && !args?.run_in_background) {
      const tail = root.content.slice(-4).map(b => b?.type === 'text' && typeof b.text === 'string'
        ? b.text.slice(-8192) : '').join('\n')
      fact.timeout = /^\[timed out after \d+ms\]/m.test(tail)
      fact.failed ||= fact.timeout || /^\[(?:exit code: -?[1-9]\d*|killed by signal: .+|stopped: .+)\]\s*$/m.test(tail)
      if (/^\s*(?:npm (?:run )?test|pnpm (?:run )?test|yarn test|node --test|(?:python3? -m )?pytest|(?:npx )?(?:jest|vitest))(?=\s|$)/i.test(args?.command || '')) {
        fact.testRun = true
        fact.tests = testCounts(tail)
        fact.failed ||= !!fact.tests?.failed
      }
    }
  }
  factCache.set(root, fact)
  return fact
}

function collectEvidence(results, boundary) {
  if (!Number.isFinite(boundary)) return null
  const current = results.filter(item => item.seq > boundary).sort((a,b) => a.end - b.end)
  const files = new Map()
  const seen = new Set()
  let failures = 0, streak = 0, timeouts = 0, tests = null, afterTests = false
  for (const {root} of current) {
    if (root.callId && seen.has(root.callId)) continue
    if (root.callId) seen.add(root.callId)
    const fact = resultFact(root)
    if (fact.failed) { failures++; streak++ } else streak = 0
    if (fact.timeout) timeouts++
    if (fact.file) {
      if (tests) afterTests = true
      if (!files.get(fact.file.path)?.created) files.set(fact.file.path, fact.file)
    }
    if (fact.testRun) {
      tests = fact.tests ? { ...fact.tests, abnormal: fact.failed } : null
      afterTests = false
    }
  }
  if (!files.size && !failures && !tests) return null
  return { files: Array.from(files.values()).slice(0, 60), count: files.size, failures, streak, timeouts, tests, afterTests }
}

function requiresReview(view) {
  const e = view.evidence
  return !!(e?.tests?.abnormal || e?.afterTests || e?.streak || view.subagents?.some(sa => sa.status === 'failed'))
}

function evidenceAdvice(e, t) {
  if (!e) return ''
  if (e.tests?.abnormal) return t('fixTests')
  if (e.streak >= 3) return t('repeatFailure')
  if (e.afterTests) return t('verifyAgain')
  if (e.streak) return t('checkFailure')
  if (e.count && !e.tests) return t('noVerification')
  return ''
}

function evidenceSummary(e, t) {
  if (!e) return []
  const msg = (key, vars) => formatCopy(t, key, key, vars)
  const lines = []
  if (e.count) lines.push(msg('fileCount', { n: e.count }))
  if (e.tests) lines.push(msg('testResult', e.tests))
  if (e.failures) lines.push(msg(e.timeouts ? 'failedRuns' : 'failedCount', { n:e.failures, timeouts:e.timeouts }))
  return lines
}

function evidenceLines(e, t, includeAdvice = true) {
  if (!e) return []
  const advice = evidenceAdvice(e,t)
  return ['', t('outcomes'), ...evidenceSummary(e,t), ...e.files.map(f =>
    '- ' + t(f.created ? 'createdFile' : 'editedFile') + ' · ' + f.path),
    ...(e.count > e.files.length ? [t('fileLimit')] : []), ...(advice && includeAdvice ? [advice] : [])]
}

function EvidencePanel({ evidence:e, t }) {
  const alert = e.tests?.abnormal || e.streak > 0 || e.afterTests
  const advice = evidenceAdvice(e,t)
  return h('details', { className:'pb-evidence', 'data-alert':String(!!alert), open:alert || undefined },
    h('summary', null, h('strong',null,t('outcomes')),
      h('span', null, evidenceSummary(e,t).slice(0,2).join(' · '))),
    e.tests && e.count > 0 && e.failures > 0 && h('small', null, evidenceSummary(e,t)[2]),
    advice && h('p',null,advice),
    e.files.map(file => h('div',{ key:file.path },
      h('span',null,t(file.created ? 'createdFile' : 'editedFile')), h('code',null,file.path))),
    e.count > e.files.length && h('small',null,t('fileLimit')),
    h('small',null,t('observedOnly')))
}

// Mount only after explicit request. Accept a human text block from this turn,
// never attachment data, injected context, tool arguments or assistant output.
function goalFromTurn(snapshot, turn) {
  if (!Number.isFinite(turn) || !snapshot?.nodes?.values) return ''
  for (const node of snapshot.nodes.values()) {
    if (node?.kind !== 'user' || node.anchorSeq !== turn || !isUserChatNode(node)) continue
    const content = node.data?.content
    if (!Array.isArray(content)) return ''
    return content.filter(b => b?.type === 'text' && typeof b.text === 'string')
      .map(b => b.text).join(' ').replace(/\s+/g,' ').trim().slice(0,500)
  }
  return ''
}

function GoalImport({ useChat, turn, onLoad }) {
  const text = useChat(snapshot => goalFromTurn(snapshot, turn))
  useEffect(() => { onLoad(text) }, [text])
  return null
}
