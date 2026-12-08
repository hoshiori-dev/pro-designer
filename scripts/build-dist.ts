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
import { createZip, type ZipInputEntry } from "./lib/zip.ts";

const ALLOWLIST_FILES = new Set([
  "plugin.json",
  "mcp.json",
  "README.md",
  "README.zh-CN.md",
  "LICENSE",
  "CHANGELOG.md",
]);
const ALLOWLIST_DIRS = new Set(["assets", "skills", "mcp"]);

function printHelp(): void {
  const lines = [
    "Usage: node scripts/build-dist.ts [--root <dir>] [--out <zip-path>]",
    "",
    "Build a portable Agent Plugin release archive from an explicit allowlist,",
    "rejecting any symlink or excluded internal harness path.",
    "",
    "Example:",
    "  node scripts/build-dist.ts --root . --out dist/pro-designer-0.1.0.zip",
  ];
  process.stdout.write(`${lines.join("\n")}\n`);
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

function collectDirEntries(
  rootDir: string,
  absDir: string,
  relPrefix: string,
  out: ZipInputEntry[],
): void {
  const dirStat = lstatSync(absDir);
  if (dirStat.isSymbolicLink()) {
    throw new Error(`Refusing symlink directory in distributable payload: ${relPrefix}`);
  }
  if (!dirStat.isDirectory()) {
    throw new Error(`Expected directory at ${relPrefix}`);
  }

  const children = readdirSync(absDir).sort();
  for (const child of children) {
    if (child === ".DS_Store") continue;
    const childAbs = path.join(absDir, child);
    const childRel = `${relPrefix}/${child}`;
    const lst = lstatSync(childAbs);
    if (lst.isSymbolicLink()) {
      throw new Error(`Refusing symlink in distributable payload: ${childRel}`);
    }
    const real = statSync(childAbs);
    const resolved = path.resolve(childAbs);
    if (!resolved.startsWith(rootDir + path.sep)) {
      throw new Error(`Path escapes plugin root: ${childRel}`);
    }
    if (real.isDirectory()) {
      collectDirEntries(rootDir, childAbs, childRel, out);
    } else if (real.isFile()) {
      out.push({ name: childRel, data: readFileSync(childAbs), mode: lst.mode });
    }
  }
}

function main(): void {
  const args = process.argv.slice(2);
  let root = ".";
  let out: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    } else if (arg === "--root") {
      const val = args[++i];
      if (!val) {
        process.stderr.write("Error: --root requires a directory path.\n");
        process.exit(2);
      }
      root = val;
    } else if (arg === "--out") {
      const val = args[++i];
      if (!val) {
        process.stderr.write("Error: --out requires an output file path.\n");
        process.exit(2);
      }
      out = val;
    } else {
      process.stderr.write(`Unknown argument: ${arg}. Run with --help.\n`);
      process.exit(2);
    }
  }

  try {
    const result = buildDistArchive(root, out);
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch (err) {
    process.stderr.write(`build-dist error: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main();
}
