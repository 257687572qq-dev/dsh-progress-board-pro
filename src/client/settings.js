/* =====================================================================
 * Surface 3: Native Settings Page (`settings.section`) — Hot Config UI
 * ===================================================================== */

function SettingsPage(props) {
  const t = makeT(props || {})
  const tx = (key, fallback, vars) => formatCopy(t, key, fallback, vars)
  const [prefs, updatePrefs] = useClientPrefs()
  const [hostCfg, setHostCfg] = useState(() => ({ ...DEFAULT_HOST_CONFIG }))
  const [attempt, retry] = useState(0)
  const [hostReady, setHostReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')

  useEffect(() => {
    if (typeof fetch !== 'function') return
    let alive = true
    setStatusMsg('')
    const ctrl = new AbortController()
    const limit = setTimeout(() => ctrl.abort(), 8000)
    fetch(HOST_CONFIG_ENDPOINT, { method: 'GET', cache: 'no-store', signal: ctrl.signal })
      .then(res => (res && res.ok ? res.json() : null))
      .then(data => {
        if (!alive || !data || !data.config) return
        if (data.version && data.version !== BUILD_VERSION) return setStatusMsg(t('hostMismatch'))
        setHostCfg({ ...DEFAULT_HOST_CONFIG, ...data.config })
        setHostReady(true)
      })
      .catch(() => { /* Host route optional in offline/test environments */ })
      .finally(() => clearTimeout(limit))
    return () => { alive = false; clearTimeout(limit); ctrl.abort() }
  }, [attempt])

  const saveHost = resetFlag => {
    if (typeof fetch !== 'function') {
      setStatusMsg(tx('hostOfflineMsg', '当前环境未连接 Host 热配置接口'))
      return
    }
    if (!hostReady || saving) return
    setSaving(true)
    const ctrl = new AbortController()
    const limit = setTimeout(() => ctrl.abort(), 8000)
    setStatusMsg('')
    fetch(HOST_CONFIG_ENDPOINT, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(resetFlag ? { reset: true } : { patch: hostCfg }),
    })
      .then(res => (res && res.ok ? res.json() : null))
      .then(data => {
        setSaving(false)
        if (data && data.ok && data.config) {
          setHostCfg({ ...DEFAULT_HOST_CONFIG, ...data.config })
          setHostReady(true)
          setStatusMsg(data.persistent === false ? t('memoryOnly') : tx('savedMsg', '已保存并即时生效（无需重启）。'))
        } else {
          setStatusMsg(tx('saveFailMsg', '保存失败，请确认 Host 端已加载。'))
        }
      })
      .catch(() => {
        setSaving(false)
        setStatusMsg(tx('saveFailMsg', '保存失败，请确认 Host 端已加载。'))
      })
      .finally(() => clearTimeout(limit))
  }

  const toggleRow = (labelText, hintText, checked, onChange, extra) => h('div', { className: 'pb-set-row' },
    h('div', { className: 'pb-set-info' },
      h('span', { className: 'pb-set-label' }, labelText),
      hintText ? h('span', { className: 'pb-set-hint' }, hintText) : null),
    extra || null,
    h('input', {
      type: 'checkbox', 'aria-label': labelText,
      checked: Boolean(checked),
      onChange: event => onChange(Boolean(event && event.target && event.target.checked)),
    }))

  const numberRow = (labelText, value, min, max, onChange) => h('div', { className: 'pb-set-row' },
    h('div', { className: 'pb-set-info' },
      h('span', { className: 'pb-set-label' }, labelText)),
    h('input', {
      type: 'number', 'aria-label': labelText,
      className: 'pb-set-num',
      min,
      max,
      step: 1,
      value: String(value),
      onChange: event => {
        const n = Number(event && event.target ? event.target.value : value)
        if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, Math.round(n))))
      },
    }))

  const observing = !hostCfg.guardEnabled && !hostCfg.outlinePolicy
  const guided = hostCfg.guardEnabled && hostCfg.outlinePolicy
  const preset = (key, enabled, active) => h('button', {
    type: 'button', className: 'pb-set-btn', 'aria-pressed': active,
    onClick: () => {
      setStatusMsg('')
      setHostCfg(cfg => ({ ...cfg, guardEnabled: enabled, outlinePolicy: enabled }))
    },
  }, t(key))
  return h('section', { className: 'pb-set', 'aria-label': tx('settingsTitle', '工作进度面板') },
    h('style', null, PB_WP_CSS),
    h('div', { className: 'pb-set-head' },
      h('h2', { className: 'pb-set-title' }, tx('settingsTitle', '工作进度面板')),
      h('p', { className: 'pb-set-desc' }, tx('settingsDesc', '配置工作台展示、轻提示音与 Host 端大纲规范。'))),
    h('div', { className: 'pb-set-card' },
      h('h3', { className: 'pb-set-cardhead' }, tx('settingsUiCard', '界面与提示音（即时生效）')),
      toggleRow(tr('后台通知','Background notifications'),tr('窗口在后台时提醒授权、阻塞和任务结束。仅在 DSH 打开时有效。','While DSH is open and hidden. Approval, blocked and end alerts.'),prefs.notifications,async v=>{
        if(!v) return updatePrefs({notifications:false})
        try{
          if(typeof Notification!=='undefined'&&await Notification.requestPermission()==='granted'){
            updatePrefs({notifications:true});return
          }
        }catch{}
        setStatusMsg(tr('当前环境不允许系统通知','System notifications are unavailable'))
      }),
      toggleRow(tr('自动保存未完成任务','Save incomplete turns'),tr('本机最多 12 份，包含任务和文件路径。可在更多菜单删除。','Up to 12 local copies, including tasks and paths. Remove via More.'),prefs.autoSave,v=>updatePrefs({autoSave:v})),
      h('label',{className:'pb-set-row'},tr('本轮 Token 提醒值（0 关闭）','Turn token alert (0 off)'),
        h('input',{type:'number',min:0,max:1000000000,step:1,value:prefs.tokenLimit,onChange:e=>updatePrefs({tokenLimit:Math.min(1e9,Math.max(0,Math.floor(Number(e.target.value)||0)))})})),
      toggleRow(tx('prefDock', '显示输入框上方轻量进度条'), tx('prefDockHint', ''), prefs.dockEnabled, v => updatePrefs({ dockEnabled: v })),
      toggleRow(tx('prefPrev', '保留上一轮任务大纲'), tx('prefPrevHint', ''), prefs.showPrevious, v => updatePrefs({ showPrevious: v })),
      toggleRow(tx('prefAutoGroup', '长动作清单自动归组'), tx('prefAutoGroupHint', ''), prefs.autoGroupActions, v => updatePrefs({ autoGroupActions: v })),
      toggleRow(tx('prefSubagents', '显示协作子代理进度区'), tx('prefSubagentsHint', ''), prefs.subagentsEnabled, v => updatePrefs({ subagentsEnabled: v })),
      toggleRow(
        tx('prefSound', '启用完成 / 中断 / 阻塞轻提示音'),
        tx('prefSoundHint', ''),
        prefs.soundEnabled,
        v => updatePrefs({ soundEnabled: v }),
        h('button', {
          type: 'button',
          className: 'pb-set-btn',
          onClick: () => playCue('completed'),
        }, tx('testSound', '试听提示音')),
      )),
    !hostReady && h('button', { type: 'button', className: 'pb-set-btn', onClick: () => retry(n => n + 1) }, t('retryHost')),
    h('fieldset', { className: 'pb-set-card', disabled: !hostReady || saving },
      h('h3', { className: 'pb-set-cardhead' }, tx('settingsHostCard', 'Host 端大纲规范与守护（热更新，免重启）')),
      h('div', { className: 'pb-set-actions' }, preset('assist', true, guided), preset('observe', false, observing)),
      h('span', { className: 'pb-set-hint' }, t(observing ? 'observeHint' : 'assistHint')),
      h('details', { onChange: () => setStatusMsg('') },
        h('summary', null, t('advanced')),
        toggleRow(tx('hostOutline', '开局短句大纲规范'), tx('hostOutlineHint', ''), hostCfg.outlinePolicy, v => setHostCfg(c => ({ ...c, outlinePolicy: v }))),
        toggleRow(tx('hostGuard', '启用 Host 端进度守护总开关'), tx('hostGuardHint', ''), hostCfg.guardEnabled, v => setHostCfg(c => ({ ...c, guardEnabled: v }))),
        toggleRow(tx('hostRescue', '漏立大纲一次性补救提醒'), tx('hostRescueHint', ''), hostCfg.rescueMissingOutline, v => setHostCfg(c => ({ ...c, rescueMissingOutline: v }))),
        numberRow(tx('hostRescueCalls', '触发漏纲补救的工具调用数'), hostCfg.rescueCallThreshold, 1, 20, v => setHostCfg(c => ({ ...c, rescueCallThreshold: v }))),
        numberRow(tx('hostStepTh', '久未更新提醒步数阈值'), hostCfg.stepThreshold, 1, 50, v => setHostCfg(c => ({ ...c, stepThreshold: v }))),
        numberRow(tx('hostCallTh', '久未更新提醒工具调用阈值'), hostCfg.callThreshold, 1, 100, v => setHostCfg(c => ({ ...c, callThreshold: v }))),
      ),
      h('div', { className: 'pb-set-actions' },
        h('button', {
          type: 'button',
          className: 'pb-set-btn pb-set-btn-primary',
          disabled: saving,
          onClick: () => saveHost(false),
        }, saving ? tx('savingBtn', '保存中…') : tx('saveBtn', '保存 Host 配置')),
        h('button', {
          type: 'button',
          className: 'pb-set-btn',
          disabled: saving,
          onClick: () => saveHost(true),
        }, tx('resetBtn', '恢复默认')),
        statusMsg
          ? h('span', { className: 'pb-set-status',role:'status' }, statusMsg)
          : (!hostReady ? h('span', { className: 'pb-set-status',role:'status' }, tx('hostOfflineMsg', '')) : null))))
}
