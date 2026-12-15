const tr = (zh,en) => preferChinese()?zh:en
const MONITOR_URL='/progress-board/anchor'
const streams=new Map()
let jumpSession=null
const BOOKMARKS='dsh.progress-board.saved.v45'

function money(value) {
  if(!Number.isFinite(value)||value<0)return ''
  return value>0&&value<0.0001?'<¥0.0001':'¥'+value.toFixed(4)
}

// One request in flight per target, shared across surfaces. Stop on last unmount.
function subscribeBoard(id,listener) {
  if (typeof window==='undefined'||typeof window.fetch!=='function') return ()=>{}
  let feed=streams.get(id)
  if (!feed) {
    feed={clients:new Set(),value:null}
    streams.set(id,feed)
    const poll=async()=>{
      const abort=new AbortController()
      feed.abort=abort
      const timeout=setTimeout(()=>abort.abort(),6000)
      try {
        const res=await window.fetch(MONITOR_URL+(id?'?sessionId='+encodeURIComponent(id):''),{cache:'no-store',signal:abort.signal})
        const data=res.ok?await res.json():null
        feed.value=id?(data?.sessionId===id?data:null):(Array.isArray(data?.anchors)?data.anchors:null)
      } catch {feed.value=null}
      finally {clearTimeout(timeout)}
      if (!feed.clients.size) return
      for(const fn of feed.clients) fn(feed.value)
      feed.timer=setTimeout(poll,id?3500:6500)
    }
    feed.timer=setTimeout(poll,0)
  }
  feed.clients.add(listener)
  listener(feed.value)
  return ()=>{
    feed.clients.delete(listener)
    if (!feed.clients.size && streams.get(id)===feed) {
      clearTimeout(feed.timer)
      feed.abort?.abort()
      streams.delete(id)
    }
  }
}

function useMonitor(id,enabled,running,turn) {
  const [sample,set]=useState(null)
  useEffect(()=>{
    if (!enabled) {set(null);return}
    let timer
    const stop=subscribeBoard(id,value=>set({id,turn,running,value,received:Date.now()}))
    if (id&&!running) timer=setTimeout(stop,5200)
    return ()=>{clearTimeout(timer);stop()}
  },[id,enabled,running,turn])
  if (!enabled||sample?.id!==id||sample.turn!==turn||sample.running!==running) return null
  if (!id) return sample.value
  const m=sample.value?.monitor
  if (m?.running!==running) return null
  if (!running||!Number.isFinite(m.elapsedMs)) return sample.value
  return {...sample.value,monitor:{...m,elapsedMs:m.elapsedMs+Math.max(0,Date.now()-sample.received)}}
}

function activityLabel(m) {
  if (!m?.running) return ''
  if (m.approval) return tr('等待你的授权','Awaiting approval')
  const tool=m.tools?.[0]
  if (!tool) return ''
  const labels=new Map([
    ['read',tr('正在读取文件','Reading files')],['write',tr('正在写入文件','Writing files')],
    ['edit',tr('正在修改文件','Editing files')],['glob',tr('正在查找文件','Finding files')],
    ['grep',tr('正在搜索代码','Searching code')],['wait_agent',tr('等待子代理返回','Waiting for agents')],
    ['ask_user_question',tr('等待你的回答','Waiting for input')],
    ['pwsh',tr('正在执行命令','Running a command')],['bash',tr('正在执行命令','Running a command')],
    ['todo_write',tr('正在更新清单','Updating checklist')]])
  return (labels.get(tool)||tr('正在调用工具','Using a tool'))+(m.tools.length>1?' × '+m.tools.length:'')
}

function budgetWarning(m,prefs,pressure) {
  if (prefs.tokenLimit>0 && m?.usage?.total>=prefs.tokenLimit) return tr('本轮已达到 Token 提醒值','Turn token threshold reached')
  if (pressure>=85) return tr('上下文占用较高，建议保存接续说明','High context usage. Save a handoff.')
  return ''
}

function Usage({view}) {
  const m=view.monitor,u=m?.usage
  if (!m&&!view.pressure) return null
  const row=(title,value)=>h('div',{key:title},h('span',null,title),h('b',null,value))
  const count=n=>n.toLocaleString('en-US')
  return h('details',{className:'pb-metrics'},
    h('summary',null,h('span',null,tr('主会话本轮用量','Main turn usage')),
      h('span',null,[u?count(u.total)+' tokens':null,money(u?.cny)?tr('预估 ','Est. ')+money(u.cny):null].filter(Boolean).join(' · ')||tr('等待数据','Waiting for data'))),

    money(u?.cny)&&h('small',{className:'pb-price-note'},tr('金额根据模型公开单价及已记录用量估算，实际扣费以官方账单为准。','Estimated from published rates and recorded usage. Actual charges follow the official bill.')),
    u&&row(tr('输入 / 输出','Input / output'),count(u.input)+' / '+count(u.output)),
    u&&u.cached!=null&&u.input>0&&row(tr('缓存命中','Cache hit'),(100*u.cached/u.input).toFixed(1)+'%'),
    m&&row(tr('工具调用 / 模型重试','Tool calls / retries'),m.calls+' / '+m.retries),
    view.pressure!=null&&row(tr('会话上下文占用','Session context'),view.pressure+'%'),
    u&&!money(u.cny)&&h('small',null,tr('本轮计价数据不全，暂无法估算。','Insufficient data to estimate this turn.')),
    u?.recent?.length>0&&h('details',null,h('summary',null,tr('最近模型请求','Recent requests')),
      u.recent.map((r,i)=>row('#'+(u.requests-u.recent.length+i+1),[count(r.tokens)+' tokens',r.peak==null?'':r.peak?tr('高峰','Peak'):tr('空闲','Off-peak'),money(r.cny)].filter(Boolean).join(' · ')))))
}

function savedCards() {
  try {return JSON.parse(localStorage.getItem(BOOKMARKS)||'[]').filter(x=>typeof x?.body==='string'&&typeof x.title==='string'&&Number.isFinite(x.at)).slice(0,12)}
  catch {return []}
}
function saveCard(view,t,goal,id) {
  if (!view.total||view.stale||!id) return false
  const body=handoffText(view,t,goal)
  if(body.length>48000)return false
  const card={at:Date.now(),title:clip(goal||view.steps[0].raw,64),body,id,turn:view.turn,done:view.done,total:view.total}
  try {
    const next=[card,...savedCards().filter(x=>x.id!==id||x.turn!==view.turn||(!Number.isFinite(view.turn)&&x.title!==card.title))]
    localStorage.setItem(BOOKMARKS,JSON.stringify(next.slice(0,12)))
    return true
  }catch{return false}
}

function SavedList({t}) {
  const [cards,set]=useState(savedCards)
  const [feedback,flash]=useState('')
  return h('div',{className:'pb-saved'},
    !cards.length&&h('small',null,tr('还没有保存的接续说明','No saved handoffs')),
    cards.map((card,i)=>h('details',{key:card.at+'-'+i},
      h('summary',null,card.done+'/'+card.total+' · '+card.title),
      h('small',null,new Date(card.at).toLocaleString()),
      h('pre',null,card.body),
      h('button',{type:'button',className:'pb-wp-btn',onClick:async()=>{
        try{const p=copyText(card.body);if(!p)throw Error();await p;flash(t('copied'))}catch{flash(t('errorNotice'))}
      }},t('resume')),
      h('button',{type:'button',className:'pb-wp-btn',onClick:()=>{
        try{const next=savedCards().filter(x=>x.at!==card.at||x.id!==card.id);localStorage.setItem(BOOKMARKS,JSON.stringify(next));set(next)}
        catch{flash(t('errorNotice'))}
      }},tr('删除本地快照','Delete snapshot')))),
    h('small',{role:'status'},feedback))
}

function overviewStatus(a) {
  const s=a.board.summary
  return a.monitor.approval?'approval':s.blocked?'blocked':a.monitor.running?'active':s.total&&s.done===s.total?'checked':'stopped'
}
function sessionLabel(a) {
  return a.inFlight?.[0]?.title || a.label || String(a.sessionId).slice(-8)
}
function Overview({id}) {
  const list=useMonitor('',true,false,null)
  const labels={approval:tr('待授权','Approval'),blocked:tr('受阻','Blocked'),active:tr('运行中','Running'),checked:tr('已勾选','Checked'),stopped:tr('已停止','Stopped')}
  const rows=(list||[]).filter(a=>a?.monitor&&a.board?.summary&&(a.monitor.running||a.board.summary.total))
    .sort((a,b)=>Number(b.monitor.running)-Number(a.monitor.running)||b.updatedAt-a.updatedAt)
  return h('div',{className:'pb-saved'},
    h('small',null,tr('当前服务已加载的会话','Sessions loaded by this host')),
    !rows.length&&h('p',null,list?tr('暂无任务','No tasks'):tr('正在连接或服务不可用','Connecting or unavailable')),
    rows.map(a=>h('button',{key:a.sessionId,type:'button',className:'pb-session',
      disabled:!jumpSession||id===a.sessionId,onClick:()=>jumpSession?.(a.sessionId)},
      h('span',null,sessionLabel(a)),h('small',null,labels[overviewStatus(a)]+' · '+a.board.summary.done+'/'+a.board.summary.total))))
}

function backgroundAlerts() {
  let prev=null
  return subscribeBoard('',list=>{
    if (!list) return
    const next=new Map()
    for (const a of list) {
      if(!a?.monitor||!a.board?.summary) continue
      const status=overviewStatus(a), prior=prev?.get(a.sessionId)
      next.set(a.sessionId,status)
      if (!prev||(!prior&&status!=='approval'&&status!=='blocked')||prior===status||!document.hidden||Notification.permission!=='granted')continue
      const msg=status==='approval'?tr('等待授权','Approval needed'):status==='blocked'?tr('任务受阻','Task blocked'):
        ['active','approval','blocked'].includes(prior)&&!a.monitor.running?
          (status==='checked'?tr('清单已勾选，请复核','Checklist finished. Review results.'):tr('任务已停止','Task stopped')):''
      if(msg)try{new Notification('DSH · '+msg,{tag:'progress-'+a.sessionId,silent:true})}catch{}
    }
    prev=next
  })
}
function installAlerts() {
  if(typeof Notification==='undefined'||typeof document==='undefined')return
  let off
  const sync=p=>{
    if(p.notifications&&Notification.permission==='granted')off ||= backgroundAlerts()
    else {off?.();off=null}
  }
  sync(readClientPrefs())
  PREF_LISTENERS.add(sync)
  const refresh=e=>{if(!e.key||e.key===PREFS_KEY)sync(readClientPrefs())}
  window.addEventListener('storage',refresh)
  return ()=>{window.removeEventListener('storage',refresh);PREF_LISTENERS.delete(sync);off?.()}
}
