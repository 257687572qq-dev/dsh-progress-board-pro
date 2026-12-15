// Per-turn counters only. Never retain command arguments, prompts or stream text.
export function monitorState() {
  return { started:0, ended:0, approvals:new Set(), tools:new Map(), calls:0, retries:0, last:null,
    input:0, output:0, cached:0, sampled:0, price:0, unpriced:0, requestAt:0, perStep:[], missingCache:0, activityAt:0 }
}

// https://api-docs.deepseek.com/zh-cn/quick_start/pricing/ (2026-12-15)
// CNY per million tokens, off-peak. Beijing time, weekends always off-peak.
const holidays=new Map([
  [2026,[[101,103],[215,223],[404,406],[501,505],[619,621],[925,927],[1001,1007]]],
  [2027,[[101,103],[205,213],[403,405],[501,505],[609,609],[915,915],[1001,1007]]],
])

export function peakRate(at) {
  if (!Number.isFinite(at)||at<=0) return null
  const d=new Date(at+8*3600000)
  const dates=holidays.get(d.getUTCFullYear())
  if (!dates) return null
  const day=d.getUTCDay(),hour=d.getUTCHours(),md=100*(d.getUTCMonth()+1)+d.getUTCDate()
  return day>=1 && day<=5 && ((hour>=9&&hour<12)||(hour>=14&&hour<18)) &&
    !dates.some(([start,end])=>md>=start&&md<=end)
}
const rates=new Map([
  ['deepseek-flash',[1,0.02,4]],['deepseek-v4-flash',[1,0.02,4]],
  ['deepseek-v4-pro',[4.5,0.15,13.5]]
])

function price(d,row,peak) {
  const src=d.message?.source
  const rate=rates.get(src?.model)
  if (peak===null || !rate || !['deepseek-account','deepseek-official'].includes(src?.provider) || row.missingCache) return null
  return (peak?2:1)*((row.input-row.cached)*Math.round(rate[0]*100)+row.cached*Math.round(rate[1]*100)+row.output*Math.round(rate[2]*100))
}

function usageOf(data) {
  if (data.usage) return data.usage
  if (!Array.isArray(data.stream)) return null
  for (let i=data.stream.length-1; i>=0; --i) {
    const r=data.stream[i]
    if (r?.type==='chunk' && r.chunk?.type==='usage') return r.chunk.usage
  }
  return null
}

export function monitorEvent(m, type, d, at) {
  switch(type) {
    case 'approval/asked': m.approvals.add(d.id); break
    case 'approval/decided': m.approvals.delete(d.id); break
    case 'turn/start': m.started=at; break
    case 'turn/end': m.ended=at; m.tools.clear(); m.approvals.clear(); break
    case 'tool/call':
      m.calls++
      if (d.callId != null) m.tools.set(String(d.callId), String(d.name || '').slice(0,64))
      break
    case 'tool/result':
      m.tools.delete(String(d.callId ?? d.message?.source?.callId ?? d.message?.toolCallId))
      break
    case 'step/start': m.requestAt=at; break
    case 'llm/retry-started': m.retries++; m.last=null; m.requestAt=at; break
    case 'assistant/message':
    case 'assistant/attempt': {
      const u=usageOf(d)
      if (!u) break
      const valid=v=>Number.isSafeInteger(v)&&v>=0
      if (![u.inputTokens,u.outputTokens,u.cacheReadTokens??0,u.cacheWriteTokens??0].every(valid)) break
      const row={step:d.step, input:u.inputTokens+(u.cacheReadTokens??0)+(u.cacheWriteTokens??0),
        output:u.outputTokens, cached:u.cacheReadTokens??0, missingCache:u.cacheReadTokens==null?1:0}
      const peak=peakRate(m.requestAt||at)
      const amount=price(d,row,peak)
      row.price=amount??0
      row.unpriced=amount===null?1:0
      // A settlement may repeat a sample from the same request. Retries are distinct.
      const prev=m.last && d.step!=null && m.last.step===d.step ? m.last : null
      if (!prev) m.sampled++
      for (const k of ['input','output','cached','missingCache','price','unpriced']) m[k]+=row[k]-(prev?.[k]||0)
      if (prev) m.perStep.pop()
      m.perStep.push({step:Number.isSafeInteger(d.step)?d.step:null,tokens:row.input+row.output,peak,cny:amount===null?null:amount/1e8})
      if (m.perStep.length>12) m.perStep.shift()
      m.last=row
      break
    }
    case 'step/end': case 'todo/write': break
    default: return
  }
  m.activityAt=at
}

export function monitorView(m, running, now=Date.now()) {
  if (!m) return null
  const end=running?now:m.ended
  return { running, elapsedMs:m.started>0&&end>=m.started?end-m.started:null, approval:running && m.approvals.size>0,
    tools:running ? Array.from(m.tools.values()).slice(-6) : [],
    calls:m.calls,retries:m.retries,activityAt:m.activityAt,
    usage:m.sampled ? {input:m.input,output:m.output,cached:m.missingCache?null:m.cached,
      total:m.input+m.output,cny:m.unpriced?null:m.price/1e8,requests:m.sampled,recent:m.perStep.slice()} : null }
}
