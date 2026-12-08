# pds-case-builder Specification

## Purpose

Assists designers in creating and maintaining workspace-local Case Suite Skills under `<workspace>/.agents/skills/<suite-name>/` with purely declarative multi-medium case cards.

## Requirements

### Requirement: Purely Declarative 4-Section Case Cards

Each `cases/<case-id>.md` file created from `assets/case-prompt-template.md` SHALL contain exactly four declarative sections (`Medium & Runtime`, `Fixed Content Payload`, `Aesthetic Probe Focus`, `Preview Deliverable`) and SHALL contain zero starter code templates or DOM skeletons.

#### Scenario: Creating a multi-medium case suite

- **WHEN** a designer asks to save a reusable case suite for posters, motion, or 3D probes
- **THEN** `pds-case-builder` creates `<workspace>/.agents/skills/<suite-name>/SKILL.md` and `cases/*.md` using `assets/case-prompt-template.md` with no starter code
