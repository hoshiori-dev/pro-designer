# pro-designer

Cross-framework design engineering Agent Plugin following Agent Plugins v1.0.0 (tracking v1.1.0 `assets/icon.png`).

## Always

- **Root-as-plugin isolation:** `plugin.json`, `assets/`, `skills/`, and `README*` are shipped to users; `.agents/`, `scripts/`, `openspec/`, and `AGENTS.md` are internal-only. Never reference internal paths or nested `README.md` inside `skills/`.
- **Portable v1.0.0 floor:** Keep manifests and skills strictly portable; do not generate client-specific adapters or root `CLAUDE.md`.
- **Mid-tier model floor:** Author shipped skills for mid-tier models (Sonnet / GPT-5 mini / Gemini Flash); keep procedures clear without over-choreographing judgements.
- **Non-interactive CLI contracts:** Shipped scripts accept flags only, emit bounded JSON to `stdout` (<=10k chars), write errors with fixes to `stderr`, and exit `0`/`1`/`2`. `SKILL.md` invokes bundled scripts strictly via skill-root relative `scripts/` paths with skill-level delegation (reserving `${PLUGIN_ROOT}` / `${PLUGIN_DATA}` for optional `mcp.json` stdio entries, never in `mcp.json#command`).
- **Reversibility & authority:** Act alone only on reversible local edits. Never push, bump `plugin.json#version`, tag, release, weaken checks, or retry refused actions without explicit human approval. Use Conventional Commits with zero AI attribution.
- **Directory map:** `skills/` (7 `pds-*` workflow skills + 4 functional craft skills) | `openspec/specs/` (1-to-1 component specs) | `scripts/` (TypeScript validators & dist builder) | `.agents/knowledge/` (on-demand guides).

## Premises

- **Likely to change:** single maintainer; human checks between tasks; goals statable before work starts; multi-year maintenance horizon; portable v1.0.0 baseline only.
- **Deferred intentionally:** client-specific adapters (`.claude-plugin/`, `com.*`, `mcp_config.json`) are omitted while targeting the v1.0.0 portable floor; revisit if an unadapted target client fails to load the root package.
- **Stable conditions & rationales:** see [harness-decisions](.agents/knowledge/harness-decisions.md), [environment](.agents/knowledge/environment.md), and [skill-quality](.agents/knowledge/skill-quality.md).

## When To Read What

| Situation                                                               | Read                                                                     |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Checking or changing the harness itself, or when a premise moves        | [.agents/knowledge/harness-decisions.md](.agents/knowledge/harness-decisions.md) |
| Configuring tools, credentials, or read-only control-plane files        | [.agents/knowledge/environment.md](.agents/knowledge/environment.md)     |
| Authoring, pruning, or evaluating shipped or internal skills            | [.agents/knowledge/skill-quality.md](.agents/knowledge/skill-quality.md) |
| Verifying changes, debugging checks, or checking MCP/script smoke rules | [.agents/knowledge/verification.md](.agents/knowledge/verification.md)   |
| Changing a check, hook, or CI file, or diagnosing a failing gate        | [.agents/knowledge/checks.md](.agents/knowledge/checks.md)               |
| Committing, taking outward actions, or handling a refused action        | [.agents/knowledge/authority.md](.agents/knowledge/authority.md)         |
| Opening PRs, managing labels, or reviewing GitHub settings              | [.agents/knowledge/platform.md](.agents/knowledge/platform.md)           |
| Starting a behaviour-changing task, OpenSpec delta, or done check       | [.agents/knowledge/spec-workflow.md](.agents/knowledge/spec-workflow.md) |
| Reviewing changes, threat model, or behavioral skill evaluations            | [.agents/knowledge/review.md](.agents/knowledge/review.md)             |
| Briefing a clean-context subagent to review or audit a change            | [.agents/knowledge/reviewer-brief.md](.agents/knowledge/reviewer-brief.md) |
| Running periodic harness cleanup or checking premise drift              | [.agents/knowledge/reclamation.md](.agents/knowledge/reclamation.md)     |

## Validation

- Fast check (<10s): `just check-fast`
- Full check: `just check`
- Single test file: `just test-one <file>`
- Harness self-check: `just check-harness`

## Keep In Sync

Dispositions on drift: (1) fix small prose drift in the same change, (2) open a `harness:drift` note for deferred work, or (3) escalate conflicting rules to a human — conversation-only notes do not count. Code, `justfile`, and schemas outrank prose; when code changes invalidate a rule, update the rule in the same change.

| Concern               | Source of Truth                  | Sync Target & Check                            |
| --------------------- | -------------------------------- | ---------------------------------------------- |
| Shipped components    | `skills/`                        | `openspec/specs/` (`just validate-plugin`)     |
| Manifest & catalogs   | `plugin.json`                    | `README.md` (human review) & `openspec/specs/` |
| Task recipes & routes | `justfile`, `.agents/knowledge/` | `AGENTS.md` (`just check-harness`)             |
