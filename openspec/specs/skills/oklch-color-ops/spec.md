# oklch-color-ops Specification

## Purpose

Executes deterministic Oklch color engineering on explicit anchor colors or existing codebases—contrast lightness solving, anchor-locked tonal/status/chart palette derivation, and Oklab `ΔE_ok` CSS literal clustering—without performing moodboard exploration or overriding the designer's hue intent.

## Requirements

### Requirement: Hue-Locked Contrast Solving and Anchor Derivation

`color-ops.mjs` SHALL solve target APCA/WCAG contrast by adjusting only lightness `L` in both darker and lighter directions (`solve-contrast`), and SHALL derive tonal scales, semantic status tokens, and equal-lightness categorical chart colors from an explicit anchor color (`derive`).

#### Scenario: Solving contrast and deriving anchor tokens

- **WHEN** `color-ops.mjs solve-contrast` or `color-ops.mjs derive` runs on a valid hex or `oklch(...)` input
- **THEN** `solve-contrast` returns passing darker/lighter options preserving hue, and `derive` emits tonal, status, and categorical chart tokens

### Requirement: Legacy CSS Color Clustering

`color-ops.mjs audit-css` SHALL scan an existing codebase for CSS color literals and cluster near-duplicates by Oklab Euclidean distance (`ΔE_ok`) for designer review without modifying source files automatically.

#### Scenario: Clustering near-duplicate hex colors

- **WHEN** `color-ops.mjs audit-css --dir <dir>` scans a codebase with near-identical grays
- **THEN** it groups those literals into `ΔE_ok` clusters with file counts for designer sign-off

### Requirement: Configured Theme Discovery

`oklch-color-ops` SHALL consult `pds-workspace` to discover active `.pro-designer/workspace/palette.json` or Theme Skills under resolved `themesDir` when no explicit palette path is provided.

#### Scenario: Discovering active theme tokens via pds-workspace

- **WHEN** `oklch-color-ops` checks the project's color source of truth without an explicit `--palette` path
- **THEN** it consults `pds-workspace` for `.pro-designer/workspace/` and resolved `themesDir` before running `scripts/color-ops.mjs`
