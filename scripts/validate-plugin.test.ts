import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  buildDistArchive,
  buildSkillArchive,
  buildSkillsDist,
  detectChangedSkills,
  findPreviousReleaseTag,
  syncSkillReleaseLinks,
  validateSkillArchive,
} from "./build-dist.ts";
import { parseSkillFrontmatter } from "./lib/frontmatter.ts";
import { createZip, parseZip } from "./lib/zip.ts";
import { markInternalSkills } from "./mark-internal-skills.ts";
import { validateDistArchive, validatePlugin } from "./validate-plugin.ts";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("validate-plugin and build-dist", () => {
  it("passes on the current repository root and dist archive", () => {
    const report = validatePlugin(".", { distCheck: true });
    assert.equal(report.ok, true, report.errors.join("; "));
    assert.equal(report.distChecked, true);
  });

  it("rejects PLUGIN_ROOT inside mcp.json command", () => {
    const tmp = makeTempDir("pds-mcp-bad-");
    const pluginRootVar = ["$", "{PLUGIN_ROOT}"].join("");
    writeFileSync(
      path.join(tmp, "plugin.json"),
      JSON.stringify({
        $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
        name: "demo",
        version: "0.1.0",
        description: "Demo plugin",
      }),
    );
    writeFileSync(
      path.join(tmp, "mcp.json"),
      JSON.stringify({
        $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
        mcpServers: {
          bad: { type: "stdio", command: `${pluginRootVar}/bin/run` },
        },
      }),
    );

    const report = validatePlugin(tmp);
    assert.equal(report.ok, false);
    assert.ok(report.errors.some((e) => e.includes(`command must not contain ${pluginRootVar}`)));
  });

  it("rejects missing $schema, disallowed top-level icon in plugin.json, and legacy transport key in mcp.json", () => {
    const tmp = makeTempDir("pds-schema-bad-");
    writeFileSync(
      path.join(tmp, "plugin.json"),
      JSON.stringify({
        name: "demo",
        version: "0.1.0",
        description: "Demo plugin",
        icon: "./assets/icon.png",
      }),
    );
    writeFileSync(
      path.join(tmp, "mcp.json"),
      JSON.stringify({
        mcpServers: {
          bad: { transport: "stdio", command: "node" },
        },
      }),
    );

    const report = validatePlugin(tmp);
    assert.equal(report.ok, false);
    assert.ok(report.errors.some((e) => e.includes("plugin.json#$schema")));
    assert.ok(report.errors.some((e) => e.includes("disallowed top-level key 'icon'")));
    assert.ok(report.errors.some((e) => e.includes("mcp.json#$schema")));
    assert.ok(report.errors.some((e) => e.includes("mcp.json#mcpServers.bad.type")));
  });

  it("aligns plugin.json#version SemVer checks with release-plan", () => {
    for (const invalid of ["0.3.1-rc.01", "0.3.1+build.1"]) {
      const tmp = makeTempDir("pds-semver-bad-");
      writeFileSync(
        path.join(tmp, "plugin.json"),
        JSON.stringify({
          $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
          name: "demo",
          version: invalid,
          description: "Demo plugin",
        }),
      );
      const report = validatePlugin(tmp);
      assert.ok(
        report.errors.some((e) => e.includes("plugin.json#version must be a valid SemVer string")),
        `Expected version error for ${invalid}`,
      );
    }

    const validTmp = makeTempDir("pds-semver-ok-");
    writeFileSync(
      path.join(validTmp, "plugin.json"),
      JSON.stringify({
        $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
        name: "demo",
        version: "0.3.1-rc.1",
        description: "Demo plugin",
      }),
    );
    const validReport = validatePlugin(validTmp);
    assert.equal(
      validReport.errors.some((e) => e.includes("plugin.json#version")),
      false,
    );
  });

  it("rejects internal skills lacking metadata.internal and name collisions", () => {
    const tmp = makeTempDir("pds-internal-bad-");
    writeFileSync(
      path.join(tmp, "plugin.json"),
      JSON.stringify({
        $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
        name: "demo",
        version: "0.1.0",
        description: "Demo plugin",
      }),
    );
    mkdirSync(path.join(tmp, "skills", "alpha"), { recursive: true });
    writeFileSync(
      path.join(tmp, "skills", "alpha", "SKILL.md"),
      "---\nname: alpha\ndescription: Shipped skill alpha. Not for other tasks.\n---\n# Alpha\n",
    );
    mkdirSync(path.join(tmp, ".agents", "skills", "alpha"), { recursive: true });
    writeFileSync(
      path.join(tmp, ".agents", "skills", "alpha", "SKILL.md"),
      "---\nname: alpha\ndescription: Internal skill colliding.\n---\n# Internal\n",
    );

    const report = validatePlugin(tmp);
    assert.equal(report.ok, false);
    assert.ok(report.errors.some((e) => e.includes('metadata.internal: "true"')));
    assert.ok(report.errors.some((e) => e.includes("collides with shipped skill")));
  });

  it("rejects symlinks in buildDistArchive and disallowed entries in validateDistArchive", () => {
    const tmp = makeTempDir("pds-dist-bad-");
    writeFileSync(
      path.join(tmp, "plugin.json"),
      JSON.stringify({ name: "demo", version: "0.1.0", description: "Demo plugin" }),
    );
    mkdirSync(path.join(tmp, "skills", "s1"), { recursive: true });
    writeFileSync(path.join(tmp, "secret.txt"), "internal-only");
    symlinkSync(path.join(tmp, "secret.txt"), path.join(tmp, "skills", "s1", "leak.txt"));

    assert.throws(() => buildDistArchive(tmp), /Refusing symlink/);

    const badZipPath = path.join(tmp, "bad.zip");
    const badZip = createZip([
      { name: "plugin.json", data: Buffer.from("{}") },
      { name: ".agents/knowledge/secret.md", data: Buffer.from("leak") },
      { name: "skills/s1/link", data: Buffer.from("../secret"), mode: 0o120777 },
    ]);
    writeFileSync(badZipPath, badZip);

    const errors: string[] = [];
    validateDistArchive(badZipPath, errors);
    assert.ok(errors.some((e) => e.includes("leaks internal/excluded file")));
    assert.ok(errors.some((e) => e.includes("forbidden symlink entry")));
  });

  it("returns exit code 2 on invalid CLI arguments and 0 on --help", () => {
    const helpOut = execFileSync("node", ["scripts/validate-plugin.ts", "--help"], {
      encoding: "utf8",
    });
    assert.match(helpOut, /Usage:/);

    assert.throws(
      () =>
        execFileSync("node", ["scripts/validate-plugin.ts", "--unknown-flag"], {
          stdio: "pipe",
        }),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 2,
    );
  });

  it("keeps dist archive clean of internal files when built", () => {
    const tmp = makeTempDir("pds-dist-ok-");
    const outZip = path.join(tmp, "out.zip");
    const res = buildDistArchive(".", outZip);
    assert.ok(res.bytes > 0);
    assert.ok(readFileSync(outZip).subarray(0, 2).toString("ascii") === "PK");
    const errors: string[] = [];
    validateDistArchive(outZip, errors);
    assert.deepEqual(errors, []);
  });

  it("idempotently marks .agents/skills/*/SKILL.md with metadata.internal: true", () => {
    const tmp = makeTempDir("pds-mark-int-");
    mkdirSync(path.join(tmp, ".agents", "skills", "s1"), { recursive: true });
    mkdirSync(path.join(tmp, ".agents", "skills", "s2"), { recursive: true });
    writeFileSync(
      path.join(tmp, ".agents", "skills", "s1", "SKILL.md"),
      "---\nname: s1\ndescription: One\nmetadata:\n  author: test\n---\n# S1\n",
    );
    writeFileSync(
      path.join(tmp, ".agents", "skills", "s2", "SKILL.md"),
      "---\nname: s2\ndescription: Two\n---\n# S2\n",
    );

    const failCheck = markInternalSkills(tmp, { checkOnly: true });
    assert.equal(failCheck.ok, false);
    assert.equal(failCheck.missing.length, 2);

    const stamped = markInternalSkills(tmp);
    assert.equal(stamped.ok, true);
    assert.equal(stamped.updated.length, 2);

    const passCheck = markInternalSkills(tmp, { checkOnly: true });
    assert.equal(passCheck.ok, true);
    assert.equal(passCheck.missing.length, 0);
  });

  it("rejects malicious ZIP headers in parseZip and prototype keys in frontmatter", () => {
    const valid = createZip([{ name: "plugin.json", data: Buffer.from("{}") }]);
    assert.equal(parseZip(valid).length, 1);

    // 1. Corrupt local header filename -> central/local mismatch
    const mismatchBuf = Buffer.from(valid);
    const localIdx = mismatchBuf.indexOf(Buffer.from("plugin.json"));
    assert.ok(localIdx >= 0);
    mismatchBuf.write("evilyn.json", localIdx, "utf8");
    assert.throws(() => parseZip(mismatchBuf), /central\/local filename mismatch/);

    // 2. Inject NUL byte in both local & central filenames
    const nulBuf = Buffer.from(valid);
    nulBuf[localIdx] = 0;
    const centralIdx = nulBuf.lastIndexOf(Buffer.from("plugin.json"));
    assert.ok(centralIdx > localIdx);
    nulBuf[centralIdx] = 0;
    assert.throws(() => parseZip(nulBuf), /Invalid NUL byte/);

    // 3. Corrupt uncompressed size in central header > 32MB
    const eocdOff = valid.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    const centralOff = valid.readUInt32LE(eocdOff + 16);
    const bombBuf = Buffer.from(valid);
    bombBuf.writeUInt32LE(33 * 1024 * 1024, centralOff + 24);
    assert.throws(() => parseZip(bombBuf), /exceeds 33554432 bytes/);

    // 4. createZip rejects path traversal and duplicate names
    assert.throws(() => createZip([{ name: "../escape", data: Buffer.from("x") }]), /Invalid ZIP/);
    assert.throws(
      () =>
        createZip([
          { name: "a.txt", data: Buffer.from("1") },
          { name: "a.txt", data: Buffer.from("2") },
        ]),
      /Duplicate ZIP/,
    );

    // 5. parseSkillFrontmatter rejects __proto__ and constructor keys
    assert.throws(
      () => parseSkillFrontmatter("---\n__proto__: polluted\n---\n# Hi\n"),
      /Forbidden frontmatter key/,
    );
    assert.throws(
      () => parseSkillFrontmatter("---\nname: ok\nmetadata:\n  constructor: bad\n---\n# Hi\n"),
      /Forbidden metadata key/,
    );
  });

  it("enforces negative triggers, recursive isolation, MCP args target existence, and README archive links", () => {
    const tmp = makeTempDir("pds-sec-val-");
    const pluginRootVar = ["$", "{PLUGIN_ROOT}"].join("");
    writeFileSync(
      path.join(tmp, "plugin.json"),
      JSON.stringify({
        $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
        name: "demo",
        version: "0.1.0",
        description: "Demo plugin",
      }),
    );
    writeFileSync(
      path.join(tmp, "mcp.json"),
      JSON.stringify({
        $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
        mcpServers: {
          img: { type: "stdio", command: "node", args: [`${pluginRootVar}/mcp/img/missing.mjs`] },
        },
      }),
    );
    mkdirSync(path.join(tmp, "skills", "beta"), { recursive: true });
    writeFileSync(
      path.join(tmp, "skills", "beta", "SKILL.md"),
      "---\nname: beta\ndescription: Shipped skill without negative boundary.\n---\nSee AGENTS.md for details.\n",
    );
    writeFileSync(path.join(tmp, "skills", "beta", "README.md"), "# Nested README\n");

    const report = validatePlugin(tmp);
    assert.equal(report.ok, false);
    assert.ok(report.errors.some((e) => e.includes("Not for ...")));
    assert.ok(report.errors.some((e) => e.includes("remove nested README.md")));
    assert.ok(report.errors.some((e) => e.includes("internal harness path 'AGENTS.md'")));
    assert.ok(report.errors.some((e) => e.includes("does not exist")));

    // README.zh-CN.md is packaged into dist archive, and broken README links inside dist are rejected
    const distOk = buildDistArchive(".", path.join(tmp, "ok.zip"));
    assert.ok(distOk.files.includes("README.zh-CN.md"));

    const brokenReadmeZip = path.join(tmp, "broken-readme.zip");
    writeFileSync(
      brokenReadmeZip,
      createZip([
        { name: "plugin.json", data: Buffer.from("{}") },
        {
          name: "README.md",
          data: Buffer.from("See [missing](docs/MISSING.md) and [ok](LICENSE).\n"),
        },
        { name: "LICENSE", data: Buffer.from("Apache-2.0") },
      ]),
    );
    const arcErrors: string[] = [];
    validateDistArchive(brokenReadmeZip, arcErrors);
    assert.ok(
      arcErrors.some((e) => e.includes("links missing/excluded target: 'docs/MISSING.md'")),
    );
  });

  it("packages standalone per-skill ZIPs with root SKILL.md, detects changed skills, and syncs README links", () => {
    const tmp = makeTempDir("pds-skill-zips-");

    // 1. Standalone archives on all shipped skills (11 standard + 9 script-stripped -gemini.zip archives)
    const allSkillsOut = buildSkillsDist(".", {
      outDir: path.join(tmp, "all-skills"),
      validate: true,
    });
    assert.equal(allSkillsOut.count, 11);
    assert.equal(allSkillsOut.archives.filter((a) => a.geminiArchivePath !== null).length, 9);
    const caseEntry = allSkillsOut.archives.find((a) => a.skill === "pds-case-builder");
    const protoEntry = allSkillsOut.archives.find((a) => a.skill === "pds-visual-prototyper");
    assert.equal(caseEntry?.geminiArchivePath, null);
    assert.equal(protoEntry?.geminiArchivePath, null);

    const designMdEntry = allSkillsOut.archives.find((a) => a.skill === "design-md");
    assert.ok(designMdEntry?.geminiArchivePath);
    assert.deepEqual(
      validateSkillArchive(designMdEntry.geminiArchivePath, "design-md", { stripScripts: true }),
      [],
    );
    const parsedDesignGemini = parseZip(readFileSync(designMdEntry.geminiArchivePath));
    assert.deepEqual(
      parsedDesignGemini.map((e) => e.name),
      ["SKILL.md"],
    );
    assert.equal(
      parsedDesignGemini[0]?.data.toString("utf8"),
      readFileSync(path.join("skills", "design-md", "SKILL.md"), "utf8"),
    );

    const caseZip = buildSkillArchive(
      ".",
      "pds-case-builder",
      path.join(tmp, "pds-case-builder.zip"),
    );
    assert.equal(caseZip.hasScripts, false);
    assert.ok(caseZip.files.includes("SKILL.md"));
    assert.ok(caseZip.files.includes("assets/case-prompt-template.md"));
    assert.equal(
      caseZip.files.some((f) => f.startsWith("skills/")),
      false,
    );
    assert.deepEqual(validateSkillArchive(caseZip.archivePath, "pds-case-builder"), []);

    const designMdZip = buildSkillArchive(".", "design-md", path.join(tmp, "design-md.zip"));
    assert.equal(designMdZip.hasScripts, true);
    assert.ok(designMdZip.files.includes("SKILL.md"));
    assert.ok(designMdZip.files.includes("scripts/design-md.mjs"));
    assert.deepEqual(validateSkillArchive(designMdZip.archivePath, "design-md"), []);

    // Dangling symlink output target is refused
    const danglingOut = path.join(tmp, "dangling-out.zip");
    symlinkSync(path.join(tmp, "does-not-exist.zip"), danglingOut);
    assert.throws(
      () => buildSkillArchive(".", "pds-visual-prototyper", danglingOut),
      /Refusing symlink output target/,
    );

    // 2. validateSkillArchive rejects nested root, symlinks, mismatched name, case-variant README, and broken links,
    //    while allowing valid relative directory links (e.g. [scripts](scripts/))
    const goodDirLinkZip = path.join(tmp, "good-dir-link.zip");
    writeFileSync(
      goodDirLinkZip,
      createZip([
        {
          name: "SKILL.md",
          data: Buffer.from("---\nname: alpha\ndescription: ok\n---\nSee [scripts](scripts/).\n"),
        },
        { name: "scripts/run.mjs", data: Buffer.from("console.log('ok');\n") },
      ]),
    );
    assert.deepEqual(validateSkillArchive(goodDirLinkZip, "alpha"), []);
    assert.ok(
      validateSkillArchive(goodDirLinkZip, "alpha", { stripScripts: true }).some((e) =>
        e.includes("scripts entry forbidden in stripped Gemini package"),
      ),
    );

    const strippedWithBadAsset = path.join(tmp, "stripped-bad-asset.zip");
    writeFileSync(
      strippedWithBadAsset,
      createZip([
        {
          name: "SKILL.md",
          data: Buffer.from(
            "---\nname: alpha\ndescription: ok\n---\nRun [tool](scripts/run.mjs) and [doc](assets/missing.md).\n",
          ),
        },
      ]),
    );
    const strippedErrs = validateSkillArchive(strippedWithBadAsset, "alpha", {
      stripScripts: true,
    });
    assert.equal(strippedErrs.length, 1);
    assert.ok(strippedErrs[0]?.includes("links missing file 'assets/missing.md'"));

    const badMissingRoot = path.join(tmp, "bad-missing-root.zip");
    writeFileSync(
      badMissingRoot,
      createZip([{ name: "alpha/SKILL.md", data: Buffer.from("---\nname: alpha\n---\n") }]),
    );
    assert.ok(
      validateSkillArchive(badMissingRoot, "alpha").some((e) =>
        e.includes("missing root SKILL.md"),
      ),
    );

    const badSymAndLink = path.join(tmp, "bad-sym-link.zip");
    writeFileSync(
      badSymAndLink,
      createZip([
        {
          name: "SKILL.md",
          data: Buffer.from(
            "---\nname: wrong-name\ndescription: x\n---\nSee [ref](missing.md) and [root](/).\n",
          ),
        },
        { name: "readme.md", data: Buffer.from("forbidden\n") },
        { name: "sym.txt", data: Buffer.from("../secret"), mode: 0o120777 },
      ]),
    );
    const badErrs = validateSkillArchive(badSymAndLink, "alpha");
    assert.ok(badErrs.some((e) => e.includes("forbidden symlink entry")));
    assert.ok(badErrs.some((e) => e.includes("forbidden nested README.md")));
    assert.ok(badErrs.some((e) => e.includes("does not match 'alpha'")));
    assert.ok(badErrs.some((e) => e.includes("links missing file 'missing.md'")));
    assert.ok(badErrs.some((e) => e.includes("links absolute path '/'")));

    // 3. findPreviousReleaseTag (incl. numeric prerelease ordering) + non-ASCII diff + syncSkillReleaseLinks
    const repo = path.join(tmp, "repo");
    const gitEnv = {
      ...process.env,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_TEMPLATE_DIR: "",
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.com",
    };
    mkdirSync(path.join(repo, "skills", "alpha", "assets"), { recursive: true });
    mkdirSync(path.join(repo, "skills", "beta", "assets"), { recursive: true });
    mkdirSync(path.join(repo, "skills", "beta", "scripts"), { recursive: true });
    writeFileSync(
      path.join(repo, "skills", "alpha", "SKILL.md"),
      "---\nname: alpha\ndescription: Alpha v1.\n---\n# Alpha\n",
    );
    const movableContent = `${"Reusable benchmark card payload.\n".repeat(12)}`;
    writeFileSync(path.join(repo, "skills", "alpha", "assets", "moved.md"), movableContent);
    writeFileSync(
      path.join(repo, "skills", "beta", "SKILL.md"),
      "---\nname: beta\ndescription: Beta v1.\n---\nRun [tool](scripts/tool.mjs).\n",
    );
    writeFileSync(path.join(repo, "skills", "beta", "scripts", "tool.mjs"), "console.log('ok');\n");
    writeFileSync(
      path.join(repo, "README.md"),
      [
        "| Skill | Standard | Gemini |",
        "| :--- | :--- | :--- |",
        "| `alpha` | <!-- skill-download:alpha --> [alpha.zip (v0.1.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.1.0/alpha.zip) | <!-- skill-download-gemini:alpha --> [alpha.zip (v0.1.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.1.0/alpha.zip) |",
        "| `beta` | <!-- skill-download:beta --> [beta.zip (v0.1.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.1.0/beta.zip) | <!-- skill-download-gemini:beta --> [beta-gemini.zip (v0.1.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.1.0/beta-gemini.zip) |",
        "",
      ].join("\n"),
    );
    writeFileSync(
      path.join(repo, "README.zh-CN.md"),
      [
        "| `alpha` | <!-- skill-download:alpha --> *(old)* | <!-- skill-download-gemini:alpha --> *(old)* |",
        "| `beta` | <!-- skill-download:beta --> *(old)* | <!-- skill-download-gemini:beta --> *(old)* |",
        "",
      ].join("\n"),
    );

    execFileSync("git", ["init", "--template="], { cwd: repo, env: gitEnv, stdio: "ignore" });
    execFileSync("git", ["add", "-A"], { cwd: repo, env: gitEnv, stdio: "ignore" });
    execFileSync("git", ["commit", "-m", "v0.1.0-rc.2"], {
      cwd: repo,
      env: gitEnv,
      stdio: "ignore",
    });
    execFileSync("git", ["tag", "v0.1.0-rc.2"], { cwd: repo, env: gitEnv, stdio: "ignore" });

    writeFileSync(
      path.join(repo, "skills", "alpha", "SKILL.md"),
      "---\nname: alpha\ndescription: Alpha rc10.\n---\n# Alpha\n",
    );
    execFileSync("git", ["add", "-A"], { cwd: repo, env: gitEnv, stdio: "ignore" });
    execFileSync("git", ["commit", "-m", "v0.1.0-rc.10"], {
      cwd: repo,
      env: gitEnv,
      stdio: "ignore",
    });
    execFileSync("git", ["tag", "v0.1.0-rc.10"], { cwd: repo, env: gitEnv, stdio: "ignore" });

    mkdirSync(path.join(repo, "skills", "beta", "assets"), { recursive: true });
    writeFileSync(path.join(repo, "skills", "beta", "assets", "中文模板.md"), "# 中文\n");
    execFileSync("git", ["add", "-A"], { cwd: repo, env: gitEnv, stdio: "ignore" });
    execFileSync("git", ["commit", "-m", "v0.2.0"], { cwd: repo, env: gitEnv, stdio: "ignore" });
    execFileSync("git", ["tag", "v0.2.0"], { cwd: repo, env: gitEnv, stdio: "ignore" });

    assert.equal(findPreviousReleaseTag(repo), "v0.1.0-rc.10");
    assert.deepEqual(detectChangedSkills(repo, "v0.1.0-rc.10").skills, ["beta"]);

    const distRes = buildSkillsDist(repo, {
      outDir: path.join(tmp, "repo-skills-out"),
      changedSincePrevTag: true,
      validate: true,
    });
    assert.equal(distRes.baseRef, "v0.1.0-rc.10");
    assert.deepEqual(
      distRes.archives.map((a) => a.skill),
      ["beta"],
    );

    const syncRes = syncSkillReleaseLinks(repo, "0.2.0", ["beta"]);
    assert.deepEqual(syncRes.updatedFiles, ["README.md", "README.zh-CN.md"]);
    const updatedReadme = readFileSync(path.join(repo, "README.md"), "utf8");
    assert.ok(updatedReadme.includes("releases/download/v0.1.0/alpha.zip"));
    assert.ok(
      updatedReadme.includes(
        "[beta.zip (v0.2.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.2.0/beta.zip)",
      ),
    );
    assert.ok(
      updatedReadme.includes(
        "[beta-gemini.zip (v0.2.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.2.0/beta-gemini.zip)",
      ),
    );
    // Script-free alpha sets alpha.zip in BOTH standard and Gemini markers
    syncSkillReleaseLinks(repo, "0.2.0", ["alpha"]);
    const afterAlphaSync = readFileSync(path.join(repo, "README.md"), "utf8");
    assert.ok(
      afterAlphaSync.includes(
        "<!-- skill-download-gemini:alpha --> [alpha.zip (v0.2.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.2.0/alpha.zip)",
      ),
    );

    // Cross-skill file move reports BOTH source (alpha) and destination (beta), and syncSkillReleaseLinks stays atomic
    rmSync(path.join(repo, "skills", "alpha", "assets", "moved.md"));
    writeFileSync(path.join(repo, "skills", "beta", "assets", "moved.md"), movableContent);
    execFileSync("git", ["add", "-A"], { cwd: repo, env: gitEnv, stdio: "ignore" });
    execFileSync("git", ["commit", "-m", "v0.3.0-move"], {
      cwd: repo,
      env: gitEnv,
      stdio: "ignore",
    });
    execFileSync("git", ["tag", "v0.3.0"], { cwd: repo, env: gitEnv, stdio: "ignore" });
    execFileSync("git", ["tag", "v0.2.0-01"], { cwd: repo, env: gitEnv, stdio: "ignore" });
    assert.deepEqual(detectChangedSkills(repo, "v0.2.0").skills, ["alpha", "beta"]);

    // Subsequent CI-only release tag v0.3.1 after unpublished v0.3.0 (with invalid v0.2.0-01 present):
    // without publishedTags, v0.3.0 would swallow alpha+beta; with publishedTags: ["v0.2.0"], both publish!
    writeFileSync(path.join(repo, "CHANGELOG.md"), "## [0.3.1]\n- Fix release workflow\n");
    execFileSync("git", ["add", "-A"], { cwd: repo, env: gitEnv, stdio: "ignore" });
    execFileSync("git", ["commit", "-m", "v0.3.1"], {
      cwd: repo,
      env: gitEnv,
      stdio: "ignore",
    });
    execFileSync("git", ["tag", "v0.3.1"], { cwd: repo, env: gitEnv, stdio: "ignore" });
    assert.equal(findPreviousReleaseTag(repo), "v0.3.0");
    assert.equal(findPreviousReleaseTag(repo, ["v0.2.0", "v0.2.0-01"]), "v0.2.0");
    const recoveredDist = buildSkillsDist(repo, {
      outDir: path.join(tmp, "repo-recovered-out"),
      changedSincePrevTag: true,
      publishedTags: ["v0.2.0"],
      validate: true,
    });
    assert.equal(recoveredDist.baseRef, "v0.2.0");
    assert.deepEqual(
      recoveredDist.archives.map((a) => a.skill),
      ["alpha", "beta"],
    );
    assert.throws(
      () => syncSkillReleaseLinks(repo, "0.2.0-01", ["beta"]),
      /Invalid SemVer release version/,
    );

    const publishedTagsPath = path.join(tmp, "published-tags.txt");
    writeFileSync(publishedTagsPath, "v0.2.0\nv0.2.0-01\n");
    const cliRecovered = JSON.parse(
      execFileSync(
        "node",
        [
          "scripts/build-dist.ts",
          "--skills",
          "--root",
          repo,
          "--out-dir",
          path.join(tmp, "repo-recovered-cli"),
          "--changed-since-prev-tag",
          "--published-tags-file",
          publishedTagsPath,
          "--validate",
        ],
        { encoding: "utf8" },
      ),
    ) as { baseRef: string; archives: Array<{ skill: string }> };
    assert.equal(cliRecovered.baseRef, "v0.2.0");
    assert.deepEqual(
      cliRecovered.archives.map((a) => a.skill),
      ["alpha", "beta"],
    );

    // Symlinked repo output ancestor and symlinked README.md are both refused
    const symOutRepo = path.join(tmp, "sym-out-repo");
    const outsideTarget = path.join(tmp, "outside-target");
    mkdirSync(path.join(symOutRepo, "skills", "alpha"), { recursive: true });
    mkdirSync(outsideTarget, { recursive: true });
    writeFileSync(
      path.join(symOutRepo, "skills", "alpha", "SKILL.md"),
      "---\nname: alpha\ndescription: Alpha.\n---\n# Alpha\n",
    );
    symlinkSync(outsideTarget, path.join(symOutRepo, "dist"));
    assert.throws(
      () => buildSkillArchive(symOutRepo, "alpha"),
      /Refusing symlink path in repository output target/,
    );
    writeFileSync(
      path.join(outsideTarget, "README.md"),
      "| `alpha` | <!-- skill-download:alpha --> *(ext)* |\n",
    );
    symlinkSync(path.join(outsideTarget, "README.md"), path.join(symOutRepo, "README.md"));
    assert.throws(
      () => syncSkillReleaseLinks(symOutRepo, "0.2.0", ["alpha"]),
      /Refusing symlink path in repository output target/,
    );

    mkdirSync(path.join(repo, "skills", "gamma"), { recursive: true });
    writeFileSync(
      path.join(repo, "skills", "gamma", "SKILL.md"),
      "---\nname: gamma\ndescription: Gamma v1.\n---\n# Gamma\n",
    );
    const readmeWithGamma = `${updatedReadme}| \`gamma\` | <!-- skill-download:gamma --> *(pending)* | <!-- skill-download-gemini:gamma --> *(pending)* |\n`;
    writeFileSync(path.join(repo, "README.md"), readmeWithGamma);
    assert.throws(
      () => syncSkillReleaseLinks(repo, "0.3.0", ["beta", "gamma"]),
      /Missing download marker '<!-- skill-download:gamma -->' in README\.zh-CN\.md/,
    );
    assert.equal(readFileSync(path.join(repo, "README.md"), "utf8"), readmeWithGamma);

    // 4. CLI --skills mode succeeds with bounded JSON and rejects invalid flag combinations with exit 2
    const cliOutDir = path.join(tmp, "cli-skills");
    const cliStdout = execFileSync(
      "node",
      [
        "scripts/build-dist.ts",
        "--skills",
        "--root",
        ".",
        "--out-dir",
        cliOutDir,
        "--skill",
        "pds-case-builder",
        "--skill",
        "pds-visual-prototyper",
        "--validate",
      ],
      { encoding: "utf8" },
    );
    assert.ok(cliStdout.length <= 10_000);
    const cliJson = JSON.parse(cliStdout) as {
      ok: boolean;
      mode: string;
      count: number;
      archives: Array<{ skill: string; hasScripts: boolean }>;
    };
    assert.equal(cliJson.ok, true);
    assert.equal(cliJson.mode, "skills");
    assert.equal(cliJson.count, 2);
    assert.deepEqual(
      cliJson.archives.map((a) => ({ skill: a.skill, hasScripts: a.hasScripts })),
      [
        { skill: "pds-case-builder", hasScripts: false },
        { skill: "pds-visual-prototyper", hasScripts: false },
      ],
    );

    for (const badArgs of [
      ["scripts/build-dist.ts", "--validate"],
      ["scripts/build-dist.ts", "--skills", "--out", path.join(tmp, "x.zip")],
      ["scripts/build-dist.ts", "--skills", "--skill", "design-md", "--changed-since-prev-tag"],
      ["scripts/build-dist.ts", "--skills", "--published-tags-file", publishedTagsPath],
    ]) {
      assert.throws(
        () => execFileSync("node", badArgs, { stdio: "pipe" }),
        (err: unknown) =>
          typeof err === "object" && err !== null && "status" in err && err.status === 2,
      );
    }
  });
});
