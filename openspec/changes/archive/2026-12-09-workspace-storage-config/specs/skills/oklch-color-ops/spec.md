# Spec Delta

## ADDED Requirements

### Requirement: Configured Theme Discovery

`oklch-color-ops` SHALL consult `pds-workspace` to discover active `.pro-designer/workspace/palette.json` or Theme Skills under resolved `themesDir` when no explicit palette path is provided.

#### Scenario: Discovering active theme tokens via pds-workspace

- **WHEN** `oklch-color-ops` checks the project's color source of truth without an explicit `--palette` path
- **THEN** it consults `pds-workspace` for `.pro-designer/workspace/` and resolved `themesDir` before running `scripts/color-ops.mjs`
