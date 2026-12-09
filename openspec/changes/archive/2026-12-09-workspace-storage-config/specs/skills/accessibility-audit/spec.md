# Spec Delta

## ADDED Requirements

### Requirement: Configured Theme Discovery

`accessibility-audit` SHALL consult `pds-workspace` to locate `.pro-designer/workspace/palette.json` or Theme Skills under resolved `themesDir` when no explicit palette path is provided.

#### Scenario: Auditing palette discovered via pds-workspace

- **WHEN** `accessibility-audit` runs a palette audit without an explicit palette path
- **THEN** it resolves active workspace or `themesDir` palette paths via `pds-workspace` before running `scripts/a11y-audit.mjs`
