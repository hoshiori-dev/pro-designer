# pds-visual-prototyper Specification

## Purpose

Sniffs the target production project's real frontend stack and builds pure-aesthetic isomorphic visual prototypes under `/_visual_prototypes/` consuming the project's mounted Theme Skill tokens.

## Requirements

### Requirement: Isomorphic Stack Sniffing and Token Binding

`pds-visual-prototyper` SHALL sniff `package.json`, build/styling configs, and UI primitives to bound prototype engineering complexity, SHALL place prototypes as long-lived visual contracts in the resolved `prototypesDir` physically isolated outside production `src/` (defaulting to `design/prototypes` when confirmed), and SHALL bind Theme Skill tokens from resolved `themesDir` or mounted themes with zero wild color literals.

#### Scenario: Prototype adheres to target stack without new dependencies

- **WHEN** prototyping a view in a project using React + Tailwind or Vue + CSS variables
- **THEN** the prototype uses only installed stack primitives, mock data, and Theme Skill tokens from `themesDir` or mounted themes, asking before adding any new package

#### Scenario: Prototype isolates visual contract outside src while honoring stack pragmatism

- **WHEN** `pds-visual-prototyper` resolves `prototypesDir` via `pds-workspace` (defaulting to `design/prototypes` outside `src/`)
- **THEN** it places visual prototype files outside production `src/` to prevent implementation-anchoring contamination
