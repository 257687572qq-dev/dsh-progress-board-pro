# Work progress board (v2.0)

Two complementary surfaces powered by one shared state & stability engine: a lightweight live radar above the composer, and a complete right-sidebar work console.

## Highlights

- **Smart Step Summarization**: cleans redundant numbering, splits verbose items into headline + execution detail, tags lightweight semantic phases, and generates a clear 1-sentence executive summary.
- **Smart Single-Step Adaptive Mode**: simple running tasks without `todo_write` (or 1-item plans) automatically render a focused Single-Step Card, upgrading seamlessly to the full multi-step workflow if the plan expands.
- **Complete Right-Sidebar Workbench**: Executive summary + 3-state KPI strip + elapsed/ETA timer, clickable segmented progress bar, Done → Now → Next context relay, parallel active highlighting, status filters, inline step inspector, blocked/interrupted indicators, Markdown report + JSON snapshot export, and restart-resilient 5-round history.
- **Dynamic Stability & Host Guard**: session isolation, anti-flicker projection buffer, status normalization, retryable error boundary, plus an optional zero-dependency Host-side progress guard in `index.js`.
