# Spec Delta

## ADDED Requirements

### Requirement: Configured Theme Discovery

`design-md` SHALL consult `pds-workspace` when locating Theme Skill `DESIGN.md` or `tokens/palette.json` files without explicit paths.

#### Scenario: Discovering Theme Skill DESIGN.md via pds-workspace

- **WHEN** `design-md` is invoked to lint or export a project theme without an explicit file path
- **THEN** it consults `pds-workspace` to discover themes under `themesDir` or mounted skill directories
