# pds-design-distiller Specification

## Purpose

Distills existing graphic/print images or web pages into measured Oklch, typographic, and spatial telemetry plus inferred design philosophy, blends the designer's creative twists, and seeds `.pro-designer/workspace/` as an entry into `pds-theme-explorer` without pixel copying.

## Requirements

### Requirement: Measured Reference Telemetry Without Cross-Reference Pixel Averaging

`distill-reference.mjs image` and `distill-reference.mjs web` SHALL extract deterministic Oklch color roles, area weights, APCA/WCAG contrast metrics, and spatial/typographic measurements while keeping multi-image reference palettes separate, halting immediately with exit `1` if a live URL is gated by anti-bot or CAPTCHA challenges.

#### Scenario: Multi-image distillation keeps palettes separate and avoids pixel blending

- **WHEN** `distill-reference.mjs image` runs on two comma-separated PNG references
- **THEN** `telemetry.json` preserves separate `references[0]` and `references[1]` palettes alongside shared structural invariant ranges

### Requirement: Derivative Workspace Seeding and Reference Isolation

`distill-reference.mjs seed-workspace` SHALL translate distilled telemetry and optional mutations (`--hue-shift`, `--flip-polarity`, `--polarity`) into a valid `.pro-designer/workspace/palette.json` while isolating raw reference inputs inside `.pro-designer/workspace/_references/`.

#### Scenario: Seeded palette passes palette-engine validation after mutation

- **WHEN** `distill-reference.mjs seed-workspace` runs with `--hue-shift 35 --flip-polarity`
- **THEN** the emitted `palette.json` passes `palette-engine.mjs validate` with APCA contrast preserved and `_references/` isolated in the workspace

### Requirement: Skill-Level Studio Delegation

`pds-design-distiller` SHALL invoke its bundled script strictly via `scripts/distill-reference.mjs` and SHALL delegate `studio.html` compilation and Step 2/3 continuation to `pds-theme-explorer` at the skill level rather than invoking another skill's script path.

#### Scenario: Delegating studio generation to Theme Explorer

- **WHEN** `pds-design-distiller` finishes `scripts/distill-reference.mjs seed-workspace` and `moodboard.png` synthesis
- **THEN** it delegates studio generation and Step 2/3 continuation to `pds-theme-explorer` without referencing `${PLUGIN_ROOT}` or `pds-theme-explorer/scripts/`

### Requirement: Deferred Gitignore Reminder for Distiller Workspace

`pds-design-distiller` SHALL consult `pds-workspace` after seeding `.pro-designer/workspace/` and SHALL emit the post-task `.gitignore` reminder when `git.shouldSuggestGitignore` is `true` without modifying `.gitignore`.

#### Scenario: Advising user to ignore .pro-designer after reference distillation

- **WHEN** `pds-design-distiller` creates `.pro-designer/workspace/` in a Git repository where `.pro-designer` is unignored
- **THEN** it completes without editing `.gitignore` and includes a closing reminder to ignore `.pro-designer/`
