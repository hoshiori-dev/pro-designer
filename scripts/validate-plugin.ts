import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildDistArchive } from "./build-dist.ts";
import { extractRelativeLinks, parseSkillFrontmatter } from "./lib/frontmatter.ts";
import { parseZip } from "./lib/zip.ts";

const MAX_SKILL_LINES = 500;
const MAX_SKILL_DESC_CHARS = 600;
const MAX_COMBINED_DESC_CHARS = 5000;
const MAX_COMPATIBILITY_CHARS = 500;
const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const ALLOWED_DIST_ROOT_FILES = new Set([
  "plugin.json",
  "mcp.json",
  "README.md",
  "README.zh-CN.md",
  "LICENSE",
  "CHANGELOG.md",
]);
const ALLOWED_DIST_ROOT_DIRS = new Set(["assets", "skills", "mcp"]);
const FORBIDDEN_DIST_PREFIXES = [
  ".agents/",
  ".claude/",
  ".codex/",
  ".github/",
  ".devcontainer/",
  "scripts/",
  "openspec/",
  "specs/",
  "dist/",
  "node_modules/",
  "AGENTS.md",
  "CLAUDE.md",
  "justfile",
  "package.json",
  "pnpm-lock.yaml",
  "tsconfig.json",
  "biome.json",
  ".pre-commit-config.yaml",
];

export interface ValidationReport {
  ok: boolean;
  root: string;
  skillCount: number;
  combinedDescriptionChars: number;
  mcpServers: string[];
  distChecked: boolean;
  errors: string[];
}

function printHelp(): void {
  const lines = [
    "Usage: node scripts/validate-plugin.ts [--root <dir>] [--dist-check] [--dist <zip>]",
    "",
    "Validate portable Agent Plugin manifests, skills isolation/budgets, MCP config,",
    "OpenSpec 1-to-1 pairing, and release archive boundaries.",
    "",
    "Example:",
    "  node scripts/validate-plugin.ts --root . --dist-check",
  ];
  process.stdout.write(`${lines.join("\n")}\n`);
}

function compareSemver(a: string, b: string): number {
  const parse = (v: string) => {
    const core = (v.split("+")[0] ?? "").split("-")[0] ?? "";
    return core.split(".").map((n) => Number.parseInt(n, 10));
  };
  const [aMaj = 0, aMin = 0, aPat = 0] = parse(a);
  const [bMaj = 0, bMin = 0, bPat = 0] = parse(b);
  if (aMaj !== bMaj) return aMaj - bMaj;
  if (aMin !== bMin) return aMin - bMin;
  return aPat - bPat;
}

const PLUGIN_SCHEMA_URL = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";
const MCP_SCHEMA_URL = "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json";
const ALLOWED_PLUGIN_KEYS = new Set([
  "$schema",
  "name",
  "version",
  "description",
  "author",
  "homepage",
  "repository",
  "license",
  "keywords",
  "extensions",
]);
const ALLOWED_MCP_ROOT_KEYS = new Set(["$schema", "mcpServers"]);
const ALLOWED_STDIO_KEYS = new Set(["type", "command", "args", "env", "cwd"]);
const ALLOWED_HTTP_KEYS = new Set(["type", "url", "headers"]);

export function validatePlugin(
  rootDir: string,
  options: { distCheck?: boolean; distPath?: string } = {},
): ValidationReport {
  const root = path.resolve(rootDir);
  const errors: string[] = [];
  const shippedSkillNames = new Set<string>();
  let combinedDescriptionChars = 0;
  const mcpServerNames: string[] = [];

  // 1. plugin.json
  const pluginJsonPath = path.join(root, "plugin.json");
  let manifestVersion = "0.0.0";
  if (!existsSync(pluginJsonPath)) {
    errors.push(
      "plugin.json missing at repository root. Create a valid Agent Plugins v1.0.0 plugin.json.",
    );
  } else {
    try {
      const manifest = JSON.parse(readFileSync(pluginJsonPath, "utf8")) as Record<string, unknown>;
      if (manifest.$schema !== PLUGIN_SCHEMA_URL) {
        errors.push(`plugin.json#$schema must equal '${PLUGIN_SCHEMA_URL}'.`);
      }
      for (const key of Object.keys(manifest)) {
        if (!ALLOWED_PLUGIN_KEYS.has(key)) {
          errors.push(
            `plugin.json contains disallowed top-level key '${key}' under v1.0.0 schema.`,
          );
        }
      }
      if (typeof manifest.name !== "string" || !SKILL_NAME_RE.test(manifest.name)) {
        errors.push(
          "plugin.json#name must be lowercase alphanumeric/hyphen string (e.g. 'pro-designer').",
        );
      }
      if (typeof manifest.version !== "string" || !SEMVER_RE.test(manifest.version)) {
        errors.push("plugin.json#version must be a valid SemVer string (e.g. '0.1.0').");
      } else {
        manifestVersion = manifest.version;
        checkVersionMonotonicity(root, manifestVersion, errors);
      }
      if (typeof manifest.description !== "string" || manifest.description.trim().length === 0) {
        errors.push("plugin.json#description must be a non-empty string.");
      }
    } catch (err) {
      errors.push(
        `plugin.json is invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  // Optional v1.1.0 fixed-path icon validation
  const fixedIconPath = path.join(root, "assets", "icon.png");
  if (existsSync(fixedIconPath)) {
    const buf = readFileSync(fixedIconPath);
    if (
      buf.length < 8 ||
      buf[0] !== 0x89 ||
      buf[1] !== 0x50 ||
      buf[2] !== 0x4e ||
      buf[3] !== 0x47
    ) {
      errors.push("assets/icon.png is not a valid PNG file.");
    }
  }

  // 2. mcp.json
  const mcpJsonPath = path.join(root, "mcp.json");
  if (existsSync(mcpJsonPath)) {
    try {
      const mcp = JSON.parse(readFileSync(mcpJsonPath, "utf8")) as Record<string, unknown>;
      if (mcp.$schema !== MCP_SCHEMA_URL) {
        errors.push(`mcp.json#$schema must equal '${MCP_SCHEMA_URL}'.`);
      }
      for (const key of Object.keys(mcp)) {
        if (!ALLOWED_MCP_ROOT_KEYS.has(key)) {
          errors.push(`mcp.json contains disallowed top-level key '${key}' under v1.0.0 schema.`);
        }
      }
      const servers = mcp.mcpServers;
      if (!servers || typeof servers !== "object" || Array.isArray(servers)) {
        errors.push("mcp.json must contain an object at 'mcpServers'.");
      } else {
        for (const [serverName, cfg] of Object.entries(
          servers as Record<string, Record<string, unknown>>,
        )) {
          mcpServerNames.push(serverName);
          validateMcpServer(root, serverName, cfg, errors);
        }
      }
    } catch (err) {
      errors.push(`mcp.json is invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 3. Shipped skills under skills/
  const skillsDir = path.join(root, "skills");
  if (existsSync(skillsDir)) {
    const entries = readdirSync(skillsDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      if (!entry.isDirectory()) {
        errors.push(
          `skills/${entry.name} is not a directory; only skill directories belong under skills/.`,
        );
        continue;
      }
      const skillDir = path.join(skillsDir, entry.name);
      if (existsSync(path.join(skillDir, "README.md"))) {
        errors.push(
          `skills/${entry.name}/README.md is forbidden; SKILL.md is the sole entry point for shipped skills.`,
        );
      }
      const skillMdPath = path.join(skillDir, "SKILL.md");
      if (!existsSync(skillMdPath)) {
        errors.push(`skills/${entry.name}/SKILL.md is missing.`);
        continue;
      }
      const raw = readFileSync(skillMdPath, "utf8");
      const lineCount = raw.split(/\r?\n/).length;
      if (lineCount > MAX_SKILL_LINES) {
        errors.push(
          `skills/${entry.name}/SKILL.md has ${lineCount} lines (limit ${MAX_SKILL_LINES}); move low-frequency detail to references/.`,
        );
      }

      try {
        const parsed = parseSkillFrontmatter(raw);
        const sName = parsed.fields.name;
        const sDesc = parsed.fields.description;
        if (!sName || !SKILL_NAME_RE.test(sName) || sName.length > 64) {
          errors.push(
            `skills/${entry.name}/SKILL.md frontmatter 'name' must match ^[a-z0-9]+(-[a-z0-9]+)*$ (<=64 chars).`,
          );
        } else {
          if (sName !== entry.name) {
            errors.push(
              `skills/${entry.name}/SKILL.md frontmatter name '${sName}' does not match directory '${entry.name}'.`,
            );
          }
          shippedSkillNames.add(sName);
        }

        if (!sDesc || sDesc.trim().length === 0) {
          errors.push(`skills/${entry.name}/SKILL.md requires a non-empty 'description'.`);
        } else {
          if (!/\bNot for\s+/i.test(sDesc)) {
            errors.push(
              `skills/${entry.name}/SKILL.md description must include a 'Not for ...' negative trigger boundary.`,
            );
          }
          if (sDesc.length > MAX_SKILL_DESC_CHARS) {
            errors.push(
              `skills/${entry.name}/SKILL.md description is ${sDesc.length} chars (limit ${MAX_SKILL_DESC_CHARS}).`,
            );
          }
          combinedDescriptionChars += sDesc.length;
        }

        const hasScripts = existsSync(path.join(skillDir, "scripts"));
        if (hasScripts) {
          const compat = parsed.fields.compatibility;
          if (!compat || compat.trim().length === 0 || compat.length > MAX_COMPATIBILITY_CHARS) {
            errors.push(
              `skills/${entry.name}/SKILL.md bundles scripts/ so 'compatibility' frontmatter (1..${MAX_COMPATIBILITY_CHARS} chars) is required.`,
            );
          }
        }

        for (const relTarget of extractRelativeLinks(parsed.body)) {
          const resolved = path.resolve(skillDir, relTarget);
          if (!resolved.startsWith(skillDir + path.sep) && resolved !== skillDir) {
            errors.push(
              `skills/${entry.name}/SKILL.md link '${relTarget}' escapes the skill directory.`,
            );
          } else if (!existsSync(resolved)) {
            errors.push(`skills/${entry.name}/SKILL.md broken relative link: '${relTarget}'.`);
          }
        }
      } catch (err) {
        errors.push(
          `skills/${entry.name}/SKILL.md frontmatter error: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  if (combinedDescriptionChars > MAX_COMBINED_DESC_CHARS) {
    errors.push(
      `Combined shipped skill descriptions total ${combinedDescriptionChars} chars (limit ${MAX_COMBINED_DESC_CHARS}). Trim descriptions to stay within budget.`,
    );
  }

  // 3b. Recursive isolation scan across shipped skills/ and mcp/
  for (const shippedDir of ["skills", "mcp"]) {
    const absShipped = path.join(root, shippedDir);
    if (existsSync(absShipped)) {
      scanShippedTree(absShipped, shippedDir, errors);
    }
  }

  // 4. Internal skills under .agents/skills/
  const internalSkillsDir = path.join(root, ".agents", "skills");
  if (existsSync(internalSkillsDir)) {
    for (const entry of readdirSync(internalSkillsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const skillMdPath = path.join(internalSkillsDir, entry.name, "SKILL.md");
      if (!existsSync(skillMdPath)) continue;
      try {
        const parsed = parseSkillFrontmatter(readFileSync(skillMdPath, "utf8"));
        if (parsed.metadata.internal !== "true") {
          errors.push(
            `.agents/skills/${entry.name}/SKILL.md must set metadata.internal: "true" to stay hidden from installers.`,
          );
        }
        if (parsed.fields.name && shippedSkillNames.has(parsed.fields.name)) {
          errors.push(
            `Internal skill '${parsed.fields.name}' collides with shipped skill under skills/.`,
          );
        }
      } catch (err) {
        errors.push(
          `.agents/skills/${entry.name}/SKILL.md error: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  // 5. OpenSpec 1-to-1 pairing when openspec/specs/ exists
  const openspecDir = path.join(root, "openspec", "specs");
  if (existsSync(openspecDir)) {
    const skillSpecsDir = path.join(openspecDir, "skills");
    for (const skillName of shippedSkillNames) {
      const specFile = path.join(skillSpecsDir, skillName, "spec.md");
      if (!existsSync(specFile)) {
        errors.push(
          `OpenSpec 1-to-1 gap: skills/${skillName} is missing ${path.relative(root, specFile)}.`,
        );
      }
    }
    if (existsSync(skillSpecsDir)) {
      for (const entry of readdirSync(skillSpecsDir, { withFileTypes: true })) {
        if (entry.isDirectory() && !shippedSkillNames.has(entry.name)) {
          errors.push(
            `OpenSpec orphan spec: openspec/specs/skills/${entry.name} has no matching skills/${entry.name}.`,
          );
        }
      }
    }

    const mcpDir = path.join(root, "mcp");
    const shippedMcpDirs = new Set(
      existsSync(mcpDir)
        ? readdirSync(mcpDir, { withFileTypes: true })
            .filter((e) => e.isDirectory())
            .map((e) => e.name)
        : [],
    );
    const mcpSpecsDir = path.join(openspecDir, "mcp");
    for (const mcpName of shippedMcpDirs) {
      const specFile = path.join(mcpSpecsDir, mcpName, "spec.md");
      if (!existsSync(specFile)) {
        errors.push(
          `OpenSpec 1-to-1 gap: mcp/${mcpName} is missing ${path.relative(root, specFile)}.`,
        );
      }
    }
    if (existsSync(mcpSpecsDir)) {
      for (const entry of readdirSync(mcpSpecsDir, { withFileTypes: true })) {
        if (entry.isDirectory() && !shippedMcpDirs.has(entry.name)) {
          errors.push(
            `OpenSpec orphan spec: openspec/specs/mcp/${entry.name} has no matching mcp/${entry.name}.`,
          );
        }
      }
    }
  }

  // 6. Optional dist archive boundary check
  let distChecked = false;
  if (options.distCheck) {
    distChecked = true;
    try {
      const zipPath = options.distPath
        ? path.resolve(root, options.distPath)
        : buildDistArchive(root).archivePath;
      validateDistArchive(zipPath, errors);
    } catch (err) {
      errors.push(`dist check failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return {
    ok: errors.length === 0,
    root,
    skillCount: shippedSkillNames.size,
    combinedDescriptionChars,
    mcpServers: mcpServerNames,
    distChecked,
    errors,
  };
}

function scanShippedTree(absDir: string, relPrefix: string, errors: string[]): void {
  let children: string[];
  try {
    children = readdirSync(absDir).sort();
  } catch {
    return;
  }
  const internalLeakPatterns: [RegExp, string][] = [
    [/\bopenspec\//, "openspec/"],
    [/\bAGENTS\.md\b/, "AGENTS.md"],
    [/\bjustfile\b/, "justfile"],
    [/\bbiome\.json\b/, "biome.json"],
  ];

  for (const child of children) {
    const absChild = path.join(absDir, child);
    const relChild = `${relPrefix}/${child}`;
    const lst = lstatSync(absChild);
    if (lst.isSymbolicLink()) {
      errors.push(`Shipped path must not be a symlink: ${relChild}`);
      continue;
    }
    if (lst.isDirectory()) {
      scanShippedTree(absChild, relChild, errors);
      continue;
    }
    if (!lst.isFile()) continue;

    if (child.toLowerCase() === "readme.md") {
      errors.push(`Shipped file '${relChild}' is forbidden; remove nested README.md.`);
    }
    if (/\.(md|mjs|cjs|js|ts|mts|cts|json)$/i.test(child)) {
      const text = readFileSync(absChild, "utf8");
      for (const [pat, label] of internalLeakPatterns) {
        if (pat.test(text)) {
          errors.push(`Shipped file '${relChild}' references internal harness path '${label}'.`);
        }
      }
    }
  }
}

function validateMcpServer(
  root: string,
  name: string,
  cfg: Record<string, unknown>,
  errors: string[],
): void {
  const serverType = cfg.type;
  if (typeof serverType !== "string" || !["stdio", "streamable-http", "sse"].includes(serverType)) {
    errors.push(
      `mcp.json#mcpServers.${name}.type must be 'stdio', 'streamable-http', or 'sse' (found ${String(serverType)}).`,
    );
    return;
  }
  const allowedKeys = serverType === "stdio" ? ALLOWED_STDIO_KEYS : ALLOWED_HTTP_KEYS;
  for (const key of Object.keys(cfg)) {
    if (!allowedKeys.has(key)) {
      errors.push(
        `mcp.json#mcpServers.${name} contains disallowed key '${key}' for type '${serverType}'.`,
      );
    }
  }
  if (serverType === "stdio") {
    const pluginRootVar = ["$", "{PLUGIN_ROOT}"].join("");
    const pluginRootSlash = `${pluginRootVar}/`;
    const pluginDataVar = ["$", "{PLUGIN_DATA}"].join("");
    if (typeof cfg.command !== "string" || cfg.command.trim().length === 0) {
      errors.push(`mcp.json#mcpServers.${name}.command is required for stdio servers.`);
    } else if (cfg.command.includes(pluginRootVar) || cfg.command.includes(pluginDataVar)) {
      errors.push(
        `mcp.json#mcpServers.${name}.command must not contain ${pluginRootVar} or ${pluginDataVar}; keep command bare (e.g. 'node') and put ${pluginRootVar} in args.`,
      );
    }
    if (Array.isArray(cfg.args)) {
      const resolvedRoot = path.resolve(root);
      for (const arg of cfg.args) {
        if (typeof arg !== "string" || !arg.startsWith(pluginRootSlash)) continue;
        const relTarget = arg.slice(pluginRootSlash.length);
        const resolvedTarget = path.resolve(resolvedRoot, relTarget);
        if (
          resolvedTarget !== resolvedRoot &&
          !resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`)
        ) {
          errors.push(`mcp.json#mcpServers.${name}.args target '${arg}' escapes plugin root.`);
        } else if (!existsSync(resolvedTarget)) {
          errors.push(
            `mcp.json#mcpServers.${name}.args target '${arg}' does not exist (${path.relative(resolvedRoot, resolvedTarget)}).`,
          );
        }
      }
    }
    if (cfg.env && typeof cfg.env === "object" && !Array.isArray(cfg.env)) {
      for (const envKey of Object.keys(cfg.env as Record<string, unknown>)) {
        if (envKey === "PLUGIN_ROOT" || envKey === "PLUGIN_DATA") {
          errors.push(
            `mcp.json#mcpServers.${name}.env must not redefine reserved variable '${envKey}'.`,
          );
        }
      }
    }
  } else if (typeof cfg.url !== "string" || cfg.url.trim().length === 0) {
    errors.push(`mcp.json#mcpServers.${name}.url is required for ${serverType} servers.`);
  }
}

function checkVersionMonotonicity(root: string, currentVersion: string, errors: string[]): void {
  if (!existsSync(path.join(root, ".git"))) return;
  try {
    const tagsRaw = execFileSync("git", ["tag", "--list", "v*"], {
      cwd: root,
      encoding: "utf8",
    }).trim();
    if (tagsRaw) {
      for (const tag of tagsRaw.split(/\r?\n/)) {
        const tagVer = tag.replace(/^v/, "");
        if (SEMVER_RE.test(tagVer) && compareSemver(currentVersion, tagVer) < 0) {
          errors.push(
            `plugin.json#version (${currentVersion}) is lower than existing git tag ${tag}.`,
          );
        }
      }
    }
    const branches = execFileSync("git", ["branch", "--list", "main"], {
      cwd: root,
      encoding: "utf8",
    }).trim();
    if (branches) {
      try {
        const mainManifestRaw = execFileSync("git", ["show", "main:plugin.json"], {
          cwd: root,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        });
        const mainManifest = JSON.parse(mainManifestRaw) as { version?: string };
        if (mainManifest.version && SEMVER_RE.test(mainManifest.version)) {
          if (compareSemver(currentVersion, mainManifest.version) < 0) {
            errors.push(
              `plugin.json#version (${currentVersion}) regressed below main (${mainManifest.version}).`,
            );
          }
        }
      } catch {
        // main may not have plugin.json yet during initial bootstrap
      }
    }
  } catch {
    // Non-git temp dir
  }
}

export function validateDistArchive(zipPath: string, errors: string[]): void {
  if (!existsSync(zipPath)) {
    errors.push(`Archive not found: ${zipPath}`);
    return;
  }
  const lst = lstatSync(zipPath);
  if (lst.isSymbolicLink()) {
    errors.push(`Archive path must not be a symlink: ${zipPath}`);
    return;
  }
  const entries = parseZip(readFileSync(zipPath));
  const entryNames = new Set(entries.map((e) => e.name));
  const entryDataByName = new Map(entries.map((e) => [e.name, e.data]));
  for (const entry of entries) {
    if (entry.isSymlink) {
      errors.push(`Archive contains forbidden symlink entry: ${entry.name}`);
      continue;
    }
    if (
      entry.name.startsWith("/") ||
      entry.name.includes("\\") ||
      entry.name.split("/").some((seg) => seg === "..")
    ) {
      errors.push(`Archive entry escapes plugin root: ${entry.name}`);
      continue;
    }
    for (const forbidden of FORBIDDEN_DIST_PREFIXES) {
      if (entry.name === forbidden || entry.name.startsWith(forbidden)) {
        errors.push(`Archive leaks internal/excluded file: ${entry.name}`);
      }
    }
    const top = entry.name.split("/")[0] ?? "";
    const isAllowed = entry.name.includes("/")
      ? ALLOWED_DIST_ROOT_DIRS.has(top)
      : ALLOWED_DIST_ROOT_FILES.has(entry.name);
    if (!isAllowed) {
      errors.push(`Archive contains path outside strict allowlist: ${entry.name}`);
    }
  }

  for (const readmeName of ["README.md", "README.zh-CN.md"]) {
    const rawBuf = entryDataByName.get(readmeName);
    if (!rawBuf) continue;
    const text = rawBuf.toString("utf8");
    const targets = new Set<string>(extractRelativeLinks(text));
    for (const match of text.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)) {
      const raw = (match[1] ?? "").trim();
      if (
        !raw ||
        raw.startsWith("http://") ||
        raw.startsWith("https://") ||
        raw.startsWith("mailto:") ||
        raw.startsWith("#") ||
        raw.startsWith("data:") ||
        raw.startsWith("file://")
      ) {
        continue;
      }
      const noAnchor = raw.split("#")[0] ?? "";
      if (noAnchor) targets.add(noAnchor);
    }
    for (const rel of targets) {
      const normalized = path.posix.normalize(rel).replace(/^\.\//, "");
      if (normalized.startsWith("..") || !entryNames.has(normalized)) {
        errors.push(`Archive ${readmeName} links missing/excluded target: '${rel}'`);
      }
    }
  }
}

function main(): void {
  const args = process.argv.slice(2);
  let root = ".";
  let distCheck = false;
  let distPath: string | undefined;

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
    } else if (arg === "--dist-check") {
      distCheck = true;
    } else if (arg === "--dist") {
      const val = args[++i];
      if (!val) {
        process.stderr.write("Error: --dist requires a zip file path.\n");
        process.exit(2);
      }
      distCheck = true;
      distPath = val;
    } else {
      process.stderr.write(`Unknown argument: ${arg}. Run with --help.\n`);
      process.exit(2);
    }
  }

  const report = validatePlugin(root, { distCheck, distPath });
  process.stdout.write(`${JSON.stringify(report)}\n`);
  if (!report.ok) {
    for (const err of report.errors) {
      process.stderr.write(`validate-plugin FAIL: ${err}\n`);
    }
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main();
}
