// Only retain small derived facts. Never stringify commands, logs or file bodies.
const factCache = new WeakMap()

function testCounts(output) {
  const text = output.replace(/\x1b\[[0-9;]*m/g, '').replace(/\r/g, '')
  const pass = text.match(/^[#ℹ]\s+pass\s+(\d+)\s*$/m)
  const fail = text.match(/^[#ℹ]\s+fail\s+(\d+)\s*$/m)
  if (pass && fail && (Number(pass[1]) || Number(fail[1]))) return { passed: Number(pass[1]), failed: Number(fail[1]) }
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
      const created = root.meta?.operation==='create' || (legacy ? args.command === 'create' : root.name === 'write' &&
        Array.isArray(root.content) && root.content.some(b => b?.type === 'text' &&
          /<content>\s*Created file\s*<\/content>/.test(b.text)))
      if (path && !/[\r\n\0]/.test(path)) fact.file = { path, created }
      if(fact.file && native && Array.isArray(root.meta?.diffs)) {
        if(!created && root.meta.diffs.length===0) delete fact.file
        else fact.file.hunks=root.meta.diffs.length
      }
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
  if(fact.failed){
    // Compare short local fingerprints without recording commands or stderr in exports.
    const tail=Array.isArray(root.content)?String(root.content.at(-1)?.text||'').slice(-512):''
    const key=String(root.name)+'|'+String(root.call?.argsRaw||'').slice(0,512)+'|'+tail
    let hash=0
    for(let i=0;i<key.length;i++)hash=(Math.imul(hash,31)+key.charCodeAt(i))|0
    if(tail)fact.signature=hash
  }
  factCache.set(root, fact)
  return fact
}

function collectEvidence(results, boundary) {
  if (!Number.isFinite(boundary)) return null
  const current = results.filter(item => item.seq > boundary).sort((a,b) => a.end - b.end)
  const files = new Map()
  const seen = new Set()
  let same=0, prior=null, testFailed=false
  let failures = 0, streak = 0, timeouts = 0, tests = null, afterTests = false
  for (const {root} of current) {
    if (root.callId && seen.has(root.callId)) continue
    if (root.callId) seen.add(root.callId)
    const fact = resultFact(root)
    if (fact.failed) { failures++; streak++ } else streak = 0
    if (root.name!=='todo_write') {
      same=fact.signature==null?0:prior===fact.signature?same+1:1
      prior=fact.signature
    }
    if (fact.timeout) timeouts++
    if (fact.file) {
      if (tests) afterTests = true
      const old=files.get(fact.file.path)
      const file={...fact.file,created:!!old?.created||fact.file.created}
      if(old?.hunks)file.hunks=old.hunks+(file.hunks||0)
      files.set(file.path,file)
    }
    if (fact.testRun) {
      testFailed=fact.failed || (!fact.tests && !!tests?.abnormal)
      tests = fact.tests ? { ...fact.tests, abnormal: fact.failed } : null
      afterTests = false
    }
  }
  if (!files.size && !failures && !tests) return null
  return { same, testFailed, files: Array.from(files.values()).slice(0, 60), count: files.size, failures, streak, timeouts, tests, afterTests }
}

function requiresReview(view) {
  const e = view.evidence
  return !!(e?.same>=3 || e?.testFailed || (e?.count&&!e.tests) || e?.tests?.abnormal || e?.afterTests || e?.streak || view.subagents?.some(sa => sa.status === 'failed'))
}

function evidenceAdvice(e, t) {
  if (!e) return ''
  if (e.same>=3) return tr('同一操作出现相同错误，请先检查原因再重试。','Repeated identical errors. Check the cause before retrying.')
  if (e.tests?.abnormal||e.testFailed) return t('fixTests')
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

function DiffView({useChat,turn,path}) {
  // Only mounted on demand. Never return file bodies to the progress signal.
  const diff=useChat(snapshot=>{
    if (!snapshot?.nodes?.values || !Number.isFinite(turn))return ''
    let text='', newest=turn
    for(const node of snapshot.nodes.values()){
      if(isUserChatNode(node)&&node.anchorSeq>turn)return ''
      const root=node?.data?.root
      if(!root||root.kind!=='tool-result'||!(node.anchorSeq>turn)||!Array.isArray(root.meta?.diffs))continue
      if(resultFact(root).file?.path!==path||!(root.seq>=newest))continue
      newest=root.seq
      text=root.meta.diffs.slice(0,4).map(d=>{
        const excerpt=value=>String(value??'').slice(0,1200)
        return '− '+excerpt(d?.oldText)+'\n+ '+excerpt(d?.newText)
      }).join('\n···\n')
    }
    return text
  })
  return h('pre',null,diff||tr('暂无改动片段','No excerpt available'))
}

function EvidencePanel({ evidence:e, t, useChat, turn }) {
  const [path,select]=useState(null)
  const alert = e.same>=3 || e.testFailed || e.tests?.abnormal || e.streak > 0 || e.afterTests
  const advice = evidenceAdvice(e,t)
  return h('details', { className:'pb-evidence', 'data-alert':String(!!alert), open:alert || undefined },
    h('summary', null, h('strong',null,t('outcomes')),
      h('span', null, evidenceSummary(e,t).slice(0,2).join(' · '))),
    e.tests && e.count > 0 && e.failures > 0 && h('small', null, evidenceSummary(e,t)[2]),
    advice && h('p',null,advice),
    e.tests&&!alert&&e.tests.passed>0&&h('small',null,tr('最近一次已识别测试通过，范围以该命令为准。','Latest recognized tests passed within that run.')),
    e.files.map(file => h('div',{ key:file.path },
      h('span',null,t(file.created ? 'createdFile' : 'editedFile')), h('code',null,file.path),
      file.hunks>0&&typeof useChat==='function'&&h('button',{type:'button',className:'pb-wp-btn',
        onClick:()=>select(path===file.path?null:file.path)},path===file.path?tr('收起','Close'):tr('最近改动摘录','Latest edit excerpt')),
      path===file.path&&h(DiffView,{useChat,turn,path}))),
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
