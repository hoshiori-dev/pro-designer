# accessibility-audit Specification

## Purpose

Runs objective, script-backed perceptual and accessibility audits across `web`, `poster`, `motion`, and `3d` media—reporting measured APCA/WCAG scores, CVD confusion pairs, photosensitive flash risks, and live DOM checks—while presenting numeric fix options instead of altering designs unilaterally.

## Requirements

### Requirement: Palette APCA/WCAG and CVD Confusion Audit

`a11y-audit.mjs palette` SHALL evaluate foreground/background pairs for APCA Lc and WCAG 2.1 contrast and simulate Protanopia, Deuteranopia, Tritanopia, and Achromatopsia to flag role pairs that collapse below perceptual distinguishability (`ΔE_ok`), returning numeric lightness fix options without mutating `palette.json`.

#### Scenario: Auditing palette contrast and color-vision deficiency

- **WHEN** `a11y-audit.mjs palette --palette <palette.json>` runs
- **THEN** it emits contrast pass/fail metrics, CVD confusion pairs, and darker/lighter `L` target suggestions

### Requirement: Medium-Appropriate Motion and DOM Audits

`a11y-audit.mjs motion` SHALL detect photosensitive flash hazards (`> 3 Hz` with high luminance delta) and caption reading-speed violations, and `a11y-audit.mjs dom` SHALL inspect live rendered pages via Playwright using rules appropriate to `--medium web|poster|motion|3d`.

#### Scenario: Flagging photosensitive flash hazard

- **WHEN** `a11y-audit.mjs motion --flashes-per-sec 5 --luma-delta 0.4` runs
- **THEN** it reports a photosensitive flash failure with objective thresholds

### Requirement: Configured Theme Discovery

`accessibility-audit` SHALL consult `pds-workspace` to locate `.pro-designer/workspace/palette.json` or Theme Skills under resolved `themesDir` when no explicit palette path is provided.

#### Scenario: Auditing palette discovered via pds-workspace

- **WHEN** `accessibility-audit` runs a palette audit without an explicit palette path
- **THEN** it resolves active workspace or `themesDir` palette paths via `pds-workspace` before running `scripts/a11y-audit.mjs`
