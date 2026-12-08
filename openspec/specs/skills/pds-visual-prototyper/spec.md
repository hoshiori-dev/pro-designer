# pds-visual-prototyper Specification

## Purpose

Sniffs the target production project's real frontend stack and builds pure-aesthetic isomorphic visual prototypes under `/_visual_prototypes/` consuming the project's mounted Theme Skill tokens.

## Requirements

### Requirement: Isomorphic Stack Sniffing and Token Binding

`pds-visual-prototyper` SHALL inspect `package.json`, build/styling configs, and existing UI primitives before writing prototypes under `/_visual_prototypes/` using static mock data, strict Theme Skill token bindings (zero hardcoded wild color literals), and zero unapproved new dependencies or external cloud template MCP calls (Google Stitch / Claude Design forbidden).

#### Scenario: Prototype adheres to target stack without new dependencies

- **WHEN** prototyping a view in a project using React + Tailwind or Vue + CSS variables
- **THEN** the prototype uses only installed stack primitives, mock data, and Theme Skill tokens, asking before adding any new package
