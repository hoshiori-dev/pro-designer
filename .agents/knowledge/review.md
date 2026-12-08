Read this when reviewing a finished change or running clean-context behavioral skill evaluations.

# Review & Risk-Tiered Behavioral Evaluation

## Clean-Context Code & Harness Review

Before finishing a multi-file change, verify in a clean-context subagent pass (handing only changed file paths and intended behavior) that:

- Shipped `skills/` and `mcp/` contain no repository-internal paths, no nested `README.md`, and no hardcoded maintainer hosts.
- All relative links resolve, `--help` outputs match documented behavior, and `dist` archives exclude `.agents/`, `scripts/`, and `openspec/`.

## Risk-Tiered Skill Evaluation

- **Full suite** (new skill, `description` rewrite, workflow restructure, or lowered model floor): evaluate in clean-context subagents on the mid-tier floor model (Sonnet / GPT-5 mini / Gemini Flash) with >=3 trigger prompts, >=3 sibling near-miss prompts, and 2–3 outcome tasks scored by a capable judge model against an explicit rubric, plus a strong-tier spot-check for rigidity.
- **Targeted regression:** re-run affected scenarios for localized instruction edits.
- **Mechanical only:** typos or formatting fixes record the skip reason explicitly.
- Never claim behavioral verification passed from syntax/lint checks alone; record prompts, solver tier, observation method, and any isolation degradation or skip reason.
