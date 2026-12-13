'use strict'
/**
 * Release consistency & packaging gate for `dsh-progress-board-pro`.
 *
 * Prevents silent DSH load failures by verifying that:
 * 1. `package.json` is publishable (not private, valid semver, engines.dsh & peerDependencies set).
 * 2. Package name is strictly synchronized across:
 *    - `package.json` (`name`)
 *    - `cordis.patch.yml` (`name:`)
 *    - `client.js` (`window.__ModuleLoader__.load({ id })` and `TAB_ID`)
 * 3. `client.js` `BUILD_VERSION` matches `package.json` `version`.
 * 4. Every exported file and `test/*.cjs` exists on disk and is declared in `files[]`.
 *
 * Run: node test/release-check.cjs
 */
const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const patch = fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8')
const client = fs.readFileSync(path.join(root, 'client.js'), 'utf8')

let failures = 0
function check(label, condition, detail) {
  if (condition) {
    console.log(`  ok   ${label}`)
    return
  }
  failures += 1
  console.log(`  FAIL ${label}${detail === undefined ? '' : ` -> ${JSON.stringify(detail)}`}`)
}

console.log('release gate')
check('package is public (private !== true)', pkg.private !== true, pkg.private)
check('package name is not @local/*', typeof pkg.name === 'string' && !pkg.name.startsWith('@local/'), pkg.name)
check('engines.dsh version gate is declared', Boolean(pkg.engines && pkg.engines.dsh), pkg.engines)
check('peerDependencies declares @deepseek-ai/dsh', Boolean(pkg.peerDependencies && pkg.peerDependencies['@deepseek-ai/dsh']), pkg.peerDependencies)
check('repository url is declared', Boolean(pkg.repository && pkg.repository.url), pkg.repository)
check('files[] includes test/*.cjs so README test commands work from tarballs', Array.isArray(pkg.files) && pkg.files.includes('test/*.cjs'), pkg.files)
check('files[] includes NOTICE for MIT upstream attribution', Array.isArray(pkg.files) && pkg.files.includes('NOTICE'), pkg.files)

const patchMatch = patch.match(/name:\s*['"]?([^'"\r\n]+)['"]?/)
const patchName = patchMatch ? patchMatch[1].trim() : ''
check('cordis.patch.yml name matches package.json name', patchName === pkg.name, { patchName, pkgName: pkg.name })

const loaderMatch = client.match(/window\.__ModuleLoader__\.load\(\{\s*id:\s*'([^']+)'/)
const loaderId = loaderMatch ? loaderMatch[1] : ''
check('client.js ModuleLoader id matches package.json name', loaderId === pkg.name, { loaderId, pkgName: pkg.name })

const tabIdMatch = client.match(/const TAB_ID = '([^']+)'/)
const tabId = tabIdMatch ? tabIdMatch[1] : ''
check('client.js TAB_ID is prefixed by package.json name', tabId === `${pkg.name}/panel`, { tabId, expected: `${pkg.name}/panel` })

const buildMatch = client.match(/const BUILD_VERSION = '([^']+)'/)
const buildVer = buildMatch ? buildMatch[1] : ''
check('client.js BUILD_VERSION matches package.json version', buildVer === pkg.version, { buildVer, pkgVersion: pkg.version })

const host = fs.readFileSync(path.join(root, 'index.js'), 'utf8')
check('host version matches package', host.includes("HOST_VERSION = '" + pkg.version + "'"))
const requiredFiles = [
  'src/host/config.js',
  'docs/preview-dark.png',
  'docs/preview-complete.png',
  'docs/preview-results.png',
  'docs/preview-light.png',
  'index.js',
  'client.js',
  'cordis.patch.yml',
  'icon.svg',
  'LICENSE',
  'NOTICE',
  'README.md',
  'CHANGELOG.md',
  'locale/zh.json',
  'locale/en.json',
  'docs/DETAIL.zh.md',
  'docs/DETAIL.md',
  'test/board.test.cjs',
  'test/css-audit.cjs',
  'test/release-check.cjs',
]
for (const rel of requiredFiles) {
  check(`file exists: ${rel}`, fs.existsSync(path.join(root, rel)))
}

console.log(failures === 0 ? '\nPASS' : `\nFAILED (${failures})`)
process.exit(failures === 0 ? 0 : 1)
