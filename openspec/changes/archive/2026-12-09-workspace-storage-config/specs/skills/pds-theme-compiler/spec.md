# Spec Delta

## ADDED Requirements

### Requirement: Customizable Theme Storage Location

`pds-theme-compiler` SHALL consult `pds-workspace` to resolve `themesDir` and SHALL confirm the output directory with the designer before first compilation when `themesDir` is `unset`.

#### Scenario: Resolving themesDir via pds-workspace before compilation

- **WHEN** `pds-theme-compiler` compiles `.pro-designer/workspace/` with `themesDir` configured as `design/themes`
- **THEN** it compiles `<themesDir>/<theme-name>/` without prompting for a default output path
