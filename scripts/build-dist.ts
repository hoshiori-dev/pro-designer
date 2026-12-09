import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { extractRelativeLinks, parseSkillFrontmatter } from "./lib/frontmatter.ts";
import { createZip, parseZip, type ZipInputEntry } from "./lib/zip.ts";

const ALLOWLIST_FILES = new Set([
  "plugin.json",
  "mcp.json",
  "README.md",
  "README.zh-CN.md",
  "LICENSE",
  "CHANGELOG.md",
]);
const ALLOWLIST_DIRS = new Set(["assets", "skills", "mcp"]);
const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const MAX_SKILL_ZIP_BYTES = 100 * 1024 * 1024;
const MAX_STDOUT_CHARS = 10_000;
const REPO_RELEASES_BASE = "https://github.com/hoshiori-dev/pro-designer/releases/download";

function printHelp(): void {
  const lines = [
    "Usage:",
    "  node scripts/build-dist.ts [--root <dir>] [--out <zip-path>]",
    "  node scripts/build-dist.ts --skills [--root <dir>] [--out-dir <dir>] [--skill <name>]... [--changed-since <ref> | --changed-since-prev-tag [--published-tags-file <path>]] [--validate] [--sync-readme-version <X.Y.Z>]",
    "",
    "Build a portable Agent Plugin release archive from an explicit allowlist, or package",
    "standalone single-skill ZIP archives (SKILL.md at archive root, plus <skill>-gemini.zip with scripts/ stripped for Gemini Web App).",
    "",
    "Example:",
    "  node scripts/build-dist.ts --root . --out dist/pro-designer-0.3.0.zip",
    "  node scripts/build-dist.ts --skills --root . --changed-since-prev-tag --validate",
  ];
  process.stdout.write(`${lines.join("\n")}\n`);
}

function comparePrerelease(aPre: string, bPre: string): number {
  const aIds = aPre.split(".");
  const bIds = bPre.split(".");
  const len = Math.max(aIds.length, bIds.length);
  for (let i = 0; i < len; i++) {
    const ai = aIds[i];
    const bi = bIds[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;
    const aNum = /^\d+$/.test(ai);
    const bNum = /^\d+$/.test(bi);
    if (aNum && bNum) return Number(ai) - Number(bi);
    if (aNum && !bNum) return -1;
    if (!aNum && bNum) return 1;
    return ai < bi ? -1 : 1;
  }
  return 0;
}

function compareSemver(a: string, b: string): number {
  const splitVer = (v: string) => {
    const noBuild = v.split("+")[0] ?? "";
    const dashIdx = noBuild.indexOf("-");
    const core = dashIdx === -1 ? noBuild : noBuild.slice(0, dashIdx);
    const pre = dashIdx === -1 ? "" : noBuild.slice(dashIdx + 1);
    return {
      nums: core.split(".").map((n) => Number.parseInt(n, 10)),
      pre,
    };
  };
  const va = splitVer(a);
  const vb = splitVer(b);
  for (let i = 0; i < 3; i++) {
    const diff = (va.nums[i] ?? 0) - (vb.nums[i] ?? 0);
    if (diff !== 0) return diff;
  }
  if (!va.pre && !vb.pre) return 0;
  if (!va.pre && vb.pre) return 1;
  if (va.pre && !vb.pre) return -1;
  return comparePrerelease(va.pre, vb.pre);
}

function assertNoSymlinkAncestorsWithin(rootDir: string, targetPath: string): void {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(targetPath);
  const rel = path.relative(resolvedRoot, resolvedTarget);
  if (rel === "" || rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    return;
  }
  let cursor = resolvedRoot;
  for (const seg of rel.split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, seg);
    let lst: ReturnType<typeof lstatSync>;
    try {
      lst = lstatSync(cursor);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
      throw err;
    }
    if (lst.isSymbolicLink()) {
      throw new Error(`Refusing symlink path in repository output target: ${cursor}`);
    }
  }
}

function assertSafeOutputTarget(targetOut: string, rootDir?: string): void {
  if (rootDir) {
    assertNoSymlinkAncestorsWithin(rootDir, targetOut);
  }
  let lst: ReturnType<typeof lstatSync>;
  try {
    lst = lstatSync(targetOut);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
    throw err;
  }
  if (lst.isSymbolicLink()) {
    throw new Error(`Refusing symlink output target: ${targetOut}`);
  }
}

export function buildDistArchive(
  rootDir: string,
  outPath?: string,
): { archivePath: string; files: string[]; bytes: number } {
  const resolvedRoot = path.resolve(rootDir);
  const manifestPath = path.join(resolvedRoot, "plugin.json");
  if (!existsSync(manifestPath)) {
    throw new Error(`Missing plugin.json at ${manifestPath}`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    name?: string;
    version?: string;
  };
  if (!manifest.name || !manifest.version) {
    throw new Error("plugin.json must define 'name' and 'version'.");
  }

  const targetOut = path.resolve(
    resolvedRoot,
    outPath ?? path.join("dist", `${manifest.name}-${manifest.version}.zip`),
  );
  assertSafeOutputTarget(targetOut, resolvedRoot);

  const entries: ZipInputEntry[] = [];

  for (const rel of ALLOWLIST_FILES) {
    const abs = path.join(resolvedRoot, rel);
    if (!existsSync(abs)) continue;
    const lst = lstatSync(abs);
    if (lst.isSymbolicLink()) {
      throw new Error(`Refusing symlink in distributable root file: ${rel}`);
    }
    if (!lst.isFile()) {
      throw new Error(`Expected regular file at ${rel}`);
    }
    entries.push({ name: rel, data: readFileSync(abs), mode: lst.mode });
  }

  for (const dir of ALLOWLIST_DIRS) {
    const absDir = path.join(resolvedRoot, dir);
    if (!existsSync(absDir)) continue;
    collectDirEntries(resolvedRoot, absDir, dir, entries);
  }

  mkdirSync(path.dirname(targetOut), { recursive: true });
  const zipBuffer = createZip(entries);
  writeFileSync(targetOut, zipBuffer);

  return {
    archivePath: targetOut,
    files: entries.map((e) => e.name).sort(),
    bytes: zipBuffer.length,
  };
}

export function listShippedSkills(rootDir: string): string[] {
  const resolvedRoot = path.resolve(rootDir);
  const skillsDir = path.join(resolvedRoot, "skills");
  if (!existsSync(skillsDir)) return [];
  const skillsStat = lstatSync(skillsDir);
  if (skillsStat.isSymbolicLink() || !skillsStat.isDirectory()) {
    throw new Error("skills/ must be a real directory.");
  }
  const names: string[] = [];
  for (const entry of readdirSync(skillsDir).sort()) {
    if (entry.startsWith(".")) continue;
    const abs = path.join(skillsDir, entry);
    const lst = lstatSync(abs);
    if (lst.isSymbolicLink()) {
      throw new Error(`Refusing symlink skill directory: skills/${entry}`);
    }
    if (!lst.isDirectory()) continue;
    if (!SKILL_NAME_RE.test(entry)) {
      throw new Error(`Invalid skill directory name '${entry}'.`);
    }
    names.push(entry);
  }
  return names;
}

export function findPreviousReleaseTag(
  rootDir: string,
  publishedTags?: Iterable<string>,
): string | null {
  const resolvedRoot = path.resolve(rootDir);
  if (!existsSync(path.join(resolvedRoot, ".git"))) return null;
  const publishedSet =
    publishedTags === undefined
      ? null
      : new Set([...publishedTags].map((t) => t.trim()).filter(Boolean));
  if (publishedSet !== null && publishedSet.size === 0) return null;

  const mergedRaw = execFileSync("git", ["tag", "--list", "v*", "--merged", "HEAD"], {
    cwd: resolvedRoot,
    encoding: "utf8",
  }).trim();
  if (!mergedRaw) return null;

  const headTagsRaw = execFileSync("git", ["tag", "--points-at", "HEAD"], {
    cwd: resolvedRoot,
    encoding: "utf8",
  }).trim();
  const headTags = new Set(headTagsRaw ? headTagsRaw.split(/\r?\n/).filter(Boolean) : []);

  const candidates = mergedRaw
    .split(/\r?\n/)
    .map((t) => t.trim())
    .filter(
      (t) =>
        t.startsWith("v") &&
        !headTags.has(t) &&
        SEMVER_RE.test(t.slice(1)) &&
        (publishedSet === null || publishedSet.has(t)),
    );

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => compareSemver(b.slice(1), a.slice(1)));
  return candidates[0] ?? null;
}

export function detectChangedSkills(
  rootDir: string,
  baseRef?: string | null,
): { baseRef: string | null; skills: string[]; allSkills: string[] } {
  const resolvedRoot = path.resolve(rootDir);
  const allSkills = listShippedSkills(resolvedRoot);
  if (!baseRef) {
    return { baseRef: null, skills: allSkills, allSkills };
  }
  if (baseRef.startsWith("-")) {
    throw new Error(`Invalid git ref '${baseRef}'.`);
  }
  const available = new Set(allSkills);
  const diffRaw = execFileSync(
    "git",
    [
      "-c",
      "core.quotepath=false",
      "diff",
      "-z",
      "--no-renames",
      "--name-only",
      `${baseRef}..HEAD`,
      "--",
      "skills/",
    ],
    {
      cwd: resolvedRoot,
      encoding: "utf8",
    },
  );
  if (!diffRaw) {
    return { baseRef, skills: [], allSkills };
  }
  const changed = new Set<string>();
  for (const relPath of diffRaw.split("\0")) {
    if (!relPath) continue;
    const parts = relPath.split("/");
    const skillName = parts[0] === "skills" ? parts[1] : undefined;
    if (skillName && available.has(skillName)) {
      changed.add(skillName);
    }
  }
  return { baseRef, skills: [...changed].sort(), allSkills };
}

export function buildSkillArchive(
  rootDir: string,
  skillName: string,
  outPath?: string,
  options: { stripScripts?: boolean } = {},
): { skill: string; archivePath: string; files: string[]; bytes: number; hasScripts: boolean } {
  if (!SKILL_NAME_RE.test(skillName)) {
    throw new Error(`Invalid skill name '${skillName}'.`);
  }
  const resolvedRoot = path.resolve(rootDir);
  const skillsDir = path.join(resolvedRoot, "skills");
  if (!existsSync(skillsDir)) {
    throw new Error(`Skills directory not found: ${skillsDir}`);
  }
  const skillsDirStat = lstatSync(skillsDir);
  if (skillsDirStat.isSymbolicLink() || !skillsDirStat.isDirectory()) {
    throw new Error("skills/ must be a non-symlink directory.");
  }
  const skillRoot = path.join(skillsDir, skillName);
  if (!existsSync(skillRoot)) {
    throw new Error(`Skill directory not found: skills/${skillName}`);
  }
  const st = lstatSync(skillRoot);
  if (st.isSymbolicLink() || !st.isDirectory()) {
    throw new Error(`Expected non-symlink directory for skill: skills/${skillName}`);
  }

  const stripScripts = Boolean(options.stripScripts);
  const defaultFile = stripScripts ? `${skillName}-gemini.zip` : `${skillName}.zip`;
  const targetOut = path.resolve(resolvedRoot, outPath ?? path.join("dist", "skills", defaultFile));
  assertSafeOutputTarget(targetOut, resolvedRoot);

  const entries: ZipInputEntry[] = [];
  collectDirEntries(skillRoot, skillRoot, "", entries, {
    forbidNestedReadme: true,
    stripScripts,
  });
  if (!entries.some((e) => e.name === "SKILL.md")) {
    throw new Error(`Missing SKILL.md at root of skills/${skillName}`);
  }

  mkdirSync(path.dirname(targetOut), { recursive: true });
  const zipBuffer = createZip(entries);
  writeFileSync(targetOut, zipBuffer);

  const files = entries.map((e) => e.name).sort();
  return {
    skill: skillName,
    archivePath: targetOut,
    files,
    bytes: zipBuffer.length,
    hasScripts: files.some((f) => f.startsWith("scripts/")),
  };
}

export function validateSkillArchive(
  zipPath: string,
  expectedSkillName?: string,
  options: { stripScripts?: boolean } = {},
): string[] {
  const errors: string[] = [];
  let lst: ReturnType<typeof lstatSync>;
  try {
    lst = lstatSync(zipPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return [`Skill archive not found: ${zipPath}`];
    }
    throw err;
  }
  if (lst.isSymbolicLink() || !lst.isFile()) {
    return [`Skill archive must be a regular non-symlink file: ${zipPath}`];
  }
  if (lst.size > MAX_SKILL_ZIP_BYTES) {
    return [`Skill archive exceeds 100 MiB size limit (${lst.size} bytes): ${zipPath}`];
  }

  const entries = parseZip(readFileSync(zipPath));
  let totalUncompressed = 0;
  const entryByName = new Map<string, Buffer>();
  for (const entry of entries) {
    totalUncompressed += entry.data.length;
    if (entry.isSymlink) {
      errors.push(`Skill archive contains forbidden symlink entry: ${entry.name}`);
      continue;
    }
    if (
      entry.name.startsWith("/") ||
      entry.name.includes("\\") ||
      entry.name.split("/").some((seg) => seg === "..")
    ) {
      errors.push(`Skill archive entry escapes archive root: ${entry.name}`);
      continue;
    }
    if (entry.name.endsWith("/.DS_Store") || entry.name === ".DS_Store") {
      errors.push(`Skill archive contains .DS_Store: ${entry.name}`);
    }
    if (path.posix.basename(entry.name).toLowerCase() === "readme.md") {
      errors.push(`Skill archive contains forbidden nested README.md: ${entry.name}`);
    }
    if (entry.name.startsWith("__MACOSX/")) {
      errors.push(`Skill archive contains __MACOSX directory entry: ${entry.name}`);
    }
    if (options.stripScripts && (entry.name === "scripts" || entry.name.startsWith("scripts/"))) {
      errors.push(
        `Skill archive contains scripts entry forbidden in stripped Gemini package: ${entry.name}`,
      );
    }
    entryByName.set(entry.name, entry.data);
  }
  if (totalUncompressed > MAX_SKILL_ZIP_BYTES) {
    errors.push(
      `Skill archive uncompressed size (${totalUncompressed} bytes) exceeds 100 MiB limit.`,
    );
  }

  const skillMdBuf = entryByName.get("SKILL.md");
  if (!skillMdBuf) {
    errors.push(`Skill archive missing root SKILL.md: ${zipPath}`);
    return errors;
  }

  try {
    const fm = parseSkillFrontmatter(skillMdBuf.toString("utf8"));
    const fmName = fm.fields.name ?? "";
    if (!SKILL_NAME_RE.test(fmName)) {
      errors.push(`Skill archive root SKILL.md has invalid frontmatter name '${fmName}'.`);
    } else if (expectedSkillName && fmName !== expectedSkillName) {
      errors.push(
        `Skill archive frontmatter name '${fmName}' does not match '${expectedSkillName}'.`,
      );
    }
    for (const rel of extractRelativeLinks(fm.body)) {
      if (rel.startsWith("/")) {
        errors.push(`Skill archive SKILL.md links absolute path '${rel}'.`);
        continue;
      }
      const normalized = path.posix.normalize(rel).replace(/^\.\//, "").replace(/\/+$/, "");
      if (normalized === ".." || normalized.startsWith("../")) {
        errors.push(`Skill archive SKILL.md links escaping path '${rel}'.`);
        continue;
      }
      if (options.stripScripts && (normalized === "scripts" || normalized.startsWith("scripts/"))) {
        continue;
      }
      const hasTarget =
        normalized === "" ||
        normalized === "." ||
        entryByName.has(normalized) ||
        [...entryByName.keys()].some((k) => k.startsWith(`${normalized}/`));
      if (!hasTarget) {
        errors.push(`Skill archive SKILL.md links missing file '${rel}'.`);
      }
    }
  } catch (err) {
    errors.push(
      `Invalid SKILL.md frontmatter in ${zipPath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  return errors;
}

export function buildSkillsDist(
  rootDir: string,
  options: {
    outDir?: string;
    skills?: string[];
    changedSince?: string;
    changedSincePrevTag?: boolean;
    publishedTags?: Iterable<string>;
    validate?: boolean;
  } = {},
): {
  ok: true;
  mode: "skills";
  baseRef: string | null;
  outDir: string;
  count: number;
  archives: Array<{
    skill: string;
    archivePath: string;
    fileCount: number;
    bytes: number;
    hasScripts: boolean;
    geminiArchivePath: string | null;
    geminiFileCount: number | null;
    geminiBytes: number | null;
  }>;
} {
  const resolvedRoot = path.resolve(rootDir);
  const outDir = path.resolve(resolvedRoot, options.outDir ?? path.join("dist", "skills"));
  const shipped = new Set(listShippedSkills(resolvedRoot));

  let baseRef: string | null = null;
  let targetSkills: string[];

  if (options.skills && options.skills.length > 0) {
    for (const s of options.skills) {
      if (!shipped.has(s)) {
        throw new Error(`Unknown skill '${s}'. Available: ${[...shipped].sort().join(", ")}`);
      }
    }
    targetSkills = [...new Set(options.skills)].sort();
  } else if (options.changedSincePrevTag || options.changedSince !== undefined) {
    baseRef = options.changedSincePrevTag
      ? findPreviousReleaseTag(resolvedRoot, options.publishedTags)
      : (options.changedSince ?? null);
    targetSkills = detectChangedSkills(resolvedRoot, baseRef).skills;
  } else {
    targetSkills = [...shipped].sort();
  }

  const archives: Array<{
    skill: string;
    archivePath: string;
    fileCount: number;
    bytes: number;
    hasScripts: boolean;
    geminiArchivePath: string | null;
    geminiFileCount: number | null;
    geminiBytes: number | null;
  }> = [];

  for (const skill of targetSkills) {
    const built = buildSkillArchive(resolvedRoot, skill, path.join(outDir, `${skill}.zip`));
    if (options.validate) {
      const errs = validateSkillArchive(built.archivePath, skill);
      if (errs.length > 0) {
        throw new Error(`Validation failed for ${skill}.zip: ${errs.join("; ")}`);
      }
    }

    let geminiArchivePath: string | null = null;
    let geminiFileCount: number | null = null;
    let geminiBytes: number | null = null;
    if (built.hasScripts) {
      if (shipped.has(`${skill}-gemini`)) {
        throw new Error(`Gemini stripped ZIP name collides with existing skill '${skill}-gemini'.`);
      }
      const geminiBuilt = buildSkillArchive(
        resolvedRoot,
        skill,
        path.join(outDir, `${skill}-gemini.zip`),
        { stripScripts: true },
      );
      if (options.validate) {
        const gErrs = validateSkillArchive(geminiBuilt.archivePath, skill, { stripScripts: true });
        if (gErrs.length > 0) {
          throw new Error(`Validation failed for ${skill}-gemini.zip: ${gErrs.join("; ")}`);
        }
      }
      geminiArchivePath = geminiBuilt.archivePath;
      geminiFileCount = geminiBuilt.files.length;
      geminiBytes = geminiBuilt.bytes;
    }

    archives.push({
      skill: built.skill,
      archivePath: built.archivePath,
      fileCount: built.files.length,
      bytes: built.bytes,
      hasScripts: built.hasScripts,
      geminiArchivePath,
      geminiFileCount,
      geminiBytes,
    });
  }

  return {
    ok: true,
    mode: "skills",
    baseRef,
    outDir,
    count: archives.length,
    archives,
  };
}

function skillHasScripts(rootDir: string, skillName: string): boolean {
  const scriptsDir = path.join(rootDir, "skills", skillName, "scripts");
  if (!existsSync(scriptsDir)) return false;
  const st = lstatSync(scriptsDir);
  if (st.isSymbolicLink() || !st.isDirectory()) return false;
  return readdirSync(scriptsDir).some((child) => child !== ".DS_Store");
}

export function syncSkillReleaseLinks(
  rootDir: string,
  releaseVersion: string,
  skillNames: string[],
): { updatedFiles: string[]; skills: string[]; version: string } {
  if (!SEMVER_RE.test(releaseVersion)) {
    throw new Error(`Invalid SemVer release version '${releaseVersion}'.`);
  }
  const resolvedRoot = path.resolve(rootDir);
  const shipped = new Set(listShippedSkills(resolvedRoot));
  const normalizedSkills = [...new Set(skillNames)].sort();
  for (const s of normalizedSkills) {
    if (!shipped.has(s)) {
      throw new Error(`Cannot sync README link for unknown skill '${s}'.`);
    }
  }
  if (normalizedSkills.length === 0) {
    return { updatedFiles: [], skills: [], version: releaseVersion };
  }

  const pendingWrites: Array<{ relName: string; filePath: string; content: string }> = [];
  for (const relName of ["README.md", "README.zh-CN.md"]) {
    const filePath = path.join(resolvedRoot, relName);
    assertSafeOutputTarget(filePath, resolvedRoot);
    if (!existsSync(filePath)) continue;
    const orig = readFileSync(filePath, "utf8");
    let next = orig;
    for (const skill of normalizedSkills) {
      const markerRe = new RegExp(`(<!--\\s*skill-download:${skill}\\s*-->)([^|\\r\\n]*)`, "g");
      if (!markerRe.test(next)) {
        throw new Error(
          `Missing download marker '<!-- skill-download:${skill} -->' in ${relName}.`,
        );
      }
      const standardUrl = `${REPO_RELEASES_BASE}/v${releaseVersion}/${skill}.zip`;
      next = next.replace(markerRe, `$1 [${skill}.zip (v${releaseVersion})](${standardUrl}) `);

      const geminiMarkerRe = new RegExp(
        `(<!--\\s*skill-download-gemini:${skill}\\s*-->)([^|\\r\\n]*)`,
        "g",
      );
      if (!geminiMarkerRe.test(next)) {
        throw new Error(
          `Missing download marker '<!-- skill-download-gemini:${skill} -->' in ${relName}.`,
        );
      }
      const hasScripts = skillHasScripts(resolvedRoot, skill);
      const geminiFile = hasScripts ? `${skill}-gemini.zip` : `${skill}.zip`;
      const geminiUrl = `${REPO_RELEASES_BASE}/v${releaseVersion}/${geminiFile}`;
      next = next.replace(geminiMarkerRe, `$1 [${geminiFile} (v${releaseVersion})](${geminiUrl}) `);
    }
    if (next !== orig) {
      pendingWrites.push({ relName, filePath, content: next });
    }
  }

  for (const item of pendingWrites) {
    writeFileSync(item.filePath, item.content, "utf8");
  }

  return {
    updatedFiles: pendingWrites.map((w) => w.relName),
    skills: normalizedSkills,
    version: releaseVersion,
  };
}

function collectDirEntries(
  rootDir: string,
  absDir: string,
  relPrefix: string,
  out: ZipInputEntry[],
  options: { forbidNestedReadme?: boolean; stripScripts?: boolean } = {},
): void {
  const dirStat = lstatSync(absDir);
  if (dirStat.isSymbolicLink()) {
    throw new Error(`Refusing symlink directory in distributable payload: ${relPrefix || rootDir}`);
  }
  if (!dirStat.isDirectory()) {
    throw new Error(`Expected directory at ${relPrefix || rootDir}`);
  }

  const children = readdirSync(absDir).sort();
  for (const child of children) {
    if (child === ".DS_Store") continue;
    if (options.stripScripts && relPrefix === "" && child === "scripts") continue;
    const childAbs = path.join(absDir, child);
    const childRel = relPrefix ? `${relPrefix}/${child}` : child;
    if (options.forbidNestedReadme && child.toLowerCase() === "readme.md") {
      throw new Error(`Forbidden nested README.md inside skill package: ${childRel}`);
    }
    const lst = lstatSync(childAbs);
    if (lst.isSymbolicLink()) {
      throw new Error(`Refusing symlink in distributable payload: ${childRel}`);
    }
    const real = statSync(childAbs);
    const resolved = path.resolve(childAbs);
    if (!resolved.startsWith(rootDir + path.sep)) {
      throw new Error(`Path escapes root: ${childRel}`);
    }
    if (real.isDirectory()) {
      collectDirEntries(rootDir, childAbs, childRel, out, options);
    } else if (real.isFile()) {
      out.push({ name: childRel, data: readFileSync(childAbs), mode: lst.mode });
    }
  }
}

function takeFlagValue(args: string[], idx: number, flag: string): string {
  const val = args[idx];
  if (!val || val.startsWith("--")) {
    process.stderr.write(`Error: ${flag} requires a value.\n`);
    process.exit(2);
  }
  return val;
}

function writeBoundedJson(payload: unknown): void {
  const json = JSON.stringify(payload);
  if (json.length > MAX_STDOUT_CHARS) {
    throw new Error(`Output exceeds stdout budget (${json.length} > ${MAX_STDOUT_CHARS} chars).`);
  }
  process.stdout.write(`${json}\n`);
}

function main(): void {
  const args = process.argv.slice(2);
  let root = ".";
  let out: string | undefined;
  let skillsMode = false;
  let outDir: string | undefined;
  const selectedSkills: string[] = [];
  let changedSince: string | undefined;
  let changedSincePrevTag = false;
  let publishedTagsFile: string | undefined;
  let validate = false;
  let syncReadmeVersion: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    } else if (arg === "--root") {
      root = takeFlagValue(args, ++i, "--root");
    } else if (arg === "--out") {
      out = takeFlagValue(args, ++i, "--out");
    } else if (arg === "--skills") {
      skillsMode = true;
    } else if (arg === "--out-dir") {
      outDir = takeFlagValue(args, ++i, "--out-dir");
    } else if (arg === "--skill") {
      selectedSkills.push(takeFlagValue(args, ++i, "--skill"));
    } else if (arg === "--changed-since") {
      changedSince = takeFlagValue(args, ++i, "--changed-since");
    } else if (arg === "--changed-since-prev-tag") {
      changedSincePrevTag = true;
    } else if (arg === "--published-tags-file") {
      publishedTagsFile = takeFlagValue(args, ++i, "--published-tags-file");
    } else if (arg === "--validate") {
      validate = true;
    } else if (arg === "--sync-readme-version") {
      syncReadmeVersion = takeFlagValue(args, ++i, "--sync-readme-version");
    } else {
      process.stderr.write(`Unknown argument: ${arg}. Run with --help.\n`);
      process.exit(2);
    }
  }

  if (
    !skillsMode &&
    (outDir !== undefined ||
      selectedSkills.length > 0 ||
      changedSince !== undefined ||
      changedSincePrevTag ||
      publishedTagsFile !== undefined ||
      validate ||
      syncReadmeVersion !== undefined)
  ) {
    process.stderr.write(
      "Usage error: --out-dir, --skill, --changed-since*, --published-tags-file, --validate, and --sync-readme-version require --skills.\n",
    );
    process.exit(2);
  }
  if (publishedTagsFile !== undefined && !changedSincePrevTag) {
    process.stderr.write("Usage error: --published-tags-file requires --changed-since-prev-tag.\n");
    process.exit(2);
  }
  if (skillsMode && out !== undefined) {
    process.stderr.write("Usage error: --out cannot be combined with --skills (use --out-dir).\n");
    process.exit(2);
  }
  if (selectedSkills.length > 0 && (changedSince !== undefined || changedSincePrevTag)) {
    process.stderr.write("Usage error: --skill cannot be combined with --changed-since*.\n");
    process.exit(2);
  }
  if (changedSince !== undefined && changedSincePrevTag) {
    process.stderr.write(
      "Usage error: choose at most one of --changed-since or --changed-since-prev-tag.\n",
    );
    process.exit(2);
  }

  try {
    if (!skillsMode) {
      writeBoundedJson(buildDistArchive(root, out));
      return;
    }
    let publishedTags: string[] | undefined;
    if (publishedTagsFile !== undefined) {
      const resolvedTagsFile = path.resolve(root, publishedTagsFile);
      const tagsStat = lstatSync(resolvedTagsFile);
      if (tagsStat.isSymbolicLink() || !tagsStat.isFile()) {
        throw new Error(
          `--published-tags-file must be a regular non-symlink file: ${resolvedTagsFile}`,
        );
      }
      publishedTags = readFileSync(resolvedTagsFile, "utf8")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    }
    const result = buildSkillsDist(root, {
      outDir,
      skills: selectedSkills.length > 0 ? selectedSkills : undefined,
      changedSince,
      changedSincePrevTag,
      publishedTags,
      validate,
    });
    const readmeSync = syncReadmeVersion
      ? syncSkillReleaseLinks(
          root,
          syncReadmeVersion,
          result.archives.map((a) => a.skill),
        )
      : undefined;
    writeBoundedJson(readmeSync ? { ...result, readmeSync } : result);
  } catch (err) {
    process.stderr.write(`build-dist error: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main();
}
