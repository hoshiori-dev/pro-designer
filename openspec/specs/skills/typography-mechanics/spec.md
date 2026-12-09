# typography-mechanics Specification

## Purpose

Executes objective typography engineering tasks—constraint-based font filtering, serverless specimen generation (`type-specimen.html`), fluid `clamp()` type scale math, `@font-face` metric overrides, and cross-medium font loading guardrails—without making subjective font-pairing decisions for the designer.

## Requirements

### Requirement: Objective Filtering and Serverless Type Specimen

`type-engine.mjs` SHALL filter verified open-source font metadata by objective constraints (`filter`) and emit a self-contained `type-specimen.html` comparison sheet (`specimen`) so the designer chooses fonts visually.

#### Scenario: Filtering and generating a comparison specimen

- **WHEN** `type-engine.mjs filter` and `type-engine.mjs specimen` run with objective constraints
- **THEN** `filter` outputs matching OFL fonts with real axes/metrics and `specimen` writes a standalone HTML comparison sheet exiting `0`

### Requirement: Deterministic Fluid Scale and Metric Overrides

`type-engine.mjs` SHALL compute fluid `clamp()` type scales (`scale`) and `@font-face` metric overrides (`metrics`: `size-adjust`, `ascent-override`, `descent-override`) and guide cross-medium font loading across Web, Remotion, Canvas, and Three.js.

#### Scenario: Computing scale CSS and metric overrides

- **WHEN** `type-engine.mjs scale` and `type-engine.mjs metrics` run with numeric parameters
- **THEN** `scale` emits valid `clamp()` CSS tokens and `metrics` emits exact percentage overrides

### Requirement: Workspace Discovery and Deferred Gitignore Reminder

`typography-mechanics` SHALL consult `pds-workspace` to locate active `themesDir` or `.pro-designer/workspace/` token sources and SHALL emit the post-task `.gitignore` reminder when creating temporary previews inside `.pro-designer/`.

#### Scenario: Sniffing configured themesDir and writing temporary specimen

- **WHEN** `typography-mechanics` generates a temporary specimen without an explicit mounted theme path
- **THEN** it checks `pds-workspace` for active themes or `.pro-designer/workspace/` and reminds the user if `.pro-designer/` is unignored in Git
