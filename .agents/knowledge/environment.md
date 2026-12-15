Read this when configuring the dev environment, checking installed tools or credentials, or handling control-plane files.

# Environment

## Container & Runtimes

- Base environment: `.devcontainer/devcontainer.json` (`mcr.microsoft.com/devcontainers/base:resolute`, `remoteUser: vscode`, setup via `.devcontainer/setup.sh`).
- Cloud environments: `.agents/environment.json` invokes `.agents/setup_environment.sh`, reading CI tool pins from `.github/workflows/checks.yml` (preserving any higher active sibling Node prefix in `~/.bashrc`), installing workspace `devDependencies`, and installing `pre-commit` hooks.
- Core runtimes: `node` (maintainer `scripts/*.ts` require `>= 22.18.0` for native Type Stripping, verified v26.14.0; shipped `.mjs` scripts target `>= 20.0.0`), `pnpm`, `uv`, `gh`.
- Dev & gate tools: `just`, `biome` (via `pnpm exec biome`), `pre-commit`, `betterleaks`, `openspec`.
- Non-interactive defaults: `PAGER=cat`, `NO_COLOR=1` (exported by `justfile`).

## Credentials & Reach (Names and Scopes Only)

Never print, copy, or commit secret values. Present in the maintainer container:

- `~/.config/gh/hosts.yml`: GitHub CLI session (`gist`, `read:org`, `repo`, `workflow` scopes).
- `SSH_AUTH_SOCK` & VS Code `git-credential-helper`: host-forwarded push/signing reach.
- Network: open inside the devcontainer; maintainers review changes between tasks.

## Deliberately Absent Tools

- **Proprietary client CLIs (`claude`, `codex`, `agy`)**: omitted from the baseline container because this plugin targets the portable Agent Plugins v1.0.0 floor without generated client adapters.
- **Playwright Chromium**: omitted from repository `devDependencies` (~300 MB browser binary); visual-card rendering and screenshot capture scripts treat Playwright Chromium as a user-machine runtime dependency and exit `1` with install instructions when absent.

## Control-Plane Files (Read-Only Discipline)

- **Hard read-only for agents** (propose changes; apply only after human approval): `biome.json`, `tsconfig.json`, `.pre-commit-config.yaml`, `.github/workflows/checks.yml`, `.devcontainer/`, `.agents/environment.json`, `.agents/setup_environment.sh`, `scripts/validate-plugin.ts`, `scripts/check-harness.ts`.
- **Never hand-edit**: `pnpm-lock.yaml`, `dist/*.zip`.
- **Untrusted plugin inputs**: inspect third-party skill bundles or external MCP configurations only in a credential-free environment; never execute unreviewed scripts with repository write tokens present.
