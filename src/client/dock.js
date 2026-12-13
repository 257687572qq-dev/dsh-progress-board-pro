/* =====================================================================
 * Surface 1: Composer Dock (`ProgressBoard`) — Lightweight Outline Radar
 * ===================================================================== */

function ProgressBoard(props) {
  const t = makeT(props)
  const [prefs] = useClientPrefs()
  const view = useWorkProgress(props, t, prefs)
  const noteRef = useRef(null)
  const listRef = useRef(null)
  const [open, setOpen] = useState(() => !readCollapsedPref())
  const [copied, setCopied] = useState(false)
  const copyTimerRef = useRef(null)

  useEffect(() => () => {
    if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
  }, [])

  useEffect(() => {
    const container = listRef.current
    if (!container || !open) return
    const row = container.querySelector('[data-active="true"]')
    if (!row) return
    const top = row.offsetTop
    const bottom = top + row.offsetHeight
    if (top < container.scrollTop) container.scrollTop = top
    else if (bottom > container.scrollTop + container.clientHeight) {
      container.scrollTop = bottom - container.clientHeight
    }
  }, [view.activeIndex, view.total, open])

  if (!prefs.dockEnabled) return null

  const { shown, steps, actionHeavy, outlinePhases, total, done, activeItem, activeStep, running, blank, stale, percent, isSingleMode } = view
  const quiet = total === 0 && !running
  const complete = total > 0 && done === total
  const label = t('title')
  const doneLabel = t('statusDone')

  if (quiet) {
    if (blank) return null
    return h('section', { className: 'pb-root pb-quiet', 'aria-label': label },
      h('style', null, CSS),
      h('div', { className: 'pb-head' },
        h('span', { className: 'pb-lead' }, h(BoardGlyph)),
        h('span', { className: 'pb-title' }, label),
        h('span', { className: 'pb-count' }, t('noPlan'))))
  }

  const statusKey = { pending: 'statusPending', in_progress: 'statusActive', completed: 'statusDone' }

  const singleTitle = isSingleMode && steps[0] && steps[0].title
    ? steps[0].title
    : (complete ? t('singleDoneTitle') : t('singleDefaultTitle'))

  let summary = ''
  if (isSingleMode) {
    summary = complete
      ? formatCopy(t, 'dockSingleDone', '已完成 · {task}', { task: clip(singleTitle, COMPACT_LIMIT) })
      : formatCopy(t, 'dockSingleRunning', '单步 · {task}', { task: clip(singleTitle, COMPACT_LIMIT) })
  } else if (total > 0) {
    const compactTask = !open && running && activeStep
      ? ` · ${clip(activeStep.title, COMPACT_LIMIT)}`
      : (!open && complete ? ` · ${t('stateDone')}` : '')
    summary = `${done}/${total}${compactTask}`
  } else {
    summary = t('working')
  }

  if (view.source === 'waiting') summary = t('waiting')
  else if (view.flaggedCount) summary = formatCopy(t, 'attention', 'Review {n}', { n: view.flaggedCount }) + ' · ' + clip(steps.find(step => step.flagged).raw, COMPACT_LIMIT)
  else if (view.interrupted) summary = formatCopy(t, 'stopped', 'Stopped', { n: total - done })
  else if (view.source === 'buffered') summary = t('source_buffered') + ' · ' + summary

  if (complete && requiresReview(view)) summary = t('reviewTitle')
  const barText = total > 0 ? `${done}/${total} · ${doneLabel}` : t('working')

  const copyOutline = () => {
    const written = copyText(planMarkdown(shown, t))
    const notify = value => {
      setCopied(value)
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopied(false), 1600)
    }
    if (!written) return notify('error')
    written.then(() => notify(true), () => notify('error'))
  }

  const copyButton = total > 0 && open
    ? h('button', {
      type: 'button',
      className: 'pb-copy',
      'aria-label': copied === 'error' ? t('errorNotice') : copied ? t('copied') : t('copy'),
      title: copied === 'error' ? t('errorNotice') : copied ? t('copied') : t('copy'),
      onClick: copyOutline,
    }, copied === 'error' ? '!' : copied ? h(CopiedGlyph) : h(CopyGlyph))
    : null

  const openSidebarButton = typeof openSidebarTab === 'function'
    ? h('button', {
      type: 'button',
      className: 'pb-copy',
      'aria-label': t('openSidebar'),
      title: t('openSidebar'),
      onClick: () => {
        try { openSidebarTab(TAB_KIND) } catch { /* host optional */ }
      },
    }, h(SidebarGlyph))
    : null

  const head = h('div', { className: 'pb-head' },
    h('button', {
      type: 'button',
      className: 'pb-toggle',
      'aria-expanded': open,
      'aria-label': open ? t('collapse') : t('expand'),
      onClick: () => setOpen(value => {
        const next = !value
        writeCollapsedPref(!next)
        return next
      }),
    },
    h('span', { className: 'pb-lead' }, h(BoardGlyph)),
    h('span', { className: 'pb-title' }, label),
    isSingleMode && !stale ? h('span', { className: 'pb-single-pill' }, t('singleBadge')) : null,
    stale ? h('span', { className: 'pb-stale' }, t('previous')) : null,
    h('span', {
      className: 'pb-count',
      'aria-live': 'polite',
      'aria-atomic': 'true',
    }, summary),
    h('span', { className: 'pb-chev' }, h(ChevronGlyph, { open }))),
  openSidebarButton,
  copyButton)

  const bar = h('div', {
    className: 'pb-bar',
    role: 'progressbar',
    'aria-label': label,
    'aria-valuemin': 0,
    'aria-valuemax': total > 0 ? total : 100,
    'aria-valuenow': total > 0 ? done : undefined,
    'aria-valuetext': barText,
  },
  total > 0 ? h('div', {
    className: complete ? 'pb-fill pb-fill-done' : 'pb-fill',
    style: { width: `${percent}%` },
  }) : null,
  !stale && running && (activeItem || total === 0)
    ? h('div', {
      className: 'pb-live',
      style: total > 0
        ? { left: `${(done / total) * 100}%`, width: `${Math.max(100 / total, 6)}%` }
        : { left: '0%', width: '100%' },
    })
    : null)

  // In the composer dock, if a list is action-heavy (6+ granular actions),
  // render the crisp grouped outline phases so the dock always stays clean!
  const dockRows = actionHeavy && outlinePhases.length > 0
    ? outlinePhases.map((ph, idx) => ({
      key: `p${idx}:${ph.key}`,
      ordinal: String(idx + 1),
      title: `${ph.phaseName} · ${ph.summary}`,
      detail: `${ph.done}/${ph.total}`,
      status: ph.status,
      active: ph.status === 'in_progress',
      flagged: ph.flagged > 0 && ph.status !== 'completed',
    }))
    : steps.map((step, index) => ({
      key: `${index}:${step.raw}`,
      ordinal: String(index + 1),
      title: step.title,
      detail: step.detail,
      status: step.status,
      active: step.status === 'in_progress',
      flagged: step.flagged,
    }))

  const stepList = total > 1 && open
    ? h('ul', { className: 'pb-steps', ref: listRef },
      dockRows.map(row => {
        const live = row.active && running && !stale
        return h('li', {
          key: row.key,
          className: 'pb-step',
          'data-status': row.status,
          'data-active': row.active ? 'true' : undefined,
          'data-flagged': row.flagged ? 'true' : undefined,
        },
        h('div', { className: 'pb-step-main' },
          h('span', { className: 'pb-ordinal', 'aria-hidden': true }, row.ordinal),
          h('span', { className: 'pb-mark' },
            row.status === 'completed'
              ? h(CheckGlyph)
              : row.active ? h(ActiveGlyph, { live }) : h(PendingGlyph)),
          h('span', { className: 'pb-label-wrap' },
            h('span', { className: 'pb-label' }, row.title),
            row.detail ? h('span', { className: 'pb-subdetail' }, row.detail) : null),
          live
            ? h('span', { className: 'pb-chip' }, t('statusActive'))
            : h('span', { className: 'pb-sr' }, t(statusKey[row.status] || 'statusPending'))))
      }))
    : null

  let taskLine = ''
  if (isSingleMode) {
    taskLine = complete ? singleTitle : (running ? singleTitle : t('idleLine'))
  } else if (complete && !running) {
    taskLine = formatCopy(t, 'dockAllDone', '全部 {total} 项任务已完成', { total })
  } else if (!running) {
    taskLine = t('idleLine')
  } else if (activeStep) {
    taskLine = activeStep.title
  } else if (view.nextPendingStep) {
    taskLine = formatCopy(t, 'nextUpStep', '待执行 · 第 {n}/{total} 步', {
      n: view.nextPendingStep.index + 1,
      total,
    }) + ' · ' + view.nextPendingStep.title
  } else {
    taskLine = t('thinkingNow')
  }

  if (complete && requiresReview(view)) taskLine = evidenceAdvice(view.evidence,t) || t('needsReview')
  const note = open && total > 0
    ? h('div', { className: 'pb-note' },
      h('div', { className: 'pb-note-body', ref: noteRef },
        h('div', { className: 'pb-line pb-line-strong pb-line-run' },
          running && !complete ? h('span', { className: 'pb-note-live', 'aria-hidden': true }) : null,
          h('span', { className: 'pb-line-text' }, taskLine))))
    : null

  return h('section', {
    className: 'pb-root',
    'aria-label': label,
    'data-mode': view.mode,
  },
  h('style', null, CSS),
  head,
  bar,
  stepList,
  note)
}

function BoardEntry(props) {
  const sk = props && props.sessionId !== undefined ? String(props.sessionId) : ''
  return h(BoardBoundary, { sessionKey: sk }, h(ProgressBoard, { ...props, key: sk }))
}
