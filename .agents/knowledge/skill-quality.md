Read this when authoring, reviewing, pruning, or evaluating shipped skills under skills/ or internal skills under .agents/skills/.

# Skill Quality & Catalog Design

## Target Model Floor & Authoring Craft

- **Weakest supported model tier:** mid-tier models (Claude Sonnet / GPT-5 mini / Gemini Flash).
- **Value test:** a skill earns its context cost only when it supplies domain conventions/APIs the floor model lacks or bounds variance on fragile workflows.
- **Specificity:** prescribe exact steps for fragile or ordered operations; state constraints and _why_ wherever capable judgement applies. Give one default procedure rather than unranked equal options.
- **Positive guidance:** pair critical prohibitions (e.g., never putting `${PLUGIN_ROOT}` in `mcp.json#command` or copying `_cases_sandbox/` into a compiled Theme Skill) with the exact positive alternative.

## Budgets, Boundaries & Layout

- **Description caps (enforced by `scripts/validate-plugin.ts`):**
  - Per shipped skill `description`: `<= 450` characters.
  - Combined `description` across all `skills/*/SKILL.md`: `<= 2,500` characters.
  - Open in third person, front-load domain nouns/verbs, and end with explicit `Not for ...` sibling boundaries so neighboring skills never steal triggers.
- **Body & progressive disclosure:**
  - `SKILL.md` must stay `<= 500` lines; keep common rules inline and split bulky low-frequency branches into `references/` behind explicit conditional pointers (`Read references/X.md when Y`).
  - Never duplicate `--help` flag tables inside `SKILL.md`; treat `--help` and schemas as live truth.
  - Never place `README.md` inside `skills/`.
  - Script-bearing skills must declare `compatibility` (`<= 500` chars) in frontmatter.
- **Internal skills:** any `SKILL.md` outside `skills/` (such as `.agents/skills/<name>/SKILL.md`) must set `metadata.internal: "true"` and must not share a `name` with any shipped skill.
- **Three pruning passes before shipping:** (1) deduplicate against `--help` and `references/`; (2) cut obsolete notes and exposition; (3) cut generic platitudes while preserving rare-branch guardrails.

## Shipped Script CLI & MCP Contracts

- **Scripts (`skills/*/scripts/*.mjs`):** self-contained Node.js ESM (`>= 20`), non-interactive (`stdin` prompts forbidden), `--help` with a real usage example, bounded JSON on `stdout` (`<= 10,000` chars; write large payloads to files and return paths), diagnostics with repair hints on `stderr`, exit `0` ok / `1` operational or validation failure / `2` CLI usage error, idempotent across retries.
- **MCP (`mcp.json` + `mcp/*/`):** `command` stays bare on `PATH` (e.g., `node`); `${PLUGIN_ROOT}` and `${PLUGIN_DATA}` appear only in `args`, `env`, or `cwd`.

## Risk-Tiered Behavioral Verification

- **Full suite** (new skill, `description`/trigger rewrite, workflow restructure, or lowered model tier): run clean-context subagent evaluations on the floor model tier using >=3 direct/indirect trigger prompts, >=3 sibling near-miss prompts, and 2–3 outcome tasks graded against a pre-declared rubric by a capable judge model (plus a strong-tier spot-check for rigidity).
- **Targeted regression:** re-run affected scenarios for localized instruction edits.
- **Mechanical only:** typos/formatting (record skip reason explicitly).
