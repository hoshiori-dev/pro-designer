# Spec Delta

## ADDED Requirements

### Requirement: Resolved Prototype Discovery and Ephemeral Handoff

`pds-handoff` SHALL locate visual prototypes from the resolved `prototypesDir` via `pds-workspace` (falling back to `design/prototypes` or a user-supplied location rather than assuming `src/`), SHALL keep `.pro-designer/handoff/<view-name>/` as the ephemeral default handoff target, and SHALL emit the deferred `.gitignore` reminder when applicable.

#### Scenario: Capturing handoff from custom prototypesDir into ephemeral handoff directory

- **WHEN** `pds-handoff` runs with `prototypesDir` resolved to `design/contracts/prototypes`
- **THEN** it captures snapshots and writes `.pro-designer/handoff/<view-name>/HANDOFF.md` referencing `design/contracts/prototypes` in the fallback rule without modifying `.gitignore`
