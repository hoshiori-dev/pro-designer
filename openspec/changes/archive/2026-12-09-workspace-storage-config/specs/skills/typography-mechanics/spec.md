# Spec Delta

## ADDED Requirements

### Requirement: Workspace Discovery and Deferred Gitignore Reminder

`typography-mechanics` SHALL consult `pds-workspace` to locate active `themesDir` or `.pro-designer/workspace/` token sources and SHALL emit the post-task `.gitignore` reminder when creating temporary previews inside `.pro-designer/`.

#### Scenario: Sniffing configured themesDir and writing temporary specimen

- **WHEN** `typography-mechanics` generates a temporary specimen without an explicit mounted theme path
- **THEN** it checks `pds-workspace` for active themes or `.pro-designer/workspace/` and reminds the user if `.pro-designer/` is unignored in Git
