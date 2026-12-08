import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..");

function createMockSession(serverCfg, cwd, extraEnv) {
  const cleanEnv = { ...process.env, ...extraEnv };
  if (!("OPENROUTER_API_KEY" in extraEnv)) delete cleanEnv.OPENROUTER_API_KEY;

  const pluginRootVar = ["$", "{PLUGIN_ROOT}"].join("");
  const child = spawn(
    serverCfg.command,
    serverCfg.args.map((a) => a.replace(pluginRootVar, repoRoot)),
    {
      cwd,
      env: cleanEnv,
      stdio: ["pipe", "pipe", "pipe"],
    },
  );

  const stderrChunks = [];
  child.stderr.on("data", (chunk) => stderrChunks.push(chunk.toString("utf8")));
  const rl = readline.createInterface({ input: child.stdout });
  const pending = [];
  const waiters = new Map();
  const unkeyedWaiters = [];

  rl.on("line", (line) => {
    const msg = JSON.parse(line);
    if (msg.id !== undefined && msg.id !== null && waiters.has(msg.id)) {
      const resolve = waiters.get(msg.id);
      waiters.delete(msg.id);
      resolve(msg);
    } else if (unkeyedWaiters.length > 0) {
      const resolve = unkeyedWaiters.shift();
      resolve(msg);
    } else {
      pending.push(msg);
    }
  });

  const request = (id, method, params = {}) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${method}`)), 5000);
      waiters.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });

  const readUnkeyed = () =>
    new Promise((resolve, reject) => {
      if (pending.length > 0) return resolve(pending.shift());
      const timer = setTimeout(() => reject(new Error("Timeout waiting for JSON-RPC error")), 5000);
      unkeyedWaiters.push((msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
    });

  return { child, rl, stderrChunks, request, readUnkeyed };
}

export async function runOpenRouterMcpSmokeTest() {
  const mcpConfig = JSON.parse(readFileSync(path.join(repoRoot, "mcp.json"), "utf8"));
  const serverCfg = mcpConfig.mcpServers["openrouter-image"];
  assert.ok(serverCfg, "mcp.json must declare openrouter-image");
  assert.equal(serverCfg.type, "stdio");

  const tempDataDir = mkdtempSync(path.join(os.tmpdir(), "pds-mcp-data-"));
  const wsDir = path.join(tempDataDir, "ws");
  mkdirSync(wsDir, { recursive: true });

  // 1. Credential-free tools/list + missing-key guard
  {
    const s = createMockSession(serverCfg, repoRoot, {});
    try {
      const initResp = await s.request(1, "initialize", {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "smoke-test", version: "1.0.0" },
      });
      assert.equal(initResp.result.serverInfo.name, "openrouter-image");
      s.child.stdin.write(
        `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
      );

      const listResp = await s.request(2, "tools/list");
      assert.equal(listResp.result.tools.length, 1);
      assert.equal(listResp.result.tools[0].name, "generate_image");

      const callNoKey = await s.request(3, "tools/call", {
        name: "generate_image",
        arguments: { prompt: "test", output_path: path.join(wsDir, "out.png") },
      });
      assert.equal(callNoKey.result.isError, true);
      assert.match(callNoKey.result.content[0].text, /OPENROUTER_API_KEY/);
      s.child.stdin.end();
      await new Promise((resolve) => s.child.once("close", resolve));
      assert.equal(s.stderrChunks.join(""), "");
    } finally {
      s.rl.close();
      s.child.kill();
    }
  }

  // 2. Mock OpenRouter /api/v1/images endpoint + SSRF + traversal + format mismatch + JSON-RPC error checks
  const validPngB64 = readFileSync(path.join(repoRoot, "assets", "icon.png")).toString("base64");
  const jpegBytes = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  ]);
  let mockMode = "png";
  let lastReqPath = "";
  let lastReqBody = null;

  const server = http.createServer((req, res) => {
    lastReqPath = req.url ?? "";
    let body = "";
    req.on("data", (d) => {
      body += d;
    });
    req.on("end", () => {
      lastReqBody = JSON.parse(body);
      res.writeHead(200, { "Content-Type": "application/json" });
      if (mockMode === "png") {
        res.end(JSON.stringify({ data: [{ b64_json: validPngB64, media_type: "image/png" }] }));
      } else if (mockMode === "jpeg") {
        res.end(JSON.stringify({ data: [{ b64_json: jpegBytes.toString("base64") }] }));
      } else if (mockMode === "ssrf") {
        res.end(JSON.stringify({ data: [{ url: "http://169.254.169.254/latest/meta-data/" }] }));
      }
    });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const mockBase = `http://127.0.0.1:${addr.port}/api/v1`;

  try {
    const s = createMockSession(serverCfg, wsDir, {
      OPENROUTER_API_KEY: "test-key",
      OPENROUTER_API_BASE: mockBase,
    });
    try {
      await s.request(1, "initialize", {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "mock-test", version: "1.0.0" },
      });

      // Valid b64_json PNG write via /api/v1/images
      mockMode = "png";
      const okCall = await s.request(2, "tools/call", {
        name: "generate_image",
        arguments: { prompt: "Swiss poster moodboard", output_path: "moodboard.png" },
      });
      assert.notEqual(okCall.result.isError, true);
      assert.equal(lastReqPath, "/api/v1/images");
      assert.equal(lastReqBody.model, "black-forest-labs/flux.2-pro");
      assert.equal(lastReqBody.output_format, "png");
      assert.ok(existsSync(path.join(wsDir, "moodboard.png")));

      // Traversal outside workspace must be rejected
      const escapeCall = await s.request(3, "tools/call", {
        name: "generate_image",
        arguments: { prompt: "x", output_path: "../escaped.png" },
      });
      assert.equal(escapeCall.result.isError, true);
      assert.match(escapeCall.result.content[0].text, /outside workspace/i);
      assert.equal(existsSync(path.join(tempDataDir, "escaped.png")), false);

      // JPEG payload into .png extension must be rejected
      mockMode = "jpeg";
      const badFmt = await s.request(4, "tools/call", {
        name: "generate_image",
        arguments: { prompt: "x", output_path: "wrong.png" },
      });
      assert.equal(badFmt.result.isError, true);
      assert.match(badFmt.result.content[0].text, /jpeg/i);
      assert.equal(existsSync(path.join(wsDir, "wrong.png")), false);

      // SSRF private/metadata URL from upstream must be blocked
      mockMode = "ssrf";
      const ssrfCall = await s.request(5, "tools/call", {
        name: "generate_image",
        arguments: { prompt: "x", output_path: "ssrf.png" },
      });
      assert.equal(ssrfCall.result.isError, true);
      assert.match(ssrfCall.result.content[0].text, /HTTPS|private|reserved/i);

      // Malformed JSON and non-object JSON must return JSON-RPC errors without crashing
      s.child.stdin.write("{broken json\n");
      const parseErr = await s.readUnkeyed();
      assert.equal(parseErr.error.code, -32700);

      s.child.stdin.write("null\n");
      const reqErr = await s.readUnkeyed();
      assert.equal(reqErr.error.code, -32600);

      s.child.stdin.end();
      await new Promise((resolve) => s.child.once("close", resolve));
    } finally {
      s.rl.close();
      s.child.kill();
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    rmSync(tempDataDir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  runOpenRouterMcpSmokeTest()
    .then(() => {
      process.stdout.write('{"ok":true,"server":"openrouter-image","mockApiTested":true}\n');
    })
    .catch((err) => {
      process.stderr.write(
        `smoke test failed: ${err instanceof Error ? err.message : String(err)}\n`,
      );
      process.exit(1);
    });
}
