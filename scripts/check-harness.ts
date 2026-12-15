import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { extractRelativeLinks } from "./lib/frontmatter.ts";

const MAX_AGENTS_MD_LINES = 120;

const REQUIRED_PATHS = [
  "AGENTS.md",
  "justfile",
  "biome.json",
  "tsconfig.json",
  "package.json",
  "plugin.json",
  ".pre-commit-config.yaml",
  ".github/workflows/checks.yml",
  ".github/PULL_REQUEST_TEMPLATE.md",
  ".github/labels.yml",
  ".devcontainer/devcontainer.json",
  ".devcontainer/setup.sh",
  ".agents/knowledge/environment.md",
  ".agents/knowledge/harness-decisions.md",
  ".agents/knowledge/skill-quality.md",
  ".agents/knowledge/verification.md",
  ".agents/knowledge/checks.md",
  ".agents/knowledge/authority.md",
  ".agents/knowledge/platform.md",
  ".agents/knowledge/spec-workflow.md",
  ".agents/knowledge/review.md",
  ".agents/knowledge/reclamation.md",
  "scripts/validate-plugin.ts",
  "scripts/build-dist.ts",
  "scripts/check-harness.ts",
  "scripts/mark-internal-skills.ts",
  "openspec/config.yaml",
];

export interface HarnessReport {
  ok: boolean;
  root: string;
  agentsLines: number;
  knowledgeFiles: number;
  errors: string[];
}

function printHelp(): void {
  const lines = [
    "Usage: node scripts/check-harness.ts [--root <dir>]",
    "",
    "Verify repository harness integrity: AGENTS.md line budget, required paths,",
    "knowledge routing, relative links, justfile recipes, and zero unresolved markers.",
    "",
    "Example:",
    "  node scripts/check-harness.ts --root .",
  ];
  process.stdout.write(`${lines.join("\n")}\n`);
}

function getJustRecipes(root: string): Set<string> {
  try {
    const out = execFileSync("just", ["--summary"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return new Set(out.trim().split(/\s+/).filter(Boolean));
  } catch {
    const jfPath = path.join(root, "justfile");
    if (!existsSync(jfPath)) return new Set();
    const recipes = new Set<string>();
    for (const line of readFileSync(jfPath, "utf8").split(/\r?\n/)) {
      const m = /^([a-zA-Z0-9_-]+)(?:\s+[^:]*)?:(?!=)/.exec(line);
      if (m?.[1] && !["set", "export", "alias"].includes(m[1])) {
        recipes.add(m[1]);
      }
    }
    return recipes;
  }
}

export function checkHarness(rootDir: string): HarnessReport {
  const root = path.resolve(rootDir);
  const errors: string[] = [];

  if (existsSync(path.join(root, "CLAUDE.md"))) {
    errors.push("Root CLAUDE.md exists; keep AGENTS.md as the single root entrypoint.");
  }

  for (const rel of REQUIRED_PATHS) {
    if (!existsSync(path.join(root, rel))) {
      errors.push(`Missing required harness path: ${rel}`);
    }
  }

  const agentsPath = path.join(root, "AGENTS.md");
  let agentsText = "";
  let agentsLines = 0;
  if (existsSync(agentsPath)) {
    agentsText = readFileSync(agentsPath, "utf8");
    agentsLines = agentsText.split(/\r?\n/).length;
    if (agentsLines > MAX_AGENTS_MD_LINES) {
      errors.push(
        `AGENTS.md has ${agentsLines} lines (budget <= ${MAX_AGENTS_MD_LINES}). Move details into .agents/knowledge/.`,
      );
    }
    if (!agentsText.includes("## Keep In Sync")) {
      errors.push("AGENTS.md is missing '## Keep In Sync'.");
    }
    if (agentsText.includes("<!-- harness: keep-in-sync -->")) {
      errors.push("AGENTS.md still has unresolved '<!-- harness: keep-in-sync -->' marker.");
    }

    for (const target of extractRelativeLinks(agentsText)) {
      const resolved = path.resolve(root, target);
      if (!existsSync(resolved)) {
        errors.push(`AGENTS.md broken relative link: ${target}`);
      }
    }

    const recipes = getJustRecipes(root);
    for (const match of agentsText.matchAll(/`just ([a-zA-Z0-9_-]+)(?:\s+[^`]+)?`/g)) {
      const recipe = match[1];
      if (recipe && !recipes.has(recipe)) {
        errors.push(`AGENTS.md references unknown justfile recipe: 'just ${recipe}'.`);
      }
    }
  }

  const knowledgeDir = path.join(root, ".agents", "knowledge");
  let knowledgeFiles = 0;
  if (existsSync(knowledgeDir)) {
    for (const entry of readdirSync(knowledgeDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
      knowledgeFiles++;
      const rel = `.agents/knowledge/${entry.name}`;
      const abs = path.join(knowledgeDir, entry.name);
      const text = readFileSync(abs, "utf8");
      const firstLine = text.split(/\r?\n/)[0] ?? "";
      if (!firstLine.startsWith("Read this when ")) {
        errors.push(`${rel}:1 must start with 'Read this when ...'.`);
      }
      if (!agentsText.includes(rel)) {
        errors.push(`Unrouted knowledge file: ${rel} is not referenced in AGENTS.md.`);
      }
      for (const target of extractRelativeLinks(text)) {
        const resolved = path.resolve(knowledgeDir, target);
        if (!existsSync(resolved)) {
          errors.push(`${rel} broken relative link: ${target}`);
        }
      }
      checkNoPlaceholders(rel, text, errors);
    }
  }

  checkNoPlaceholders("AGENTS.md", agentsText, errors);
  const templateCheckFiles = [
    ".github/PULL_REQUEST_TEMPLATE.md",
    ".github/workflows/checks.yml",
    ".pre-commit-config.yaml",
    "justfile",
  ];
  for (const rel of templateCheckFiles) {
    const abs = path.join(root, rel);
    if (existsSync(abs)) {
      checkNoPlaceholders(rel, readFileSync(abs, "utf8"), errors);
    }
  }

  return {
    ok: errors.length === 0,
    root,
    agentsLines,
    knowledgeFiles,
    errors,
  };
}

function checkNoPlaceholders(rel: string, text: string, errors: string[]): void {
  if (text.includes("# CONFIGURE:")) {
    errors.push(`${rel} contains leftover '# CONFIGURE:' marker.`);
  }
  const withoutGhExpr = text.replace(/\$\{\{[^}]*\}\}/g, "");
  if (/\{\{[A-Z][A-Z0-9_]*\}\}/.test(withoutGhExpr)) {
    errors.push(`${rel} contains unresolved '{{...}}' placeholder.`);
  }
}

function main(): void {
  const args = process.argv.slice(2);
  let root = ".";

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    } else if (arg === "--root") {
      const val = args[++i];
      if (!val) {
        process.stderr.write("Error: --root requires a directory.\n");
        process.exit(2);
      }
      root = val;
    } else {
      process.stderr.write(`Unknown argument: ${arg}. Run with --help.\n`);
      process.exit(2);
    }
  }

  const report = checkHarness(root);
  process.stdout.write(`${JSON.stringify(report)}\n`);
  if (!report.ok) {
    for (const err of report.errors) {
      process.stderr.write(`check-harness FAIL: ${err}\n`);
    }
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main();
}
