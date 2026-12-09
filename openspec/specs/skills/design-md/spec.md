# design-md Specification

## Purpose

Provides deterministic offline tooling (`design-md.mjs`) and procedural rules to scaffold, validate, diff, and export Google Labs `DESIGN.md` specifications without making subjective aesthetic decisions.

## Requirements

### Requirement: Schema, Section Ordering, and Reference Validation

`design-md.mjs lint` SHALL validate Google Labs `DESIGN.md` YAML blocks and markdown structure: requiring `name` and at least `colors.primary` (unless `colors` is omitted), rejecting duplicate top-level YAML keys, rejecting flat-vs-grouped CSS custom property collisions, checking `{path.to.token}` resolution and component WCAG contrast, enforcing canonical `##` section order without duplicates, and checking local external `@`-references.

#### Scenario: Lint accepts valid DESIGN.md and rejects schema/section violations

- **WHEN** `design-md.mjs lint` inspects a valid `DESIGN.md` and then inspects one with out-of-order `##` sections, a flat-vs-grouped color collision, or a broken `{token}` reference
- **THEN** the valid document passes with exit code `0` and the invalid document exits `1` with actionable error findings

### Requirement: Version Diffing and Multi-Format Export

`design-md.mjs diff` SHALL compare two `DESIGN.md` files at token and finding levels, exiting `1` on regressions, while `design-md.mjs export` converts tokens cleanly to `dtcg`, `css-tailwind`, `json-tailwind`, and `css-vars`.

#### Scenario: Export translates DESIGN.md tokens cleanly

- **WHEN** `design-md.mjs export --format css-tailwind` runs against a valid `DESIGN.md`
- **THEN** it exits `0` and outputs an `@theme` CSS variable block with resolved token values

### Requirement: Configured Theme Discovery

`design-md` SHALL consult `pds-workspace` when locating Theme Skill `DESIGN.md` or `tokens/palette.json` files without explicit paths.

#### Scenario: Discovering Theme Skill DESIGN.md via pds-workspace

- **WHEN** `design-md` is invoked to lint or export a project theme without an explicit file path
- **THEN** it consults `pds-workspace` to discover themes under `themesDir` or mounted skill directories
