Read this when running the periodic harness reclamation sweep or before a minor release.

# Harness Reclamation Routine

Last run: 2026-12-08

## Trigger & Cadence

- **Anchor event:** monthly or before tagging any minor release (`0.x.0`).

## Hunt List & Thinning Signal

1. **Broken routes or stale commands:** verify `just check-harness` passes and every command named in `.agents/knowledge/` matches `justfile`.
2. **Dead rules:** check if any rule in `AGENTS.md` or `.agents/knowledge/` protects against a defect that Biome, TypeScript, `validate-plugin.ts`, or `betterleaks` already enforces deterministically; remove prose duplicates.
3. **Budget bloat:** check `AGENTS.md` stays `<= 120` lines and each shipped `SKILL.md` stays `<= 500` lines with combined descriptions `<= 5,000` chars.
4. **Deferred adapters check:** confirm whether the portable Agent Plugins v1.0.0 floor still suffices for target clients or whether client adapters should be enabled.

## Premise Review Checklist

Re-confirm each premise in `AGENTS.md` with the maintainer:

- Single maintainer vs. multi-contributor team?
- Human review between tasks vs. unattended agents?
- Goals statable before work starts?
- Maintenance horizon still multi-year?
- Portable Agent Plugins v1.0.0 floor without client adapters still accurate?
