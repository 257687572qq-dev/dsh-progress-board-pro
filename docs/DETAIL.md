# Work progress board (v3.0)

Clean "short-sentence outline first → real-time sync → full right-sidebar workbench" progress experience for DeepSeek Harness.

## Highlights

- **Turn-Start Short-Sentence Outline Policy (`systemPrompt.section`)**: injected before step 1 of every turn via DSH's native system prompt service, guiding the model to emit 6–16 char goal-oriented milestones via `todo_write` while forbidding low-level tool-action chatter or chat-text pollution (and yielding silently when official Timeline disables `todo_write`).
- **Missing-Outline Rescue & Tighter Sync Guard (`index.js`)**: nudges once after 2+ work tool calls without an outline, keeps active plans in sync (`stepThreshold: 2` / `callThreshold: 4`), and cleanly finalizes leftover items on normal turn end.
- **Short-Sentence Distiller & Automatic Action Grouping (`client.js`)**: strips action prefixes (`编辑 ...：` / `并行 A：`) to highlight crisp outcomes, and automatically folds 6+ granular action items into ≤4 milestone phases with a one-click `Outline / Details` toggle.
- **Zero-Echo Simple-Task Micro-Outline**: turns without `todo_write` never echo raw user prompts and never dump tool counts — displaying a clean 3-step micro-outline that swaps seamlessly when `todo_write` arrives, plus a focused Single-Step Card for 1-item plans.
- **Complete Right-Sidebar Workbench**: Executive summary + 3-state KPI strip + elapsed/ETA timer, clickable segmented progress bar, Done → Now → Next context relay, parallel active highlighting, status filters, inline step inspector, blocked/interrupted indicators, Markdown report + JSON snapshot export, and restart-resilient 5-round history.
