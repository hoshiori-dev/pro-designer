# pds-theme-compiler Specification

## Purpose

Distills a mature `.pro-designer/workspace/` into a portable, zero-boilerplate Theme Skill containing a Google Labs-compliant zero-loss `DESIGN.md`, a slim operational router `SKILL.md`, deterministic tokens, rendered visuals, and emergent references.

## Requirements

### Requirement: Zero Sandbox and Reference Leakage

`pds-theme-compiler` and `compile-theme.mjs` SHALL forbid copying any `_cases_sandbox/` or `_references/` files or HTML/JSX/Vue/Svelte/JS/TS template source into the output Theme Skill directory.

#### Scenario: Compiler rejects sandbox, reference, or template code leakage

- **WHEN** `compile-theme.mjs --verify-only` inspects a Theme Skill containing `.html`, `.tsx`, `_references/`, or `_cases_sandbox` references
- **THEN** it exits `1` naming the leaking paths and how to remove them

### Requirement: Zero-Loss Google Labs DESIGN.md, Tokens, and 16:9 Spec Card

`compile-theme.mjs` SHALL emit `tokens/palette.json`, `tokens/theme.css`, `visuals/moodboard.png`, and a `DESIGN.md` conforming to the Google Labs `DESIGN.md` specification (YAML tokens, canonical section order, and valid `@`-references) while preserving area weights (`%`), sRGB fallback/P3 gamut notes, tonal curve settings, APCA Lc + WCAG contrast metrics, and workspace rationale, while `render-palette-card.mjs` renders the 1920x1080 16:9 `visuals/palette-spec.png`.

#### Scenario: Compiled Theme Skill DESIGN.md passes Google Labs spec lint

- **WHEN** `compile-theme.mjs` compiles a valid workspace into a Theme Skill
- **THEN** the emitted `DESIGN.md` passes `design-md.mjs lint` with `0` errors and preserves all role weights, APCA Lc values, and `tokens/palette.json` / `tokens/theme.css` artifacts

### Requirement: Skill-Level DESIGN.md Lint Delegation

`pds-theme-compiler` SHALL invoke its bundled scripts strictly via `scripts/compile-theme.mjs` and `scripts/render-palette-card.mjs` and SHALL delegate `DESIGN.md` lint verification to `design-md` at the skill level rather than invoking another skill's script path.

#### Scenario: Delegating DESIGN.md lint verification to design-md

- **WHEN** `pds-theme-compiler` completes theme compilation and palette card rendering
- **THEN** it delegates `DESIGN.md` validation to `design-md` and verifies package isolation via `scripts/compile-theme.mjs --verify-only` without referencing `${PLUGIN_ROOT}` or `design-md/scripts/`

### Requirement: Customizable Theme Storage Location

`pds-theme-compiler` SHALL consult `pds-workspace` to resolve `themesDir` and SHALL confirm the output directory with the designer before first compilation when `themesDir` is `unset`.

#### Scenario: Resolving themesDir via pds-workspace before compilation

- **WHEN** `pds-theme-compiler` compiles `.pro-designer/workspace/` with `themesDir` configured as `design/themes`
- **THEN** it compiles `<themesDir>/<theme-name>/` without prompting for a default output path
