# Design

## Context

See `proposal.md`. Agent Plugins v1.0.0 (`§7.1`, `§9.1–§9.2`) guarantees `${PLUGIN_ROOT}` expansion only inside `mcp.json` stdio subprocess configurations, while Agent Skills (`agentskills.io`) mandates that skills stay self-contained and invoke bundled scripts via skill-root relative paths (`scripts/<file>.mjs`). Currently all 8 script-bearing skills under `skills/` use `${PLUGIN_ROOT}/skills/<name>/scripts/...`, and two skills (`pds-design-distiller`, `pds-theme-compiler`) invoke scripts belonging to sibling skills.

## Goals / Non-Goals

**Goals:**
- Replace every `node "${PLUGIN_ROOT}/skills/<self>/scripts/<file>.mjs"` command in shipped `SKILL.md` files with `node scripts/<file>.mjs`.
- Replace the two cross-skill script invocations with skill-level delegation.
- Add a fast regression test in `scripts/shipped-scripts.test.ts` enforcing zero `${PLUGIN_ROOT}` or cross-skill script paths in `skills/*/SKILL.md`.
- Keep changes minimal and strictly scoped to script-path portability so PR #1 can land cleanly ahead of workspace storage/config work.

**Non-Goals:**
- Changing `.pro-designer/` workspace conventions, introducing `pds-workspace`, or modifying `pds-case-builder` / `pds-visual-prototyper` directory locations (handled separately in PR #2 `workspace-storage-config`).
- Changing any `.mjs` script runtime behavior or CLI flags.

## Decisions

### 1. Skill-Root Relative Script Invocation
- All 8 script-bearing skills (`pds-design-distiller`, `pds-theme-explorer`, `pds-theme-compiler`, `pds-handoff`, `typography-mechanics`, `oklch-color-ops`, `accessibility-audit`, `design-md`) switch from `node "${PLUGIN_ROOT}/skills/<name>/scripts/<file>.mjs"` to `node scripts/<file>.mjs`, matching existing markdown links (`[script.mjs](scripts/script.mjs)`).

### 2. Cross-Skill Delegation Over Cross-Directory Script Paths
- `pds-design-distiller`: step 4 delegates opening `studio.html` and continuing Step 2/3 directly to `pds-theme-explorer` instead of running `build-studio.mjs`.
- `pds-theme-compiler`: step 7 delegates `DESIGN.md` lint verification to `design-md` instead of running `design-md.mjs`.
- *Alternative considered*: Copying `build-studio.mjs` and `design-md.mjs` into sibling `scripts/` directories. Rejected because duplicating multi-hundred-line engines creates maintenance drift and bloats release archives.

### 3. Automated Regression Gate
- Add a test in `scripts/shipped-scripts.test.ts` scanning every `skills/*/SKILL.md` to reject `${PLUGIN_ROOT}` and `../.../scripts/` patterns and verify any referenced `scripts/<file>` exists inside that skill's own directory.

## Risks / Trade-offs

- **[Skill delegation requires host to load sibling skill]** → Both target skills (`pds-theme-explorer`, `design-md`) are always installed alongside the delegating skills in the plugin package, and `SKILL.md` instructions name the target skill explicitly so mid-tier models route cleanly.
