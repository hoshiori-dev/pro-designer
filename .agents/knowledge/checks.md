Read this when changing a check, hook, or CI workflow, or when a gate fails.

# Checks & Gates

## Gate Matrix

| Check              | Tool & Command                                          | Pre-commit Hook              | CI Job            | Purpose                                                                                   |
| ------------------ | ------------------------------------------------------- | ---------------------------- | ----------------- | ----------------------------------------------------------------------------------------- |
| Format & Lint      | `pnpm exec biome check .`                               | Yes (`biome-check`)          | `format-lint`     | Enforce formatting, lint rules, and style invariants                                      |
| Secret Scan        | `betterleaks git --staged --redact --no-banner`         | Yes (`betterleaks`)          | `secret-scan`     | Block accidental credentials before commit and on PRs                                     |
| Typecheck          | `pnpm exec tsc --noEmit`                                | No (in `check-fast`)         | `typecheck`       | Verify strict TypeScript across `scripts/**/*.ts`                                         |
| Unit & CLI Tests   | `node --test scripts/*.test.ts`                         | No (in `check`)              | `test`            | Verify script CLI contracts, MCP smoke, and zip builder                                   |
| Plugin & Dist Gate | `node scripts/validate-plugin.ts --root . --dist-check` | No (in `check-fast`/`check`) | `plugin-validate` | Enforce v1.0.0 manifest, isolation, budgets, OpenSpec pairing, SemVer, and dist allowlist |
| OpenSpec Strict | `just openspec-validate` | No (in `check-fast`/`check`) | `plugin-validate` | Validate all `openspec/specs/` and active changes strictly |

- **Hook budget:** `<= 10s` on staged files; `tsc`, full test suites, and archive builds stay out of the pre-commit hook and run via `just check` and CI.
- **Required GitHub status check:** `checks / gate` (summary job `gate` inside `.github/workflows/checks.yml`).
- **Deliberately not gated mechanically:** aesthetic design quality, live browser rendering UX, and client-specific interactive behavior (handled by human review and behavioral evaluations).

## Anti-Weakening & Control-Plane Rules

- Never weaken a check, lower a budget, add `--no-verify`, or edit test expectations to hide a failure. When a gate blocks, fix the root cause or propose a gate change to a human maintainer first.
- Agents may propose edits to check configurations (`biome.json`, `tsconfig.json`, `.pre-commit-config.yaml`, `.github/workflows/checks.yml`, `scripts/validate-plugin.ts`) only after explicit human approval.

## Toolchain Pinning

CI tool pins live in `.github/workflows/checks.yml` (mirrored in `.github/workflows/release.yml`); the devcontainer pins its features in `.devcontainer/devcontainer.json`; cloud environments read CI pins from `.github/workflows/checks.yml` via `.agents/environment.json` and `.agents/setup_environment.sh`. When one changes, check the others.
