function BoardPanel(props) {
  const t = makeT(props)
  const [prefs, updatePrefs] = useClientPrefs()
  const view = useWorkProgress({...props,panel:true}, t, prefs)
  const sessionKey = props && props.sessionId !== undefined ? String(props.sessionId) : ''

  const [drawer,showDrawer]=useState('')
  const [savedMsg,savedFeedback]=useState('')
  const [more, setMore] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const menuRef = useRef(null)
  useEffect(() => {
    if (!more || typeof document === 'undefined') return
    const close = e => { if (!menuRef.current?.contains(e.target)) setMore(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [more])
  const [historyWanted, setHistoryOpen] = useState(false)
  const historyOpen = historyWanted && view.history.length > 0
  const [subagentsOpen, setSubagentsOpen] = useState(true)
  const [cursor, setCursor] = useState(-1)
  const [inspectedIdx, setInspectedIdx] = useState(-1)
  const [expandedPhase, setExpandedPhase] = useState(-1)
  const [listViewMode, setListViewMode] = useState('auto') // auto | outline | detail
  const [statusFilter, setStatusFilter] = useState('all')
  const [note, setNote] = useState({ turn:null, text:'' })
  const goal = note.turn === view.turn ? note.text : ''
  const [importTurn, setImportTurn] = useState(null)
  const [handoff, setHandoff] = useState('idle')
  const handoffTimer = useRef(0)
  const [copyState, setCopyState] = useState('idle')
  const [jsonCopyState, setJsonCopyState] = useState('idle')
  const [stepCopyIdx, setStepCopyIdx] = useState(-1)

  const copyTimer = useRef(0)
  const jsonCopyTimer = useRef(0)
  const stepCopyTimer = useRef(0)
  const prevSessionRef = useRef(sessionKey)
  const prevCueStateRef = useRef({ running: false, complete: false, interrupted: false, flagged: 0, session: sessionKey })
  const listRef = useRef(null)
  const subRef = useRef(null)

  if (prevSessionRef.current !== sessionKey) {
    prevSessionRef.current = sessionKey
    if (historyWanted) setHistoryOpen(false)
    if (cursor !== -1) setCursor(-1)
    if (inspectedIdx !== -1) setInspectedIdx(-1)
    if (expandedPhase !== -1) setExpandedPhase(-1)
    if (listViewMode !== 'auto') setListViewMode('auto')
    if (statusFilter !== 'all') setStatusFilter('all')
  }

  useEffect(() => () => {
    clearTimeout(copyTimer.current)
    clearTimeout(jsonCopyTimer.current)
    clearTimeout(handoffTimer.current)
    clearTimeout(stepCopyTimer.current)
  }, [])

  const tx = (key, fallback, vars) => formatCopy(t, key, fallback, vars)

  const flash = s => {
    setCopyState(s)
    clearTimeout(copyTimer.current)
    copyTimer.current = setTimeout(() => setCopyState('idle'), 1600)
  }

  const flashJson = s => {
    setJsonCopyState(s)
    clearTimeout(jsonCopyTimer.current)
    jsonCopyTimer.current = setTimeout(() => setJsonCopyState('idle'), 1600)
  }

  const copyHandoff = async () => {
    try {
      const result = copyText(handoffText(view, t, goal))
      if (!result) throw Error('Clipboard unavailable')
      await result
      setHandoff('copied')
    } catch { setHandoff('error') }
    clearTimeout(handoffTimer.current)
    handoffTimer.current = setTimeout(() => setHandoff('idle'), 1800)
  }

  const onCopyReport = () => {
    let p = null
    try { p = copyText(planReportMarkdown(view, t)) } catch { p = null }
    if (!p) return flash('error')
    if (typeof p.then !== 'function') return flash('copied')
    p.then(() => flash('copied'), () => flash('error'))
  }

  const onCopyJson = () => {
    let p = null
    try { p = copyText(planJsonSnapshot(view, props.sessionId, t)) } catch { p = null }
    if (!p) return flashJson('error')
    if (typeof p.then !== 'function') return flashJson('copied')
    p.then(() => flashJson('copied'), () => flashJson('error'))
  }

  const onCopyStep = step => {
    if (!step) return
    const mark = step.status === 'completed' ? 'x' : ' '
    const p = copyText(`${step.index + 1}. [${mark}] ${step.raw || step.title}`)
    if (!p) return flash('error')
    const doneMark = () => {
      setStepCopyIdx(step.index)
      clearTimeout(stepCopyTimer.current)
      stepCopyTimer.current = setTimeout(() => setStepCopyIdx(-1), 1500)
      flash('copied')
    }
    if (typeof p.then !== 'function') return doneMark()
    p.then(doneMark, () => flash('error'))
  }

  useEffect(() => {
    const box = listRef.current
    if (!box) return
    if (cursor < 0) return
    const row = box.querySelector('[data-cursor="true"]') || box.querySelector('[data-active="true"]')
    if (!row || typeof row.scrollIntoView !== 'function') return
    const reduce = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    row.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
  }, [view.activeIndex, view.total, cursor, statusFilter])

  const label = t('title')
  const { total, done, activeCount, pendingCount, flaggedCount, steps, actionHeavy, outlinePhases, history, subagents, isSingleMode } = view
  const empty = total === 0
  const complete = !empty && done === total

  const evidence = view.evidence
  const hasResults = !empty || !!evidence
  const needsCheck = requiresReview(view)
  const warning=budgetWarning(view.monitor,prefs,view.pressure)
  useEffect(()=>{savedFeedback('');showDrawer('')},[sessionKey,view.turn])
  const reviewCountForSound = needsCheck && complete
  // Subtle Web Audio cues on genuine live transitions (opt-in, never fires on history/reload).
  useEffect(() => {
    const prev = prevCueStateRef.current
    const sameSession = prev.session === sessionKey
    if (prefs.soundEnabled && sameSession && !view.stale && !reviewCountForSound) {
      if (prev.running && !view.running && complete && !prev.stale) {
        playCue('completed')
      } else if (prev.running && view.interrupted && !prev.interrupted) {
        playCue('interrupted')
      } else if (prev.running && view.running && flaggedCount > prev.flagged) {
        playCue('blocked')
      }
    }
    prevCueStateRef.current = {
      running: view.running,
      stale: view.stale,
      complete,
      interrupted: view.interrupted,
      flagged: flaggedCount,
      session: sessionKey,
    }
  }, [prefs.soundEnabled, sessionKey, view.running, view.stale, view.interrupted, complete, flaggedCount, reviewCountForSound])
  const live = view.running && !view.stale
  const state = view.stale ? 'stale' : complete && needsCheck ? 'paused' : complete ? 'done' : view.running ? 'running' : view.interrupted ? 'paused' : 'idle'
  const statusKey = { pending: 'statusPending', in_progress: 'statusActive', completed: 'statusDone' }
  const copyLabel = copyState === 'copied' ? t('copied') : copyState === 'error' ? t('errorNotice') : tx('copyReport', '复制报告')
  const segmented = steps.length === total && total <= 20
  const elapsedText = formatDuration(view.elapsedMs)
  const etaText = formatDuration(view.etaMs)

  const focusOnly = prefs.focusOnly && !isSingleMode && !complete && live && !empty
  const reviewCount = flaggedCount + subagents.filter(sa => sa.status === 'failed').length
  const revealProblems = () => {
    updatePrefs({ focusOnly: false })
    setListViewMode('detail')
    setStatusFilter(flaggedCount ? 'flagged' : 'all')
    setSubagentsOpen(true)
    if (!flaggedCount) subRef.current?.scrollIntoView?.({ block: 'nearest' })
    setCursor(flaggedCount ? 0 : -1)
    setInspectedIdx(steps.find(st => st.flagged)?.index ?? -1)
  }
  const showingGroupedOutline = actionHeavy && outlinePhases.length > 0 && (listViewMode === 'auto' || listViewMode === 'outline')

  const selected = complete || (!flaggedCount && (statusFilter === 'flagged' || total < 3)) ? 'all' : statusFilter
  const filteredSteps = selected === 'all'
    ? steps
    : steps.filter(s => selected === 'flagged' ? s.flagged : s.status === selected)
  const safeCursor = filteredSteps.length > 0 ? Math.min(cursor, filteredSteps.length - 1) : -1

  const onListKey = event => {
    if (event.target && event.target !== event.currentTarget) return
    const key = event && event.key
    if (typeof key !== 'string') return
    if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Home' && key !== 'End' && key !== 'Enter' && key !== 'Escape' && key !== ' ') return
    if (typeof event.preventDefault === 'function') event.preventDefault()
    if (key === 'Escape') { setCursor(-1); setInspectedIdx(-1); return }
    if (key === 'Enter') {
      if (safeCursor >= 0 && filteredSteps[safeCursor]) onCopyStep(filteredSteps[safeCursor])
      return
    }
    if (key === ' ') {
      if (safeCursor >= 0 && filteredSteps[safeCursor]) {
        const targetIdx = filteredSteps[safeCursor].index
        setInspectedIdx(prev => (prev === targetIdx ? -1 : targetIdx))
      }
      return
    }
    if (filteredSteps.length === 0) return
    if (key === 'Home') setCursor(0)
    else if (key === 'End') setCursor(filteredSteps.length - 1)
    else if (key === 'ArrowDown') setCursor(Math.min(filteredSteps.length - 1, safeCursor + 1))
    else setCursor(Math.max(0, safeCursor - 1))
  }

  const onSegmentSelect = idx => {
    if (focusOnly) updatePrefs({ focusOnly: false })
    setListViewMode('detail')
    setStatusFilter('all')
    setCursor(idx)
    setInspectedIdx(prev => (prev === idx ? -1 : idx))
  }

  const focus = view.activeStep || view.nextPendingStep
  const hasFilters = !complete && !showingGroupedOutline && !focusOnly && (total >= 3 || flaggedCount > 0)
  const showFilters = hasFilters && (filtersOpen || selected !== 'all')
  const mainTitle = historyOpen ? t('historyTitle') : empty ? label
    : view.stale ? t('stateStale') : view.interrupted ? tx('stopped', '', { n: total - done })
    : complete && needsCheck ? t('reviewTitle')
    : complete ? (isSingleMode ? t('stateDone') : tx('doneTitle', '', { n: total }))
    : tx('activeTitle', '', { done, total })
  const subTitle = !empty && !historyOpen ? [
    view.source !== 'live' ? t('source_' + view.source) : '',
    live && !complete ? (activeCount > 1 ? tx('parallelActive', '', { n: activeCount }) : t('stateRunning')) : '',
    elapsedText,
  ].filter(Boolean).join('  ·  ') : ''

  const filterDefs = [
    { id: 'all', label: tx('filterAll', '全部'), count: total },
    ...(flaggedCount ? [{ id: 'flagged', label: t('needsReview'), count: flaggedCount }] : []),
    { id: 'in_progress', label: tx('filterActive', '进行中'), count: activeCount },
    { id: 'pending', label: tx('filterPending', '待开始'), count: pendingCount },
    { id: 'completed', label: tx('filterDone', '已完成'), count: done },
  ]

  const renderGroupedPhases = () => h('div', { className: 'pb-wp-phases' },
    h('p', { className: 'pb-wp-note' },
      h(PbWpInfoGlyph),
      h('span', null, tx('outlineGroupedHint', '已自动将 {total} 条细粒度动作归组为 {phases} 个清晰大纲阶段。', {
        total,
        phases: outlinePhases.length,
      }))),
    outlinePhases.map(ph => {
      const isOpen = expandedPhase === ph.index
      return h('div', {
        key: 'ph' + ph.index,
        className: 'pb-wp-phasecard',
        'data-status': ph.status,
        role:'button', tabIndex:0, 'aria-expanded': isOpen,
        onKeyDown: e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setExpandedPhase(isOpen ? -1 : ph.index)
          }
        },
        onClick: () => setExpandedPhase(prev => (prev === ph.index ? -1 : ph.index)),
      },
      h('div', { className: 'pb-wp-phasehead' },
        h('span', { className: 'pb-wp-node', 'aria-hidden': 'true' },
          ph.status === 'completed'
            ? h(CheckGlyph)
            : ph.status === 'in_progress'
              ? h(ActiveGlyph, { live })
              : String(ph.index + 1)),
        h('span', { className: 'pb-wp-phasetitle' }, ph.phaseName),
        h('span', { className: 'pb-wp-phasemeta' }, `${ph.done}/${ph.total}`)),
      h('p', { className: 'pb-wp-phasesum' }, ph.summary),
      isOpen
        ? h('ol', { className: 'pb-wp-phasesubs' },
          ph.steps.map(st => h('li', {
            key: 'sub' + st.index,
            className: 'pb-wp-phasesub',
            'data-status': st.status,
          }, `${st.index + 1}. ${st.title}`)))
        : null)
    }))

  const renderStepRow = (step, visiblePos) => {
    const isActive = step.status === 'in_progress'
    const isInspected = inspectedIdx === step.index
    const isCursor = visiblePos === safeCursor
    const stepElapsed = formatDuration(step.elapsedMs) || (step.status==='completed'&&step.elapsedMs>0?'<1s':'')


    return h('li', {
      key: 's' + step.index,
      className: 'pb-row pb-wp-step',
      'data-status': step.status,
      'data-active': isActive && live ? 'true' : 'false',
      'data-flagged': step.flagged ? 'true' : 'false',
      'data-cursor': isCursor ? 'true' : 'false',
      'data-expanded': isInspected ? 'true' : 'false',
      'aria-current': step.index === view.activeIndex ? 'step' : undefined,
      onClick: () => {
        setCursor(visiblePos)
        setInspectedIdx(prev => (prev === step.index ? -1 : step.index))
      },
    },
    h('span', { className: 'pb-wp-node', 'aria-hidden': 'true' },
      step.status === 'completed'
        ? h(CheckGlyph)
        : step.status === 'in_progress'
          ? h(ActiveGlyph, { live })
          : h(PendingGlyph)),
    h('div', { className: 'pb-wp-body' },
      h('div', { className: 'pb-wp-row-top' },
        h('p', { className: 'pb-wp-text' }, step.title),
        step.flagged && h('span', { className: 'pb-wp-flag-pill' }, t('needsReview')),
        stepElapsed && h('time', null, stepElapsed),
        h('span', { className: 'pb-expand', 'aria-hidden': true }, h(PanelIcon, { name: 'right' }))),
      h('span', { className: 'pb-wp-sr' }, t(statusKey[step.status])),
      step.detail && (isActive || isInspected) && h('p', { className: 'pb-wp-detail' }, step.detail),
      isInspected
        ? h('div', {
          className: 'pb-wp-inspector',
          onClick: event => { if (event && typeof event.stopPropagation === 'function') event.stopPropagation() },
        },
        h('span', { className: 'pb-wp-insp-label' }, [t('detailOriginal'), step.phaseLabelKey && t(step.phaseLabelKey)].filter(Boolean).join(' · ')),
        h('p', { className: 'pb-wp-insp-text' }, step.raw || step.title),
        h('div', { className: 'pb-wp-insp-foot' },
          h('span', null, tx('detailStepMeta', '第 {n} 步 / 共 {total} 步', { n: step.index + 1, total })),
          h('button', {
            type: 'button',
            className: 'pb-wp-btn pb-wp-btn-sm',
            'data-state': stepCopyIdx === step.index ? 'copied' : 'idle',
            onClick: () => onCopyStep(step),
          },
          h('span', { className: 'pb-wp-btn-ico', 'aria-hidden': 'true' },
            h(stepCopyIdx === step.index ? CopiedGlyph : CopyGlyph)),
          stepCopyIdx === step.index ? tx('copied', '已复制') : tx('copyStep', '复制此步'))))
        : null))
  }

  return h('section', {
    className: 'pb-panel pb-wp',
    'aria-label': label,
    'data-state': state,
    'data-source': view.source,
    'data-focus': String(focusOnly),
    'data-mode': view.mode,
    'data-running': String(view.running),
    'data-stale': String(view.stale),
  },
  h('style', null, (typeof CSS === 'string' ? CSS : '') + PB_WP_CSS),

  h('header', { className: 'pb-wp-head' },
    !empty && !historyOpen && h('span', { className: 'pb-wp-badge', 'data-tone': state, key: complete ? 'done' : state },
      h(StateMark, { state, percent: view.percent })),
    h('div', { className: 'pb-wp-heading' },
      h('h2', { className: 'pb-wp-title', 'aria-live':'polite' }, mainTitle),
      (subTitle || etaText || view.etaOverrun) && !historyOpen && h('div', { className: 'pb-wp-subline' }, subTitle,
        view.etaOverrun ? h('span', { className: 'pb-wp-eta-over' }, t('etaOverrun'))
          : etaText ? h('span', { className: 'pb-wp-eta' }, tx('etaPrefix', '', {eta:etaText})) : null)),
    h('div', { className: 'pb-wp-head-actions' },
      history.length > 0 && h('button', {
        type: 'button', className: 'pb-wp-btn pb-wp-histbtn', 'aria-expanded': String(historyOpen),
        'aria-label': historyOpen ? t('backToCurrent') : t('historyTitle'),
        title: historyOpen ? t('backToCurrent') : t('historyTitle') + ' · ' + history.length,
        onClick: () => { setHistoryOpen(!historyOpen); setCursor(-1); setInspectedIdx(-1) },
      }, h(PanelIcon, {name:'history'}), h('span', {className:'pb-history-caption'},
        historyOpen ? t('backToCurrent') : t('historyLabel') + ' ' + history.length)),
      !historyOpen && hasFilters && h('button', {
        type: 'button', className: 'pb-wp-btn', title:t('filterMenu'), 'aria-label':t('filterMenu'),
        'aria-expanded':showFilters, onClick: () => { setFiltersOpen(!showFilters); setStatusFilter('all'); setCursor(-1) },
      }, h(PanelIcon, {name:'filter'})),
      h('div', {className:'pb-options', ref:menuRef,
        onKeyDown: e => { if (e.key === 'Escape') { setMore(false); menuRef.current?.firstChild?.focus() } },
        onBlur:e => { if (!e.currentTarget.contains(e.relatedTarget)) setMore(false) }},
        h('button', { type:'button', className:'pb-wp-btn', title:t('more'), 'aria-label':t('more'),
          'aria-expanded':more, onClick:()=>setMore(!more) }, h(PanelIcon, {name:'more'})),
        more && h('div', {className:'pb-menu'},
          [['overview',tr('会话总览','Sessions')],['saved',tr('接续快照','Handoffs')]].map(([key,text])=>
            h('button',{key,type:'button',className:'pb-wp-btn',onClick:()=>{showDrawer(key);setMore(false)}},text)),
          !empty&&!view.stale&&!historyOpen&&h('button',{type:'button',className:'pb-wp-btn',onClick:()=>{
            savedFeedback(saveCard(view,t,goal,sessionKey)?tr('已保存到本机','Saved locally'):t('errorNotice'))
            setMore(false);showDrawer('saved')
          }},tr('保存本轮快照','Save this turn')),
          h('button', {type:'button', className:'pb-wp-btn', 'aria-pressed':prefs.soundEnabled, onClick:()=>{
            updatePrefs({soundEnabled:!prefs.soundEnabled})
            if (!prefs.soundEnabled) playCue('completed')
          }}, h(SoundGlyph,{enabled:prefs.soundEnabled}), t(prefs.soundEnabled ? 'soundOn' : 'soundOff')),
          hasResults && !historyOpen && h('button', {type:'button', className:'pb-wp-btn',
            onClick:onCopyJson, 'data-state':jsonCopyState, 'aria-label':t('copyJsonTitle')},
          h(CopyGlyph), jsonCopyState === 'copied' ? t('copied') : jsonCopyState === 'error' ? t('errorNotice') : t('copyJsonTitle')),
          !empty && !historyOpen && h('small',null,t('source_' + view.source)))))),

  drawer&&h('section',{className:'pb-drawer'},
    h('button',{type:'button',className:'pb-wp-btn',onClick:()=>showDrawer('')},'× '+tr('收起','Close')),
    drawer==='overview'?h(Overview,{id:sessionKey}):h('div',null,
      h('small',{role:'status'},savedMsg),h(SavedList,{t}))),
  !historyOpen&&(warning||view.activity)&&h('p',{className:'pb-wp-note'},[view.activity,warning].filter(Boolean).join(' · ')),
  reviewCount > 0 && !historyOpen && h('button', {
    type: 'button', className: 'pb-review', onClick: revealProblems, title: t('reviewStep'),
  }, h('strong', null, tx('attention', 'Review {n}', { n: reviewCount })),
    h('span', null, steps.find(st => st.flagged)?.raw || subagents.find(sa => sa.status === 'failed')?.title)),
  !historyOpen && view.quietMs >= 90000 && !complete && h('p', { className: 'pb-wp-note' },
    tx('quietPlan', '', { time: formatDuration(view.quietMs) })),

  // 2. Stale / Interrupted Notices
  view.stale && !empty && !historyOpen && h('p', { className: 'pb-wp-note' },
    h(PbWpInfoGlyph),
    h('span', null, tx('staleNotice', '当前展示的是上一轮任务大纲，本轮尚未生成新规划。'))),
  view.interrupted && !evidence && !empty && !historyOpen && h('p', { className: 'pb-wp-note pb-wp-note-warn' },
    h(PbWpInfoGlyph),
    h('span', null, tx('interruptedNotice', '本轮在任务未全部完成时已停止，可继续发消息接着推进。'))),

  !empty && !historyOpen && !complete && !isSingleMode && live &&
    h('div', {
      className: 'pb-wp-track',
      'data-mode': segmented ? 'seg' : 'bar',
      role: segmented ? 'group' : 'progressbar',
      'aria-label': label + ' ' + done + ' / ' + total,
      'aria-valuenow': segmented ? undefined : view.percent,
    },
    segmented
      ? steps.map((st, i) => h('button', {
        key: i,
        type: 'button',
        className: 'pb-wp-seg',
        'data-status': st.status,
        title: `${i + 1}. ${st.title}`,
        'aria-label': `${i + 1}. ${st.title}`,
        onClick: () => onSegmentSelect(i),
      }))
      : h('span', { className: 'pb-wp-track-fill', style: { width: view.percent + '%' } })),

  !empty && !historyOpen && focusOnly && focus && h('div', { className: 'pb-wp-focus' },
    h('p', { className: 'pb-wp-focus-title' }, focus.title),
    focus.detail && h('p', { className: 'pb-wp-focus-detail' }, focus.detail),
    view.activeSteps.slice(1).map(st => h('p', { key: st.index }, st.title)),
    (view.prevDoneStep || (view.activeStep && view.nextPendingStep)) && h('div', { className: 'pb-wp-relay' },
      view.prevDoneStep && h('div', { className: 'pb-wp-relay-item' },
        h('span', { className: 'pb-wp-relay-k' }, t('recentDone')),
        h('span', { className: 'pb-wp-relay-v', title: view.prevDoneStep.title }, view.prevDoneStep.title)),
      view.activeStep && view.nextPendingStep && h('div', { className: 'pb-wp-relay-item' },
        h('span', { className: 'pb-wp-relay-k' }, tx('nextPendingLabel', '下一步')),
        h('span', { className: 'pb-wp-relay-v', title: view.nextPendingStep.title }, view.nextPendingStep.title)))),

  // 5. Task Outline Workspace (with automatic Outline/Detail switch for action-heavy lists)
  !empty && !historyOpen && !focusOnly && h('div', { className: isSingleMode ? 'pb-wp-single' : 'pb-wp-workspace' },
    (actionHeavy || total >= KEY_HINT_FROM) && h('div', { className: 'pb-wp-listhead' },
      actionHeavy && outlinePhases.length > 0 && h('div', { className: 'pb-wp-segswitch', role: 'group' },
        h('button', {
          type: 'button',
          className: 'pb-wp-segopt',
          'data-active': showingGroupedOutline ? 'true' : 'false',
          onClick: () => setListViewMode('outline'),
        }, tx('viewOutline', '大纲')),
        h('button', {
          type: 'button',
          className: 'pb-wp-segopt',
          'data-active': !showingGroupedOutline ? 'true' : 'false',
          onClick: () => setListViewMode('detail'),
        }, tx('viewDetail', '明细'))),
      !showingGroupedOutline && total >= KEY_HINT_FROM && h('span', { className: 'pb-wp-kbd' },
        tx('keyHint', '↑↓ 选择 · 空格详情 · Enter 复制'))),
    showFilters && h('div', { className: 'pb-wp-filters', role: 'group', 'aria-label': tx('listTitle', '任务大纲') },
      filterDefs.map(fd => h('button', {
        key: fd.id,
        type: 'button',
        className: 'pb-wp-filter',
        'data-active': selected === fd.id ? 'true' : 'false',
        'aria-pressed': selected === fd.id ? 'true' : 'false',
        onClick: () => { setStatusFilter(fd.id); setCursor(-1) },
      },
      fd.label,
      h('span', { className: 'pb-wp-filter-n' }, fd.count)))),
    showingGroupedOutline
      ? renderGroupedPhases()
      : (filteredSteps.length === 0
        ? h('p', { className: 'pb-wp-filter-empty' }, tx('filterEmpty', '当前筛选下没有步骤。'))
        : h('ol', {
          className: 'pb-wp-list',
          ref: listRef,
          tabIndex: 0,
          onKeyDown: onListKey,
          onClick: event => {
            const box = event && event.currentTarget
            if (box && !event.target?.closest?.('button') && typeof box.focus === 'function') box.focus({ preventScroll: true })
          },
          'aria-label': tx('listTitle', '任务大纲'),
        },
        filteredSteps.map((step, pos) => renderStepRow(step, pos))))),

  // 5B. Collapsible Subagent / Teammate Collaboration Strip
  !historyOpen && prefs.subagentsEnabled && Array.isArray(subagents) && subagents.length > 0 && h('div', { className: 'pb-wp-subbox', ref: subRef },
    h('div', { className: 'pb-wp-subhead' },
      h('button', {
        type: 'button',
        className: 'pb-wp-subtoggle',
        'aria-expanded': subagentsOpen ? 'true' : 'false',
        onClick: () => setSubagentsOpen(v => !v),
      },
      h(ChevronGlyph, { open: subagentsOpen }),
      h('span', null, tx('subagentsTitle', '协作子任务'))),
      h('span', { className: 'pb-wp-submeta' }, (() => {
        const subRun = subagents.filter(s => s.status === 'in_progress').length
        const subDone = subagents.filter(s => s.status === 'completed').length
        return subRun > 0
          ? `${subDone}/${subagents.length} · ${tx('subagentsRunning', '{n} 个运行中', { n: subRun })}`
          : `${subDone}/${subagents.length}`
      })())),
    subagentsOpen && h('div', { className: 'pb-wp-sublist' },
      subagents.map((sa, idx) => h('div', {
        key: sa.id || String(idx),
        className: 'pb-wp-subrow',
        'data-status': sa.status,
      },
      h('span', { className: 'pb-wp-subdot', 'aria-hidden': 'true' }),
      h('span', { className: 'pb-wp-subtitle', title: sa.title }, sa.title),
      h('span', { className: 'pb-wp-substatus' },
        formatDuration(view.agents.find(a=>a.id===sa.id)?.elapsedMs)||null,' ',
        sa.status === 'completed'
          ? tx('subagentDone', '已完成')
          : (sa.status === 'failed' ? tx('subagentFailed', '异常') : tx('subagentRunning', '运行中'))))))),

  !historyOpen && evidence && h(EvidencePanel, { evidence, t, useChat:props.useChat, turn:view.turn, key: view.turn }),
  !historyOpen && view.monitor && h(Usage,{view}),
  !historyOpen && view.changes.length > 0 && h('details', { className: 'pb-changes' },
    h('summary', null, t('changes')),
    view.changes.map((change, index) => h('div', { key: index },
      h('time', null, new Date(change.at).toTimeString().slice(0, 8)),
      h('span', null, t(change.kind) + ' · ' + change.title)))),

  !historyOpen && hasResults && (!complete || needsCheck || evidence) && h('details', {
    className:'pb-resume', key:'resume-'+view.turn,
  }, h('summary',null,t('previewResume')),
    !goal && !view.stale && typeof props.useChat === 'function' && Number.isFinite(view.turn) &&
      h('button',{type:'button',className:'pb-wp-btn',onClick:()=>setImportTurn(view.turn)},t('importGoal')),
    importTurn !== null && importTurn === view.turn && !view.stale && typeof props.useChat === 'function' &&
      h(GoalImport,{useChat:props.useChat,turn:view.turn,onLoad:text=>{
        setNote({turn:view.turn,text,missing:!text})
        setImportTurn(null)
      }}),
    note.turn === view.turn && note.missing && h('small',null,t('noGoal')),
    h('input',{type:'text', maxLength:500, placeholder:t('goalNote'), 'aria-label':t('goalNote'), value:goal,
      onChange:event=>setNote({turn:view.turn,text:event.target.value})}),
    h('pre',null,handoffText(view,t,goal))),
  !historyOpen && hasResults && h('footer', { className:'pb-actions' },
    h('button', {type:'button', className:'pb-wp-btn', 'data-state':copyState, onClick:onCopyReport, title:copyLabel},
      h(copyState === 'copied' ? CopiedGlyph : CopyGlyph), copyLabel),
    !empty && !isSingleMode && live && !complete && h('button', {
      type:'button', className:'pb-wp-btn', 'aria-pressed':focusOnly,
      onClick:()=> updatePrefs({focusOnly:!focusOnly}),
    }, h(PanelIcon,{name:'focus'}), t(focusOnly ? 'fullMode' : 'focusMode')),
    (!complete || needsCheck || evidence) && h('button', {
      type:'button', className:'pb-wp-btn pb-handoff', onClick:copyHandoff,
      'aria-live':'polite', title:t('resumeHint'),
    }, handoff === 'idle' ? t('resume') : handoff === 'copied' ? t('copied') : t('errorNotice'))),

  // 6. Session History View
  historyOpen && h(HistoryView, { history, tx, t }),

  // 7. Empty Standby State
  !hasResults && !historyOpen && h('div', { className: 'pb-wp-empty' },
    h('span', { className: 'pb-wp-empty-ico', 'aria-hidden': 'true' }, h(BoardGlyph)),
    h('p', { className: 'pb-wp-empty-title' }, t(view.running ? 'waiting' : 'noPlan')),
    h('p', { className: 'pb-wp-empty-hint' }, t(view.running ? 'waitingHint' : 'emptyHint')),
    h('div', { className: 'pb-wp-ghost', 'aria-hidden': 'true' },
      [0, 1, 2].map(i => h('span', { key: i, className: 'pb-wp-ghost-row' }, h('i'), h('b'))))),

  // Screen reader live announcement
  h('span', { className: 'pb-wp-sr', role: 'status', 'aria-live': 'polite' },
    copyState === 'idle' ? '' : copyLabel))
}

function PanelEntry(props) {
  const sk = props && props.sessionId !== undefined ? String(props.sessionId) : ''
  return h(BoardBoundary, { sessionKey: sk }, h(BoardPanel, { ...props, key: sk }))
}
