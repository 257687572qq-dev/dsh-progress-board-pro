function buildExecutiveSummary(view, t) {
  const tx = (k, fb, vars) => formatCopy(t, k, fb, vars)
  const { total, done, activeCount, pendingCount, activeStep, nextPendingStep, stale, running, isSingleMode } = view
  const complete = total > 0 && done === total

  if (total === 0) {
    return { headline: t('noPlan'), subline: t('emptyHint') }
  }

  if (stale) return { headline: tx('execStale', 'Previous {done}/{total}', { done, total }), subline: t('source_' + view.source) }
  if (view.interrupted) return { headline: tx('stopped', 'Stopped', { n: total - done }), subline: t('resumeHint') }
  if (isSingleMode) {
    const step = view.steps[0]
    const displayTask = step && step.title
      ? clip(step.title, 34)
      : (complete ? t('singleDoneTitle') : t('singleDefaultTitle'))
    return {
      headline: complete
        ? tx('execSingleDone', '已完成：{task}', { task: displayTask })
        : tx('execSingleRunning', '正在推进：{task}', { task: displayTask }),
      subline: complete ? t('singleDoneHint') : t('singleRunningHint'),
    }
  }

  const countsLine = tx('execSublineCounts', '已完成 {done} · 进行中 {active} · 待开始 {pending}', {
    done,
    active: activeCount,
    pending: pendingCount,
  })

  if (complete) {
    return {
      headline: tx('execMultiDone', '本轮 {total} 项任务大纲已全部完成', { total }),
      subline: countsLine,
    }
  }

  if (running && activeStep) {
    return {
      headline: tx('execMultiRunning', '正推进第 {n}/{total} 步：{task}', {
        n: activeStep.index + 1,
        total,
        task: clip(activeStep.title, 24),
      }),
      subline: countsLine,
    }
  }

  if (running && nextPendingStep) {
    return {
      headline: tx('execMultiBetween', '已完成 {done}/{total} 步，下一步：{task}', {
        done,
        total,
        task: clip(nextPendingStep.title, 24),
      }),
      subline: countsLine,
    }
  }

  return {
    headline: tx('execMultiIdlePartial', '已完成 {done}/{total} 步，尚余 {remaining} 步待处理', {
      done,
      total,
      remaining: total - done,
    }),
    subline: countsLine,
  }
}

function planMarkdown(shown, t) {
  return shown
    .map((item, index) => {
      const text = cleanSpaces(item && item.content) || t('singleDefaultTitle')
      const status = normalizeStatus(item && item.status)
      const mark = status === 'completed' ? 'x' : ' '
      const note = status === 'in_progress' ? ` (${t('statusActive')})` : ''
      return `${index + 1}. [${mark}] ${text}${note}`
    })
    .join('\n')
}

function planReportMarkdown(view, t) {
  const exec = buildExecutiveSummary(view, t)
  if (requiresReview(view) && view.total && view.done === view.total) exec.headline = t('reviewTitle')
  return [
    !view.total ? t("outcomes") : `### ${t('title')} (${view.done}/${view.total} · ${view.percent}%)`,
    !view.total ? t("checkPlan") : `> ${t("source_" + view.source)} · ${exec.headline}`,
    '',
    planMarkdown(view.shown, t),
    ...evidenceLines(view.evidence,t),
  ].join('\n')
}

function handoffText(view, t, goal = '') {
  const lines = [t('resumeStart')]
  if (goal.trim()) lines.push(t('goalTitle') + ' · ' + goal.trim())
  if (view.total) lines.push(t('source_' + view.source) + ' · ' + view.done + '/' + view.total)
  const flagged = view.steps.filter(step => step.flagged)
  const failed = view.subagents.filter(agent => agent.status === 'failed')
  if (flagged.length || failed.length) {
    lines.push('', t('needsReview'), ...flagged.map(step => '- ' + step.raw), ...failed.map(agent => '- ' + agent.title))
  }
  if (view.total) lines.push('', planMarkdown(view.shown, t))
  lines.push(...evidenceLines(view.evidence,t,false))
  const next = flagged[0]?.raw || failed[0]?.title || view.activeStep?.raw || view.nextPendingStep?.raw
  const advice = evidenceAdvice(view.evidence,t)
  lines.push('', t('nextAction'), advice || next || t(view.total ? 'verifyDone' : 'checkPlan'))
  if (advice && next) lines.push(next)
  return lines.join('\n')
}

function planJsonSnapshot(view, sessionId, t) {
  const exec = buildExecutiveSummary(view, t)
  if (requiresReview(view) && view.total && view.done === view.total) exec.headline = t('reviewTitle')
  return JSON.stringify({
    version: BUILD_VERSION,
    sessionId: sessionId || null,
    exportedAt: new Date().toISOString(),
    mode: view.mode,
    source: view.source,
    running: view.running,
    lastObservedChange: view.updatedAt ? new Date(view.updatedAt).toISOString() : null,
    subagents: view.subagents,
    reportedUsage:view.monitor?.usage||null,
    contextPercent:view.pressure??null,
    recentChanges: view.changes,
    evidence: view.evidence || null,
    stale: view.stale,
    interrupted: view.interrupted,
    actionHeavy: view.actionHeavy,
    summary: exec.headline,
    metrics: {
      total: view.total,
      done: view.done,
      active: view.activeCount,
      pending: view.pendingCount,
      flagged: view.flaggedCount,
      percent: view.percent,
      elapsedMs: view.elapsedMs,
    },
    steps: view.steps.map(st => ({
      index: st.index + 1,
      title: st.title,
      detail: st.detail || undefined,
      raw: st.raw,
      status: st.status,
      flagged: st.flagged || undefined,
      phase: st.phaseKey || undefined,
    })),
  }, null, 2)
}

function copyText(text) {
  try {
    const clipboard = typeof navigator === 'undefined' ? null : navigator.clipboard
    if (!clipboard || typeof clipboard.writeText !== 'function') return null
    const written = clipboard.writeText(text)
    return written && typeof written.then === 'function' ? written : null
  } catch {
    return null
  }
}
