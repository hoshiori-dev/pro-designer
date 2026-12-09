# Spec Delta

## ADDED Requirements

### Requirement: Skill-Level Studio Delegation

`pds-design-distiller` SHALL invoke its bundled script strictly via `scripts/distill-reference.mjs` and SHALL delegate `studio.html` compilation and Step 2/3 continuation to `pds-theme-explorer` at the skill level rather than invoking another skill's script path.

#### Scenario: Delegating studio generation to Theme Explorer

- **WHEN** `pds-design-distiller` finishes `scripts/distill-reference.mjs seed-workspace` and `moodboard.png` synthesis
- **THEN** it delegates studio generation and Step 2/3 continuation to `pds-theme-explorer` without referencing `${PLUGIN_ROOT}` or `pds-theme-explorer/scripts/`
