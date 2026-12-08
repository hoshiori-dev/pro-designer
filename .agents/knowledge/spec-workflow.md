Read this when starting a behaviour-changing task, writing or approving an OpenSpec change, or checking done criteria.

# OpenSpec Workflow & Completion

## 1-to-1 Shipped Component Contract

- **Scope:** `openspec/specs/skills/<name>/spec.md` pairs 1-to-1 with every `skills/<name>/`, and `openspec/specs/mcp/<name>/spec.md` pairs 1-to-1 with every `mcp/<name>/` (plus catalog invariants in `openspec/specs/skills/spec.md` and `openspec/specs/mcp/spec.md`).
- **Exemption:** changes confined to internal `scripts/`, `.agents/`, `.github/`, or project docs skip OpenSpec change proposals and human spec approval.

## Proposal, Approval & Archive Lifecycle

1. **Propose before editing shipped components:** draft an OpenSpec proposal/delta (`/openspec-propose` or `openspec` CLI) before modifying behavior under `skills/` or `mcp/`.
2. **Human approval in conversation:** pause for explicit human approval of the spec delta before coding shipped component changes.
3. **Implement & verify:** run scoped tests (`just test-one <file>`) during iteration and `just check` (including `just openspec-validate`) before completion.
4. **Archive before merge:** fold completed OpenSpec deltas into living specs under `openspec/specs/` before merging the PR.
5. **Updating OpenSpec skills:** run `just openspec-update` so `.agents/skills/openspec*/SKILL.md` keep `metadata.internal: "true"`.
6. **Handoff notes:** store session handoff scratch notes in `.agents/handoff/` (gitignored).

## Plugin Done Criteria

A change touching shipped components is complete only when:

- `just check` passes (formatting, lint, typecheck, tests, `validate-plugin --dist-check`, `check-harness`).
- Script CLI contracts and credential-free `stdio` MCP `tools/list` smoke tests pass.
- Behavioral evaluation matches the change's risk tier per [review](review.md), or any skipped/unverified check (e.g., Playwright Chromium or external API) is explicitly listed.
