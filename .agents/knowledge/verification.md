Read this when verifying work before calling a task done, debugging a failing check, or running behavioral evaluations.

# Verification & Feedback

## Task-Runner Commands

All verification commands run non-interactively via `justfile` (`PAGER=cat`, `NO_COLOR=1`):

- **Fast check (`just check-fast`, target <10s):** runs `format-check`, `lint`, `typecheck`, and `validate-plugin` on the clean tree without building archives or running slow suites.
- **Full check (`just check`):** runs `check-fast`, the full `node --test` suite (`scripts/*.test.ts` plus `mcp/openrouter-image/smoke.test.mjs` when present), and `dist-check` (builds `dist/pro-designer-<version>.zip` and validates unpacked allowlist & symlink containment).
- **Scoped test (`just test-one <file>`):** runs a single `node --test` file in under a second for rapid iteration.

## Shipped Script & MCP Verification

- **Shipped `.mjs` scripts (`skills/*/scripts/*.mjs`):** run each modified script in an isolated temporary directory checking `--help` with its example, representative success, repeated-run idempotence, bounded `stdout` JSON (<=10,000 chars), and exit code `2` with actionable `stderr` on invalid arguments.
- **Bundled `stdio` MCP (`mcp.json` / `mcp/*/`):** run the smoke test in a credential-free environment (`OPENROUTER_API_KEY` unset) expanding `${PLUGIN_ROOT}` to the repo root and `${PLUGIN_DATA}` to a temp directory, verifying `tools/list` schemas cleanly.
- **Explicit unverified reporting:** never infer live client UX, live OpenRouter image generation, or Playwright Chromium PNG rendering from green unit/lint checks; mark any unexecuted runtime check explicitly as unverified with its exact command.

## Human-Only Verification

The following cannot be verified mechanically in CI or unit tests and remain with a human reviewer:

- Aesthetic quality of generated moodboards, Oklch palettes, prototypes, and 16:9 palette cards.
- Live browser interactivity of `studio.html` and `workbench.html`.
- Real-client CLI loading and interactive slash-command UX across target AI clients.
