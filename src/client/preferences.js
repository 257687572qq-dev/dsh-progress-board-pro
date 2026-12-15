const PREF_LISTENERS = new Set()

function readClientPrefs() {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_PREFS }
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return { ...DEFAULT_PREFS }
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_PREFS }
    return {
      notifications: parsed.notifications === true,
      autoSave: parsed.autoSave === true,
      tokenLimit: Number.isSafeInteger(parsed.tokenLimit) && parsed.tokenLimit>0 ? parsed.tokenLimit : 0,
      focusOnly: parsed.focusOnly === true,
      dockEnabled: typeof parsed.dockEnabled === 'boolean' ? parsed.dockEnabled : DEFAULT_PREFS.dockEnabled,
      showPrevious: typeof parsed.showPrevious === 'boolean' ? parsed.showPrevious : DEFAULT_PREFS.showPrevious,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : DEFAULT_PREFS.soundEnabled,
      subagentsEnabled: typeof parsed.subagentsEnabled === 'boolean' ? parsed.subagentsEnabled : DEFAULT_PREFS.subagentsEnabled,
      autoGroupActions: typeof parsed.autoGroupActions === 'boolean' ? parsed.autoGroupActions : DEFAULT_PREFS.autoGroupActions,
    }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

function writeClientPrefs(patch) {
  const next = { ...readClientPrefs(), ...(patch && typeof patch === 'object' ? patch : {}) }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next))
    }
  } catch { /* ignore quota errors */ }
  for (const listener of PREF_LISTENERS) {
    try { listener(next) } catch { /* ignore */ }
  }
  return next
}

function useClientPrefs() {
  const [prefs, setPrefs] = useState(readClientPrefs)
  useEffect(() => {
    const onUpdate = next => setPrefs(next)
    PREF_LISTENERS.add(onUpdate)
    const onStorage = event => {
      if (event && event.key && event.key !== PREFS_KEY) return
      setPrefs(readClientPrefs())
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('storage', onStorage)
    }
    return () => {
      PREF_LISTENERS.delete(onUpdate)
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('storage', onStorage)
      }
    }
  }, [])
  return [prefs, writeClientPrefs]
}

/**
 * Zero-dependency subtle Web Audio synthesizer for live turn cues.
 * Supports 'completed' | 'interrupted' | 'blocked'. Silently no-ops
 * when Web Audio is unavailable or blocked by autoplay policy.
 */
function playCue(kind) {
  try {
    if (typeof window === 'undefined') return false
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (typeof AudioCtx !== 'function') return false
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const sequences = {
      completed: [
        { freq: 523.25, offset: 0, dur: 0.11, gain: 0.05 },
        { freq: 659.25, offset: 0.08, dur: 0.12, gain: 0.05 },
        { freq: 783.99, offset: 0.16, dur: 0.18, gain: 0.055 },
      ],
      interrupted: [
        { freq: 392.0, offset: 0, dur: 0.13, gain: 0.05 },
        { freq: 311.13, offset: 0.11, dur: 0.18, gain: 0.045 },
      ],
      blocked: [
        { freq: 440.0, offset: 0, dur: 0.1, gain: 0.05 },
        { freq: 349.23, offset: 0.13, dur: 0.14, gain: 0.05 },
      ],
    }
    const notes = sequences[kind] || sequences.completed
    let maxEnd = 0
    for (let i = 0; i < notes.length; i += 1) {
      const n = notes[i]
      const osc = ctx.createOscillator()
      const amp = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(n.freq, now + n.offset)
      amp.gain.setValueAtTime(0.0001, now + n.offset)
      amp.gain.exponentialRampToValueAtTime(n.gain, now + n.offset + 0.015)
      amp.gain.exponentialRampToValueAtTime(0.0001, now + n.offset + n.dur)
      osc.connect(amp)
      amp.connect(ctx.destination)
      osc.start(now + n.offset)
      osc.stop(now + n.offset + n.dur + 0.02)
      if (n.offset + n.dur > maxEnd) maxEnd = n.offset + n.dur
    }
    if (typeof ctx.close === 'function') {
      setTimeout(() => { try { ctx.close() } catch { /* ignore */ } }, Math.ceil((maxEnd + 0.15) * 1000))
    }
    return true
  } catch {
    return false
  }
}

function readCollapsedPref() {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_COLLAPSED
    const v = localStorage.getItem(COLLAPSED_KEY)
    if (v === '1') return true
    if (v === '0') return false
    return DEFAULT_COLLAPSED
  } catch {
    return DEFAULT_COLLAPSED
  }
}

function writeCollapsedPref(collapsed) {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0')
  } catch { /* ignore */ }
}
