---
name: pds-workspace
description: "Resolves Pro Designer path configurations (themesDir, casesDir, prototypesDir), discovers existing themes/cases/prototypes, inspects .pro-designer/ Git ignore status, and persists workspace preferences. Use to locate or configure Pro Designer directories. Not for moodboard exploration (pds-theme-explorer), theme packaging (pds-theme-compiler), or prototyping (pds-visual-prototyper)."
license: Apache-2.0
compatibility: Requires Node.js >= 20 (or Bun >= 1.1) for scripts/resolve-workspace.mjs; uses git when present for read-only ignore checks.
---

# Workspace & Storage Resolver

Keep temporary design scratchpads separate from long-lived design contracts and resolve user-customizable paths deterministically across team and personal setups.

## Storage Model

- **Ephemeral scratchpad (`.pro-designer/`):** `workspace/` (moodboard, `palette.json`, `studio.html`, `workbench.html`, `_references/`, `_cases_sandbox/`, temporary `type-specimen.html`), `handoff/` (Step 5 -> 6 visual handoff bundles), and optional repo-local `config.json`.
- **Long-lived contracts (configurable, outside `src/`):**
  - `themesDir`: compiled Theme Skills (`pds-theme-compiler`).
  - `casesDir`: reusable Case Suites (`pds-case-builder`).
  - `prototypesDir`: Visual Prototypes (`pds-visual-prototyper`), physically isolated outside production `src/` to prevent implementation-anchoring contamination.

## Procedure

1. Resolve `--project` (and any `--config` path) to absolute paths before running [resolve-workspace.mjs](scripts/resolve-workspace.mjs) (`--help` for flags, since commands execute from the skill root) to merge configuration tiers (`--config <path>` > `.pro-designer/config.json` > `.pro-designer.json` > `$XDG_CONFIG_HOME/pro-designer/config.json` / `~/.config/pro-designer/config.json`, falling back to `$PLUGIN_DATA/config.json`) and discover existing assets:
   ```bash
   node scripts/resolve-workspace.mjs resolve --project <abs-project-root>
   ```
   Pass `--config <abs-config-path>` (repeatable) whenever the designer or project instructions specify an additional config file.
2. **Respect `unset` and `withinProject` guards:**
   - When a target key (`themesDir`, `casesDir`, `prototypesDir`) reports `source: "unset"` and no path was supplied in conversation, ask the designer where to store it before writing (recommending `design/prototypes` outside `src/` for visual prototypes).
   - If `paths.prototypesDir.insideSrc` is `true`, refuse writing prototypes inside production `src/` and ask for a non-`src/` location (e.g. `design/prototypes`).
   - If `withinProject` is `false` and the designer did not explicitly name that path in the current request, confirm explicitly before reading or writing outside the project root (out-of-project paths are not auto-scanned during `resolve`).
3. **Persist preferences only on request:** save approved paths to team-shared `.pro-designer.json` (`--scope project`), repo-local untracked `.pro-designer/config.json` (`--scope local`), user-global `~/.config/pro-designer/config.json` (`--scope global`), or a custom `--config <path>`:
   ```bash
   node scripts/resolve-workspace.mjs set --project <abs-project-root> --scope project --themes-dir design/themes --cases-dir design/cases --prototypes-dir design/prototypes
   ```
4. **Deferred `.gitignore` advice:** never edit `.gitignore` or `.git/info/exclude` during workflow execution. Whenever a task writes into `.pro-designer/` and `git.shouldSuggestGitignore` is `true`, advise the designer in your closing response to add `.pro-designer/` to `.gitignore` (team) or `.git/info/exclude` (personal zero-trace).

Done when: resolved paths, discovered assets, and Git ignore status are reported cleanly without unapproved file mutations.
