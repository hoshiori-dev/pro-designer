# pds-workspace Specification

## Purpose

Resolves multi-tier workspace path configurations, discovers existing Pro Designer assets, inspects `.pro-designer/` Git ignore state without mutating repository files, and persists user-approved path preferences for long-lived design contracts.

## ADDED Requirements

### Requirement: Multi-Tier Configuration Cascade and Custom Config Paths

`resolve-workspace.mjs resolve` SHALL resolve `themesDir`, `casesDir`, and `prototypesDir` per field using the precedence `--config <path>` (repeatable, last wins) > `.pro-designer/config.json` (`local`) > `.pro-designer.json` (`project`) > `$XDG_CONFIG_HOME/pro-designer/config.json` or `~/.config/pro-designer/config.json` (`global`, falling back to `$PLUGIN_DATA/config.json` when unset), returning `unset` when unconfigured.

#### Scenario: Resolving merged fields across tiers and custom config flags

- **WHEN** `resolve-workspace.mjs resolve` runs with `.pro-designer.json`, `.pro-designer/config.json`, and `--config custom.json` defining overlapping and distinct directory keys
- **THEN** each key in `paths` reflects its highest-precedence non-empty value with `source` (`custom-config`, `local`, `project`, `global`, or `unset`) and `withinProject` provenance

### Requirement: Asset Discovery and Path Containment Provenance

`resolve-workspace.mjs resolve` SHALL flag `withinProject: false` for any resolved directory escaping the project root, SHALL inspect `.pro-designer/workspace/` state, and SHALL discover existing themes, case suites, and visual prototypes under configured directories plus `.agents/skills/` fallback locations.

#### Scenario: Detecting out-of-project config paths and existing assets

- **WHEN** `.pro-designer.json` sets `themesDir` to `../shared-themes` and `casesDir` to `design/cases` containing a suite
- **THEN** `resolve` reports `withinProject: false` for `themesDir`, `withinProject: true` for `casesDir`, and lists discovered suites under `discovered.cases`

### Requirement: Read-Only Git Ignore Inspection Without Mutation

`resolve-workspace.mjs resolve` SHALL inspect Git repository status and whether `.pro-designer` is ignored without modifying `.gitignore` or `.git/info/exclude`, reporting `shouldSuggestGitignore: true` when inside a Git repository where `.pro-designer` exists and is not ignored.

#### Scenario: Reporting unignored .pro-designer directory in a Git repository

- **WHEN** `resolve-workspace.mjs resolve` runs in a Git repository containing an unignored `.pro-designer/` directory
- **THEN** `git.shouldSuggestGitignore` is `true` and neither `.gitignore` nor `.git/info/exclude` is modified

### Requirement: Non-Interactive Configuration Persistence

`resolve-workspace.mjs set` SHALL persist one or more directory keys (`--themes-dir`, `--cases-dir`, `--prototypes-dir`) non-interactively to `--scope project|local|global` or `--config <path>` using atomic writes while rejecting symlink config targets and invalid CLI usage with exit `2`.

#### Scenario: Persisting project configuration and rejecting symlink targets

- **WHEN** `resolve-workspace.mjs set --scope project --themes-dir design/themes` runs on a regular or missing `.pro-designer.json`
- **THEN** it writes valid JSON exiting `0`, whereas targeting a symlink exits `1` with an actionable error on `stderr`
