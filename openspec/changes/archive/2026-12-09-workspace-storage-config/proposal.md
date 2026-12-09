# Proposal

## Why

Shipped skills currently create `.pro-designer/workspace/` and `.pro-designer/handoff/` in target repositories without advising users to add `.pro-designer/` to `.gitignore`, hardcode `.agents/skills/` for Case Suites, omit destination confirmation for compiled Theme Skills, and hardcode `/_visual_prototypes/` for Visual Prototypes—risking implementation-anchoring contamination next to production `src/`. Separating ephemeral scratchpads from user-customizable long-lived design contracts (themes, cases, and isolated visual prototypes) keeps user repositories clean and supports both team-shared and zero-trace personal workflows.

> Dependency note: This change assumes `portable-skill-script-paths` (PR #1) lands first so `pds-workspace` and all updated skills use skill-root relative `scripts/...` paths and skill-level delegation.

## What Changes

- **Add `pds-workspace` skill (`skills/pds-workspace/` + `scripts/resolve-workspace.mjs`)**: Resolves a multi-tier configuration cascade (`--config <path>` > `.pro-designer/config.json` > `.pro-designer.json` > `$XDG_CONFIG_HOME/pro-designer/config.json` / `~/.config/pro-designer/config.json` with `$PLUGIN_DATA/config.json` fallback > `unset`), reports `withinProject` provenance, discovers existing themes/cases/prototypes/workspace state, inspects Git ignore status without mutating `.gitignore`, and supports non-interactive `set` persistence.
- **Keep `.pro-designer/` ephemeral with deferred `.gitignore` advice**: `.pro-designer/` holds `workspace/`, `handoff/`, and local `config.json`. Skills never edit `.gitignore` or `.git/info/exclude` during execution; instead, when `pds-workspace` reports `git.shouldSuggestGitignore: true`, skills advise the user post-task to ignore `.pro-designer/`.
- **Make long-lived contracts customizable**:
  - `themesDir` (`pds-theme-compiler`) and `casesDir` (`pds-case-builder`) resolve via `pds-workspace` or explicit instruction, confirming the destination with the user before first write when `unset` (keeping `.agents/skills/` discovery optional).
  - **BREAKING**: Reframe Visual Prototypes (`pds-visual-prototyper`) as long-lived visual contracts physically isolated outside production `src/` (customizable `prototypesDir`, defaulting to `design/prototypes` when confirmed, replacing `/_visual_prototypes/`) to prevent implementation-anchoring contamination; `pds-handoff` reads prototypes from resolved `prototypesDir`.

## Capabilities

### New Capabilities
- `skills/pds-workspace`: Multi-tier configuration cascade (`--config`, local `.pro-designer/config.json`, project `.pro-designer.json`, user global `$XDG_CONFIG_HOME/pro-designer/config.json`), asset discovery, `withinProject` provenance, read-only `.pro-designer/` Git ignore inspection, and non-interactive `set` persistence.

### Modified Capabilities
- `skills`: Add ephemeral `.pro-designer/` scratchpad boundary and deferred post-task `.gitignore` reminder invariant.
- `skills/pds-case-builder`: Support customizable `casesDir` via `pds-workspace` (confirming destination when `unset`) instead of hardcoding `.agents/skills/`.
- `skills/pds-theme-compiler`: Support customizable `themesDir` via `pds-workspace` (confirming destination when `unset`).
- `skills/pds-visual-prototyper`: Isolate visual prototypes as long-lived contracts outside production `src/` via customizable `prototypesDir` (recommending `design/prototypes` when `unset`), keeping stack sniffing strictly for complexity pragmatism.
- `skills/pds-theme-explorer`: Discover case suites from resolved `casesDir` + `.agents/skills/` via `pds-workspace` and emit deferred `.gitignore` reminders.
- `skills/pds-design-distiller`: Consult `pds-workspace` and emit deferred `.gitignore` reminders when creating `.pro-designer/workspace/`.
- `skills/pds-handoff`: Keep `.pro-designer/handoff/<view>/` ephemeral, read prototypes from resolved `prototypesDir` instead of `/_visual_prototypes/`, and emit deferred `.gitignore` reminders.
- `skills/typography-mechanics`: Consult `pds-workspace` for active `themesDir`/workspace discovery and emit deferred `.gitignore` reminders when writing previews inside `.pro-designer/`.
- `skills/oklch-color-ops`: Consult `pds-workspace` to discover active `.pro-designer/workspace/` or `themesDir` color sources.
- `skills/accessibility-audit`: Consult `pds-workspace` to discover active `.pro-designer/workspace/` or `themesDir` palettes.
- `skills/design-md`: Consult `pds-workspace` when locating themes without explicit paths.

## Impact

- **Shipped components**: New `skills/pds-workspace/` (`SKILL.md` + `scripts/resolve-workspace.mjs`), updates to all 10 existing `skills/*/SKILL.md` files and `skills/pds-case-builder/assets/case-prompt-template.md`, plus `README.md` / `README.zh-CN.md` sync.
- **Validation & tests**: `scripts/shipped-scripts.test.ts` (CLI tests for `resolve-workspace.mjs`), `just check` (`validate-plugin --dist-check`, `openspec-validate`, `check-harness`), and behavioral evaluation.
- **Internal docs**: Update `AGENTS.md` (`7 pds-*` workflow skills + `4` craft skills).
