import { spawnSync } from "node:child_process";

export const ZERO_SHA = "0000000000000000000000000000000000000000";

/** Strict SemVer 2.0.0 without `+build` metadata and without a leading `v`. */
export const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?$/;

const NUMERIC_ID_RE = /^(?:0|[1-9]\d*)$/;
const SHA_RE = /^[0-9a-f]{40}$/;

export interface SemVer {
  major: number;
  minor: number;
  patch: number;
  prerelease: (number | string)[];
}

export interface ReleaseTag {
  tag: string;
  version: string;
  commit: string;
}

/** Error carrying CLI exit code (`1` for policy refusal, `2` for usage/input errors). */
export class SemverCliError extends Error {
  readonly exitCode: 1 | 2;

  constructor(exitCode: 1 | 2, message: string) {
    super(message);
    this.name = "SemverCliError";
    this.exitCode = exitCode;
  }
}

function runGit(root: string, args: string[]): { code: number; stdout: string; stderr: string } {
  const res = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
  });
  if (res.error) {
    throw new SemverCliError(2, `git ${args[0] ?? ""} failed: ${res.error.message}`);
  }
  return {
    code: res.status ?? 1,
    stdout: res.stdout ?? "",
    stderr: res.stderr ?? "",
  };
}

/** Parses strict SemVer (`X.Y.Z` or `X.Y.Z-prerelease`); returns `null` when invalid. */
export function parseSemver(version: string): SemVer | null {
  const match = version.match(SEMVER_RE);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  const pre = match[4];
  const prerelease: (number | string)[] = pre
    ? pre.split(".").map((part) => (NUMERIC_ID_RE.test(part) ? Number(part) : part))
    : [];
  return { major, minor, patch, prerelease };
}

/** True when `version` is valid SemVer with one or more prerelease identifiers. */
export function isPrerelease(version: string): boolean {
  const parsed = parseSemver(version);
  return parsed !== null && parsed.prerelease.length > 0;
}

function cmpNum(a: number, b: number): -1 | 0 | 1 {
  return a < b ? -1 : a > b ? 1 : 0;
}

function cmpIdentifier(a: number | string, b: number | string): -1 | 0 | 1 {
  if (typeof a === "number" && typeof b === "number") return cmpNum(a, b);
  // SemVer 2.0.0 §11.4.3: numeric identifiers always have lower precedence than non-numeric.
  if (typeof a === "number") return -1;
  if (typeof b === "number") return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Compares two valid SemVer strings according to SemVer 2.0.0 Section 11. */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    throw new Error(`Invalid SemVer comparison: "${a}" vs "${b}".`);
  }
  const core =
    cmpNum(pa.major, pb.major) || cmpNum(pa.minor, pb.minor) || cmpNum(pa.patch, pb.patch);
  if (core !== 0) return core;

  const la = pa.prerelease.length;
  const lb = pb.prerelease.length;
  if (la === 0 && lb === 0) return 0;
  // SemVer 2.0.0 §11.3: normal version has higher precedence than a pre-release version.
  if (la === 0) return 1;
  if (lb === 0) return -1;

  const limit = Math.min(la, lb);
  for (let i = 0; i < limit; i++) {
    const idA = pa.prerelease[i];
    const idB = pb.prerelease[i];
    if (idA === undefined || idB === undefined) break;
    const c = cmpIdentifier(idA, idB);
    if (c !== 0) return c;
  }
  return cmpNum(la, lb);
}

/** Resolves `ref` to a 40-character commit SHA, throwing `SemverCliError(2)` if missing. */
export function resolveCommit(root: string, ref: string): string {
  if (!ref || ref.startsWith("-")) {
    throw new SemverCliError(2, `Invalid git ref "${ref}".`);
  }
  const result = runGit(root, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
  const sha = result.stdout.trim();
  if (result.code !== 0 || !SHA_RE.test(sha)) {
    throw new SemverCliError(
      2,
      `Cannot resolve git commit "${ref}": ${result.stderr.trim() || "ref not found"}.`,
    );
  }
  return sha;
}

/**
 * Reads `plugin.json#version` at `ref`. Throws `SemverCliError(2)` when `ref`
 * cannot be resolved or `plugin.json` is invalid JSON; returns `null` when
 * `plugin.json` or its string `version` is absent.
 */
export function readVersionAtRef(root: string, ref: string): string | null {
  resolveCommit(root, ref);
  const hasFile = runGit(root, ["cat-file", "-e", `${ref}:plugin.json`]);
  if (hasFile.code !== 0) return null;
  const shown = runGit(root, ["show", `${ref}:plugin.json`]);
  if (shown.code !== 0) {
    throw new SemverCliError(2, `Cannot read plugin.json at ${ref}: ${shown.stderr.trim()}.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(shown.stdout);
  } catch (error) {
    throw new SemverCliError(
      2,
      `plugin.json at ${ref} is not valid JSON: ${(error as Error).message}`,
    );
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const version = (parsed as { version?: unknown }).version;
  return typeof version === "string" ? version : null;
}

/** Returns the commit SHA a tag points to, or `null` when the tag does not exist. */
export function tagCommit(root: string, tag: string): string | null {
  if (!tag || tag.startsWith("-")) return null;
  const result = runGit(root, ["rev-parse", "--verify", "--quiet", `refs/tags/${tag}^{commit}`]);
  if (result.code !== 0) return null;
  const sha = result.stdout.trim();
  return SHA_RE.test(sha) ? sha : null;
}

/** Lists `v<semver>` tags sorted ascending by SemVer precedence. */
export function listSemverTags(root: string): ReleaseTag[] {
  const result = runGit(root, [
    "for-each-ref",
    "--format=%(refname:lstrip=2) %(objectname) %(*objectname)",
    "refs/tags/v*",
  ]);
  if (result.code !== 0) {
    throw new SemverCliError(
      2,
      `git for-each-ref exited ${result.code}: ${result.stderr.trim() || "failed"}.`,
    );
  }
  const tags: ReleaseTag[] = [];
  for (const line of result.stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [tag, objectSha, peeledSha] = trimmed.split(/\s+/);
    if (!tag?.startsWith("v") || !objectSha) continue;
    const version = tag.slice(1);
    if (parseSemver(version) === null) continue;
    const commit = peeledSha && peeledSha.length > 0 ? peeledSha : objectSha;
    tags.push({ tag, version, commit });
  }
  tags.sort((a, b) => compareSemver(a.version, b.version));
  return tags;
}

/** Highest existing `v<semver>` tag in the repository, or `null` when none exist. */
export function highestSemverTag(root: string): ReleaseTag | null {
  const tags = listSemverTags(root);
  return tags.at(-1) ?? null;
}
