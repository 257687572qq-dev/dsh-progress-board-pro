function createPlugin() {
  /* =====================================================================
   * Module Exports & Host Registration
   * ===================================================================== */

  return {
    name: 'progress-board',
    inject: ['slots', 'locale'],
    money, activityLabel, budgetWarning, overviewStatus, savedCards, saveCard, Usage, Overview,
    HistoryView,
    SettingsPage,
    summarizeStep,
    summarizeRound,
    normalizeStatus,
    buildExecutiveSummary,
    planJsonSnapshot,
    isActionHeavyPlan,
    groupIntoOutlinePhases,
    playCue,
    readClientPrefs,
    writeClientPrefs,
    selectChatSignal,
    parseChatSignal,
    apply(ctx) {
      if (typeof window !== 'undefined') {
        window.__DSH_PROGRESS_BOARD = { version: BUILD_VERSION }
      }
      function registerDictionary(locale, dict) {
        try {
          return ctx.locale.register(NS, locale, dict)
        } catch {
          return () => {}
        }
      }
      ctx.effect(installAlerts)
      ctx.effect(() => registerDictionary('en', DICT.en))
      ctx.effect(() => registerDictionary('zh', DICT.zh))
      readLocale = () => {
        try {
          return String(ctx.locale.getLocale().active || 'en')
        } catch {
          return 'en'
        }
      }

      if (typeof ctx.inject === 'function') {
        ctx.inject(['uiWorkspace'], scope=>{
          if(typeof scope.uiWorkspace?.openSession!=='function')return
          jumpSession=id=>scope.uiWorkspace.openSession(id)
          scope.effect(()=>()=>{jumpSession=null})
        })
        ctx.inject(['sidebarRightTabs', 'sidebarRight'], scope => {
          const tabs = scope.sidebarRightTabs
          const sidebar = scope.sidebarRight
          if (sidebar && typeof sidebar.openTab === 'function') {
            openSidebarTab = kind => sidebar.openTab(kind)
            scope.effect(() => () => { openSidebarTab = null })
          }
          if (!tabs || typeof tabs.register !== 'function') return
          const tabTitle = () => (preferChinese() ? DICT.zh.title : DICT.en.title)
          const definition = {
            id: TAB_ID,
            kind: TAB_KIND,
            title: tabTitle,
            guide: [{
              id: 'progress-board',
              order: 20,
              title: tabTitle,
              description: () => (preferChinese()
                ? '查看当前步骤、定位阻塞并复制接续说明'
                : 'Track the current step, review blockers and copy a handoff'),
            }],
          }
          scope.effect(() => {
            try {
              return tabs.register(definition)
            } catch {
              try {
                return tabs.register({ id: TAB_ID, kind: TAB_KIND, title: tabTitle })
              } catch {
                return () => {}
              }
            }
          })
        })
        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
        }, PanelEntry))
      }

      if (DOCK_ENABLED) {
        const cell = {
          name: 'conversation.input.dock',
          id: CELL_ID,
          order: 0,
          label: () => (preferChinese() ? DICT.zh.title : DICT.en.title),
        }
        ctx.slots.inject('conversation.input.dock', () => {
          try {
            return ctx.slots.register({ ...cell, locale: NS }, BoardEntry)
          } catch {
            return ctx.slots.register(cell, BoardEntry)
          }
        })
      }

      if (ctx.slots && typeof ctx.slots.inject === 'function') {
        try {
          ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section',
            id: 'progress-board',
            order: 35,
            label: () => (preferChinese() ? DICT.zh.title : DICT.en.title),
          }, SettingsPage))
        } catch { /* settings slot optional on minimal profiles */ }
      }
    },
  }
}
