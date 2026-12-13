/* =====================================================================
 * Surface 2: Right Sidebar Workbench (`BoardPanel` & `HistoryView`)
 * ===================================================================== */

function HistoryView(props) {
  const history = Array.isArray(props.history) ? props.history : EMPTY
  const tx = props.tx
  const t = props.t || (key => tx(key, fallbackT(key)))
  const [copiedRound, setCopiedRound] = useState(-1)
  const [expandedMap, setExpandedMap] = useState({})
  const timerRef = useRef(0)

  useEffect(() => () => clearTimeout(timerRef.current), [])

  if (history.length === 0) {
    return h('div', { className: 'pb-wp-hist' },
      h('p', { className: 'pb-wp-note' }, h(PbWpInfoGlyph),
        h('span', null, tx('historyEmpty', '还没有历史大纲。'))))
  }

  const onCopyRound = (items, r) => {
    const p = copyText(planMarkdown(items, t))
    if (!p) return
    const markCopied = () => {
      setCopiedRound(r)
      clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => setCopiedRound(-1), 1500)
    }
    if (typeof p.then === 'function') p.then(markCopied, () => {})
    else markCopied()
  }

  return h('div', { className: 'pb-wp-hist' },
    history.map((round, r) => {
      const items = Array.isArray(round && round.items) ? round.items : EMPTY
      const rs = summarizeRound(items, t)
      const collapsible = rs.steps.length > 6
      const isOpen = !collapsible || expandedMap[r] === true
      const visibleSteps = isOpen ? rs.steps : rs.steps.slice(0, 4)

      return h('section', { key: 'r' + r, className: 'pb-wp-histcard' },
        h('div', { className: 'pb-wp-histhead' },
          h('div', { className: 'pb-wp-histhead-left' },
            h('span', { className: 'pb-wp-histtitle' }, tx('historyRound', '上 {n} 轮', { n: r + 1 })),
            h('span', { className: 'pb-wp-histmeta' }, rs.done + ' / ' + rs.total),
            h('span', { className: 'pb-wp-histpct' }, rs.percent + '%')),
          h('button', {
            type: 'button',
            className: 'pb-wp-btn pb-wp-btn-sm',
            'data-state': copiedRound === r ? 'copied' : 'idle',
            'aria-label': copiedRound === r ? tx('copied', '已复制') : tx('copyRound', '复制本轮'),
            onClick: () => onCopyRound(items, r),
          },
          h('span', { className: 'pb-wp-btn-ico', 'aria-hidden': true },
            h(copiedRound === r ? CopiedGlyph : CopyGlyph)),
          h('span', { className: 'pb-wp-btn-txt' },
            copiedRound === r ? tx('copied', '已复制') : tx('copyRound', '复制本轮')))),
        rs.theme ? h('p', { className: 'pb-wp-histtheme' }, rs.theme) : null,
        h('span', { className: 'pb-wp-histbar', 'aria-hidden': 'true' },
          h('i', { style: { width: rs.percent + '%' } })),
        h('ol', { className: 'pb-wp-list pb-wp-histlist' },
          visibleSteps.map((step, i) => h('li', {
            key: 'h' + i,
            className: 'pb-row pb-wp-step',
            'data-status': step.status,
            'data-active': 'false',
          },
          h('span', { className: 'pb-wp-node', 'aria-hidden': 'true' },
            step.status === 'completed' ? h(CheckGlyph) : String(i + 1)),
          h('div', { className: 'pb-wp-body' },
            h('p', { className: 'pb-wp-text' }, step.title))))),
        collapsible
          ? h('button', {
            type: 'button',
            className: 'pb-wp-btn pb-wp-btn-sm',
            onClick: () => setExpandedMap(prev => ({ ...prev, [r]: !isOpen })),
          }, isOpen ? tx('hideSteps', '收起步骤') : `${tx('showSteps', '展开步骤')} (${rs.steps.length})`)
          : null)
    }))
}
