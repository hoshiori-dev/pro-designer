#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ALLOWED_KEYS = ["themesDir", "casesDir", "prototypesDir"];
const ALLOWED_KEY_SET = new Set(ALLOWED_KEYS);
const MAX_STDOUT_CHARS = 10_000;
const MAX_DISCOVERED_ITEMS = 20;
const MAX_PATH_VALUE_CHARS = 1024;
const MAX_CUSTOM_CONFIGS = 16;
const MAX_CONFIG_BYTES = 65_536;

const HELP_TEXT = `Usage:
  node resolve-workspace.mjs resolve [--project <dir>] [--config <path>]...
  node resolve-workspace.mjs set [--project <dir>] (--scope project|local|global | --config <path>) [--themes-dir <dir>] [--cases-dir <dir>] [--prototypes-dir <dir>] [--unset <keys>]

Resolve multi-tier Pro Designer workspace configurations, discover existing themes/cases/prototypes,
inspect .pro-designer/ Git ignore status without modifying .gitignore, and persist path preferences.

Example:
  node resolve-workspace.mjs resolve --project .
  node resolve-workspace.mjs resolve --project . --config ./team-design.json
  node resolve-workspace.mjs set --scope project --themes-dir design/themes --cases-dir design/cases --prototypes-dir design/prototypes
`;

function expandHome(inputPath) {
  if (inputPath === "~") return os.homedir();
  if (inputPath.startsWith("~/") || inputPath.startsWith("~\\")) {
    return path.join(os.homedir(), inputPath.slice(2));
  }
  return inputPath;
}

function resolveUserPath(inputPath, baseDir) {
  const expanded = expandHome(inputPath);
  return path.isAbsolute(expanded) ? path.resolve(expanded) : path.resolve(baseDir, expanded);
}

function isRelativePathEscaping(rel) {
  return rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
}

function traverseSegmentsFrom(startDir, rawParts, errorLabel, hopsState = { count: 0 }) {
  let current = startDir;
  const parts = [...rawParts];
  while (parts.length > 0) {
    const seg = parts.shift();
    if (seg === ".") continue;
    if (seg === "..") {
      current = path.dirname(current);
      continue;
    }
    const next = path.join(current, seg);
    let lst;
    try {
      lst = lstatSync(next);
    } catch {
      const remaining = [seg, ...parts].filter((p) => p !== ".");
      if (!remaining.includes("..")) {
        return path.join(current, ...remaining);
      }
      const collapsed = path.resolve(current, ...remaining);
      const { root } = path.parse(collapsed);
      return traverseSegmentsFrom(
        root,
        collapsed
          .slice(root.length)
          .split(/[\\/]+/)
          .filter(Boolean),
        errorLabel,
        hopsState,
      );
    }
    if (lst.isSymbolicLink()) {
      if (++hopsState.count > 20) {
        throw new Error(`Too many symlink hops resolving path: ${errorLabel}`);
      }
      const rawLink = readlinkSync(next);
      if (path.isAbsolute(rawLink)) {
        const linkRoot = path.parse(rawLink).root;
        current = linkRoot;
        parts.unshift(
          ...rawLink
            .slice(linkRoot.length)
            .split(/[\\/]+/)
            .filter(Boolean),
        );
      } else {
        parts.unshift(...rawLink.split(/[\\/]+/).filter(Boolean));
      }
      continue;
    }
    current = next;
  }
  return current;
}

/**
 * Resolve a raw user/config path preserving POSIX symlink traversal BEFORE lexical '..' collapse.
 */
function resolvePathPreservingSymlinks(rawInput, baseDir) {
  const expanded = expandHome(rawInput);
  const hopsState = { count: 0 };
  if (path.isAbsolute(expanded)) {
    const { root } = path.parse(expanded);
    const parts = expanded
      .slice(root.length)
      .split(/[\\/]+/)
      .filter(Boolean);
    return traverseSegmentsFrom(root, parts, rawInput, hopsState);
  }
  const absBase = path.resolve(baseDir);
  const { root: baseRoot } = path.parse(absBase);
  const baseParts = absBase
    .slice(baseRoot.length)
    .split(/[\\/]+/)
    .filter(Boolean);
  const resolvedBase = traverseSegmentsFrom(baseRoot, baseParts, baseDir, hopsState);
  const relParts = expanded.split(/[\\/]+/).filter(Boolean);
  return traverseSegmentsFrom(resolvedBase, relParts, rawInput, hopsState);
}

function isPathEqualOrInside(baseRealDir, realTarget) {
  return realTarget === baseRealDir || realTarget.startsWith(`${baseRealDir}${path.sep}`);
}

function isWithinDirectory(baseRealDir, targetPath) {
  const realTarget = resolvePathPreservingSymlinks(targetPath, baseRealDir);
  return isPathEqualOrInside(baseRealDir, realTarget);
}

function assertExistingDirectory(dirPath, label) {
  let st;
  try {
    st = statSync(dirPath);
  } catch {
    throw new Error(`${label} does not exist: ${dirPath}`);
  }
  if (!st.isDirectory()) {
    throw new Error(`${label} is not a directory: ${dirPath}`);
  }
}

function assertNoSymlinkSegmentsWithin(baseRealDir, targetPath, label) {
  const absTarget = path.resolve(targetPath);
  const rel = path.relative(baseRealDir, absTarget);
  if (isRelativePathEscaping(rel)) return;
  let cursor = baseRealDir;
  for (const seg of rel.split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, seg);
    let lst;
    try {
      lst = lstatSync(cursor);
    } catch {
      return;
    }
    if (lst.isSymbolicLink()) {
      throw new Error(`Refusing symlink segment for ${label}: ${cursor}`);
    }
  }
}

function getXdgConfigPath() {
  const xdg = (process.env.XDG_CONFIG_HOME ?? "").trim();
  const base = xdg ? resolveUserPath(xdg, os.homedir()) : path.join(os.homedir(), ".config");
  return path.join(base, "pro-designer", "config.json");
}

function getPluginDataConfigPath() {
  const pluginData = (process.env.PLUGIN_DATA ?? "").trim();
  const literalToken = `$${"{PLUGIN_DATA}"}`;
  if (!pluginData || pluginData === literalToken) return null;
  return path.join(resolveUserPath(pluginData, os.homedir()), "config.json");
}

function pathExistsOrSymlink(filePath) {
  try {
    lstatSync(filePath);
    return true;
  } catch {
    return false;
  }
}

function assertNotSymlink(filePath, label) {
  let lst;
  try {
    lst = lstatSync(filePath);
  } catch {
    return false;
  }
  if (lst.isSymbolicLink()) {
    throw new Error(`Refusing symlink for ${label}: ${filePath}`);
  }
  return true;
}

function parseConfigObject(rawText, filePath) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new Error(
      `Invalid JSON in config file ${filePath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Config file ${filePath} must contain a JSON object.`);
  }
  const out = {};
  for (const [key, val] of Object.entries(parsed)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") {
      throw new Error(`Forbidden key '${key}' in config file ${filePath}.`);
    }
    if (!ALLOWED_KEY_SET.has(key)) {
      throw new Error(
        `Unknown config key '${key}' in ${filePath}. Allowed keys: ${ALLOWED_KEYS.join(", ")}.`,
      );
    }
    if (typeof val !== "string" || val.trim().length === 0) {
      throw new Error(`Config key '${key}' in ${filePath} must be a non-empty string.`);
    }
    const trimmed = val.trim();
    if (trimmed.length > MAX_PATH_VALUE_CHARS) {
      throw new Error(
        `Config key '${key}' in ${filePath} exceeds max length (${MAX_PATH_VALUE_CHARS} chars).`,
      );
    }
    out[key] = trimmed;
  }
  return out;
}

function isLexicallyInside(baseDir, targetPath) {
  const rel = path.relative(path.resolve(baseDir), path.resolve(targetPath));
  return rel !== "" && !isRelativePathEscaping(rel);
}

function resolveCustomConfigTarget(rawCustom, projectRoot, realProjectRoot) {
  const baseDir = realProjectRoot ?? projectRoot;
  const lexicalTarget = resolveUserPath(rawCustom, baseDir);
  const realTarget = resolvePathPreservingSymlinks(rawCustom, baseDir);

  assertNotSymlink(path.dirname(lexicalTarget), "custom-config parent directory");
  assertNotSymlink(path.dirname(realTarget), "custom-config parent directory");
  assertNotSymlink(lexicalTarget, "custom-config");
  assertNotSymlink(realTarget, "custom-config");

  const expanded = expandHome(rawCustom);
  const relEntersProject =
    !path.isAbsolute(expanded) && !isRelativePathEscaping(path.normalize(expanded));
  const entersProject = Boolean(
    projectRoot &&
      realProjectRoot &&
      (isLexicallyInside(realProjectRoot, lexicalTarget) ||
        isLexicallyInside(projectRoot, lexicalTarget) ||
        relEntersProject),
  );

  if (entersProject) {
    if (!isPathEqualOrInside(realProjectRoot, realTarget)) {
      throw new Error(
        `Refusing in-repo custom config whose parent directory symlinks outside project: ${rawCustom}`,
      );
    }
    if (realTarget !== lexicalTarget) {
      throw new Error(`Refusing symlink segment for custom-config: ${rawCustom}`);
    }
    assertNoSymlinkSegmentsWithin(realProjectRoot, realTarget, "custom-config");
  }

  return realTarget;
}

function assertSafeConfigAncestors(filePath, scope, projectRoot, realProjectRoot) {
  const absTarget = path.resolve(filePath);
  assertNotSymlink(path.dirname(absTarget), `${scope} config parent directory`);
  if (scope === "project" || scope === "local") {
    assertNoSymlinkSegmentsWithin(realProjectRoot, absTarget, `${scope} config`);
    return;
  }
  if (scope === "custom-config" && projectRoot && realProjectRoot) {
    const lexicallyInProject =
      isLexicallyInside(realProjectRoot, absTarget) || isLexicallyInside(projectRoot, absTarget);
    if (lexicallyInProject) {
      assertNoSymlinkSegmentsWithin(realProjectRoot, absTarget, "custom-config");
    }
  }
}

function readConfigIfPresent(
  filePath,
  scope,
  required,
  projectRoot = null,
  realProjectRoot = null,
) {
  assertSafeConfigAncestors(filePath, scope, projectRoot, realProjectRoot);
  const exists = assertNotSymlink(filePath, `${scope} config`);
  if (!exists) {
    if (required) {
      throw new Error(`Explicit --config file not found: ${filePath}`);
    }
    return { scope, path: filePath, exists: false, loaded: false, data: {} };
  }
  const stat = lstatSync(filePath);
  if (!stat.isFile()) {
    throw new Error(`Config path is not a regular file: ${filePath}`);
  }
  if (stat.size > MAX_CONFIG_BYTES) {
    throw new Error(
      `Config file ${filePath} exceeds size limit (${stat.size} > ${MAX_CONFIG_BYTES} bytes).`,
    );
  }
  const data = parseConfigObject(readFileSync(filePath, "utf8"), filePath);
  return { scope, path: filePath, exists: true, loaded: true, data };
}

function inspectGitState(projectRoot) {
  const proDesignerExists = pathExistsOrSymlink(path.join(projectRoot, ".pro-designer"));

  let isGitRepo = false;
  try {
    const inside = execFileSync("git", ["rev-parse", "--is-inside-work-tree"], {
      cwd: projectRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    isGitRepo = inside === "true";
  } catch {
    isGitRepo = false;
  }

  let proDesignerIgnored = null;
  if (isGitRepo) {
    try {
      execFileSync("git", ["check-ignore", "-q", ".pro-designer/"], {
        cwd: projectRoot,
        stdio: "ignore",
      });
      proDesignerIgnored = true;
    } catch {
      proDesignerIgnored = false;
    }
  }

  return {
    isGitRepo,
    proDesignerExists,
    proDesignerIgnored,
    shouldSuggestGitignore: Boolean(isGitRepo && proDesignerExists && proDesignerIgnored === false),
  };
}

function safeReadDir(dirPath) {
  try {
    return readdirSync(dirPath, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  } catch {
    return [];
  }
}

function isInProjectDirectoryEntry(realProjectRoot, entry, candidate) {
  if (entry.isSymbolicLink()) {
    if (!isWithinDirectory(realProjectRoot, candidate)) return false;
    try {
      return statSync(candidate).isDirectory();
    } catch {
      return false;
    }
  }
  return entry.isDirectory();
}

function existsWithinProject(realProjectRoot, filePath) {
  return isWithinDirectory(realProjectRoot, filePath) && existsSync(filePath);
}

function discoverAssets(projectRoot, realProjectRoot, realSrcDir, resolvedPaths) {
  const wsPath = path.join(projectRoot, ".pro-designer", "workspace");
  const wsSafe = isWithinDirectory(realProjectRoot, wsPath);
  const wsExists = wsSafe && existsSync(wsPath);
  const workspace = {
    path: wsPath,
    exists: wsExists,
    skippedExternal: !wsSafe,
    hasPalette: wsExists && existsWithinProject(realProjectRoot, path.join(wsPath, "palette.json")),
    hasMoodboard:
      wsExists && existsWithinProject(realProjectRoot, path.join(wsPath, "moodboard.png")),
    hasDecisions:
      wsExists && existsWithinProject(realProjectRoot, path.join(wsPath, "aesthetic-decisions.md")),
    hasStudio: wsExists && existsWithinProject(realProjectRoot, path.join(wsPath, "studio.html")),
    hasWorkbench:
      wsExists && existsWithinProject(realProjectRoot, path.join(wsPath, "workbench.html")),
  };

  const handoffPath = path.join(projectRoot, ".pro-designer", "handoff");
  const handoffSafe = isWithinDirectory(realProjectRoot, handoffPath);
  const handoffExists = handoffSafe && existsSync(handoffPath);
  const handoffEntries = handoffExists
    ? safeReadDir(handoffPath)
        .filter((e) =>
          isInProjectDirectoryEntry(realProjectRoot, e, path.join(handoffPath, e.name)),
        )
        .map((e) => e.name)
    : [];
  const handoff = {
    path: handoffPath,
    exists: handoffExists,
    skippedExternal: !handoffSafe,
    views: handoffEntries.slice(0, MAX_DISCOVERED_ITEMS),
    truncated: handoffEntries.length > MAX_DISCOVERED_ITEMS,
  };

  const agentsSkillsDir = path.join(projectRoot, ".agents", "skills");
  const agentsSkillsSafe = isWithinDirectory(realProjectRoot, agentsSkillsDir);

  // Discover themes (never auto-enumerate out-of-project paths)
  const themeSearchRoots = [];
  let themesSkippedExternal = false;
  if (resolvedPaths.themesDir.resolved) {
    if (resolvedPaths.themesDir.withinProject) {
      themeSearchRoots.push(resolvedPaths.themesDir.resolved);
    } else {
      themesSkippedExternal = true;
    }
  }
  if (existsSync(agentsSkillsDir)) {
    if (agentsSkillsSafe) {
      themeSearchRoots.push(agentsSkillsDir);
    } else {
      themesSkippedExternal = true;
    }
  }
  const seenThemes = new Set();
  const themes = [];
  let themesTruncated = false;
  for (const rootDir of themeSearchRoots) {
    for (const entry of safeReadDir(rootDir)) {
      const candidate = path.join(rootDir, entry.name);
      if (!isInProjectDirectoryEntry(realProjectRoot, entry, candidate)) continue;
      const hasDesignMd = existsWithinProject(realProjectRoot, path.join(candidate, "DESIGN.md"));
      const hasPalette = existsWithinProject(
        realProjectRoot,
        path.join(candidate, "tokens", "palette.json"),
      );
      if (!hasDesignMd && !hasPalette) continue;
      const key = resolvePathPreservingSymlinks(candidate, realProjectRoot);
      if (seenThemes.has(key)) continue;
      seenThemes.add(key);
      if (themes.length < MAX_DISCOVERED_ITEMS) {
        themes.push({ name: entry.name, path: candidate });
      } else {
        themesTruncated = true;
      }
    }
  }

  // Discover case suites (never auto-enumerate out-of-project paths)
  const caseSearchRoots = [];
  let casesSkippedExternal = false;
  if (resolvedPaths.casesDir.resolved) {
    if (resolvedPaths.casesDir.withinProject) {
      caseSearchRoots.push(resolvedPaths.casesDir.resolved);
    } else {
      casesSkippedExternal = true;
    }
  }
  if (existsSync(agentsSkillsDir)) {
    if (agentsSkillsSafe) {
      caseSearchRoots.push(agentsSkillsDir);
    } else {
      casesSkippedExternal = true;
    }
  }
  const seenCases = new Set();
  const cases = [];
  let casesTruncated = false;
  for (const rootDir of caseSearchRoots) {
    for (const entry of safeReadDir(rootDir)) {
      const candidate = path.join(rootDir, entry.name);
      if (!isInProjectDirectoryEntry(realProjectRoot, entry, candidate)) continue;
      const casesSubdir = path.join(candidate, "cases");
      if (!existsWithinProject(realProjectRoot, casesSubdir)) continue;
      const mdFiles = safeReadDir(casesSubdir).filter(
        (f) =>
          f.isFile() &&
          f.name.endsWith(".md") &&
          isWithinDirectory(realProjectRoot, path.join(casesSubdir, f.name)),
      );
      if (mdFiles.length === 0) continue;
      const key = resolvePathPreservingSymlinks(candidate, realProjectRoot);
      if (seenCases.has(key)) continue;
      seenCases.add(key);
      if (cases.length < MAX_DISCOVERED_ITEMS) {
        cases.push({ name: entry.name, path: candidate, caseCount: mdFiles.length });
      } else {
        casesTruncated = true;
      }
    }
  }

  // Discover visual prototypes (never auto-enumerate out-of-project paths or escaping symlinks)
  const protoRealRoot =
    resolvedPaths.prototypesDir.resolved ??
    resolvePathPreservingSymlinks(path.join("design", "prototypes"), realProjectRoot);
  const protoRoot =
    resolvedPaths.prototypesDir.resolved ?? path.join(projectRoot, "design", "prototypes");
  const protoWithin = resolvedPaths.prototypesDir.resolved
    ? resolvedPaths.prototypesDir.withinProject
    : isPathEqualOrInside(realProjectRoot, protoRealRoot);
  const protoInsideSrc = isPathEqualOrInside(realSrcDir, protoRealRoot);

  const protoItems = [];
  let protoExists = false;
  if (protoWithin) {
    protoExists = existsSync(protoRealRoot);
    if (protoExists) {
      for (const entry of safeReadDir(protoRealRoot)) {
        if (entry.name.startsWith(".")) continue;
        const candidate = path.join(protoRealRoot, entry.name);
        if (entry.isSymbolicLink()) {
          if (!isWithinDirectory(realProjectRoot, candidate)) continue;
          try {
            const st = statSync(candidate);
            protoItems.push({
              name: entry.name,
              path: candidate,
              kind: st.isDirectory() ? "dir" : "file",
            });
          } catch {
            // Skip broken symlinks
          }
        } else {
          protoItems.push({
            name: entry.name,
            path: candidate,
            kind: entry.isDirectory() ? "dir" : "file",
          });
        }
      }
    }
  }
  const prototypes = protoItems.slice(0, MAX_DISCOVERED_ITEMS);

  return {
    workspace,
    handoff,
    themes: {
      items: themes,
      truncated: themesTruncated,
      skippedExternal: themesSkippedExternal,
    },
    cases: {
      items: cases,
      truncated: casesTruncated,
      skippedExternal: casesSkippedExternal,
    },
    prototypes: {
      root: protoRoot,
      exists: protoExists,
      insideSrc: protoInsideSrc,
      items: prototypes,
      truncated: protoItems.length > MAX_DISCOVERED_ITEMS,
      skippedExternal: !protoWithin,
    },
  };
}

function fitStdoutBudget(payload) {
  let json = JSON.stringify(payload);
  if (json.length <= MAX_STDOUT_CHARS) return json;

  const listHolders = [
    payload.discovered.themes,
    payload.discovered.cases,
    payload.discovered.prototypes,
  ];
  for (const holder of listHolders) {
    while (json.length > MAX_STDOUT_CHARS && holder.items.length > 0) {
      holder.items.pop();
      holder.truncated = true;
      json = JSON.stringify(payload);
    }
  }
  while (json.length > MAX_STDOUT_CHARS && payload.discovered.handoff.views.length > 0) {
    payload.discovered.handoff.views.pop();
    payload.discovered.handoff.truncated = true;
    json = JSON.stringify(payload);
  }
  if (json.length > MAX_STDOUT_CHARS) {
    payload.configFiles = [{ truncated: true, count: payload.configFiles.length }];
    json = JSON.stringify(payload);
  }
  if (json.length > MAX_STDOUT_CHARS) {
    throw new Error(
      `Resolved output exceeds stdout budget (${json.length} > ${MAX_STDOUT_CHARS}).`,
    );
  }
  return json;
}

function takeFlagValue(args, idx, flag) {
  const val = args[idx];
  if (!val || val.startsWith("--")) {
    process.stderr.write(`Usage error: ${flag} requires a value.\n`);
    process.exit(2);
  }
  return val;
}

function runResolve(args) {
  let projectArg = ".";
  const customConfigs = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--project") {
      const val = takeFlagValue(args, ++i, "--project");
      if (val.length > MAX_PATH_VALUE_CHARS) {
        process.stderr.write(
          `Usage error: --project requires a directory path (<= ${MAX_PATH_VALUE_CHARS} chars).\n`,
        );
        process.exit(2);
      }
      projectArg = val;
    } else if (arg === "--config") {
      const val = takeFlagValue(args, ++i, "--config");
      if (val.length > MAX_PATH_VALUE_CHARS) {
        process.stderr.write(
          `Usage error: --config requires a file path (<= ${MAX_PATH_VALUE_CHARS} chars).\n`,
        );
        process.exit(2);
      }
      if (customConfigs.length >= MAX_CUSTOM_CONFIGS) {
        process.stderr.write(
          `Usage error: at most ${MAX_CUSTOM_CONFIGS} --config flags are permitted.\n`,
        );
        process.exit(2);
      }
      customConfigs.push(val);
    } else {
      process.stderr.write(`Unknown argument for resolve: ${arg}. Run with --help.\n`);
      process.exit(2);
    }
  }

  const projectRoot = resolveUserPath(projectArg, process.cwd());
  assertExistingDirectory(projectRoot, "Project directory");
  const realProjectRoot = realpathSync(projectRoot);
  const realSrcDir = resolvePathPreservingSymlinks("src", realProjectRoot);

  // Ordered lowest -> highest precedence ($PLUGIN_DATA only when XDG config is absent)
  const layers = [];
  const xdgPath = getXdgConfigPath();
  const xdgExists = pathExistsOrSymlink(xdgPath);
  if (!xdgExists) {
    const pluginDataPath = getPluginDataConfigPath();
    if (pluginDataPath) {
      layers.push({
        path: pluginDataPath,
        scope: "plugin-data",
        source: "global",
        required: false,
      });
    }
  }
  layers.push({
    path: xdgPath,
    scope: "global",
    source: "global",
    required: false,
  });
  layers.push({
    path: path.join(realProjectRoot, ".pro-designer.json"),
    scope: "project",
    source: "project",
    required: false,
  });
  const localDir = path.join(realProjectRoot, ".pro-designer");
  assertNotSymlink(localDir, ".pro-designer directory");
  layers.push({
    path: path.join(localDir, "config.json"),
    scope: "local",
    source: "local",
    required: false,
  });
  for (const custom of customConfigs) {
    layers.push({
      path: resolveCustomConfigTarget(custom, projectRoot, realProjectRoot),
      scope: "custom-config",
      source: "custom-config",
      required: true,
    });
  }

  const configFiles = [];
  const merged = {};
  for (const layer of layers) {
    const info = readConfigIfPresent(
      layer.path,
      layer.scope,
      layer.required,
      projectRoot,
      realProjectRoot,
    );
    configFiles.push({
      scope: info.scope,
      path: info.path,
      exists: info.exists,
      loaded: info.loaded,
    });
    for (const key of ALLOWED_KEYS) {
      if (info.data[key]) {
        merged[key] = { value: info.data[key], source: layer.source };
      }
    }
  }

  const paths = {};
  for (const key of ALLOWED_KEYS) {
    const entry = merged[key];
    if (!entry) {
      paths[key] =
        key === "prototypesDir"
          ? { value: null, resolved: null, source: "unset", withinProject: null, insideSrc: null }
          : { value: null, resolved: null, source: "unset", withinProject: null };
    } else {
      const resolved = resolvePathPreservingSymlinks(entry.value, realProjectRoot);
      const baseEntry = {
        value: entry.value,
        resolved,
        source: entry.source,
        withinProject: isPathEqualOrInside(realProjectRoot, resolved),
      };
      if (key === "prototypesDir") {
        baseEntry.insideSrc = isPathEqualOrInside(realSrcDir, resolved);
      }
      paths[key] = baseEntry;
    }
  }

  const result = {
    projectRoot,
    configFiles,
    paths,
    git: inspectGitState(projectRoot),
    discovered: discoverAssets(projectRoot, realProjectRoot, realSrcDir, paths),
  };
  process.stdout.write(`${fitStdoutBudget(result)}\n`);
}

function runSet(args) {
  let projectArg = ".";
  let projectExplicit = false;
  let scope;
  let customConfig;
  const updates = {};
  const unsets = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--project") {
      const val = takeFlagValue(args, ++i, "--project");
      if (val.length > MAX_PATH_VALUE_CHARS) {
        process.stderr.write(
          `Usage error: --project requires a directory path (<= ${MAX_PATH_VALUE_CHARS} chars).\n`,
        );
        process.exit(2);
      }
      projectArg = val;
      projectExplicit = true;
    } else if (arg === "--scope") {
      const val = takeFlagValue(args, ++i, "--scope");
      if (!["project", "local", "global"].includes(val)) {
        process.stderr.write("Usage error: --scope must be one of: project, local, global.\n");
        process.exit(2);
      }
      scope = val;
    } else if (arg === "--config") {
      const val = takeFlagValue(args, ++i, "--config");
      if (val.length > MAX_PATH_VALUE_CHARS) {
        process.stderr.write(
          `Usage error: --config requires a file path (<= ${MAX_PATH_VALUE_CHARS} chars).\n`,
        );
        process.exit(2);
      }
      customConfig = val;
    } else if (arg === "--themes-dir") {
      const val = takeFlagValue(args, ++i, "--themes-dir");
      if (val.trim().length === 0 || val.trim().length > MAX_PATH_VALUE_CHARS) {
        process.stderr.write(
          `Usage error: --themes-dir requires a non-empty path (<= ${MAX_PATH_VALUE_CHARS} chars).\n`,
        );
        process.exit(2);
      }
      updates.themesDir = val.trim();
    } else if (arg === "--cases-dir") {
      const val = takeFlagValue(args, ++i, "--cases-dir");
      if (val.trim().length === 0 || val.trim().length > MAX_PATH_VALUE_CHARS) {
        process.stderr.write(
          `Usage error: --cases-dir requires a non-empty path (<= ${MAX_PATH_VALUE_CHARS} chars).\n`,
        );
        process.exit(2);
      }
      updates.casesDir = val.trim();
    } else if (arg === "--prototypes-dir") {
      const val = takeFlagValue(args, ++i, "--prototypes-dir");
      if (val.trim().length === 0 || val.trim().length > MAX_PATH_VALUE_CHARS) {
        process.stderr.write(
          `Usage error: --prototypes-dir requires a non-empty path (<= ${MAX_PATH_VALUE_CHARS} chars).\n`,
        );
        process.exit(2);
      }
      updates.prototypesDir = val.trim();
    } else if (arg === "--unset") {
      const val = takeFlagValue(args, ++i, "--unset");
      for (const k of val
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)) {
        if (!ALLOWED_KEY_SET.has(k)) {
          process.stderr.write(
            `Usage error: unknown key '${k}' in --unset. Allowed: ${ALLOWED_KEYS.join(", ")}.\n`,
          );
          process.exit(2);
        }
        unsets.push(k);
      }
    } else {
      process.stderr.write(`Unknown argument for set: ${arg}. Run with --help.\n`);
      process.exit(2);
    }
  }

  if ((scope && customConfig) || (!scope && !customConfig)) {
    process.stderr.write("Usage error: specify exactly one of --scope or --config.\n");
    process.exit(2);
  }
  if (Object.keys(updates).length === 0 && unsets.length === 0) {
    process.stderr.write(
      "Usage error: specify at least one of --themes-dir, --cases-dir, --prototypes-dir, or --unset.\n",
    );
    process.exit(2);
  }

  const projectRoot = resolveUserPath(projectArg, process.cwd());
  let realProjectRoot = null;
  if (scope === "project" || scope === "local" || projectExplicit || existsSync(projectRoot)) {
    if (scope === "project" || scope === "local" || projectExplicit) {
      assertExistingDirectory(projectRoot, "Project directory");
      realProjectRoot = realpathSync(projectRoot);
    } else if (statSync(projectRoot).isDirectory()) {
      realProjectRoot = realpathSync(projectRoot);
    }
  }

  if (updates.prototypesDir && realProjectRoot) {
    const realSrcDir = resolvePathPreservingSymlinks("src", realProjectRoot);
    const resolvedProto = resolvePathPreservingSymlinks(updates.prototypesDir, realProjectRoot);
    if (isPathEqualOrInside(realSrcDir, resolvedProto)) {
      throw new Error(
        `Refusing --prototypes-dir inside production src/: visual prototypes must be isolated outside src/ (e.g. design/prototypes).`,
      );
    }
  }

  let targetPath;
  let effectiveScope;
  if (customConfig) {
    targetPath = resolveCustomConfigTarget(customConfig, projectRoot, realProjectRoot);
    effectiveScope = "custom-config";
  } else if (scope === "project") {
    targetPath = path.join(realProjectRoot, ".pro-designer.json");
    effectiveScope = "project";
  } else if (scope === "local") {
    const localDir = path.join(realProjectRoot, ".pro-designer");
    assertNotSymlink(localDir, ".pro-designer directory");
    targetPath = path.join(localDir, "config.json");
    effectiveScope = "local";
  } else {
    targetPath = getXdgConfigPath();
    effectiveScope = "global";
  }

  const existingInfo = readConfigIfPresent(
    targetPath,
    effectiveScope,
    false,
    projectRoot,
    realProjectRoot,
  );
  const nextConfig = { ...existingInfo.data };
  for (const key of unsets) {
    delete nextConfig[key];
  }
  for (const [key, val] of Object.entries(updates)) {
    nextConfig[key] = val;
  }

  const out = JSON.stringify({ ok: true, targetPath, scope: effectiveScope, config: nextConfig });
  if (out.length > MAX_STDOUT_CHARS) {
    throw new Error(`Set output exceeds stdout budget (${out.length} > ${MAX_STDOUT_CHARS}).`);
  }

  mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp-${process.pid}-${randomBytes(4).toString("hex")}`;
  try {
    writeFileSync(tmpPath, `${JSON.stringify(nextConfig, null, 2)}\n`, "utf8");
    renameSync(tmpPath, targetPath);
  } catch (err) {
    rmSync(tmpPath, { force: true });
    throw err;
  }

  process.stdout.write(`${out}\n`);
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === "--help" || args[0] === "-h") {
    process.stdout.write(HELP_TEXT);
    process.exit(0);
  }
  if (args.includes("--help") || args.includes("-h")) {
    process.stdout.write(HELP_TEXT);
    process.exit(0);
  }

  const subcommand = args[0];
  const rest = args.slice(1);
  try {
    if (subcommand === "resolve") {
      runResolve(rest);
    } else if (subcommand === "set") {
      runSet(rest);
    } else {
      process.stderr.write(
        `Usage error: unknown subcommand '${subcommand}'. Expected 'resolve' or 'set'.\n`,
      );
      process.exit(2);
    }
  } catch (err) {
    process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main();
}
