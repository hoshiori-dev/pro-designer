# pds-handoff Specification

## Purpose

Captures multi-viewport/multi-state snapshots of an approved visual prototype and generates + verifies `.pro-designer/handoff/<view-name>/HANDOFF.md` as a logical Chinese Wall preventing flat prototype code from leaking into production architecture.

## Requirements

### Requirement: Five-Section Handoff and Source-Tree Ban

`HANDOFF.md` SHALL contain `Visual Truth Snapshots`, `Verified Stack & Base Primitives`, `Layout & Token Mapping`, `Motion & Material Parameter Dictionary`, and `Unprototyped Edge-Case Fallback`, and `capture-and-verify.mjs verify` SHALL fail with exit `1` if any fenced code block contains more than 3 lines of HTML, JSX, Vue, or Svelte template markup.

#### Scenario: Verifier blocks HTML/JSX source tree leakage

- **WHEN** `capture-and-verify.mjs verify` inspects a `HANDOFF.md` with a 5-line JSX block
- **THEN** it exits `1` reporting the offending line numbers and instructing the agent to replace the markup with layout/token specs

### Requirement: Resolved Prototype Discovery and Ephemeral Handoff

`pds-handoff` SHALL locate visual prototypes from the resolved `prototypesDir` via `pds-workspace` (falling back to `design/prototypes` or a user-supplied location rather than assuming `src/`), SHALL keep `.pro-designer/handoff/<view-name>/` as the ephemeral default handoff target, and SHALL emit the deferred `.gitignore` reminder when applicable.

#### Scenario: Capturing handoff from custom prototypesDir into ephemeral handoff directory

- **WHEN** `pds-handoff` runs with `prototypesDir` resolved to `design/contracts/prototypes`
- **THEN** it captures snapshots and writes `.pro-designer/handoff/<view-name>/HANDOFF.md` referencing `design/contracts/prototypes` in the fallback rule without modifying `.gitignore`
