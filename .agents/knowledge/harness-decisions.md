Read this when checking or changing the harness itself, or when a premise in AGENTS.md no longer holds.

# Harness Premises & Key Decisions

Settled on 2026-12-16.

## Conditions this harness was designed for

| Condition | Value | How it was settled |
|---|---|---|
| Maintainers | Single maintainer owning the public repository (`hoshiori-dev/pro-designer`) | repo & platform conventions |
| Oversight | Human reviews between tasks and approves OpenSpec deltas, pushes, and releases | `AGENTS.md` & `authority.md` |
| Goal clarity | Goals are statable before work starts; shipped components follow OpenSpec deltas first | `AGENTS.md` & `spec-workflow.md` |
| Lifespan | Multi-year public repository across ongoing releases | `AGENTS.md` |
| Target agent clients | Portable Agent Plugins v1.0.0 floor without client-specific adapters (tracking v1.1.0 `assets/icon.png`) | `AGENTS.md` & `skill-quality.md` |
| Weakest model tier | Mid-tier models (`Sonnet` / `GPT-5 mini` / `Gemini Flash`) | `AGENTS.md` & `skill-quality.md` |
| Runtime environment | Devcontainer / CI with Node `>= 22.18.0`, `pnpm`, `biome`, `openspec`, `betterleaks`; shipped `.mjs` scripts target Node `>= 20.0.0` | `environment.md` |

## Key Decisions & Rationale

| Decision | Why |
|---|---|
| Root-as-plugin isolation | Separating shipped files (`plugin.json`, `assets/`, `skills/`, `README*`) from internal files (`.agents/`, `scripts/`, `openspec/`, `AGENTS.md`) and enforcing an allowlist via `dist-check` guarantees release archives never leak repo-internal tooling, specs, or nested `README.md` files. |
| Agent Plugins v1.0.0 portable floor without client adapters | Relying on the standard root package layout avoids maintaining redundant `.claude-plugin/`, `com.*`, `mcp_config.json`, or root `CLAUDE.md` adapters until an unadapted target client fails to load the root bundle. |
| Mid-tier model floor calibration | Writing skills for `Sonnet` / `GPT-5 mini` / `Gemini Flash` with explicit `Not for ...` boundaries, tight budgets (`<= 500` lines, `<= 600` desc chars), and one default procedure bounds workflow variance without over-choreographing judgement. |
| Non-interactive bounded-JSON CLI contracts | Requiring flag-only inputs, bounded `stdout` JSON (`<= 10,000` chars), actionable `stderr` diagnostics, `0`/`1`/`2` exit codes, and skill-root relative `scripts/` invocations keeps agent tool calls deterministic and prevents context overflow. |
| OpenSpec 1:1 component specs | Pairing every `skills/<name>/` and `mcp/<name>/` 1-to-1 with `openspec/specs/` and requiring human spec approval before shipped changes protects plugin contracts while letting internal scripts, docs, and CI changes proceed without spec ceremony. |
| Reversibility-gated human-only push and release | Allowing agents to act autonomously on local reversible edits while gating `git push`, `plugin.json#version` bumps, tags, releases, GitHub settings/labels, and OpenSpec approvals on explicit human action prevents irreversible public mistakes despite container `gh` or `SSH_AUTH_SOCK` reach. |

## Left out on purpose

- **Client-specific adapters (`.claude-plugin/`, `com.*`, `mcp_config.json`, root `CLAUDE.md`)**: omitted while targeting the Agent Plugins v1.0.0 portable floor; revisit if an unadapted target client fails to load the root package.
- **Playwright Chromium in `devDependencies` and proprietary client CLIs (`claude`, `codex`, `agy`) in the baseline container**: omitted to keep the container and repository lean; visual scripts discover Playwright at user runtime and exit `1` with install instructions when absent.
- **Mechanical gating of aesthetic design quality and live browser UX**: left to human review and risk-tiered behavioral evaluations rather than brittle assertions.

## Source of truth

[AGENTS.md](../../AGENTS.md) summarizes these premises; when a premise shifts or a left-out decision is revisited, update both files together after maintainer agreement.
