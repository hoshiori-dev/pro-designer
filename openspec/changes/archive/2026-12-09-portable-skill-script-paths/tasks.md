# Tasks

## 1. Migrate Shipped Skills to Relative Script Paths and Delegation

- [x] 1.1 Update `skills/pds-design-distiller/SKILL.md` to invoke `scripts/distill-reference.mjs` via relative path and delegate `studio.html` generation to `pds-theme-explorer`; verify zero `${PLUGIN_ROOT}` or sibling script paths remain.
- [x] 1.2 Update `skills/pds-theme-compiler/SKILL.md` to invoke `scripts/compile-theme.mjs` and `scripts/render-palette-card.mjs` via relative paths and delegate `DESIGN.md` lint verification to `design-md`; verify zero `${PLUGIN_ROOT}` or sibling script paths remain.
- [x] 1.3 Update the remaining script-bearing workflow and craft skills (`skills/pds-theme-explorer/SKILL.md`, `skills/pds-handoff/SKILL.md`, `skills/typography-mechanics/SKILL.md`, `skills/oklch-color-ops/SKILL.md`, `skills/accessibility-audit/SKILL.md`, `skills/design-md/SKILL.md`) to invoke their bundled scripts via relative `scripts/<file>.mjs` paths; verify `node scripts/validate-plugin.ts --root .` passes.

## 2. Add Regression Test, Sync Docs, and Verify

- [x] 2.1 Add a test in `scripts/shipped-scripts.test.ts` asserting zero `${PLUGIN_ROOT}` or cross-skill `../.../scripts/` script paths across all `skills/*/SKILL.md` files and verifying every referenced `scripts/<file>` exists; verify `just test-one scripts/shipped-scripts.test.ts` passes.
- [x] 2.2 Update `AGENTS.md`, `README.md`, and `README.zh-CN.md` to remove stale `${PLUGIN_ROOT}` skill-path notes and clarify skill-root relative scripts; verify `just check` passes cleanly across formatting, lint, typecheck, OpenSpec, harness, tests, and dist archive checks.

## Workflow follow-up

- Archive `portable-skill-script-paths` into `openspec/specs/` before merging PR #1 and re-run `just check`.
