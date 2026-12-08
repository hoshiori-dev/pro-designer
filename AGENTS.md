# pro-designer

Cross-framework design engineering Agent Plugin following Agent Plugins v1.0.0 (tracking v1.1.0 `assets/icon.png`).

## Always

- **Root-as-plugin isolation:** `plugin.json`, `mcp.json`, `assets/`, `skills/`, and `mcp/` are shipped to users; `.agents/`, `scripts/`, `openspec/`, and `AGENTS.md` are internal-only. Never reference internal paths or nested `README.md` inside `skills/` or `mcp/`.
- **Portable v1.0.0 floor:** Keep manifests and skills strictly portable; do not generate client-specific adapters or root `CLAUDE.md`.
- **Mid-tier model floor:** Author shipped skills for mid-tier models (Sonnet / GPT-5 mini / Gemini Flash); keep procedures clear without over-choreographing judgements.
- **Non-interactive CLI & MCP contracts:** Shipped scripts accept flags only, emit bounded JSON to `stdout` (<=10k chars), write errors with fixes to `stderr`, exit `0`/`1`/`2`, and use `${PLUGIN_ROOT}` or `${PLUGIN_DATA}` (never in `mcp.json#command`).
- **Reversibility & authority:** Act alone only on reversible local edits. Never push, bump `plugin.json#version`, tag, release, weaken checks, or retry refused actions without explicit human approval. Use Conventional Commits with zero AI attribution.
- **Directory map:** `skills/` (5 shipped workflow skills) | `mcp/` (`openrouter-image` stdio server) | `openspec/specs/` (1-to-1 component specs) | `scripts/` (TypeScript validators & dist builder) | `.agents/knowledge/` (on-demand guides).

## Premises

- **Likely to change:** single maintainer; human checks between tasks; goals statable before work starts; multi-year maintenance horizon; portable v1.0.0 baseline only.
- **Deferred intentionally:** client-specific adapters (`.claude-plugin/`, `com.*`, `mcp_config.json`) are omitted while targeting the v1.0.0 portable floor; revisit if an unadapted target client fails to load the root package.
- **Stable conditions:** see [environment](.agents/knowledge/environment.md) and [skill-quality](.agents/knowledge/skill-quality.md).

## When To Read What

| Situation                                                               | Read                                                                     |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Configuring tools, credentials, or read-only control-plane files        | [.agents/knowledge/environment.md](.agents/knowledge/environment.md)     |
| Authoring, pruning, or evaluating shipped or internal skills            | [.agents/knowledge/skill-quality.md](.agents/knowledge/skill-quality.md) |
| Verifying changes, debugging checks, or checking MCP/script smoke rules | [.agents/knowledge/verification.md](.agents/knowledge/verification.md)   |
| Changing a check, hook, or CI file, or diagnosing a failing gate        | [.agents/knowledge/checks.md](.agents/knowledge/checks.md)               |
| Committing, taking outward actions, or handling a refused action        | [.agents/knowledge/authority.md](.agents/knowledge/authority.md)         |
| Opening PRs, managing labels, or reviewing GitHub settings              | [.agents/knowledge/platform.md](.agents/knowledge/platform.md)           |
| Starting a behaviour-changing task, OpenSpec delta, or done check       | [.agents/knowledge/spec-workflow.md](.agents/knowledge/spec-workflow.md) |
| Reviewing finished changes or running behavioral skill evaluations      | [.agents/knowledge/review.md](.agents/knowledge/review.md)               |

## Validation

- Fast check (<10s): `just check-fast`
- Full check: `just check`
- Single test file: `just test-one <file>`

## Keep In Sync

<!-- harness: keep-in-sync -->
