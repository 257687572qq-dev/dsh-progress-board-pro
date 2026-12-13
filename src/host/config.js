import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const DEFAULT_CONFIG = Object.freeze({
  outlinePolicy: true,
  guardEnabled: true,
  rescueMissingOutline: true,
  rescueCallThreshold: 2,
  stepThreshold: 2,
  callThreshold: 4,
})

function positiveInteger(value, fallback, max = 100) {
  const num = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  return Number.isInteger(num) && num >= 1 && num <= max ? num : fallback
}

function boolOr(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

export function normalizeConfig(raw = {}, base = DEFAULT_CONFIG) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const ref = base && typeof base === 'object' ? base : DEFAULT_CONFIG
  return {
    outlinePolicy: boolOr(src.outlinePolicy, boolOr(ref.outlinePolicy, DEFAULT_CONFIG.outlinePolicy)),
    guardEnabled: boolOr(src.guardEnabled, boolOr(ref.guardEnabled, DEFAULT_CONFIG.guardEnabled)),
    rescueMissingOutline: boolOr(src.rescueMissingOutline, boolOr(ref.rescueMissingOutline, DEFAULT_CONFIG.rescueMissingOutline)),
    rescueCallThreshold: positiveInteger(src.rescueCallThreshold, positiveInteger(ref.rescueCallThreshold, DEFAULT_CONFIG.rescueCallThreshold), 20),
    stepThreshold: positiveInteger(src.stepThreshold, positiveInteger(ref.stepThreshold, DEFAULT_CONFIG.stepThreshold), 50),
    callThreshold: positiveInteger(src.callThreshold, positiveInteger(ref.callThreshold, DEFAULT_CONFIG.callThreshold), 100),
  }
}

function resolveSettingsPath(rawConfig) {
  if (rawConfig && typeof rawConfig.settingsFile === 'string' && rawConfig.settingsFile.trim()) {
    return rawConfig.settingsFile.trim()
  }
  if (rawConfig?.persistConfig === false || process.env.DSH_PROGRESS_BOARD_NO_DISK === '1') {
    return null
  }
  const dshHome = process.env.DSH_HOME && process.env.DSH_HOME.trim()
    ? process.env.DSH_HOME.trim()
    : path.join(os.homedir(), '.dsh')
  return path.join(dshHome, 'progress-board-settings.json')
}

export function createConfigStore(rawConfig = {}, allowDisk = true) {
  const baseDefaults = normalizeConfig(rawConfig, DEFAULT_CONFIG)
  const filePath = allowDisk ? resolveSettingsPath(rawConfig) : null
  let current = { ...baseDefaults }

  if (filePath) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'))
        current = normalizeConfig(parsed, baseDefaults)
      }
    } catch {
      // Ignore corrupt or unreadable user settings file; fall back to defaults.
    }
  }

  // Commit to memory only after successful replacement, so a failed save
  // leaves both the previous file and the effective policy intact.
  function commit(next, reset = false) {
    if (filePath) {
      if (reset) {
        fs.rmSync(filePath, { force: true })
      } else {
        fs.mkdirSync(path.dirname(filePath), { recursive: true })
        const tmp = filePath + '.' + process.pid + '.' + Date.now() + '.tmp'
        try {
          fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
          fs.renameSync(tmp, filePath)
        } finally {
          try { fs.rmSync(tmp, { force: true }) } catch { /* best effort */ }
        }
      }
    }
    current = next
    return { ...current }
  }

  return {
    get: () => ({ ...current }),
    defaults: () => ({ ...baseDefaults }),
    persistent: Boolean(filePath),
    update(patch) {
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new TypeError('Invalid settings')
      return commit(normalizeConfig(patch, current))
    },
    reset: () => commit({ ...baseDefaults }, true),
  }
}
