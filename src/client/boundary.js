/* =====================================================================
 * Resilient Error Boundary
 * ===================================================================== */

class BoardBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { failed: false, detail: '', sessionKey: props && props.sessionKey ? props.sessionKey : '' }
  }

  static getDerivedStateFromError(error) {
    return {
      failed: true,
      detail: error && error.message ? String(error.message) : String(error),
    }
  }

  componentDidCatch(error) {
    try { console.warn('[progress-board]', error) } catch { /* optional */ }
  }

  render() {
    const currentKey = this.props && this.props.sessionKey ? this.props.sessionKey : ''
    if (this.state.failed && currentKey && currentKey !== this.state.sessionKey) {
      this.state = { failed: false, detail: '', sessionKey: currentKey }
    }
    if (!this.state.failed) return this.props.children
    const dict = preferChinese() ? DICT.zh : DICT.en
    return h('section', { className: 'pb-root pb-quiet', 'aria-label': dict.title },
      h('style', null, CSS),
      h('div', { className: 'pb-head' },
        h('span', { className: 'pb-lead' }, h(BoardGlyph)),
        h('span', { className: 'pb-title' }, dict.title),
        h('span', { className: 'pb-count' }, this.state.detail
          ? `${dict.errorNotice} · ${this.state.detail}`
          : dict.errorNotice),
        h('button', {
          type: 'button',
          className: 'pb-retry',
          onClick: () => {
            if (typeof this.setState === 'function') {
              this.setState({ failed: false, detail: '', sessionKey: currentKey })
            }
          },
        }, dict.retry)))
  }
}
