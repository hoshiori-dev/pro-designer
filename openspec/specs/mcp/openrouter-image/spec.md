# openrouter-image MCP Server Specification

## Purpose

Provides an isolated `stdio` MCP fallback for moodboard image generation when the host Coding Agent has no native image generation tool, keeping `OPENROUTER_API_KEY` out of workspace `.env` and shell history.

## Requirements

### Requirement: Single Tool Schema and Credential Isolation

`mcp/openrouter-image/server.mjs` SHALL expose exactly one tool, `generate_image(prompt, model, aspect_ratio, output_path)`, over newline-delimited JSON-RPC `stdio`, read `OPENROUTER_API_KEY` solely from `process.env`, and return an actionable error if called without a key.

#### Scenario: Credential-free tools/list discovery

- **WHEN** `server.mjs` is launched via `mcp.json` with `OPENROUTER_API_KEY` unset and receives `initialize` + `tools/list`
- **THEN** it returns exactly the `generate_image` tool schema and logs diagnostics only to `stderr`
