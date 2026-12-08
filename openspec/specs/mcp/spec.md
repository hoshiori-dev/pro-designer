# MCP Servers Catalog Specification

## Purpose

Defines shared invariants for bundled MCP servers under `mcp/<name>/` and root `mcp.json`.

## Requirements

### Requirement: Portable mcp.json and Credential-Free Smoke Test

Root `mcp.json` SHALL declare `command` as a bare executable (never `${PLUGIN_ROOT}` or `${PLUGIN_DATA}`), pass `${PLUGIN_ROOT}` only in `args`/`env`/`cwd`, keep tool schemas minimal, and include a credential-free `stdio` `tools/list` smoke test per server.

#### Scenario: Portable mcp.json passes validation and smoke test

- **WHEN** `validate-plugin.ts` and the server's `smoke.test.mjs` run with API keys unset
- **THEN** `mcp.json` passes portable checks and `tools/list` returns valid schemas cleanly
