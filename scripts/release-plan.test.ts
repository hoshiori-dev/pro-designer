import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  compareSemver,
  highestSemverTag,
  isPrerelease,
  parseSemver,
  SemverCliError,
  ZERO_SHA,
} from "./lib/semver.ts";
import { planRelease, writeGithubOutput } from "./release-plan.ts";

const tempDirs: string[] = [];

const ISOLATED_GIT_ENV: NodeJS.ProcessEnv = {
  ...process.env,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.com",
};

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function initTempGitRepo(): string {
  const dir = makeTempDir("release-plan-");
  execFileSync("git", ["init", "-b", "main"], {
    cwd: dir,
    env: ISOLATED_GIT_ENV,
    stdio: "ignore",
  });
  return dir;
}

function commitVersion(repo: string, version: string, message = `release ${version}`): string {
  writeFileSync(
    path.join(repo, "plugin.json"),
    `${JSON.stringify({ name: "pro-designer", version }, null, 2)}\n`,
  );
  execFileSync("git", ["add", "plugin.json"], {
    cwd: repo,
    env: ISOLATED_GIT_ENV,
    stdio: "ignore",
  });
  execFileSync("git", ["commit", "--allow-empty", "-m", message], {
    cwd: repo,
    env: ISOLATED_GIT_ENV,
    stdio: "ignore",
  });
  return execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: repo,
    env: ISOLATED_GIT_ENV,
    encoding: "utf8",
  }).trim();
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("semver and release-plan", () => {
  it("parses strict SemVer and compares prerelease precedence per SemVer 2.0.0", () => {
    assert.deepEqual(parseSemver("1.2.3"), {
      major: 1,
      minor: 2,
      patch: 3,
      prerelease: [],
    });
    assert.deepEqual(parseSemver("0.3.0-rc.1"), {
      major: 0,
      minor: 3,
      patch: 0,
      prerelease: ["rc", 1],
    });
    assert.equal(isPrerelease("0.3.0-rc.1"), true);
    assert.equal(isPrerelease("0.3.0"), false);

    // Reject leading-zero segments, +build metadata, leading v, and invalid forms.
    for (const invalid of ["v0.3.0", "0.3.0+build.1", "01.0.0", "0.3.0-01", "1.2", ""]) {
      assert.equal(parseSemver(invalid), null, `Expected invalid SemVer: ${invalid}`);
    }

    assert.equal(compareSemver("0.3.0-1", "0.3.0-alpha"), -1);
    assert.equal(compareSemver("0.3.0-alpha.1", "0.3.0-alpha"), 1);
    assert.equal(compareSemver("0.3.0-rc.1", "0.3.0"), -1);
    assert.equal(compareSemver("0.3.0", "0.2.0"), 1);
    assert.equal(compareSemver("0.3.0", "0.3.0"), 0);
  });

  it("plans releases accurately in push and dispatch modes", () => {
    const repo = initTempGitRepo();
    const firstSha = commitVersion(repo, "0.1.0");
    assert.equal(highestSemverTag(repo), null);

    // Initial push (ZERO_SHA beforeSha) should plan v0.1.0 release.
    const initialPlan = planRelease(repo, { mode: "push", beforeSha: ZERO_SHA });
    assert.deepEqual(initialPlan, {
      shouldRelease: true,
      version: "0.1.0",
      tag: "v0.1.0",
      prerelease: false,
      sha: firstSha,
      reason: `release v0.1.0 at ${firstSha}`,
    });

    // Use an annotated tag and a matching branch name to verify peeled commit resolution and lstrip=2.
    execFileSync("git", ["tag", "-a", "v0.1.0", "-m", "v0.1.0", firstSha], {
      cwd: repo,
      env: ISOLATED_GIT_ENV,
      stdio: "ignore",
    });
    execFileSync("git", ["branch", "v0.1.0", firstSha], {
      cwd: repo,
      env: ISOLATED_GIT_ENV,
      stdio: "ignore",
    });
    assert.deepEqual(highestSemverTag(repo), {
      tag: "v0.1.0",
      version: "0.1.0",
      commit: firstSha,
    });

    // Unchanged version on push -> skip.
    const secondSha = commitVersion(repo, "0.1.0", "docs change only");
    const unchangedPlan = planRelease(repo, { mode: "push", beforeSha: firstSha });
    assert.equal(unchangedPlan.shouldRelease, false);
    assert.equal(unchangedPlan.sha, secondSha);
    assert.match(unchangedPlan.reason, /version unchanged/);

    // Prerelease bump -> release with prerelease=true.
    const preSha = commitVersion(repo, "0.2.0-rc.1");
    const prePlan = planRelease(repo, { mode: "push", beforeSha: secondSha });
    assert.deepEqual(prePlan, {
      shouldRelease: true,
      version: "0.2.0-rc.1",
      tag: "v0.2.0-rc.1",
      prerelease: true,
      sha: preSha,
      reason: `release v0.2.0-rc.1 at ${preSha}`,
    });
    execFileSync("git", ["tag", "v0.2.0-rc.1", preSha], {
      cwd: repo,
      env: ISOLATED_GIT_ENV,
      stdio: "ignore",
    });

    // Already tagged in dispatch mode -> skip.
    const alreadyTagged = planRelease(repo, { mode: "dispatch" });
    assert.equal(alreadyTagged.shouldRelease, false);
    assert.match(alreadyTagged.reason, /already exists/);

    // Final release above prerelease tag -> release in dispatch mode.
    const finalSha = commitVersion(repo, "0.2.0");
    const dispatchPlan = planRelease(repo, { mode: "dispatch" });
    assert.deepEqual(dispatchPlan, {
      shouldRelease: true,
      version: "0.2.0",
      tag: "v0.2.0",
      prerelease: false,
      sha: finalSha,
      reason: `release v0.2.0 at ${finalSha}`,
    });
    execFileSync("git", ["tag", "v0.2.0", finalSha], {
      cwd: repo,
      env: ISOLATED_GIT_ENV,
      stdio: "ignore",
    });

    // Version downgrade on push -> exit 1 SemverCliError.
    commitVersion(repo, "0.1.9");
    assert.throws(
      () => planRelease(repo, { mode: "push", beforeSha: finalSha }),
      (err: unknown) => err instanceof SemverCliError && err.exitCode === 1,
    );

    // Version <= highest existing tag (after removing v0.1.9 tag doesn't exist, still <= v0.2.0) in dispatch -> exit 1.
    assert.throws(
      () => planRelease(repo, { mode: "dispatch" }),
      (err: unknown) => err instanceof SemverCliError && err.exitCode === 1,
    );
  });

  it("supports --help, invalid CLI exits, JSON stdout, and --github-output", () => {
    const helpRes = spawnSync("node", ["scripts/release-plan.ts", "--help"], {
      encoding: "utf8",
    });
    assert.equal(helpRes.status, 0);
    const helpJson = JSON.parse(helpRes.stdout) as { tool?: string };
    assert.equal(helpJson.tool, "release-plan");

    for (const badArgs of [
      [],
      ["--unknown"],
      ["--before", "--dispatch"],
      ["--before", "abc", "--dispatch"],
    ]) {
      const badRes = spawnSync("node", ["scripts/release-plan.ts", ...badArgs], {
        encoding: "utf8",
      });
      assert.equal(badRes.status, 2, `Expected exit 2 for args: ${badArgs.join(" ")}`);
    }

    const repo = initTempGitRepo();
    commitVersion(repo, "0.2.0");
    execFileSync("git", ["tag", "v0.2.0"], {
      cwd: repo,
      env: ISOLATED_GIT_ENV,
      stdio: "ignore",
    });
    const bumpSha = commitVersion(repo, "0.3.0");
    const outDir = makeTempDir("gh-out-");
    const githubOutPath = path.join(outDir, "github_output.txt");

    const cliRes = spawnSync(
      "node",
      ["scripts/release-plan.ts", "--dispatch", "--root", repo, "--github-output", githubOutPath],
      { encoding: "utf8", env: ISOLATED_GIT_ENV },
    );
    assert.equal(cliRes.status, 0, cliRes.stderr);
    const parsed = JSON.parse(cliRes.stdout) as {
      ok: boolean;
      shouldRelease: boolean;
      version: string;
      tag: string;
      prerelease: boolean;
      sha: string;
    };
    assert.equal(parsed.ok, true);
    assert.equal(parsed.shouldRelease, true);
    assert.equal(parsed.version, "0.3.0");
    assert.equal(parsed.tag, "v0.3.0");
    assert.equal(parsed.prerelease, false);
    assert.equal(parsed.sha, bumpSha);

    const written = readFileSync(githubOutPath, "utf8");
    assert.equal(
      written,
      `should_release=true\nversion=0.3.0\ntag=v0.3.0\nprerelease=false\nsha=${bumpSha}\n`,
    );

    // CLI --before <sha> on unchanged commit -> exit 0 with shouldRelease=false.
    const sameSha = commitVersion(repo, "0.3.0", "bump-unrelated");
    const pushUnchangedRes = spawnSync(
      "node",
      ["scripts/release-plan.ts", "--before", bumpSha, "--root", repo],
      { encoding: "utf8", env: ISOLATED_GIT_ENV },
    );
    assert.equal(pushUnchangedRes.status, 0, pushUnchangedRes.stderr);
    const unchangedJson = JSON.parse(pushUnchangedRes.stdout) as {
      shouldRelease: boolean;
      sha: string;
    };
    assert.equal(unchangedJson.shouldRelease, false);
    assert.equal(unchangedJson.sha, sameSha);

    // CLI policy violation (downgrade from bumpSha -> exit 1).
    commitVersion(repo, "0.2.9");
    const downgradeRes = spawnSync(
      "node",
      ["scripts/release-plan.ts", "--before", bumpSha, "--root", repo],
      { encoding: "utf8", env: ISOLATED_GIT_ENV },
    );
    assert.equal(downgradeRes.status, 1);
    assert.match(downgradeRes.stderr, /decreased from 0\.3\.0/);

    assert.throws(
      () =>
        writeGithubOutput(githubOutPath, {
          shouldRelease: true,
          version: "0.3.0\nevil=1",
          tag: "v0.3.0",
          prerelease: false,
          sha: bumpSha,
          reason: "test",
        }),
      (err: unknown) => err instanceof SemverCliError && err.exitCode === 2,
    );
  });
});
