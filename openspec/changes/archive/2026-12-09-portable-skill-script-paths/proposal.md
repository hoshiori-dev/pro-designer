# Proposal

## Why

Shipped skills currently invoke bundled scripts via `${PLUGIN_ROOT}/skills/...` and cross-skill script paths (`build-studio.mjs` in `pds-design-distiller`, `design-md.mjs` in `pds-theme-compiler`). Under Agent Plugins v1.0.0 (`§7.1`, `§9.1–§9.2`), `${PLUGIN_ROOT}` expansion is only guaranteed for `mcp.json` stdio subprocesses, and Agent Skills (`agentskills.io`) requires self-contained skill-root relative script paths (`scripts/<file>.mjs`). Removing `${PLUGIN_ROOT}` and cross-skill script paths from `SKILL.md` restores strict portability across compliant clients.

## What Changes

- Standardize all 8 script-bearing shipped skills on skill-root relative script paths (`scripts/<file>.mjs`) with zero `${PLUGIN_ROOT}/skills/...` references in `SKILL.md`.
- Replace cross-skill script calls with explicit skill-level delegation:
  - `pds-design-distiller` delegates opening `studio.html` to `pds-theme-explorer` rather than invoking `${PLUGIN_ROOT}/skills/pds-theme-explorer/scripts/build-studio.mjs`.
  - `pds-theme-compiler` delegates `DESIGN.md` lint verification to `design-md` rather than invoking `${PLUGIN_ROOT}/skills/design-md/scripts/design-md.mjs`.
- Add a static regression test in `scripts/shipped-scripts.test.ts` verifying no shipped `SKILL.md` contains `${PLUGIN_ROOT}` or cross-skill `../.../scripts/` paths.

## Capabilities

### New Capabilities

### Modified Capabilities
- `skills`: Add catalog invariant requiring skill-root relative script paths (`scripts/<file>.mjs`), forbidding `${PLUGIN_ROOT}` and cross-skill script paths in `SKILL.md`, and requiring skill-level delegation.
- `skills/pds-design-distiller`: Replace cross-skill `build-studio.mjs` invocation with skill-level delegation to `pds-theme-explorer` and use relative `scripts/distill-reference.mjs`.
- `skills/pds-theme-compiler`: Replace cross-skill `design-md.mjs` invocation with skill-level delegation to `design-md` and use relative `scripts/compile-theme.mjs` and `scripts/render-palette-card.mjs`.

## Impact

- **Shipped skills**: `pds-design-distiller`, `pds-theme-explorer`, `pds-theme-compiler`, `pds-handoff`, `typography-mechanics`, `oklch-color-ops`, `accessibility-audit`, `design-md`.
- **Tests & docs**: `scripts/shipped-scripts.test.ts`, `AGENTS.md`, `README.md`, and `README.zh-CN.md` (removing stale `${PLUGIN_ROOT}` skill-copy caveats).
