# Spec Delta

## ADDED Requirements

### Requirement: Skill-Root Relative Script Paths and Skill-Level Delegation

Every shipped `skills/<name>/SKILL.md` SHALL reference its own bundled scripts strictly via skill-root relative paths (`scripts/<file>.mjs`), SHALL pass absolute project/workspace paths for CLI file or directory arguments so commands succeed when executed from the skill root, SHALL NOT reference `${PLUGIN_ROOT}/skills/` or cross-skill script paths (`../<other>/scripts/`), and SHALL delegate cross-skill responsibilities at the skill level rather than invoking another skill's script path directly.

#### Scenario: Shipped skills use only relative script paths and skill-level delegation

- **WHEN** `node --test scripts/shipped-scripts.test.ts` inspects all shipped `skills/*/SKILL.md` files
- **THEN** zero `SKILL.md` files contain `${PLUGIN_ROOT}` or cross-skill `../.../scripts/` paths and every bundled script reference resolves inside its own `scripts/` directory
