'use strict'
// Fails when client.js ships a stylesheet class no element ever carries.
// Run: node test/css-audit.cjs
const fs = require('fs')
const path = require('path')

const file = path.join(__dirname, '..', 'client.js')
const source = fs.readFileSync(file, 'utf8')

/** The text of one `const NAME = \`...\`` stylesheet, or ''. */
const TICK = String.fromCharCode(96)
function stylesheet(name) {
  const marker = 'const ' + name + ' = ' + TICK
  const start = source.indexOf(marker)
  if (start < 0) return { from: -1, to: -1, text: '' }
  const from = start + marker.length
  const close = new RegExp('\\n[ \\t]*' + TICK).exec(source.slice(from))
  if (close === null) return { from: -1, to: -1, text: '' }
  const to = from + close.index
  return { from, to, text: source.slice(from, to) }
}

const sheets = ['CSS', 'PB_WP_CSS'].map(stylesheet)
const css = sheets.map((sheet) => sheet.text).join('\n')

// Markup: every class token written in a className value, so a class composed
// inside a quoted string is still counted. Stylesheet text is blanked first.
let code = ''
let cursorAt = 0
for (const sheet of sheets.slice().sort((a, b) => a.from - b.from)) {
  if (sheet.from < 0) continue
  code += source.slice(cursorAt, sheet.from)
  cursorAt = sheet.to
}
code += source.slice(cursorAt)

const markup = new Set()
for (const match of code.matchAll(/'([^'\\\n]*)'/g)) {
  for (const token of match[1].split(/\s+/)) {
    if (token.startsWith('pb-')) markup.add(token)
  }
}

const styled = new Map()
for (const match of css.matchAll(/\.([A-Za-z][\w-]*)/g)) {
  styled.set(match[1], (styled.get(match[1]) || 0) + 1)
}

const unused = [...styled.keys()].filter((name) => !markup.has(name)).sort()
console.log(
  'markup classes: ' + markup.size + ', stylesheet classes: ' + styled.size,
)
if (unused.length === 0) {
  console.log('no unused stylesheet classes')
  process.exit(0)
}
console.log('stylesheet classes no element carries:')
for (const name of unused) {
  console.log('  .' + name + ' (' + styled.get(name) + ' rule' + (styled.get(name) > 1 ? 's' : '') + ')')
}
process.exit(1)
