// Optional dev-only browser regression. See docs/MAINTENANCE.md for setup.
import { createRequire } from 'node:module'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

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
  await page.addStyleTag({content: 'body { margin:0; font: 14px "Microsoft YaHei",sans-serif; } #panel {height:auto;background:var(--dsw-alias-bg-base)} .pb-panel.pb-wp {height:auto;scrollbar-gutter:auto} button {font:inherit}'})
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
    // Never use OS notifications or a live account in this fixture.
    window.alerts=[]
    window.Notification=class {
      static permission='granted'
      constructor(text){window.alerts.push(text)}
    }
    window.mockState='running'
    window.fetch=async target=>{
      const id=new URL(target,location.href).searchParams.get('sessionId')
      if(id&&id!=='meter')return {ok:false}
      const monitor={running:window.mockState!=='done',approval:window.mockState==='permission',tools:[],calls:3,retries:0,
        usage:{input:2000,output:800,total:2800,cached:100,cny:0.010204,recent:[]}}
      const anchor={sessionId:id||'other',board:{summary:{total:3,done:monitor.running?1:3}},monitor}
      return {ok:true,json:async()=>id?anchor:{anchors:[anchor]}}
    }
    window.plugin.apply(ctx)
    Object.defineProperty(navigator, 'clipboard', {value: {writeText: async value => { window.copied = value }}})
    const panel = ReactDOM.createRoot(document.querySelector('#panel'))
    const dock = ReactDOM.createRoot(document.querySelector('#dock'))
    const start = Date.now()
    Date.now = () => start + (window.elapsed || 0)
    window.draw = (options = {}) => {
      const names = ['梳理注册流程','修复邮箱校验','补充错误提示','适配移动端布局','运行回归测试']
      const completed = options.completed ?? 2
      const plan = names.map((content,i) => ({
        content: options.blocked && i === 3 ? '阻塞：等待测试账号' : content,
        status: i < completed ? 'completed' : i === completed ? 'in_progress' : 'pending',
      }))
      const nodes = new Map()
      if (options.outcome) {
        nodes.set(1,{kind:'user',anchorSeq:1,data:{content:[{type:'text',text:'核对注册页'},{type:'image',text:'PRIVATE'}]}})
        const result = (seq,name,args,text) => nodes.set(seq,{kind:'tool-call',anchorSeq:seq,data:{root:{
          name,kind:'tool-result',seq,callId:String(seq),call:{argsRaw:JSON.stringify(args)},content:[{type:'text',text}],
        }}})
        result(2,'str_replace_editor',{command:'create',path:'tests/signup.test.ts'},'')
        result(3,'str_replace_editor',{command:'str_replace',path:'src/signup.ts'},'')
        result(4,'bash',{command:'npm test'},'Tests: 1 failed, 17 passed, 18 total\n[exit code: 1]')
      }
      const props = {
        sessionId: options.sid || 'demo',
        useSession: f => f({running: !options.stop}), useProjection: () => options.none ? null : plan,
        useChat: f => f({nodes}),
      }
      panel.render(React.createElement(components['sidebar.right.pane.tab'], props))
      dock.render(React.createElement(components['conversation.input.dock'], props))
    }
    localStorage.setItem('dsh.progress-board.history.demo',JSON.stringify(Array.from({length:5},(_,i)=>({items:[{content:'历史记录'+i,status:'completed'}]}))))
    window.draw({completed:0})
  })
  await page.locator('.pb-wp-step').first().waitFor()
  const panel = page.locator('#panel')
  // One continuous run, with identical viewport and task data in both themes.
  const advance = async (completed, elapsed) => {
    await page.evaluate(([completed, elapsed]) => {
      window.elapsed = elapsed
      draw({ completed, stop: completed === 5 })
    }, [completed, elapsed])
    await page.waitForFunction(n => document.querySelectorAll('.pb-wp-step[data-status="completed"]').length === n, completed)
  }
  const capturePair = async names => {
    let size
    for (const [i,name] of names.entries()) {
      await page.evaluate(dark => document.body.toggleAttribute('data-ds-dark-theme', dark), i === 1)
      await panel.screenshot({path:join(root,'docs','preview-' + name + '.png'), animations:'disabled'})
      const box = await panel.boundingBox()
      if (size) assert.deepEqual(box,size)
      size = box
    }
    await page.evaluate(()=>document.body.removeAttribute('data-ds-dark-theme'))
  }
  await advance(1,12000)
  await advance(2,35000)
  await page.evaluate(()=>{window.elapsed=43000; draw()})
  await panel.getByText('43s',{exact:false}).first().waitFor()
  await capturePair(['light','dark'])
  await advance(3,51000)
  await advance(4,68000)
  await advance(5,89000)
  await capturePair(['complete','complete-dark'])
  assert.equal(await panel.locator('.pb-wp-step').count(), 5)
  assert.equal(await panel.locator('.pb-wp-track,.pb-wp-filters,.pb-wp-focus').count(), 0)
  await page.getByRole('button',{name:'更多操作'}).click()
  await page.getByRole('button',{name:'复制 JSON 快照'}).click()
  assert.equal(JSON.parse(await page.evaluate(()=>window.copied)).metrics.done,5)
  await page.keyboard.press('Escape')
  await page.locator('.pb-wp-histbtn').click()
  await panel.locator('.pb-wp-hist').waitFor()
  await page.locator('.pb-wp-histbtn').click()
  await page.locator('.pb-wp-step').first().click()
  await page.locator('.pb-wp-inspector').waitFor()
  await page.evaluate(()=>draw())
  await page.locator('.pb-toggle').click()
  await page.locator('.pb-steps').waitFor()
  await page.getByText('聚焦',{exact:true}).click()
  assert.equal(await page.locator('.pb-wp-list').count(), 0)
  await page.getByText('全部步骤',{exact:true}).click()
  await page.evaluate(() => draw({blocked:true}))
  await page.locator('.pb-review').click()
  await page.locator('.pb-wp-inspector').waitFor()
  assert.equal(await page.locator('.pb-wp-step').count(),1)
  await page.locator('.pb-handoff').click()
  assert.match(await page.evaluate(() => window.copied), /等待测试账号/)
  for (const width of [270,320,414,720]) {
    await page.setViewportSize({width,height:670})
    const clipped = await page.evaluate(() => [...document.querySelectorAll('.pb-panel,.pb-wp-head,.pb-wp-head-actions,.pb-actions,.pb-wp-workspace,.pb-wp-sum,.pb-review,.pb-head')].filter(e=>e.scrollWidth > e.clientWidth+1).map(e=>e.className))
    assert.deepEqual(clipped,[], String(width) + 'px overflow: ' + clipped)
  }
  await page.setViewportSize({width:428,height:780})
  await page.evaluate(()=>draw({outcome:true,stop:true,sid:'evidence'}))
  await page.locator('.pb-evidence[open]').waitFor()
  assert.match(await panel.innerText(), /通过 17 · 失败 1/)
  await panel.screenshot({path:join(root,'docs','preview-results.png')})
  await page.locator('.pb-resume summary').click()
  assert.equal(await page.locator('.pb-resume input').inputValue(),'')
  await page.getByText('带入本轮需求',{exact:false}).click()
  await page.waitForFunction(()=>document.querySelector('.pb-resume input').value==='核对注册页')
  await page.locator('.pb-resume input').fill('修复注册页面')
  await page.locator('.pb-handoff').click()
  assert.match(await page.evaluate(()=>window.copied), /修复注册页面[\s\S]*signup.test.ts/)
  await page.evaluate(() => draw({none:true, sid:'other'}))
  await page.locator('[data-source="waiting"]').waitFor()
  assert.doesNotMatch(await panel.innerText(),/测试账号|邮箱校验/)
  await page.evaluate(() => { window.language='en'; draw({sid:'en',stop:true}) })
  await page.getByText('Copy handoff',{exact:true}).waitFor()
  await page.evaluate(()=>{
    window.language='zh'
    Object.defineProperty(document,'hidden',{configurable:true,value:true})
    window.plugin.writeClientPrefs({notifications:true,autoSave:true,tokenLimit:2000})
    draw({sid:'meter'})
  })
  await page.locator('.pb-metrics').waitFor()
  assert.match(await panel.innerText(), /¥0.0102/)
  assert.match(await panel.innerText(), /Token 提醒值/)
  await page.locator('.pb-metrics summary').first().click()
  await page.locator('.pb-price-note').waitFor()
  await page.waitForTimeout(200)
  assert.deepEqual(await page.evaluate(()=>window.alerts),[])
  await page.evaluate(()=>{window.mockState='permission'})
  await page.waitForFunction(()=>window.alerts.length===1,null,{timeout:11000})
  assert.match(await page.evaluate(()=>window.alerts[0]),/授权/)
  await page.evaluate(()=>{window.mockState='done';draw({sid:'meter',stop:true})})
  await page.waitForFunction(()=>window.alerts.length===2,null,{timeout:11000})
  assert.match(await page.evaluate(()=>window.alerts[1]),/勾选/)
  assert.equal(await page.evaluate(()=>window.plugin.savedCards()[0]?.id),'meter')
  await page.evaluate(()=>window.plugin.writeClientPrefs({notifications:false,autoSave:false}))
  assert.deepEqual(errors,[])
  console.log('PASS browser previews, dock, focus, review, copy, widths, session change and English')
} finally {
  await browser.close()
}
