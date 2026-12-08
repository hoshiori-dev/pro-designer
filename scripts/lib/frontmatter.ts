export interface ParsedFrontmatter {
  fields: Record<string, string>;
  metadata: Record<string, string>;
  body: string;
  bodyStartLine: number;
}

const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

/**
 * Parse YAML frontmatter from a SKILL.md file supporting scalar values,
 * folded/literal block scalars (`>-`, `|`), and a `metadata:` string map.
 */
export function parseSkillFrontmatter(content: string): ParsedFrontmatter {
  const lines = content.split(/\r?\n/);
  if (lines[0]?.trim() !== "---") {
    throw new Error("Missing YAML frontmatter opening '---' on line 1.");
  }

  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i]?.trim() === "---") {
      endIdx = i;
      break;
    }
  }
  if (endIdx < 0) {
    throw new Error("Missing closing YAML frontmatter '---'.");
  }

  const fmLines = lines.slice(1, endIdx);
  const fields = Object.create(null) as Record<string, string>;
  const metadata = Object.create(null) as Record<string, string>;

  let i = 0;
  while (i < fmLines.length) {
    const line = fmLines[i] ?? "";
    if (line.trim() === "" || line.trim().startsWith("#")) {
      i++;
      continue;
    }

    const keyMatch = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!keyMatch) {
      throw new Error(`Invalid frontmatter line ${i + 2}: "${line}"`);
    }
    const key = keyMatch[1] ?? "";
    if (FORBIDDEN_KEYS.has(key)) {
      throw new Error(`Forbidden frontmatter key '${key}' on line ${i + 2}.`);
    }
    const rest = (keyMatch[2] ?? "").trim();

    if (key === "metadata" && rest === "") {
      i++;
      while (i < fmLines.length) {
        const sub = fmLines[i] ?? "";
        if (sub.trim() === "" || sub.trim().startsWith("#")) {
          i++;
          continue;
        }
        if (!/^\s+/.test(sub)) {
          break;
        }
        const subMatch = /^\s+([A-Za-z0-9_.-]+):\s*(.*)$/.exec(sub);
        if (!subMatch) {
          throw new Error(`Invalid metadata line ${i + 2}: "${sub}"`);
        }
        const mKey = subMatch[1] ?? "";
        if (FORBIDDEN_KEYS.has(mKey)) {
          throw new Error(`Forbidden metadata key '${mKey}' on line ${i + 2}.`);
        }
        const mVal = stripQuotes((subMatch[2] ?? "").trim());
        metadata[mKey] = mVal;
        i++;
      }
      continue;
    }

    if (rest === ">" || rest === ">-" || rest === "|" || rest === "|-") {
      const folded = rest.startsWith(">");
      const blockLines: string[] = [];
      i++;
      while (i < fmLines.length) {
        const sub = fmLines[i] ?? "";
        if (sub.trim() === "") {
          blockLines.push("");
          i++;
          continue;
        }
        if (!/^\s+/.test(sub)) {
          break;
        }
        blockLines.push(sub.trimStart());
        i++;
      }
      while (blockLines.length > 0 && blockLines[blockLines.length - 1] === "") {
        blockLines.pop();
      }
      fields[key] = folded
        ? blockLines.join(" ").replace(/\s+/g, " ").trim()
        : blockLines.join("\n");
      continue;
    }

    fields[key] = stripQuotes(rest);
    i++;
  }

  return {
    fields,
    metadata,
    body: lines.slice(endIdx + 1).join("\n"),
    bodyStartLine: endIdx + 2,
  };
}

function stripQuotes(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    return value.slice(1, -1);
  }
  return value;
}

/**
 * Extract relative markdown link targets from prose, skipping fenced code blocks and URLs.
 */
export function extractRelativeLinks(markdown: string): string[] {
  const targets: string[] = [];
  const lines = markdown.split(/\r?\n/);
  let inFence = false;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const withoutCodeSpans = line.replace(/`[^`]*`/g, "");
    const regex = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
    for (const match of withoutCodeSpans.matchAll(regex)) {
      const raw = (match[1] ?? "").trim();
      if (
        !raw ||
        raw.startsWith("http://") ||
        raw.startsWith("https://") ||
        raw.startsWith("mailto:") ||
        raw.startsWith("#") ||
        raw.startsWith("file://")
      ) {
        continue;
      }
      const noAnchor = raw.split("#")[0] ?? "";
      if (noAnchor) {
        targets.push(noAnchor);
      }
    }
  }
  return targets;
}
