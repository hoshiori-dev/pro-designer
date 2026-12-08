set shell := ["bash", "-euo", "pipefail", "-c"]

export PAGER := "cat"
export NO_COLOR := "1"

default:
    @just --list

format:
    pnpm exec biome format --write .

format-check:
    pnpm exec biome format .

lint:
    pnpm exec biome check .

typecheck:
    pnpm exec tsc --noEmit

test:
    node --test scripts/*.test.ts

test-one file:
    node --test "{{file}}"

validate-plugin:
    node scripts/validate-plugin.ts --root .

check-harness:
    node scripts/check-harness.ts --root .

dist:
    node scripts/build-dist.ts --root .

dist-check:
    node scripts/validate-plugin.ts --root . --dist-check

check-fast: format-check lint typecheck validate-plugin

check: check-fast check-harness test dist-check
