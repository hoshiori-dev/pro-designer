# pds-case-builder Specification

## Purpose

Assists designers in creating and maintaining workspace-local Case Suite Skills under `<workspace>/.agents/skills/<suite-name>/` with purely declarative multi-medium case cards.

## Requirements

### Requirement: Purely Declarative 4-Section Case Cards

Each `cases/<case-id>.md` file created from `assets/case-prompt-template.md` SHALL contain exactly four declarative sections (`Medium & Runtime`, `Fixed Content Payload`, `Aesthetic Probe Focus`, `Preview Deliverable`) and SHALL contain zero starter code templates or DOM skeletons, while storing case suites in the resolved `casesDir` (confirming destination with the designer when `unset`).

#### Scenario: Creating a multi-medium case suite

- **WHEN** a designer asks to save a reusable case suite for posters, motion, or 3D probes and `casesDir` is configured or confirmed via `pds-workspace`
- **THEN** `pds-case-builder` creates `<casesDir>/<suite-name>/SKILL.md` and `cases/*.md` using `assets/case-prompt-template.md` with no starter code

### Requirement: Customizable Case Suite Location and Optional Skill Discovery

`pds-case-builder` SHALL consult `pds-workspace` to resolve `casesDir`, SHALL confirm the target path with the designer before first creation when `casesDir` is `unset`, and SHALL treat `.agents/skills/` placement or symlinking as an optional discovery choice rather than mandatory storage.

#### Scenario: Confirming destination when casesDir is unset

- **WHEN** `pds-workspace` reports `paths.casesDir.source: "unset"` and the designer provides no explicit output path
- **THEN** `pds-case-builder` asks the designer where to store the suite (custom directory, `.agents/skills/`, or global library) before writing files
