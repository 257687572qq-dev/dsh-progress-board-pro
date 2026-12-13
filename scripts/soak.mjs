// Two-hour isolated synthetic load test. See docs/MAINTENANCE.md for setup.
import { createRequire } from 'node:module'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright-core')
const root = fileURLToPath(new URL('../', import.meta.url))
const theme = join(dirname(require.resolve('@deepseek-ai/dsh/package.json')), '../dsh-client-ui-theme/src/styles/design-platform.css')
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 414, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  page.setDefaultTimeout(4000)
  await page.route('http://board.test/', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><div id="panel"></div><div id="dock"></div>',
  }))
  await page.goto('http://board.test/')
  await page.addStyleTag({path: theme})
  await page.addStyleTag({content: 'body { margin:0; font: 14px "Microsoft YaHei",sans-serif; } #panel {height:auto} .pb-panel.pb-wp {height:auto;scrollbar-gutter:auto} button {font:inherit}'})
  for (const pkg of ['react','react-dom']) {
    await page.addScriptTag({path: join(dirname(require.resolve(pkg)), 'umd', pkg + '.production.min.js')})
  }
  await page.evaluate(() => { window.__ModuleLoader__ = { load: m => { window.plugin = m.factory(() => window.React) } } })
  await page.addScriptTag({path: join(root, 'client.js')})
  await page.evaluate(() => {
    const components = {}
    const ctx = {
      slots: { inject: (_, cb) => cb(), register: (opt, component) => { components[opt.name] = component } },
      locale: {getLocale: () => ({active: window.language || 'zh'}), register: () => () => {}},
      effect: f => f(), inject: (_, f) => f({...ctx, sidebarRightTabs:{register(){}}}),
    }
    window.plugin.apply(ctx)
    Object.defineProperty(navigator, 'clipboard', {value: {writeText: async value => { window.copied = value }}})
    const panel = ReactDOM.createRoot(document.querySelector('#panel'))
    const dock = ReactDOM.createRoot(document.querySelector('#dock'))
    localStorage.setItem('dsh.progress-board.prefs.v1', JSON.stringify({autoGroupActions:false}))

    const nodes = new Map(Array.from({length:10000},(_,i)=>[i,{kind:'assistant',anchorSeq:i}]))
    window.switchBoard=(id,count=100)=>{
      const plan=Array.from({length:count},(_,i)=>({content:'TASK_'+id+'_'+i,status:i<2?'completed':i===2?'in_progress':'pending'}))
      const props={sessionId:'qa'+id,useSession:f=>f({running:true}),useChat:f=>f({nodes}),useProjection:()=>plan}
      const before=performance.now()
      ReactDOM.flushSync(()=>{
        panel.render(React.createElement(components['sidebar.right.pane.tab'],props))
        dock.render(React.createElement(components['conversation.input.dock'],props))
      })
      const rows=document.querySelectorAll('.pb-wp-step')
      if(rows.length!==count||Array.from(rows).some(r=>!r.textContent.includes('TASK_'+id+'_')))throw Error('session '+id+' rows '+rows.length)
      return performance.now()-before
    }
  })
  const values=[]
  for(let i=0;i<100;i++)values.push(await page.evaluate(i=>switchBoard(i),i))
  console.log('100 switches ms median/p95/max',...[50,95,99].map(i=>values.sort((a,b)=>a-b)[i]))
  const t=Date.now(),cdp=await page.context().newCDPSession(page)
  for(let i=0;;i++){
    if(errors.length)throw Error(errors.join())
    if(i%30===0||Date.now()-t>=7200000){
      await cdp.send('HeapProfiler.collectGarbage')
      console.log(new Date().toISOString(),Date.now()-t,i,(await cdp.send('Runtime.getHeapUsage')).usedSize)
    }
    if(Date.now()-t>=7200000)break
    await page.waitForTimeout(10000)
    await page.evaluate(i=>switchBoard(i%5),i)
  }
  console.log('PASS 2h')
}finally{await browser.close()}
