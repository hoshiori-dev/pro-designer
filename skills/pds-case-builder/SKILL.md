---
name: pds-case-builder
description: "Creates and edits customizable Case Suite Skills (resolved via pds-workspace) with purely declarative multi-medium case cards (Web, print poster, Remotion motion, Three.js 3D). Use when defining reusable aesthetic test suites. Not for running exploration loops (pds-theme-explorer) or compiling Theme Skills (pds-theme-compiler)."
license: Apache-2.0
---

# Case Suite Builder

Create reusable, project-scoped Case Suite Skills so designers can trigger multi-medium aesthetic probes with one slash command without repeating scene prompts.

## Procedure

1. Consult `pds-workspace` to resolve `casesDir`; if `source: "unset"` and no destination was specified, ask the designer where to store the suite (e.g., `design/cases`, `.agents/skills/` for optional host auto-discovery, or a personal library) before creating files. Before writing files, verify that the final `<suite-dir>` and its existing parent directories do not resolve via symlink outside the approved destination. Ask which media the suite covers (e.g., Swiss exhibition poster, Remotion kinetic opener, editorial web article, Three.js viewport) and choose a short `suite-<name>` identifier.
2. Create `<suite-dir>/SKILL.md` (where `<suite-dir>` defaults to `<casesDir>/<suite-name>`, or the explicit destination requested by the designer) that:
   - instructs the agent to read `.pro-designer/workspace/palette.json` and `.pro-designer/workspace/aesthetic-decisions.md` first;
   - builds each case from scratch under `.pro-designer/workspace/_cases_sandbox/<case-id>/`;
   - carries no starter code skeletons.
3. For each probe case, copy and fill [case-prompt-template.md](assets/case-prompt-template.md) into `<suite-dir>/cases/<NN>-<slug>.md`.
4. **Strict declarative rule:** keep every `cases/*.md` file strictly to the four sections (`Medium & Runtime`, `Fixed Content Payload`, `Aesthetic Probe Focus`, `Preview Deliverable`). Never embed HTML, CSS, JSX, or shader boilerplate inside case cards; locking fixed content payload lets different themes be compared purely on aesthetics.
5. **Optional host skill discovery:** keep `.agents/skills/` placement optional; only place or symlink `<project>/.agents/skills/<suite-name>` or `.claude/skills/<suite-name>` when the designer explicitly wants host auto-discovery.

Done when: `<suite-dir>/SKILL.md` and all `cases/*.md` files exist, contain all four declarative sections, and contain zero starter code templates.
