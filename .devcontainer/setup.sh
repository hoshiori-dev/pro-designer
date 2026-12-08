#!/usr/bin/env bash
set -euo pipefail

if ! command -v node >/dev/null 2>&1; then
  echo "error: node >= 20 is required in PATH" >&2
  exit 1
fi

if ! command -v pnpm >/dev/null 2>&1; then
  echo "error: pnpm is required in PATH" >&2
  exit 1
fi

if [[ -f pnpm-lock.yaml ]]; then
  pnpm install --frozen-lockfile
else
  pnpm install
fi

if command -v pre-commit >/dev/null 2>&1 && [[ -f .pre-commit-config.yaml ]]; then
  pre-commit install
fi

for cmd in just biome betterleaks openspec gh uv; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "warning: optional or devcontainer tool '$cmd' not found on PATH; rebuild devcontainer or install it." >&2
  fi
done
