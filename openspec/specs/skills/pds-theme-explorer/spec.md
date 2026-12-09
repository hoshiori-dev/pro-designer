# pds-theme-explorer Specification

## Purpose

Orchestrates steps 1–3 of the Pro Designer workflow inside `.pro-designer/workspace/`: moodboard creation, Oklch perceptual palette baseline extraction, serverless `studio.html` interactive tuning, zero-template `_cases_sandbox/` multi-medium case probing, and bidirectional convergence via `palette.json` and `aesthetic-decisions.md`.

## Requirements

### Requirement: Image Generation Channel Priority

`pds-theme-explorer` SHALL prefer the host Coding Agent's native image generation tool or any user-mounted image generation MCP first, provide a tailored prompt for the designer to supply `.pro-designer/workspace/moodboard.png` (or enter via `pds-design-distiller`) when no image tool exists, and optionally read from Google Stitch or Claude Design MCP only when explicitly requested for moodboards or SVG/vector accents.

#### Scenario: Fallback when host has no native image generator

- **WHEN** the host environment has no native image generation tool or user-configured image MCP
- **THEN** `pds-theme-explorer` outputs a ready-to-run moodboard prompt so the designer supplies `.pro-designer/workspace/moodboard.png` without binding to any bundled third-party API

### Requirement: Oklch Single-Polarity Baseline and Serverless Studio

`palette-engine.mjs` SHALL extract a perceptual Oklch palette into `palette.json` defaulting to `polarity: "single"` (unless dual Light/Dark mode is explicitly requested for a web app), and `build-studio.mjs` SHALL emit a self-contained single-file `studio.html` and exit `0` immediately without spawning a persistent server.

#### Scenario: Baseline extraction and studio generation

- **WHEN** `palette-engine.mjs extract` and `build-studio.mjs` run on `.pro-designer/workspace/moodboard.png`
- **THEN** `palette.json` contains Oklch roles, tonal scales, linear RGB, sRGB Hex with clipping flags, and APCA/WCAG audit, and `studio.html` renders without a background process

### Requirement: Pre-Consensus and Zero-Template Case Sandbox

Before building cases under `.pro-designer/workspace/_cases_sandbox/<case-id>/`, the agent SHALL record initial aesthetic assumptions in `aesthetic-decisions.md`, build cases from scratch consuming `palette.json` variables (in parallel subagents or sequentially), update `workbench.html` via `build-workbench.mjs`, and write any accepted case inspiration back to `aesthetic-decisions.md` or `palette.json`.

#### Scenario: Bidirectional update from case probing

- **WHEN** a case reveals contrast issues or inspires a new grid/motion rule
- **THEN** the agent updates `palette.json` or `aesthetic-decisions.md` first before refreshing affected cases and `workbench.html`

### Requirement: Configured Case Discovery and Deferred Gitignore Reminder

`pds-theme-explorer` SHALL consult `pds-workspace` to discover case suites in resolved `casesDir` (plus `.agents/skills/`) and SHALL remind the user to ignore `.pro-designer/` in its post-task response when `git.shouldSuggestGitignore` is `true` without modifying `.gitignore`.

#### Scenario: Discovering configured case suites and emitting deferred gitignore reminder

- **WHEN** `pds-theme-explorer` runs Step 3 probing in a Git repository where `.pro-designer/` is not ignored and `casesDir` is set to `design/cases`
- **THEN** it discovers suites in `design/cases` and appends a `.gitignore` / `.git/info/exclude` reminder post-task
