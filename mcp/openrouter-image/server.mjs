#!/usr/bin/env node
import dns from "node:dns/promises";
import { existsSync, lstatSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";

const SERVER_INFO = {
  name: "openrouter-image",
  version: "0.1.0",
};

const PROTOCOL_VERSION = "2024-11-05";
const MAX_STDIN_LINE_BYTES = 1_048_576;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const ALLOWED_IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

const TOOLS = [
  {
    name: "generate_image",
    description:
      "Generate a moodboard or visual reference image via OpenRouter when the host lacks a native image tool.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["prompt", "output_path"],
      properties: {
        prompt: {
          type: "string",
          description:
            "Detailed visual prompt describing style, palette mood, composition, and texture.",
        },
        model: {
          type: "string",
          description: "OpenRouter image-capable model ID.",
          default: "black-forest-labs/flux.2-pro",
        },
        aspect_ratio: {
          type: "string",
          description: "Target aspect ratio (e.g. 16:9, 1:1, 4:3, 3:4).",
          default: "16:9",
        },
        output_path: {
          type: "string",
          description:
            "Workspace-relative or plugin-data image path (.png/.jpg/.jpeg/.webp) where the generated image is written.",
        },
      },
    },
  },
];

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function sendResult(id, result) {
  send({ jsonrpc: "2.0", id, result });
}

function sendError(id, code, message) {
  send({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
}

function toolError(text) {
  return { isError: true, content: [{ type: "text", text }] };
}

function detectImageFormat(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "png";
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "jpeg";
  }
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

function isWithinRoot(targetPath, rootPath) {
  return targetPath === rootPath || targetPath.startsWith(`${rootPath}${path.sep}`);
}

function resolveContainedOutputPath(rawOutputPath) {
  const ext = path.extname(rawOutputPath).toLowerCase();
  if (!ALLOWED_IMAGE_EXTS.has(ext)) {
    throw new Error(
      `Unsupported output_path extension '${ext || "(none)"}'. Use .png, .jpg, .jpeg, or .webp.`,
    );
  }

  const candidate = path.resolve(rawOutputPath);
  const allowedRoots = [realpathSync(process.cwd())];
  const pluginData = (process.env.PLUGIN_DATA ?? "").trim();
  if (pluginData && pluginData !== "$" + "{PLUGIN_DATA}" && existsSync(pluginData)) {
    allowedRoots.push(realpathSync(pluginData));
  }

  try {
    const lst = lstatSync(candidate);
    if (lst.isSymbolicLink()) {
      throw new Error(`Refusing symlink target output_path: ${candidate}`);
    }
  } catch (err) {
    if (!(err && typeof err === "object" && "code" in err && err.code === "ENOENT")) {
      throw err;
    }
  }

  let ancestor = candidate;
  const suffixParts = [];
  while (!existsSync(ancestor)) {
    const parent = path.dirname(ancestor);
    if (parent === ancestor) break;
    suffixParts.unshift(path.basename(ancestor));
    ancestor = parent;
  }

  const realAncestor = realpathSync(ancestor);
  const realTarget = path.join(realAncestor, ...suffixParts);
  const contained = allowedRoots.some((root) => isWithinRoot(realTarget, root));
  if (!contained) {
    throw new Error(`Refusing output_path outside workspace or PLUGIN_DATA: ${rawOutputPath}`);
  }
  return { resolvedOut: realTarget, ext };
}

function decodeBase64Bounded(b64) {
  const clean = b64.replace(/\s+/g, "");
  const approxBytes = Math.floor((clean.length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES) {
    throw new Error(`Image payload exceeds maximum ${MAX_IMAGE_BYTES} byte limit.`);
  }
  const buf = Buffer.from(clean, "base64");
  if (buf.length > MAX_IMAGE_BYTES) {
    throw new Error(`Image payload exceeds maximum ${MAX_IMAGE_BYTES} byte limit.`);
  }
  return buf;
}

function decodeDataUrl(url) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(url);
  if (!match) return null;
  const mime = (match[1] ?? "").toLowerCase();
  if (mime && !mime.startsWith("image/")) {
    throw new Error(`Refusing non-image data URI MIME type: ${mime}`);
  }
  const isBase64 = Boolean(match[2]);
  const payload = match[3] ?? "";
  if (isBase64) return decodeBase64Bounded(payload);
  const buf = Buffer.from(decodeURIComponent(payload), "utf8");
  if (buf.length > MAX_IMAGE_BYTES) {
    throw new Error(`Image payload exceeds maximum ${MAX_IMAGE_BYTES} byte limit.`);
  }
  return buf;
}

function isPrivateOrReservedIp(rawIp) {
  let ip = rawIp.trim().toLowerCase();
  if (ip.startsWith("::ffff:")) {
    const tail = ip.slice(7);
    if (net.isIPv4(tail)) {
      ip = tail;
    } else {
      const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
      if (hexMatch) {
        const hi = Number.parseInt(hexMatch[1], 16);
        const lo = Number.parseInt(hexMatch[2], 16);
        ip = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      }
    }
  }
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map((n) => Number.parseInt(n, 10));
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true;
    if (
      ip.startsWith("fe8") ||
      ip.startsWith("fe9") ||
      ip.startsWith("fea") ||
      ip.startsWith("feb")
    ) {
      return true;
    }
    if (ip.startsWith("ff")) return true;
    return false;
  }
  return true;
}

async function fetchRemoteImageSafe(imageUrl) {
  let parsed;
  try {
    parsed = new URL(imageUrl);
  } catch {
    throw new Error(`Invalid generated image URL: ${imageUrl}`);
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`Refusing non-HTTPS image download URL protocol '${parsed.protocol}'.`);
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error(`Refusing private or reserved IP address '${hostname}' in image URL.`);
    }
  } else {
    const records = await dns.lookup(hostname, { all: true });
    if (!records.length || records.some((r) => isPrivateOrReservedIp(r.address))) {
      throw new Error(`Refusing image URL host resolving to private/reserved IP: ${hostname}`);
    }
  }

  const imgResp = await fetch(imageUrl, {
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  if (!imgResp.ok) {
    throw new Error(`Failed to fetch generated image asset (${imgResp.status}).`);
  }
  const ctype = (imgResp.headers.get("content-type") ?? "").toLowerCase();
  if (!ctype.startsWith("image/")) {
    throw new Error(`Refusing non-image remote Content-Type '${ctype || "(missing)"}'.`);
  }

  const contentLen = Number(imgResp.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLen) && contentLen > MAX_IMAGE_BYTES) {
    throw new Error(`Remote image exceeds maximum ${MAX_IMAGE_BYTES} byte limit.`);
  }

  const reader = imgResp.body?.getReader();
  if (!reader) {
    return Buffer.from(await imgResp.arrayBuffer());
  }
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_IMAGE_BYTES) {
      await reader.cancel().catch(() => {});
      throw new Error(`Remote image stream exceeded ${MAX_IMAGE_BYTES} byte limit.`);
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

async function handleGenerateImage(args) {
  const apiKey = (process.env.OPENROUTER_API_KEY ?? "").trim();
  if (!apiKey || apiKey === "$" + "{OPENROUTER_API_KEY}") {
    return toolError(
      "OPENROUTER_API_KEY is not set in the MCP process environment. Configure OPENROUTER_API_KEY in your host MCP settings and retry.",
    );
  }

  const prompt = typeof args?.prompt === "string" ? args.prompt.trim() : "";
  const outputPath = typeof args?.output_path === "string" ? args.output_path.trim() : "";
  const model =
    typeof args?.model === "string" && args.model.trim()
      ? args.model.trim()
      : "black-forest-labs/flux.2-pro";
  const aspectRatio =
    typeof args?.aspect_ratio === "string" && args.aspect_ratio.trim()
      ? args.aspect_ratio.trim()
      : "16:9";

  if (!prompt || !outputPath) {
    return toolError("Both 'prompt' and 'output_path' must be non-empty strings.");
  }

  let resolvedOut;
  let ext;
  try {
    ({ resolvedOut, ext } = resolveContainedOutputPath(outputPath));
  } catch (err) {
    return toolError(err instanceof Error ? err.message : String(err));
  }

  const apiBase = (process.env.OPENROUTER_API_BASE ?? "https://openrouter.ai/api/v1").replace(
    /\/+$/,
    "",
  );
  const reqBody = {
    model,
    prompt,
    n: 1,
    aspect_ratio: aspectRatio,
    response_format: "b64_json",
  };
  if (ext === ".png" && /^(black-forest-labs\/flux|openai\/gpt-image)/.test(model)) {
    reqBody.output_format = "png";
  }

  const response = await fetch(`${apiBase}/images`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(reqBody),
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    const errText = await response.text();
    return toolError(`OpenRouter API error (${response.status}): ${errText.slice(0, 800)}`);
  }

  const data = await response.json();
  const imageEntry = data?.data?.[0];
  const chatMessage = data?.choices?.[0]?.message;
  const b64Inline = typeof imageEntry?.b64_json === "string" ? imageEntry.b64_json : null;
  const imageUrl =
    (typeof imageEntry?.url === "string" ? imageEntry.url : null) ??
    chatMessage?.images?.[0]?.image_url?.url ??
    (Array.isArray(chatMessage?.content)
      ? chatMessage.content.find((part) => part?.type === "image_url")?.image_url?.url
      : undefined);

  let imageBuffer;
  try {
    if (b64Inline) {
      imageBuffer = decodeBase64Bounded(b64Inline);
    } else if (typeof imageUrl === "string" && imageUrl) {
      imageBuffer = decodeDataUrl(imageUrl) ?? (await fetchRemoteImageSafe(imageUrl));
    } else {
      return toolError(
        "OpenRouter response did not include base64 image bytes or a generated image URL.",
      );
    }
  } catch (err) {
    return toolError(err instanceof Error ? err.message : String(err));
  }

  const detectedFormat = detectImageFormat(imageBuffer);
  if (!detectedFormat) {
    return toolError("Generated payload did not match valid PNG, JPEG, or WebP magic bytes.");
  }
  if (ext === ".png" && detectedFormat !== "png") {
    return toolError(
      `Model returned ${detectedFormat} bytes for a '.png' output_path. Request output_format='png' or use a .${detectedFormat} output_path.`,
    );
  }

  mkdirSync(path.dirname(resolvedOut), { recursive: true });
  writeFileSync(resolvedOut, imageBuffer);

  return {
    content: [
      {
        type: "text",
        text: JSON.stringify({
          output_path: resolvedOut,
          model,
          aspect_ratio: aspectRatio,
          format: detectedFormat,
          bytes: imageBuffer.length,
        }),
      },
    ],
  };
}

async function handleRequest(msg) {
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) {
    sendError(null, -32600, "Invalid Request: expected JSON object.");
    return;
  }
  const { id, method, params } = msg;
  if (method === "initialize") {
    sendResult(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO,
    });
    return;
  }
  if (method === "notifications/initialized") {
    return;
  }
  if (method === "ping") {
    sendResult(id, {});
    return;
  }
  if (method === "tools/list") {
    sendResult(id, { tools: TOOLS });
    return;
  }
  if (method === "tools/call") {
    const name = params?.name;
    if (name !== "generate_image") {
      sendResult(id, toolError(`Unknown tool: ${String(name)}`));
      return;
    }
    try {
      const result = await handleGenerateImage(params?.arguments ?? {});
      sendResult(id, result);
    } catch (err) {
      sendResult(
        id,
        toolError(`openrouter-image failure: ${err instanceof Error ? err.message : String(err)}`),
      );
    }
    return;
  }

  if (id !== undefined && id !== null) {
    sendError(id, -32601, `Method not found: ${String(method)}`);
  }
}

let lineChunks = [];
let lineBytes = 0;
let droppingOversizedLine = false;

function dispatchLineBuffer(buf) {
  const trimmed = buf.toString("utf8").trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    sendError(null, -32700, `Parse error: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }
  void handleRequest(parsed).catch((err) => {
    process.stderr.write(`openrouter-image internal error: ${String(err)}\n`);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && parsed.id !== undefined) {
      sendError(parsed.id, -32603, "Internal error");
    }
  });
}

process.stdin.on("data", (chunk) => {
  let offset = 0;
  while (offset < chunk.length) {
    const nl = chunk.indexOf(0x0a, offset);
    const slice = nl === -1 ? chunk.subarray(offset) : chunk.subarray(offset, nl);
    if (!droppingOversizedLine) {
      if (lineBytes + slice.length > MAX_STDIN_LINE_BYTES) {
        droppingOversizedLine = true;
        lineChunks = [];
        lineBytes = 0;
        sendError(null, -32600, `Request line exceeds maximum ${MAX_STDIN_LINE_BYTES} bytes.`);
      } else {
        lineChunks.push(slice);
        lineBytes += slice.length;
      }
    }
    if (nl === -1) break;
    if (!droppingOversizedLine) {
      dispatchLineBuffer(Buffer.concat(lineChunks, lineBytes));
    }
    lineChunks = [];
    lineBytes = 0;
    droppingOversizedLine = false;
    offset = nl + 1;
  }
});

process.stdin.on("end", () => {
  if (!droppingOversizedLine && lineBytes > 0) {
    dispatchLineBuffer(Buffer.concat(lineChunks, lineBytes));
  }
});
