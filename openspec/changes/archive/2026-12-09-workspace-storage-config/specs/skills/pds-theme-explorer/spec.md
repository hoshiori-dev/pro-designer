# Spec Delta

## ADDED Requirements

### Requirement: Configured Case Discovery and Deferred Gitignore Reminder

`pds-theme-explorer` SHALL consult `pds-workspace` to discover case suites in resolved `casesDir` (plus `.agents/skills/`) and SHALL remind the user to ignore `.pro-designer/` in its post-task response when `git.shouldSuggestGitignore` is `true` without modifying `.gitignore`.

#### Scenario: Discovering configured case suites and emitting deferred gitignore reminder

- **WHEN** `pds-theme-explorer` runs Step 3 probing in a Git repository where `.pro-designer/` is not ignored and `casesDir` is set to `design/cases`
- **THEN** it discovers suites in `design/cases` and appends a `.gitignore` / `.git/info/exclude` reminder post-task
