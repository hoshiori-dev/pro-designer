# Spec Delta

## ADDED Requirements

### Requirement: Ephemeral Scratchpad Isolation and Deferred Gitignore Reminder

Skills that create or write inside `.pro-designer/` SHALL treat `.pro-designer/` as an ephemeral local scratchpad, SHALL NOT modify `.gitignore` or `.git/info/exclude` during execution, and SHALL remind the user in their post-task response when `pds-workspace` reports `git.shouldSuggestGitignore: true`.

#### Scenario: Post-task gitignore reminder without repository mutation

- **WHEN** a workflow skill creates `.pro-designer/workspace/` inside a Git repository where `.pro-designer` is not yet ignored
- **THEN** the skill completes without editing `.gitignore` and includes a closing suggestion to add `.pro-designer/` to `.gitignore` or `.git/info/exclude`
