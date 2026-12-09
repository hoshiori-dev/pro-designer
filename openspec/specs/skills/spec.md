# Skills Catalog Specification

## Purpose

Defines shared invariants across all shipped skills under `skills/<name>/` in `pro-designer`.

## Requirements

### Requirement: Portable Skill Structure and Budgets

Every shipped skill directory under `skills/<name>/` SHALL contain a `SKILL.md` with YAML frontmatter matching its directory name (`^[a-z0-9]+(-[a-z0-9]+)*$`, `<= 64` chars), no nested `README.md`, body length `<= 500` lines, per-skill `description <= 600` chars, combined catalog `description <= 5,000` chars, and explicit `Not for ...` sibling boundaries.

#### Scenario: Skill validation enforces isolation and budgets

- **WHEN** `node scripts/validate-plugin.ts --root .` runs
- **THEN** every `skills/<name>/SKILL.md` passes name parity, line budget, description cap, relative link resolution, and zero nested `README.md` checks

### Requirement: Non-Interactive Script CLI Contract

Every script under `skills/*/scripts/*.mjs` SHALL run non-interactively via CLI flags, support `--help` with a usage example, emit bounded JSON (`<= 10,000` chars) to `stdout`, write actionable diagnostics to `stderr`, exit `0` on success / `1` on runtime or validation failure / `2` on invalid arguments, and execute idempotently across repeated runs.

#### Scenario: Script CLI handles help, success, idempotence, and invalid flags

- **WHEN** a shipped script is invoked with `--help` or an unknown flag
- **THEN** `--help` exits `0` with a usage example and an unknown flag exits `2` with an error on `stderr`

### Requirement: Skill-Root Relative Script Paths and Skill-Level Delegation

Every shipped `skills/<name>/SKILL.md` SHALL reference its own bundled scripts strictly via skill-root relative paths (`scripts/<file>.mjs`), SHALL pass absolute project/workspace paths for CLI file or directory arguments so commands succeed when executed from the skill root, SHALL NOT reference `${PLUGIN_ROOT}/skills/` or cross-skill script paths (`../<other>/scripts/`), and SHALL delegate cross-skill responsibilities at the skill level rather than invoking another skill's script path directly.

#### Scenario: Shipped skills use only relative script paths and skill-level delegation

- **WHEN** `node --test scripts/shipped-scripts.test.ts` inspects all shipped `skills/*/SKILL.md` files
- **THEN** zero `SKILL.md` files contain `${PLUGIN_ROOT}` or cross-skill `../.../scripts/` paths and every bundled script reference resolves inside its own `scripts/` directory

### Requirement: Ephemeral Scratchpad Isolation and Deferred Gitignore Reminder

Skills that create or write inside `.pro-designer/` SHALL treat `.pro-designer/` as an ephemeral local scratchpad, SHALL NOT modify `.gitignore` or `.git/info/exclude` during execution, and SHALL remind the user in their post-task response when `pds-workspace` reports `git.shouldSuggestGitignore: true`.

#### Scenario: Post-task gitignore reminder without repository mutation

- **WHEN** a workflow skill creates `.pro-designer/workspace/` inside a Git repository where `.pro-designer` is not yet ignored
- **THEN** the skill completes without editing `.gitignore` and includes a closing suggestion to add `.pro-designer/` to `.gitignore` or `.git/info/exclude`
