# Tasks

## 1. Implement `pds-workspace` Skill and Resolver Script

- [x] 1.1 Create `skills/pds-workspace/scripts/resolve-workspace.mjs` implementing `resolve` (`--project`, repeatable `--config`, cascade merge across custom/local/project/global, `withinProject`, bounded asset discovery, read-only Git ignore detection) and `set` (`--scope project|local|global` / `--config`, `--themes-dir`, `--cases-dir`, `--prototypes-dir`, `--unset`, symlink rejection, atomic writes) and verify `--help` exits `0` with bounded JSON output.
- [x] 1.2 Author `skills/pds-workspace/SKILL.md` (`<= 500` lines, `description <= 380` chars with `Not for ...`, `compatibility` header, relative `scripts/resolve-workspace.mjs` examples, `withinProject: false` confirmation rule, deferred `.gitignore` advice rule) and verify `node scripts/validate-plugin.ts --root .` passes once its 1-to-1 spec is synced or during verification.
- [x] 1.3 Add unit/CLI tests for `resolve-workspace.mjs` in `scripts/shipped-scripts.test.ts` covering cascade precedence, repeatable `--config`, `withinProject`, read-only Git ignore detection, atomic `set`, symlink rejection, idempotence, and exit `2` usage errors, verifying `just test-one scripts/shipped-scripts.test.ts` passes.

## 2. Update Workflow and Craft Skills for Storage Separation and Prototype Isolation

- [x] 2.1 Update `skills/pds-case-builder/SKILL.md` and `skills/pds-case-builder/assets/case-prompt-template.md` to resolve `casesDir` via `pds-workspace` (asking when `unset`, treating `.agents/skills/` as optional) and verify no hardcoded `.agents/skills/` storage assumption remains.
- [x] 2.2 Update `skills/pds-theme-compiler/SKILL.md` to resolve `themesDir` via `pds-workspace` (asking when `unset`) before compiling `<themesDir>/<theme-name>/`.
- [x] 2.3 Update `skills/pds-visual-prototyper/SKILL.md` to isolate prototypes as long-lived visual contracts in `prototypesDir` outside production `src/` (recommending `design/prototypes` when `unset`), clarify stack sniffing is for engineering pragmatism rather than `src/` placement, resolve themes from `themesDir` via `pds-workspace`, and verify no `/_visual_prototypes/` requirement remains.
- [x] 2.4 Update `skills/pds-design-distiller/SKILL.md`, `skills/pds-theme-explorer/SKILL.md`, and `skills/pds-handoff/SKILL.md` to resolve `casesDir` / `prototypesDir` via `pds-workspace` and emit deferred `.gitignore` reminders when `git.shouldSuggestGitignore` is `true` without editing `.gitignore`.
- [x] 2.5 Update craft skills (`skills/typography-mechanics/SKILL.md`, `skills/oklch-color-ops/SKILL.md`, `skills/accessibility-audit/SKILL.md`, `skills/design-md/SKILL.md`) to consult `pds-workspace` for active `themesDir`/workspace discovery and include the post-task `.gitignore` reminder in `typography-mechanics`; verify `just test-one scripts/shipped-scripts.test.ts` passes.

## 3. Sync Repository Documentation and Run Full Integration Checks

- [x] 3.1 Update `AGENTS.md` (directory map: `7` `pds-*` workflow skills + `4` craft skills), `README.md`, and `README.zh-CN.md` (document `pds-workspace`, two-tier storage, visual prototype isolation outside `src/`, and `.gitignore` guidance) and verify `just check-harness` passes.
- [x] 3.2 Run `just check` (Biome format/lint, `tsc --noEmit`, `validate-plugin --dist-check`, `openspec-validate`, `check-harness`, and all `node --test` suites) and clean-context behavioral evaluations for the new/modified skills, confirming all gates exit `0`.

## Workflow follow-up

- Archive `workspace-storage-config` into `openspec/specs/` before merging PR #2 and re-run `just check`.
