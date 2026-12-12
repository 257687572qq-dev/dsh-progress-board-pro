# Work progress board (v3.1)

Clean "short-sentence outline first → real-time sync → native live Settings → full right-sidebar workbench" progress experience for DeepSeek Harness.

## Highlights

- **Turn-Start Short-Sentence Outline Policy (`systemPrompt.section`)**: injected before step 1 of every turn via DSH's native system prompt service, guiding 6–16 char goal-oriented milestones via `todo_write` without low-level tool chatter or chat-text pollution (yielding silently when official Timeline disables `todo_write`).
- **Native Live Settings Page (`settings.section` + `/progress-board/config`)**: instant toggles for UI surfaces, auto-grouping, subagent strip, and Web Audio cues, plus hot-reloaded Host guard/policy thresholds without restarting DSH.
- **Zero-Dependency Web Audio Cues (Opt-In)**: subtle harmonic chimes on live round completion, interruption, or blocked steps, with 1-click header mute toggle.
- **Collapsible Subagent Collaboration Strip**: aggregates active-turn spawned subagents cleanly inside the right sidebar (hidden automatically when unused).
- **Read-Only `progressAnchor` Dual-Plane Export**: Cordis service (`progressAnchor`) + `GET /progress-board/anchor` for third-party context-compaction plugins.
- **Short-Sentence Distiller, Auto Grouping & Zero-Echo Simple Tasks**: cleans action prefixes, folds 6+ granular items into ≤4 phases (`Outline / Details`), and shows a clean 3-step micro-outline (never echoing raw user prompts).
