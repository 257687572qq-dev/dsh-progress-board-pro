/* =====================================================================
 * Inline SVG Glyphs
 * ===================================================================== */

function CopyGlyph() {
  return h('svg', {
    width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none',
    'aria-hidden': true, focusable: 'false',
  },
  h('rect', { x: 5.5, y: 5.5, width: 8, height: 8, rx: 2, stroke: 'currentColor', strokeWidth: 1.3 }),
  h('path', {
    d: 'M10.6 5.5V4.2c0-.9-.7-1.6-1.6-1.6H4.2c-.9 0-1.6.7-1.6 1.6v4.8c0 .9.7 1.6 1.6 1.6h1.3',
    stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round',
  }))
}

function CopiedGlyph() {
  return h('svg', {
    width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none',
    'aria-hidden': true, focusable: 'false',
  }, h('path', {
    d: 'M3.4 8.5l3 3 6.2-6.6',
    stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round',
  }))
}

function CheckGlyph() {
  return h('svg', {
    width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none',
    'aria-hidden': true, focusable: 'false',
  }, h('path', {
    d: 'M3.4 8.5l3 3 6.2-6.6',
    stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round',
  }))
}

function PendingGlyph() {
  return h('svg', {
    width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none',
    'aria-hidden': true, focusable: 'false',
  }, h('circle', { cx: 8, cy: 8, r: 5.4, stroke: 'currentColor', strokeWidth: 1.5 }))
}

function ActiveGlyph(props) {
  return h('span', {
    className: props.live ? 'pb-dot pb-dot-live' : 'pb-dot',
    'aria-hidden': true,
  })
}

function BoardGlyph() {
  return h('svg', {
    width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none',
    'aria-hidden': true, focusable: 'false',
  },
  h('rect', { x: 1.6, y: 1.6, width: 12.8, height: 12.8, rx: 3.6, stroke: 'currentColor', strokeWidth: 1.3, opacity: 0.78 }),
  h('path', { d: 'M4.7 8.2l2.1 2.1 4.5-4.7', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }))
}

function ChevronGlyph(props) {
  return h('svg', {
    width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none',
    'aria-hidden': true, focusable: 'false',
    style: { transform: props.open ? 'rotate(180deg)' : 'none', transition: 'transform .18s ease' },
  }, h('path', {
    d: 'M4 6.5L8 10.5l4-4',
    stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
  }))
}

function PbWpInfoGlyph() {
  return h('svg', {
    viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.5, strokeLinecap: 'round',
    width: 14, height: 14, 'aria-hidden': true, focusable: 'false',
  },
  h('circle', { cx: 8, cy: 8, r: 6.25 }),
  h('path', { d: 'M8 7.25v3.5M8 5.1v.01' }))
}

function SidebarGlyph() {
  return h('svg', {
    width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none',
    'aria-hidden': true, focusable: 'false',
  },
  h('rect', { x: 2, y: 2.5, width: 12, height: 11, rx: 2, stroke: 'currentColor', strokeWidth: 1.3 }),
  h('path', { d: 'M10 2.5v11', stroke: 'currentColor', strokeWidth: 1.3 }))
}

function ClockGlyph() {
  return h('svg', {
    width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none',
    'aria-hidden': true, focusable: 'false',
  },
  h('circle', { cx: 8, cy: 8, r: 6, stroke: 'currentColor', strokeWidth: 1.4 }),
  h('path', { d: 'M8 4.6V8l2.4 1.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
}

function SoundGlyph(props) {
  return h('svg', {
    width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none',
    'aria-hidden': true, focusable: 'false',
  },
  h('path', {
    d: 'M3 6.2h2.4L8.6 3.5v9l-3.2-2.7H3z',
    stroke: 'currentColor', strokeWidth: 1.35, strokeLinejoin: 'round',
  }),
  props.enabled
    ? h('path', {
      d: 'M10.8 5.6a3.2 3.2 0 0 1 0 4.8M12.5 3.9a5.6 5.6 0 0 1 0 8.2',
      stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round',
    })
    : h('path', {
      d: 'M11 6l3 4M14 6l-3 4',
      stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round',
    }))
}

function PanelIcon({ name }) {
  const paths = {
    history: 'M3 11a9 9 0 1 1 2.6 7.4M3 5.5V11h5.5M12 7.5V12l3.3 2.2',
    more: 'M5 12h.01 M12 12h.01 M19 12h.01',
    filter: 'M3 6h18M6 12h12M9 18h6',
    right: 'M9 6l6 6-6 6',
    focus: 'M4 9V5h4M16 5h4v4M20 15v4h-4M8 19H4v-4M10 12h4',
  }
  return h('svg', { width: 17, height: 17, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: name === 'more' ? 3.4 : 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    h('path', { d: paths[name] }))
}

function StateMark({ state, percent }) {
  const done = state === 'done'
  return h('svg', { width: 30, height: 30, viewBox: '0 0 32 32', fill: 'none', 'aria-hidden':true },
    h('circle', { cx:16, cy:16, r:13, fill:'currentColor', opacity:done ? .1 : .06 }),
    h('circle', { cx:16, cy:16, r:13, stroke:'currentColor', strokeWidth:2, opacity:done ? .9 : .18 }),
    !done && percent > 0 && h('circle', { cx:16, cy:16, r:13, stroke:'currentColor', strokeWidth:2.5,
      transform:'rotate(-90 16 16)', strokeLinecap:'round', pathLength:100, strokeDasharray:percent+' 100' }),
    h('path', { d: done ? 'M10.5 16l3.6 3.7 7.6-7.7' : state === 'paused' ? 'M13 12v8M19 12v8' : 'M16 10v6l4 2',
      stroke:'currentColor', strokeWidth:2.2, strokeLinecap:'round', strokeLinejoin:'round' }))
}
