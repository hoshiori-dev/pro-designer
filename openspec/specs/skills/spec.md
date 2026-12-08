# Skills Catalog Specification

## Purpose

Defines shared invariants across all shipped skills under `skills/<name>/` in `pro-designer`.

## Requirements

### Requirement: Portable Skill Structure and Budgets

Every shipped skill directory under `skills/<name>/` SHALL contain a `SKILL.md` with YAML frontmatter matching its directory name (`^[a-z0-9]+(-[a-z0-9]+)*$`, `<= 64` chars), no nested `README.md`, body length `<= 500` lines, per-skill `description <= 450` chars, combined catalog `description <= 2,500` chars, and explicit `Not for ...` sibling boundaries.

#### Scenario: Skill validation enforces isolation and budgets

- **WHEN** `node scripts/validate-plugin.ts --root .` runs
- **THEN** every `skills/<name>/SKILL.md` passes name parity, line budget, description cap, relative link resolution, and zero nested `README.md` checks

### Requirement: Non-Interactive Script CLI Contract

Every script under `skills/*/scripts/*.mjs` SHALL run non-interactively via CLI flags, support `--help` with a usage example, emit bounded JSON (`<= 10,000` chars) to `stdout`, write actionable diagnostics to `stderr`, exit `0` on success / `1` on runtime or validation failure / `2` on invalid arguments, and execute idempotently across repeated runs.

#### Scenario: Script CLI handles help, success, idempotence, and invalid flags

- **WHEN** a shipped script is invoked with `--help` or an unknown flag
- **THEN** `--help` exits `0` with a usage example and an unknown flag exits `2` with an error on `stderr`
