# Spec Delta

## ADDED Requirements

### Requirement: Deferred Gitignore Reminder for Distiller Workspace

`pds-design-distiller` SHALL consult `pds-workspace` after seeding `.pro-designer/workspace/` and SHALL emit the post-task `.gitignore` reminder when `git.shouldSuggestGitignore` is `true` without modifying `.gitignore`.

#### Scenario: Advising user to ignore .pro-designer after reference distillation

- **WHEN** `pds-design-distiller` creates `.pro-designer/workspace/` in a Git repository where `.pro-designer` is unignored
- **THEN** it completes without editing `.gitignore` and includes a closing reminder to ignore `.pro-designer/`
