#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const HELP_TEXT = `Usage:
  node scripts/mark-internal-skills.ts [--root <dir>] [--check]

Ensure every SKILL.md under .agents/skills/ carries metadata.internal: "true"
so external skill installers do not expose internal workflow skills.

Example:
  node scripts/mark-internal-skills.ts --root .
`;

export function markInternalSkills(
  rootDir: string,
  options: { checkOnly?: boolean } = {},
): { ok: boolean; checked: number; updated: string[]; missing: string[] } {
  const skillsDir = path.join(path.resolve(rootDir), ".agents", "skills");
  if (!existsSync(skillsDir)) {
    return { ok: true, checked: 0, updated: [], missing: [] };
  }

  const updated: string[] = [];
  const missing: string[] = [];
  let checked = 0;

  for (const entry of readdirSync(skillsDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    if (!entry.isDirectory()) continue;
    const skillMdPath = path.join(skillsDir, entry.name, "SKILL.md");
    if (!existsSync(skillMdPath)) continue;
    checked++;

    const raw = readFileSync(skillMdPath, "utf8");
    const lines = raw.split(/\r?\n/);
    if (lines[0]?.trim() !== "---") {
      throw new Error(`${skillMdPath}: missing YAML frontmatter '---' on line 1.`);
    }
    const endIdx = lines.findIndex((line, idx) => idx > 0 && line.trim() === "---");
    if (endIdx < 0) {
      throw new Error(`${skillMdPath}: missing closing YAML frontmatter '---'.`);
    }

    const fmLines = lines.slice(1, endIdx);
    const metaIdx = fmLines.findIndex((line) => /^metadata:\s*$/.test(line));
    let hasInternalTrue = false;

    if (metaIdx >= 0) {
      let blockEnd = metaIdx + 1;
      while (blockEnd < fmLines.length && /^\s+/.test(fmLines[blockEnd] ?? "")) {
        if (/^\s+internal:\s*["']?true["']?\s*$/.test(fmLines[blockEnd] ?? "")) {
          hasInternalTrue = true;
        }
        blockEnd++;
      }
      if (!hasInternalTrue) {
        if (options.checkOnly) {
          missing.push(`.agents/skills/${entry.name}/SKILL.md`);
          continue;
        }
        fmLines.splice(blockEnd, 0, '  internal: "true"');
      }
    } else {
      if (options.checkOnly) {
        missing.push(`.agents/skills/${entry.name}/SKILL.md`);
        continue;
      }
      fmLines.push("metadata:", '  internal: "true"');
    }

    if (!hasInternalTrue) {
      const nextContent = ["---", ...fmLines, ...lines.slice(endIdx)].join("\n");
      writeFileSync(skillMdPath, nextContent);
      updated.push(`.agents/skills/${entry.name}/SKILL.md`);
    }
  }

  return {
    ok: missing.length === 0,
    checked,
    updated,
    missing,
  };
}

function main(): void {
  const args = process.argv.slice(2);
  let root = ".";
  let checkOnly = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "--help" || arg === "-h") {
      process.stdout.write(HELP_TEXT);
      process.exit(0);
    } else if (arg === "--root") {
      const val = args[++i];
      if (!val) {
        process.stderr.write("Error: --root requires a directory.\n");
        process.exit(2);
      }
      root = val;
    } else if (arg === "--check") {
      checkOnly = true;
    } else {
      process.stderr.write(`Unknown argument: ${arg}. Run with --help.\n`);
      process.exit(2);
    }
  }

  try {
    const res = markInternalSkills(root, { checkOnly });
    process.stdout.write(`${JSON.stringify(res)}\n`);
    if (!res.ok) {
      for (const m of res.missing) {
        process.stderr.write(`mark-internal-skills FAIL: ${m} missing metadata.internal: "true"\n`);
      }
      process.exit(1);
    }
  } catch (err) {
    process.stderr.write(
      `mark-internal-skills error: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main();
}
