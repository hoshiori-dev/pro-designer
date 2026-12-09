#!/usr/bin/env node
import { appendFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  compareSemver,
  highestSemverTag,
  isPrerelease,
  parseSemver,
  readVersionAtRef,
  resolveCommit,
  SemverCliError,
  tagCommit,
  ZERO_SHA,
} from "./lib/semver.ts";

const MAX_STDOUT_CHARS = 10000;

export interface ReleasePlan {
  shouldRelease: boolean;
  version: string;
  tag: string;
  prerelease: boolean;
  sha: string;
  reason: string;
}

/** Decides whether `HEAD` in `root` should publish a GitHub Release. */
export function planRelease(
  root: string,
  options: { mode: "push"; beforeSha: string } | { mode: "dispatch" },
): ReleasePlan {
  const resolvedRoot = path.resolve(root);
  const sha = resolveCommit(resolvedRoot, "HEAD");
  const version = readVersionAtRef(resolvedRoot, "HEAD");
  if (version === null || parseSemver(version) === null) {
    throw new SemverCliError(
      2,
      `HEAD plugin.json version ${JSON.stringify(version)} is missing or not valid SemVer (X.Y.Z or X.Y.Z-prerelease).`,
    );
  }
  const tag = `v${version}`;
  const prerelease = isPrerelease(version);

  if (options.mode === "push" && options.beforeSha !== ZERO_SHA) {
    const beforeVersion = readVersionAtRef(resolvedRoot, options.beforeSha);
    if (beforeVersion === version) {
      return {
        shouldRelease: false,
        version,
        tag,
        prerelease,
        sha,
        reason: `version unchanged (${version})`,
      };
    }
    if (
      beforeVersion !== null &&
      parseSemver(beforeVersion) !== null &&
      compareSemver(version, beforeVersion) < 0
    ) {
      throw new SemverCliError(
        1,
        `plugin.json: version ${version} decreased from ${beforeVersion}; refusing to release.`,
      );
    }
  }

  if (tagCommit(resolvedRoot, tag) !== null) {
    return {
      shouldRelease: false,
      version,
      tag,
      prerelease,
      sha,
      reason: `tag ${tag} already exists`,
    };
  }

  const highest = highestSemverTag(resolvedRoot);
  if (highest !== null && compareSemver(version, highest.version) <= 0) {
    throw new SemverCliError(
      1,
      `plugin.json: version ${version} is not higher than existing tag ${highest.tag}; refusing to release.`,
    );
  }

  return {
    shouldRelease: true,
    version,
    tag,
    prerelease,
    sha,
    reason: `release ${tag} at ${sha}`,
  };
}

/** Appends GitHub Actions step outputs for `plan` after rejecting newlines. */
export function writeGithubOutput(outputPath: string, plan: ReleasePlan): void {
  const lines = [
    `should_release=${plan.shouldRelease}`,
    `version=${plan.version}`,
    `tag=${plan.tag}`,
    `prerelease=${plan.prerelease}`,
    `sha=${plan.sha}`,
  ];
  for (const line of lines) {
    if (line.includes("\n") || line.includes("\r")) {
      throw new SemverCliError(2, `Unsafe newline in output line: ${JSON.stringify(line)}`);
    }
  }
  appendFileSync(outputPath, `${lines.join("\n")}\n`, "utf8");
}

function printHelp(): void {
  const help = {
    tool: "release-plan",
    usage:
      "node scripts/release-plan.ts (--before <sha> | --dispatch) [--root <dir>] [--github-output <path>]",
    flags: {
      "--before": "Commit SHA before push to main (skips if version unchanged)",
      "--dispatch": "Check HEAD plugin.json#version against existing SemVer tags",
      "--root": "Repository root directory (default: .)",
      "--github-output": "Append should_release, version, tag, prerelease, sha to file",
      "--help": "Show this help",
    },
  };
  process.stdout.write(`${JSON.stringify(help, null, 2)}\n`);
}

function takeFlagValue(args: string[], idx: number, flag: string): string {
  const val = args[idx];
  if (!val || val.startsWith("--")) {
    throw new SemverCliError(2, `${flag} requires a value.`);
  }
  return val;
}

function main(): void {
  const args = process.argv.slice(2);
  let mode: "push" | "dispatch" | null = null;
  let beforeSha: string | null = null;
  let root = ".";
  let githubOutputPath: string | null = null;

  try {
    for (let i = 0; i < args.length; i++) {
      const arg = args[i] ?? "";
      if (arg === "--help" || arg === "-h") {
        printHelp();
        process.exit(0);
      } else if (arg === "--dispatch") {
        if (mode !== null) {
          throw new SemverCliError(2, "Pass exactly one of --before <sha> or --dispatch.");
        }
        mode = "dispatch";
      } else if (arg === "--before") {
        if (mode !== null) {
          throw new SemverCliError(2, "Pass exactly one of --before <sha> or --dispatch.");
        }
        mode = "push";
        beforeSha = takeFlagValue(args, ++i, "--before");
      } else if (arg === "--root") {
        root = takeFlagValue(args, ++i, "--root");
      } else if (arg === "--github-output") {
        githubOutputPath = takeFlagValue(args, ++i, "--github-output");
      } else {
        throw new SemverCliError(2, `Unknown argument: ${arg}. Run with --help.`);
      }
    }

    if (mode === null) {
      throw new SemverCliError(2, "Missing mode: pass --before <sha> or --dispatch.");
    }

    const plan =
      mode === "dispatch"
        ? planRelease(root, { mode: "dispatch" })
        : planRelease(root, { mode: "push", beforeSha: beforeSha ?? "" });

    if (githubOutputPath !== null) {
      writeGithubOutput(githubOutputPath, plan);
    }

    const json = JSON.stringify({ ok: true, ...plan });
    if (json.length > MAX_STDOUT_CHARS) {
      throw new SemverCliError(1, `Output exceeds stdout budget (${json.length} chars).`);
    }
    process.stdout.write(`${json}\n`);
  } catch (err) {
    if (err instanceof SemverCliError) {
      process.stderr.write(`release-plan error: ${err.message}\n`);
      process.exit(err.exitCode);
    }
    process.stderr.write(
      `release-plan error: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main();
}
