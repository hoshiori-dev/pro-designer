# pds-theme-compiler Specification

## Purpose

Distills a mature `.pro-designer/workspace/` into a portable, zero-boilerplate elastic Theme Skill containing aesthetic decisions, rationale, anti-patterns, `DESIGN.md`, deterministic tokens, and rendered visuals.

## Requirements

### Requirement: Zero Sandbox Code Leakage

`pds-theme-compiler` and `compile-theme.mjs` SHALL forbid copying any `_cases_sandbox/` files or HTML/JSX/Vue/Svelte/JS/TS template source into the output Theme Skill directory.

#### Scenario: Compiler rejects sandbox or template code leakage

- **WHEN** `compile-theme.mjs --verify-only` inspects a Theme Skill containing `.html` or `.tsx` files or `_cases_sandbox` references
- **THEN** it exits `1` naming the leaking paths and how to remove them

### Requirement: Deterministic Tokens, Design Doc, and 16:9 Spec Card

`compile-theme.mjs` SHALL emit `tokens/palette.json`, `tokens/theme.css`, `DESIGN.md`, and `visuals/moodboard.png`, while `render-palette-card.mjs` renders the 1920x1080 16:9 4-quadrant `visuals/palette-spec.png` from the final `palette.json` (and supports `--emit-html` for deterministic preview/testing).

#### Scenario: Theme compilation produces self-contained package

- **WHEN** `compile-theme.mjs` compiles a valid workspace
- **THEN** the target Theme Skill includes `tokens/palette.json`, `tokens/theme.css`, `DESIGN.md`, `visuals/moodboard.png`, and emergent-only `references/`
