# Design

## Context

See `proposal.md`. This change builds on `portable-skill-script-paths` (PR #1), so all shipped skills—including the new `pds-workspace` skill—reference bundled scripts via skill-root relative paths (`scripts/<file>.mjs`) and coordinate cross-skill logic via skill-level delegation.

Current catalog description budget is `4,021 / 5,000` characters (`979` chars headroom), allowing a focused `pds-workspace` skill (`<= 380` chars) well within budget.

## Goals / Non-Goals

**Goals:**
- Separate `.pro-designer/` (ephemeral scratchpad: `workspace/`, `handoff/`, local `config.json`) from long-lived design contracts (`themesDir`, `casesDir`, `prototypesDir`).
- Support team-shared (`.pro-designer.json`), repo-local untracked (`.pro-designer/config.json`), user-global zero-trace (`$XDG_CONFIG_HOME/pro-designer/config.json` / `~/.config/pro-designer/config.json`, fallback `$PLUGIN_DATA/config.json`), and explicit `--config <path>` overrides.
- Provide `skills/pds-workspace/scripts/resolve-workspace.mjs` (`resolve` and `set`) following the non-interactive CLI contract (`--help`, `<= 10,000` chars `stdout` JSON, actionable `stderr`, exit `0`/`1`/`2`, idempotent atomic writes).
- Physically isolate Visual Prototypes outside production `src/` to prevent implementation-anchoring contamination while retaining stack sniffing for engineering pragmatism.
- Defer `.gitignore` advice to post-task responses without modifying `.gitignore` or `.git/info/exclude` during skill runs.

**Non-Goals:**
- Modifying `.gitignore` or `.git/info/exclude` automatically during skill execution.
- Adding a configuration key for `.pro-designer/handoff/` (remains ephemeral default; rare overrides rely on project instructions).
- Re-introducing `mcp.json` or a bundled stdio MCP server.

## Decisions

### 1. Storage Taxonomy & Visual Prototype Isolation
- **Ephemeral scratchpad (`.pro-designer/`)**: `.pro-designer/workspace/` (moodboard, `palette.json`, `studio.html`, `workbench.html`, `_references/`, `_cases_sandbox/`, temporary `type-specimen.html`), `.pro-designer/handoff/<view>/`, and `.pro-designer/config.json`.
- **Long-lived contracts (configurable)**:
  - `themesDir`: compiled Theme Skills (`pds-theme-compiler`).
  - `casesDir`: reusable Case Suites (`pds-case-builder`).
  - `prototypesDir`: Visual Prototypes (`pds-visual-prototyper`), physically isolated **outside `src/`** (recommended default `design/prototypes` when confirmed) to prevent implementation-anchoring contamination while keeping stack sniffing for engineering complexity awareness.
- *Alternative considered*: Placing prototypes inside `src/_visual_prototypes/` for Tailwind/TS convenience. Rejected because placing prototype source beside production code invites direct imports/copying and anchors production architecture.

### 2. Multi-Tier Config Schema, Cascade & `resolve-workspace.mjs` Contract
Config JSON shape (all keys optional strings):
```json
{
  "themesDir": "design/themes",
  "casesDir": "design/cases",
  "prototypesDir": "design/prototypes"
}
```
Precedence per field (highest → lowest):
1. Repeatable `--config <path>` CLI flags (later flag overrides earlier flag; `source: "custom-config"`)
2. `<cwd>/.pro-designer/config.json` (`source: "local"`)
3. `<cwd>/.pro-designer.json` (`source: "project"` — note `.gitignore` pattern `.pro-designer/` ignores the directory, not this file)
4. `$XDG_CONFIG_HOME/pro-designer/config.json` or `~/.config/pro-designer/config.json`, falling back to `$PLUGIN_DATA/config.json` if `PLUGIN_DATA` is set and XDG/home config is absent (`source: "global"`)
5. `unset` (`source: "unset"` — agents ask before writing long-lived assets)

CLI subcommands:
- `node scripts/resolve-workspace.mjs resolve [--project <dir>] [--config <path>]...`:
  - Emits JSON (`<= 10,000` chars): `projectRoot`, `configFiles` (`{ scope, path, exists, loaded, error? }`), `paths` (`{ themesDir, casesDir, prototypesDir }` each `{ value, resolved, source, withinProject }`), `git` (`{ isGitRepo, proDesignerExists, proDesignerIgnored, shouldSuggestGitignore }` via `execFileSync("git", ...)`), and `discovered` (`workspace`, `themes`, `cases`, `prototypes`, bounded cleanly).
- `node scripts/resolve-workspace.mjs set [--project <dir>] (--scope project|local|global | --config <path>) [--themes-dir <dir>] [--cases-dir <dir>] [--prototypes-dir <dir>] [--unset <keys>]`:
  - Rejects symlinks (`lstatSync`), validates non-empty string values, merges/updates fields, and writes atomically (`temp + renameSync`).
  - Exits `0` on success, `1` on runtime/symlink/JSON error, `2` on invalid flags or missing target/keys.

### 3. Skill-Level Delegation to `pds-workspace`
- All `pds-*` and craft skills delegate path/config discovery and Git ignore status checks to `pds-workspace`.
- `pds-workspace/SKILL.md` stays concise (`<= 60` lines, `description <= 380` chars with `Not for ...` boundaries) and invokes `node scripts/resolve-workspace.mjs` via relative path.

## Risks / Trade-offs

- **[Untrusted repo `.pro-designer.json` pointing outside project]** → `resolve` computes `withinProject: boolean` via `realpathSync`/normalized path prefix check; `pds-workspace/SKILL.md` instructs agents to confirm explicitly with the user before writing to any path where `withinProject === false`.
- **[Symlink attack on config read/write]** → `resolve-workspace.mjs` checks `lstatSync` on config files and refuses to overwrite symlinks on `set`.
- **[`stdout` overflow in repos with large directories]** → Bound `discovered` lists (shallow scan + deterministic truncation marker) so `stdout` never exceeds `10,000` chars.
