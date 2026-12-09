# Spec Delta

## ADDED Requirements

### Requirement: Skill-Level DESIGN.md Lint Delegation

`pds-theme-compiler` SHALL invoke its bundled scripts strictly via `scripts/compile-theme.mjs` and `scripts/render-palette-card.mjs` and SHALL delegate `DESIGN.md` lint verification to `design-md` at the skill level rather than invoking another skill's script path.

#### Scenario: Delegating DESIGN.md lint verification to design-md

- **WHEN** `pds-theme-compiler` completes theme compilation and palette card rendering
- **THEN** it delegates `DESIGN.md` validation to `design-md` and verifies package isolation via `scripts/compile-theme.mjs --verify-only` without referencing `${PLUGIN_ROOT}` or `design-md/scripts/`
