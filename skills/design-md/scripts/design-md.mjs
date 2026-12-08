#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const HELP_TEXT = `Usage:
  node design-md.mjs lint --file <DESIGN.md>
  node design-md.mjs diff --before <v1.md> --after <v2.md>
  node design-md.mjs export --file <DESIGN.md> --format <dtcg|css-tailwind|json-tailwind|css-vars> [--out <file>]
  node design-md.mjs scaffold --name <theme-name> --out <DESIGN.md> [--palette <palette.json>]

Validate, compare, scaffold, and export Google Labs DESIGN.md specifications without network calls.

Example:
  node design-md.mjs lint --file ./my-theme/DESIGN.md
`;

const ALLOWED_TOP_KEYS = new Set([
  "version",
  "name",
  "description",
  "omitted",
  "colors",
  "typography",
  "rounded",
  "spacing",
  "motion",
  "components",
]);

const CANONICAL_SECTIONS = [
  ["overview", "brand & style"],
  ["colors"],
  ["typography"],
  ["layout", "layout & spacing"],
  ["elevation & depth", "elevation"],
  ["shapes"],
  ["motion & micro-interaction", "motion & micro-interactions", "motion"],
  ["voice & content strategy"],
  ["components"],
  ["do's and don'ts", "dos and donts"],
];

const ALLOWED_COMPONENT_PROPS = new Set([
  "backgroundColor",
  "textColor",
  "typography",
  "rounded",
  "padding",
  "size",
  "height",
  "width",
]);

const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function round(n, digits = 2) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function findClosingQuote(s, q) {
  for (let i = 1; i < s.length; i++) {
    if (q === '"' && s[i] === '"' && s[i - 1] !== "\\") return i;
    if (q === "'") {
      if (s[i] === "'") {
        if (s[i + 1] === "'") {
          i++;
          continue;
        }
        return i;
      }
    }
  }
  return -1;
}

function splitInlineArray(inner) {
  const items = [];
  let cur = "";
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === "'" && !inDouble) {
      if (inSingle && inner[i + 1] === "'") {
        cur += "''";
        i++;
        continue;
      }
      inSingle = !inSingle;
      cur += ch;
    } else if (ch === '"' && !inSingle && inner[i - 1] !== "\\") {
      inDouble = !inDouble;
      cur += ch;
    } else if (ch === "," && !inSingle && !inDouble) {
      items.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim() || items.length > 0) items.push(cur);
  return items;
}

function stripYamlComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle && line[i - 1] !== "\\") inDouble = !inDouble;
    else if (ch === "#" && !inSingle && !inDouble && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseScalar(raw) {
  const s = raw.trim();
  if (!s) return "";
  if ((s.startsWith('"') || s.startsWith("'")) && s.length >= 2) {
    const closeIdx = findClosingQuote(s, s[0]);
    if (closeIdx === s.length - 1) {
      const inner = s.slice(1, -1);
      return s[0] === "'" ? inner.replaceAll("''", "'") : inner.replaceAll('\\"', '"');
    }
  }
  if (s === "true") return true;
  if (s === "false") return false;
  if (s === "null" || s === "~") return null;
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number(s);
  if (s.startsWith("[") && s.endsWith("]")) {
    const inner = s.slice(1, -1).trim();
    if (!inner) return [];
    return splitInlineArray(inner).map((part) => parseScalar(part));
  }
  return s;
}

function splitKeyValue(text) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle && text[i - 1] !== "\\") inDouble = !inDouble;
    else if (
      ch === ":" &&
      !inSingle &&
      !inDouble &&
      (i + 1 === text.length || text[i + 1] === " ")
    ) {
      const key = parseScalar(text.slice(0, i)).toString();
      if (FORBIDDEN_KEYS.has(key)) {
        throw new Error(`Forbidden YAML key '${key}' is not allowed.`);
      }
      return [key, text.slice(i + 1).trim()];
    }
  }
  return null;
}

function parseYamlBlock(yamlText, unquotedHexErrors = []) {
  const rawLines = yamlText.split(/\r?\n/);
  const tokens = [];
  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i];
    const trimmedRaw = rawLine.trim();
    if (!trimmedRaw || trimmedRaw.startsWith("#")) continue;

    const rawIndent = rawLine.match(/^ */)[0].length;
    const rawKv = splitKeyValue(rawLine.slice(rawIndent));
    if (rawKv) {
      const [k, rv] = rawKv;
      const hexMatch = /^(#[0-9a-fA-F]{3,8})(?:\s|$)/.exec(rv.trim());
      if (hexMatch) {
        unquotedHexErrors.push({
          key: k,
          value: hexMatch[1],
          lineNo: i + 1,
        });
      }
      if (/^[|>][+-]?$/.test(rv)) {
        const fold = rv.startsWith(">");
        const chompStrip = rv.endsWith("-");
        const blockLines = [];
        let blockIndent = null;
        while (i + 1 < rawLines.length) {
          const next = rawLines[i + 1];
          const nextTrim = next.trim();
          const nextInd = next.match(/^ */)[0].length;
          if (!nextTrim) {
            blockLines.push("");
            i++;
            continue;
          }
          if (blockIndent === null) {
            if (nextInd <= rawIndent) break;
            blockIndent = nextInd;
          } else if (nextInd < blockIndent) {
            break;
          }
          blockLines.push(next.slice(blockIndent));
          i++;
        }
        while (chompStrip && blockLines.length > 0 && blockLines[blockLines.length - 1] === "") {
          blockLines.pop();
        }
        const joined = fold
          ? blockLines
              .map((l) => l.trim())
              .filter(Boolean)
              .join(" ")
          : blockLines.join("\n");
        tokens.push({
          indent: rawIndent,
          text: `${JSON.stringify(k)}: ${JSON.stringify(joined)}`,
          lineNo: i + 1,
        });
        continue;
      }
    }

    const clean = stripYamlComment(rawLine).replace(/\s+$/, "");
    if (!clean.trim()) continue;
    const indent = clean.match(/^ */)[0].length;
    tokens.push({ indent, text: clean.slice(indent), lineNo: i + 1 });
  }
  if (tokens.length === 0) return Object.create(null);

  let idx = 0;
  function parseNode(minIndent, depth) {
    if (depth > 22) throw new Error("YAML nesting exceeds maximum supported depth (20 levels).");
    if (idx >= tokens.length) return Object.create(null);
    if (tokens[idx].text.startsWith("- ") || tokens[idx].text === "-") {
      const list = [];
      const listIndent = tokens[idx].indent;
      while (
        idx < tokens.length &&
        tokens[idx].indent === listIndent &&
        (tokens[idx].text.startsWith("- ") || tokens[idx].text === "-")
      ) {
        const rest = tokens[idx].text.slice(1).trim();
        idx++;
        if (!rest) {
          list.push(
            idx < tokens.length && tokens[idx].indent > listIndent
              ? parseNode(listIndent + 1, depth + 1)
              : null,
          );
          continue;
        }
        const kv = splitKeyValue(rest);
        if (kv) {
          const obj = Object.create(null);
          const [k, v] = kv;
          obj[k] = v
            ? parseScalar(v)
            : idx < tokens.length && tokens[idx].indent > listIndent
              ? parseNode(listIndent + 2, depth + 1)
              : Object.create(null);
          if (idx < tokens.length && tokens[idx].indent > listIndent) {
            Object.assign(obj, parseMap(tokens[idx].indent, depth + 1));
          }
          list.push(obj);
        } else {
          list.push(parseScalar(rest));
        }
      }
      return list;
    }
    return parseMap(minIndent, depth);
  }

  function parseMap(expectedIndent, depth) {
    const obj = Object.create(null);
    while (idx < tokens.length && tokens[idx].indent >= expectedIndent) {
      const tok = tokens[idx];
      if (tok.indent > expectedIndent) {
        throw new Error(`Unexpected indentation near YAML line ${tok.lineNo}: '${tok.text}'.`);
      }
      if (tok.text.startsWith("- ") || tok.text === "-") break;
      const kv = splitKeyValue(tok.text);
      if (!kv) {
        throw new Error(`Invalid YAML mapping near line ${tok.lineNo}: '${tok.text}'.`);
      }
      const [key, valRaw] = kv;
      idx++;
      if (valRaw !== "") {
        obj[key] = parseScalar(valRaw);
      } else if (
        idx < tokens.length &&
        (tokens[idx].indent > expectedIndent ||
          (tokens[idx].indent === expectedIndent &&
            (tokens[idx].text.startsWith("- ") || tokens[idx].text === "-")))
      ) {
        obj[key] = parseNode(tokens[idx].indent, depth + 1);
      } else {
        obj[key] = Object.create(null);
      }
    }
    return obj;
  }

  return parseNode(tokens[0].indent, 0);
}

function parseDesignMarkdown(markdown) {
  const lines = markdown.split(/\r?\n/);
  const yamlBlocks = [];
  const h2Headings = [];
  const proseLines = [];

  let i = 0;
  if (lines[0] === "---") {
    let endIdx = -1;
    for (let j = 1; j < lines.length; j++) {
      if (lines[j] === "---") {
        endIdx = j;
        break;
      }
    }
    if (endIdx !== -1) {
      yamlBlocks.push({ source: "frontmatter", content: lines.slice(1, endIdx).join("\n") });
      i = endIdx + 1;
    }
  }

  let inFence = false;
  let fenceLang = "";
  let fenceBuf = [];

  for (; i < lines.length; i++) {
    const line = lines[i];
    const fenceMatch = /^```([A-Za-z0-9_-]*)\s*$/.exec(line.trim());
    if (fenceMatch && !inFence) {
      inFence = true;
      fenceLang = (fenceMatch[1] ?? "").toLowerCase();
      fenceBuf = [];
      continue;
    }
    if (line.trim() === "```" && inFence) {
      if (fenceLang === "yaml" || fenceLang === "yml") {
        yamlBlocks.push({
          source: `yaml-block-${yamlBlocks.length + 1}`,
          content: fenceBuf.join("\n"),
        });
      }
      inFence = false;
      fenceLang = "";
      fenceBuf = [];
      continue;
    }
    if (inFence) {
      fenceBuf.push(line);
      continue;
    }

    const h2Match = /^##\s+(.+?)\s*$/.exec(line);
    if (h2Match) {
      h2Headings.push(h2Match[1]);
    }
    proseLines.push(line);
  }

  return { yamlBlocks, h2Headings, proseText: proseLines.join("\n") };
}

function slugifyHeading(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-");
}

const CSS_NAMED_COLORS = new Set([
  "aliceblue",
  "antiquewhite",
  "aqua",
  "aquamarine",
  "azure",
  "beige",
  "bisque",
  "black",
  "blanchedalmond",
  "blue",
  "blueviolet",
  "brown",
  "burlywood",
  "cadetblue",
  "chartreuse",
  "chocolate",
  "coral",
  "cornflowerblue",
  "cornsilk",
  "crimson",
  "cyan",
  "darkblue",
  "darkcyan",
  "darkgoldenrod",
  "darkgray",
  "darkgreen",
  "darkgrey",
  "darkkhaki",
  "darkmagenta",
  "darkolivegreen",
  "darkorange",
  "darkorchid",
  "darkred",
  "darksalmon",
  "darkseagreen",
  "darkslateblue",
  "darkslategray",
  "darkslategrey",
  "darkturquoise",
  "darkviolet",
  "deeppink",
  "deepskyblue",
  "dimgray",
  "dimgrey",
  "dodgerblue",
  "firebrick",
  "floralwhite",
  "forestgreen",
  "fuchsia",
  "gainsboro",
  "ghostwhite",
  "gold",
  "goldenrod",
  "gray",
  "green",
  "greenyellow",
  "grey",
  "honeydew",
  "hotpink",
  "indianred",
  "indigo",
  "ivory",
  "khaki",
  "lavender",
  "lavenderblush",
  "lawngreen",
  "lemonchiffon",
  "lightblue",
  "lightcoral",
  "lightcyan",
  "lightgoldenrodyellow",
  "lightgray",
  "lightgreen",
  "lightgrey",
  "lightpink",
  "lightsalmon",
  "lightseagreen",
  "lightskyblue",
  "lightslategray",
  "lightslategrey",
  "lightsteelblue",
  "lightyellow",
  "lime",
  "limegreen",
  "linen",
  "magenta",
  "maroon",
  "mediumaquamarine",
  "mediumblue",
  "mediumorchid",
  "mediumpurple",
  "mediumseagreen",
  "mediumslateblue",
  "mediumspringgreen",
  "mediumturquoise",
  "mediumvioletred",
  "midnightblue",
  "mintcream",
  "mistyrose",
  "moccasin",
  "navajowhite",
  "navy",
  "oldlace",
  "olive",
  "olivedrab",
  "orange",
  "orangered",
  "orchid",
  "palegoldenrod",
  "palegreen",
  "paleturquoise",
  "palevioletred",
  "papayawhip",
  "peachpuff",
  "peru",
  "pink",
  "plum",
  "powderblue",
  "purple",
  "rebeccapurple",
  "red",
  "rosybrown",
  "royalblue",
  "saddlebrown",
  "salmon",
  "sandybrown",
  "seagreen",
  "seashell",
  "sienna",
  "silver",
  "skyblue",
  "slateblue",
  "slategray",
  "slategrey",
  "snow",
  "springgreen",
  "steelblue",
  "tan",
  "teal",
  "thistle",
  "tomato",
  "turquoise",
  "violet",
  "wheat",
  "white",
  "whitesmoke",
  "yellow",
  "yellowgreen",
]);

function parseColorToLinear(value) {
  if (typeof value !== "string") return null;
  const s = value.trim().toLowerCase();
  const named = {
    white: "#ffffff",
    black: "#000000",
    red: "#ff0000",
    blue: "#0000ff",
    green: "#008000",
    orange: "#ffa500",
  };
  const hexVal = named[s] ?? s;

  const srgbToLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  if (/^#[0-9a-f]{3}$/.test(hexVal) || /^#[0-9a-f]{6}$/.test(hexVal)) {
    const full =
      hexVal.length === 4
        ? `#${hexVal[1]}${hexVal[1]}${hexVal[2]}${hexVal[2]}${hexVal[3]}${hexVal[3]}`
        : hexVal;
    const r = Number.parseInt(full.slice(1, 3), 16) / 255;
    const g = Number.parseInt(full.slice(3, 5), 16) / 255;
    const b = Number.parseInt(full.slice(5, 7), 16) / 255;
    return [srgbToLin(r), srgbToLin(g), srgbToLin(b)];
  }
  const rgbMatch =
    /^rgba?\(\s*([0-9.]+)(?:\s*,\s*|\s+)([0-9.]+)(?:\s*,\s*|\s+)([0-9.]+)(?:\s*[,/]\s*(?:0?\.\d+|\d+%?))?\s*\)$/.exec(
      s,
    );
  if (rgbMatch) {
    return [
      srgbToLin(Number(rgbMatch[1]) / 255),
      srgbToLin(Number(rgbMatch[2]) / 255),
      srgbToLin(Number(rgbMatch[3]) / 255),
    ];
  }
  const oklchMatch =
    /^oklch\(\s*([0-9.]+)(%?)\s+([0-9.]+)\s+([-+]?[0-9.]+)(?:deg)?(?:\s*\/\s*(?:[0-9.]+%?))?\s*\)$/.exec(
      s,
    );
  if (oklchMatch) {
    const L = oklchMatch[2] === "%" ? Number(oklchMatch[1]) / 100 : Number(oklchMatch[1]);
    const C = Number(oklchMatch[3]);
    const H = (Number(oklchMatch[4]) * Math.PI) / 180;
    const a = C * Math.cos(H);
    const b = C * Math.sin(H);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const sk = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      Math.max(0, Math.min(1, +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * sk)),
      Math.max(0, Math.min(1, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * sk)),
      Math.max(0, Math.min(1, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * sk)),
    ];
  }
  return null;
}

function wcagRatio(lin1, lin2) {
  const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const l1 = lum(lin1);
  const l2 = lum(lin2);
  return round((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05), 2);
}

function flattenLeaves(
  obj,
  prefix = [],
  out = [],
  seenCssNames = new Map(),
  collisions = [],
  emptyGroups = [],
  forbiddenPaths = [],
) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return out;
  const keys = Object.keys(obj);
  if (keys.length === 0) {
    emptyGroups.push(prefix.join("."));
    return out;
  }
  for (const k of keys) {
    if (k.split(".").some((seg) => FORBIDDEN_KEYS.has(seg))) {
      forbiddenPaths.push([...prefix, k].join("."));
      continue;
    }
    const v = obj[k];
    const nextPath = [...prefix, k];
    if (v && typeof v === "object" && !Array.isArray(v)) {
      if (
        prefix[0] === "typography" &&
        (Object.hasOwn(v, "fontFamily") || Object.hasOwn(v, "fontSize"))
      ) {
        out.push({ path: nextPath.join("."), value: v, isCompositeTypography: true });
      } else if (
        prefix[0] === "motion" &&
        (Object.hasOwn(v, "duration") || Object.hasOwn(v, "timingFunction"))
      ) {
        out.push({ path: nextPath.join("."), value: v, isCompositeMotion: true });
      } else {
        flattenLeaves(v, nextPath, out, seenCssNames, collisions, emptyGroups, forbiddenPaths);
      }
    } else {
      const dotPath = nextPath.join(".");
      const normCss = `${nextPath[0]}/${nextPath.slice(1).join("-").toLowerCase()}`;
      if (seenCssNames.has(normCss) && seenCssNames.get(normCss) !== dotPath) {
        collisions.push({ first: seenCssNames.get(normCss), second: dotPath, normCss });
      } else {
        seenCssNames.set(normCss, dotPath);
      }
      out.push({ path: dotPath, value: v });
    }
  }
  return out;
}

function getByDotPath(tree, dotPath) {
  let cur = tree;
  for (const seg of dotPath.split(".")) {
    if (FORBIDDEN_KEYS.has(seg)) return undefined;
    if (!cur || typeof cur !== "object" || !Object.hasOwn(cur, seg)) return undefined;
    cur = cur[seg];
  }
  return cur;
}

function lintDesignDocument(filePath, markdown) {
  const findings = [];
  const add = (severity, rule, loc, message) => {
    findings.push({ severity, rule, path: loc, message });
  };

  const { yamlBlocks, h2Headings, proseText } = parseDesignMarkdown(markdown);
  const merged = Object.create(null);

  for (const block of yamlBlocks) {
    const unquotedHexErrors = [];
    let parsed;
    try {
      parsed = parseYamlBlock(block.content, unquotedHexErrors);
    } catch (err) {
      add("error", "yaml-syntax", block.source, err instanceof Error ? err.message : String(err));
      continue;
    }
    for (const u of unquotedHexErrors) {
      add(
        "error",
        "unquoted-hex-color",
        u.key,
        `Unquoted hex color '${u.value}' at line ${u.lineNo} is treated as a YAML comment; quote it like "${u.value}".`,
      );
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      add("error", "yaml-root", block.source, "Top-level YAML must be a mapping object.");
      continue;
    }
    for (const [k, v] of Object.entries(parsed)) {
      if (Object.hasOwn(merged, k)) {
        add(
          "error",
          "duplicate-top-key",
          k,
          `Top-level YAML key '${k}' is defined more than once.`,
        );
      } else {
        merged[k] = v;
      }
      if (!ALLOWED_TOP_KEYS.has(k)) {
        add("error", "unknown-top-key", k, `Unsupported top-level schema key '${k}'.`);
      }
    }
  }

  if (typeof merged.name !== "string" || !merged.name.trim()) {
    add("error", "missing-name", "name", "Required top-level 'name' field is missing or empty.");
  }

  const omittedSet = new Set();
  if (Array.isArray(merged.omitted)) {
    for (const item of merged.omitted) {
      if (typeof item === "string") omittedSet.add(item.toLowerCase());
      else if (item && typeof item === "object" && typeof item.section === "string") {
        omittedSet.add(item.section.toLowerCase());
      }
    }
  }

  if (!omittedSet.has("colors")) {
    const colorsObj = merged.colors;
    const isLeafVal = (v) => typeof v === "string" && v.trim().length > 0;
    const hasPrimary =
      colorsObj &&
      typeof colorsObj === "object" &&
      ((Object.hasOwn(colorsObj, "primary") && isLeafVal(colorsObj.primary)) ||
        Object.values(colorsObj).some(
          (sub) =>
            sub &&
            typeof sub === "object" &&
            !Array.isArray(sub) &&
            Object.hasOwn(sub, "primary") &&
            isLeafVal(sub.primary),
        ));
    if (!hasPrimary) {
      add(
        "error",
        "missing-primary-color",
        "colors.primary",
        "colors must define at least a 'primary' token (non-empty value at top level or inside a group) unless 'colors' is listed in omitted.",
      );
    }
  }

  // Flatten and detect CSS name collisions, empty groups, and forbidden keys
  const flatTokens = [];
  for (const cat of ["colors", "typography", "rounded", "spacing", "motion"]) {
    if (Object.hasOwn(merged, cat) && merged[cat] && typeof merged[cat] === "object") {
      const collisions = [];
      const emptyGroups = [];
      const forbiddenPaths = [];
      flattenLeaves(
        merged[cat],
        [cat],
        flatTokens,
        new Map(),
        collisions,
        emptyGroups,
        forbiddenPaths,
      );
      for (const fp of forbiddenPaths) {
        add("error", "forbidden-token-key", fp, `Forbidden prototype key segment in '${fp}'.`);
      }
      for (const eg of emptyGroups) {
        add("error", "empty-token-group", eg, `Token group '${eg}' has no defined token values.`);
      }
      for (const c of collisions) {
        add(
          "error",
          "token-name-collision",
          c.second,
          `Flattened token '${c.second}' collides with '${c.first}' (${c.normCss}).`,
        );
      }
    }
  }

  // Validate token references across all token values (with cycle protection)
  const resolveRefValue = (rawVal, allowComposite, loc, visited = new Set()) => {
    if (typeof rawVal !== "string") return rawVal;
    const m = /^\{([A-Za-z0-9_.-]+)\}$/.exec(rawVal.trim());
    if (!m) return rawVal;
    const refPath = m[1];
    if (visited.has(refPath)) {
      add("error", "circular-token-ref", loc, `Circular token reference '{${refPath}}'.`);
      return null;
    }
    const target = getByDotPath(merged, refPath);
    if (target === undefined) {
      add("error", "broken-token-ref", loc, `Token reference '{${refPath}}' does not exist.`);
      return null;
    }
    if (target && typeof target === "object") {
      const isCompositeType =
        refPath.startsWith("typography.") &&
        (Object.hasOwn(target, "fontFamily") || Object.hasOwn(target, "fontSize"));
      if (!(allowComposite && isCompositeType)) {
        add(
          "error",
          "group-token-ref",
          loc,
          `Token reference '{${refPath}}' points to a group rather than a primitive token value.`,
        );
        return null;
      }
    }
    if (typeof target === "string") {
      const nextVisited = new Set(visited);
      nextVisited.add(refPath);
      return resolveRefValue(target, allowComposite, loc, nextVisited);
    }
    return target;
  };

  const NON_NEGATIVE_DIM_RE =
    /^(?:0|(?:\d+\.?\d*|\.\d+)(?:px|rem|em|%|vh|vw|svh|dvh|lvh|ch|ex|vmin|vmax|pt|mm|cm|in)|full|none|auto|(?:calc|clamp|min|max)\([^;{}\r\n]+\))$/i;
  const SIGNED_DIM_RE =
    /^(?:0|[+-]?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|%|vh|vw|svh|dvh|lvh|ch|ex|vmin|vmax|pt|mm|cm|in)|full|none|auto|(?:calc|clamp|min|max)\([^;{}\r\n]+\))$/i;
  const COLOR_KEYWORDS = new Set(["transparent", "currentcolor", "inherit"]);
  const HSL_RE =
    /^hsla?\(\s*[-+]?[0-9.]+(?:deg|rad|grad|turn)?[\s,]+[0-9.]+%[\s,]+[0-9.]+%(?:\s*[,/]\s*[0-9.]+%?)?\s*\)$/i;
  const OKLAB_OR_LAB_RE =
    /^(?:ok)?lab\(\s*[-+]?(?:\d+\.?\d*|\.\d+)%?(?:\s+[-+]?(?:\d+\.?\d*|\.\d+)%?){2}(?:\s*\/\s*(?:\d+\.?\d*|\.\d+)%?)?\s*\)$/i;
  const LCH_RE =
    /^lch\(\s*[-+]?(?:\d+\.?\d*|\.\d+)%?\s+(?:\d+\.?\d*|\.\d+)%?\s+[-+]?(?:\d+\.?\d*|\.\d+)(?:deg|rad|grad|turn)?(?:\s*\/\s*(?:\d+\.?\d*|\.\d+)%?)?\s*\)$/i;
  const COLOR_FN_RE =
    /^color\(\s*(?:srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020|xyz|xyz-d50|xyz-d65)(?:\s+[-+]?(?:\d+\.?\d*|\.\d+)%?){3}(?:\s*\/\s*(?:\d+\.?\d*|\.\d+)%?)?\s*\)$/i;

  const validateLeafValue = (tokPath, resolvedVal) => {
    if (resolvedVal === null || resolvedVal === undefined) return;
    if (tokPath.startsWith("colors.")) {
      const s = typeof resolvedVal === "string" ? resolvedVal.trim() : "";
      const lower = s.toLowerCase();
      const isHex8Or4 = /^#[0-9a-f]{4}$|^#[0-9a-f]{8}$/i.test(s);
      if (
        !s ||
        (!COLOR_KEYWORDS.has(lower) &&
          !CSS_NAMED_COLORS.has(lower) &&
          !parseColorToLinear(s) &&
          !isHex8Or4 &&
          !HSL_RE.test(s) &&
          !OKLAB_OR_LAB_RE.test(s) &&
          !LCH_RE.test(s) &&
          !COLOR_FN_RE.test(s))
      ) {
        add(
          "error",
          "invalid-color-value",
          tokPath,
          `Invalid color token value '${String(resolvedVal)}' at '${tokPath}'.`,
        );
      }
    } else if (tokPath.startsWith("spacing.") || tokPath.startsWith("rounded.")) {
      const s = String(resolvedVal).trim();
      const dimRe = tokPath.startsWith("rounded.") ? NON_NEGATIVE_DIM_RE : SIGNED_DIM_RE;
      if (!dimRe.test(s)) {
        add(
          "error",
          "invalid-dimension-value",
          tokPath,
          `Invalid dimension token value '${s}' at '${tokPath}' (expected px/rem/em/%/clamp/0/none).`,
        );
      }
    } else if (tokPath.startsWith("typography.")) {
      const leafProp = tokPath.split(".").pop();
      const s = String(resolvedVal).trim();
      if (leafProp === "fontSize") {
        if (!NON_NEGATIVE_DIM_RE.test(s)) {
          add(
            "error",
            "invalid-typography-value",
            tokPath,
            `Invalid fontSize value '${s}' at '${tokPath}'.`,
          );
        }
      } else if (leafProp === "letterSpacing") {
        if (s.toLowerCase() !== "normal" && !SIGNED_DIM_RE.test(s)) {
          add(
            "error",
            "invalid-typography-value",
            tokPath,
            `Invalid letterSpacing value '${s}' at '${tokPath}'.`,
          );
        }
      } else if (leafProp === "fontWeight") {
        const num = Number(s);
        const validNamed = /^(?:normal|bold|lighter|bolder)$/i.test(s);
        const validNum =
          Number.isFinite(num) && num >= 1 && num <= 1000 && /^\d+(?:\.\d+)?$/.test(s);
        if (!validNamed && !validNum) {
          add(
            "error",
            "invalid-typography-value",
            tokPath,
            `Invalid fontWeight value '${s}' at '${tokPath}' (expected 1..1000 or CSS weight keyword).`,
          );
        }
      } else if (leafProp === "lineHeight") {
        const isUnitless = /^\d+(?:\.\d+)?$/.test(s) && Number(s) > 0;
        const isUnitOrKeyword = s.toLowerCase() === "normal" || NON_NEGATIVE_DIM_RE.test(s);
        if (!isUnitless && !isUnitOrKeyword) {
          add(
            "error",
            "invalid-typography-value",
            tokPath,
            `Invalid lineHeight value '${s}' at '${tokPath}'.`,
          );
        }
      }
    }
  };

  for (const tok of flatTokens) {
    if (tok.value && typeof tok.value === "object") {
      for (const [subK, subV] of Object.entries(tok.value)) {
        const subResolved =
          typeof subV === "string" ? resolveRefValue(subV, false, `${tok.path}.${subK}`) : subV;
        validateLeafValue(`${tok.path}.${subK}`, subResolved);
      }
      continue;
    }
    const resolvedVal =
      typeof tok.value === "string" ? resolveRefValue(tok.value, false, tok.path) : tok.value;
    validateLeafValue(tok.path, resolvedVal);
  }

  // Validate components & WCAG contrast
  if (merged.components && typeof merged.components === "object") {
    for (const [compName, compDef] of Object.entries(merged.components)) {
      if (!compDef || typeof compDef !== "object") continue;
      const resolved = {};
      for (const [prop, val] of Object.entries(compDef)) {
        const loc = `components.${compName}.${prop}`;
        if (!ALLOWED_COMPONENT_PROPS.has(prop)) {
          add("warning", "unknown-component-prop", loc, `Unknown component property '${prop}'.`);
        }
        resolved[prop] = resolveRefValue(val, true, loc);
      }
      if (resolved.textColor && resolved.backgroundColor) {
        const fg = parseColorToLinear(String(resolved.textColor));
        const bg = parseColorToLinear(String(resolved.backgroundColor));
        if (fg && bg) {
          const ratio = wcagRatio(fg, bg);
          add(
            ratio < 4.5 ? "warning" : "info",
            "component-contrast",
            `components.${compName}`,
            `textColor (${resolved.textColor}) on backgroundColor (${resolved.backgroundColor}) contrast ratio is ${ratio}:1.`,
          );
        }
      }
    }
  }

  // Validate section duplicates and canonical relative order
  const seenSections = new Set();
  let lastOrderIdx = -1;
  for (const heading of h2Headings) {
    const norm = heading.trim().toLowerCase();
    if (seenSections.has(norm)) {
      add(
        "error",
        "duplicate-section",
        `## ${heading}`,
        `Duplicate section heading '## ${heading}'.`,
      );
      continue;
    }
    seenSections.add(norm);
    const canonIdx = CANONICAL_SECTIONS.findIndex((aliases) => aliases.includes(norm));
    if (canonIdx !== -1) {
      if (canonIdx < lastOrderIdx) {
        add(
          "error",
          "section-order",
          `## ${heading}`,
          `Section '## ${heading}' appears out of canonical DESIGN.md section order.`,
        );
      } else {
        lastOrderIdx = canonIdx;
      }
    }
  }

  // Validate external @-references inside inline code spans
  const docDir = path.dirname(path.resolve(filePath));
  const codeSpanRe = /`([^`\n]+)`/g;
  for (const match of proseText.matchAll(codeSpanRe)) {
    const inner = match[1].trim();
    const refMatch = /^@(\/?[A-Za-z0-9._/-]+\.[A-Za-z0-9]+)(?:#([^\s]+))?$/.exec(inner);
    if (!refMatch) continue;
    if (inner === "@google/design.md") continue;
    const relTarget = refMatch[1];
    const fragment = refMatch[2];
    if (relTarget.startsWith("/")) {
      add("error", "broken-ref", inner, `External reference '${inner}' must not start with '/'.`);
      continue;
    }
    const resolvedTarget = path.resolve(docDir, relTarget);
    const relFromRoot = path.relative(docDir, resolvedTarget);
    if (relFromRoot.startsWith("..") || path.isAbsolute(relFromRoot)) {
      add(
        "error",
        "broken-ref",
        inner,
        `External reference '${inner}' escapes DESIGN.md directory.`,
      );
      continue;
    }
    if (!existsSync(resolvedTarget)) {
      add("warning", "broken-ref", inner, `Referenced file not found: ${relTarget}`);
      continue;
    }
    if (fragment) {
      const ext = path.extname(relTarget).toLowerCase();
      if (ext === ".md" || ext === ".markdown") {
        const targetText = readFileSync(resolvedTarget, "utf8");
        const slugs = new Set(
          targetText
            .split(/\r?\n/)
            .map((line) => /^#{1,6}\s+(.+?)\s*$/.exec(line)?.[1])
            .filter(Boolean)
            .map((h) => slugifyHeading(h)),
        );
        if (!slugs.has(slugifyHeading(fragment))) {
          add(
            "warning",
            "broken-ref",
            inner,
            `Heading anchor '#${fragment}' not found in ${relTarget}.`,
          );
        }
      }
    }
  }

  const summary = {
    errors: findings.filter((f) => f.severity === "error").length,
    warnings: findings.filter((f) => f.severity === "warning").length,
    infos: findings.filter((f) => f.severity === "info").length,
  };
  return { ok: summary.errors === 0, summary, findings, tokens: merged, flatTokens };
}

function collectGroupLeafMap(tree, category) {
  const map = new Map();
  const list = [];
  if (tree[category] && typeof tree[category] === "object") {
    if (category === "components") {
      for (const [k, v] of Object.entries(tree.components)) {
        map.set(k, JSON.stringify(v));
      }
      return map;
    }
    flattenLeaves(tree[category], [category], list);
    for (const item of list) {
      map.set(item.path.slice(category.length + 1), JSON.stringify(item.value));
    }
  }
  return map;
}

function diffDocuments(beforePath, beforeMd, afterPath, afterMd) {
  const beforeRes = lintDesignDocument(beforePath, beforeMd);
  const afterRes = lintDesignDocument(afterPath, afterMd);
  const categories = ["colors", "typography", "rounded", "spacing", "motion", "components"];
  const tokens = {};

  for (const cat of categories) {
    const a = collectGroupLeafMap(beforeRes.tokens, cat);
    const b = collectGroupLeafMap(afterRes.tokens, cat);
    const added = [];
    const removed = [];
    const modified = [];
    for (const [k, v] of b.entries()) {
      if (!a.has(k)) added.push(k);
      else if (a.get(k) !== v) modified.push(k);
    }
    for (const k of a.keys()) {
      if (!b.has(k)) removed.push(k);
    }
    tokens[cat] = { added: added.sort(), removed: removed.sort(), modified: modified.sort() };
  }

  const deltaErrors = afterRes.summary.errors - beforeRes.summary.errors;
  const deltaWarnings = afterRes.summary.warnings - beforeRes.summary.warnings;
  const regression = deltaErrors > 0 || deltaWarnings > 0;
  return {
    ok: !regression && afterRes.summary.errors === 0,
    tokens,
    findings: {
      before: beforeRes.summary,
      after: afterRes.summary,
      delta: { errors: deltaErrors, warnings: deltaWarnings },
    },
    regression,
  };
}

function resolveAllStrings(tree, value, visited = new Set()) {
  if (typeof value === "string") {
    const m = /^\{([A-Za-z0-9_.-]+)\}$/.exec(value.trim());
    if (!m) return value;
    const refPath = m[1];
    if (visited.has(refPath)) return value;
    const target = getByDotPath(tree, refPath);
    if (target === undefined) return value;
    const nextVisited = new Set(visited);
    nextVisited.add(refPath);
    return resolveAllStrings(tree, target, nextVisited);
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const out = Object.create(null);
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      out[k] = resolveAllStrings(tree, v, visited);
    }
    return out;
  }
  return value;
}

function sanitizeCssIdent(name) {
  return name.replace(/[^A-Za-z0-9_-]+/g, "-");
}

function assertSafeCssValue(val, key) {
  const s = String(val);
  if (/[;{}\r\n]/.test(s)) {
    throw new Error(`Unsafe character in exported CSS value for '${key}'.`);
  }
  return s;
}

function kebabKey(k) {
  return k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

function exportTokens(tree, format) {
  const colors = [];
  const spacing = [];
  const rounded = [];
  const typography = [];
  const motion = [];
  if (tree.colors) flattenLeaves(tree.colors, ["colors"], colors);
  if (tree.spacing) flattenLeaves(tree.spacing, ["spacing"], spacing);
  if (tree.rounded) flattenLeaves(tree.rounded, ["rounded"], rounded);
  if (tree.typography) flattenLeaves(tree.typography, ["typography"], typography);
  if (tree.motion) flattenLeaves(tree.motion, ["motion"], motion);

  if (format === "dtcg") {
    const out = Object.create(null);
    const assignPath = (dotPath, val, type) => {
      const segs = dotPath.split(".");
      if (segs.some((seg) => FORBIDDEN_KEYS.has(seg))) return;
      let cur = out;
      for (let i = 0; i < segs.length - 1; i++) {
        if (
          !Object.hasOwn(cur, segs[i]) ||
          typeof cur[segs[i]] !== "object" ||
          cur[segs[i]] === null
        ) {
          cur[segs[i]] = Object.create(null);
        }
        cur = cur[segs[i]];
      }
      cur[segs[segs.length - 1]] = { $type: type, $value: resolveAllStrings(tree, val) };
    };
    for (const t of colors) assignPath(t.path, t.value, "color");
    for (const t of spacing) assignPath(t.path, t.value, "dimension");
    for (const t of rounded) assignPath(t.path, t.value, "dimension");
    for (const t of typography) assignPath(t.path, t.value, "typography");
    for (const t of motion) assignPath(t.path, t.value, "transition");
    return {
      content: `${JSON.stringify(out, null, 2)}\n`,
      tokenCount:
        colors.length + spacing.length + rounded.length + typography.length + motion.length,
    };
  }

  if (format === "json-tailwind") {
    const colorMap = Object.create(null);
    for (const t of colors)
      colorMap[t.path.slice("colors.".length).replaceAll(".", "-")] = resolveAllStrings(
        tree,
        t.value,
      );
    const radiusMap = Object.create(null);
    for (const t of rounded)
      radiusMap[t.path.slice("rounded.".length).replaceAll(".", "-")] = resolveAllStrings(
        tree,
        t.value,
      );
    const spaceMap = Object.create(null);
    for (const t of spacing)
      spaceMap[t.path.slice("spacing.".length).replaceAll(".", "-")] = resolveAllStrings(
        tree,
        t.value,
      );
    const fontFamilyMap = Object.create(null);
    const fontSizeMap = Object.create(null);
    for (const t of typography) {
      const key = t.path.slice("typography.".length).replaceAll(".", "-");
      const tv = resolveAllStrings(tree, t.value);
      if (tv && typeof tv === "object") {
        if (tv.fontFamily) fontFamilyMap[key] = [String(tv.fontFamily)];
        if (tv.fontSize) {
          fontSizeMap[key] = [
            String(tv.fontSize),
            {
              ...(tv.lineHeight !== undefined ? { lineHeight: String(tv.lineHeight) } : {}),
              ...(tv.letterSpacing !== undefined
                ? { letterSpacing: String(tv.letterSpacing) }
                : {}),
              ...(tv.fontWeight !== undefined ? { fontWeight: String(tv.fontWeight) } : {}),
            },
          ];
        }
      }
    }
    const transitionDuration = Object.create(null);
    const transitionTimingFunction = Object.create(null);
    for (const t of motion) {
      const key = t.path.slice("motion.".length).replaceAll(".", "-");
      const mv = resolveAllStrings(tree, t.value);
      if (mv && typeof mv === "object") {
        if (mv.duration) transitionDuration[key] = String(mv.duration);
        if (mv.timingFunction) transitionTimingFunction[key] = String(mv.timingFunction);
      }
    }
    return {
      content: `${JSON.stringify(
        {
          theme: {
            extend: {
              colors: colorMap,
              borderRadius: radiusMap,
              spacing: spaceMap,
              fontFamily: fontFamilyMap,
              fontSize: fontSizeMap,
              transitionDuration,
              transitionTimingFunction,
            },
          },
        },
        null,
        2,
      )}\n`,
      tokenCount:
        colors.length + rounded.length + spacing.length + typography.length + motion.length,
    };
  }

  if (format === "css-tailwind" || format === "css-vars") {
    const lines = [format === "css-tailwind" ? "@theme {" : ":root {"];
    for (const t of colors) {
      const ident = sanitizeCssIdent(t.path.slice("colors.".length).replaceAll(".", "-"));
      lines.push(
        `  --color-${ident}: ${assertSafeCssValue(resolveAllStrings(tree, t.value), ident)};`,
      );
    }
    for (const t of spacing) {
      const ident = sanitizeCssIdent(t.path.slice("spacing.".length).replaceAll(".", "-"));
      lines.push(
        `  --spacing-${ident}: ${assertSafeCssValue(resolveAllStrings(tree, t.value), ident)};`,
      );
    }
    for (const t of rounded) {
      const ident = sanitizeCssIdent(t.path.slice("rounded.".length).replaceAll(".", "-"));
      lines.push(
        `  --radius-${ident}: ${assertSafeCssValue(resolveAllStrings(tree, t.value), ident)};`,
      );
    }
    for (const t of typography) {
      const ident = sanitizeCssIdent(t.path.slice("typography.".length).replaceAll(".", "-"));
      const tv = resolveAllStrings(tree, t.value);
      if (tv && typeof tv === "object") {
        for (const [prop, val] of Object.entries(tv)) {
          lines.push(
            `  --typography-${ident}-${sanitizeCssIdent(kebabKey(prop))}: ${assertSafeCssValue(val, `${ident}.${prop}`)};`,
          );
        }
      }
    }
    for (const t of motion) {
      const ident = sanitizeCssIdent(t.path.slice("motion.".length).replaceAll(".", "-"));
      const mv = resolveAllStrings(tree, t.value);
      if (mv && typeof mv === "object") {
        for (const [prop, val] of Object.entries(mv)) {
          lines.push(
            `  --motion-${ident}-${sanitizeCssIdent(kebabKey(prop))}: ${assertSafeCssValue(val, `${ident}.${prop}`)};`,
          );
        }
      }
    }
    lines.push("}");
    return {
      content: `${lines.join("\n")}\n`,
      tokenCount:
        colors.length + spacing.length + rounded.length + typography.length + motion.length,
    };
  }

  throw new Error(
    `Unsupported export format '${format}'. Use dtcg, css-tailwind, json-tailwind, or css-vars.`,
  );
}

function buildScaffold(name, palette) {
  const p = palette?.roles;
  const oklchStr = (r, roleKey) => {
    if (!r) return null;
    if (!r.oklch) return null;
    const { l, c, h } = r.oklch;
    if (!Number.isFinite(Number(l)) || !Number.isFinite(Number(c)) || !Number.isFinite(Number(h))) {
      throw new Error(`Invalid numeric oklch values for role '${roleKey}' in --palette.`);
    }
    return `oklch(${Number(l)} ${Number(c)} ${Number(h)})`;
  };
  const primary = oklchStr(p?.primaryAccent, "primaryAccent") ?? "#1A1C1E";
  const secondary = oklchStr(p?.secondaryHighlight, "secondaryHighlight") ?? "#6C7278";
  const neutral = oklchStr(p?.canvas, "canvas") ?? "#F7F5F2";
  const surface = oklchStr(p?.surface, "surface") ?? "#FFFFFF";
  const ink = oklchStr(p?.ink, "ink") ?? "#14161D";

  return `---
version: alpha
name: ${JSON.stringify(name)}
description: "Structured design system specification."
omitted:
  - section: components
    reason: "Define component-level tokens once host UI primitives are selected."
---

# ${name} Design System

## Overview

Define the aesthetic north star, intended audience, and emotional tone here.

## Colors

\`\`\`yaml
colors:
  primary: "${primary}"
  secondary: "${secondary}"
  neutral: "${neutral}"
  canvas: "${neutral}"
  surface: "${surface}"
  ink: "${ink}"
\`\`\`

## Typography

\`\`\`yaml
typography:
  headline-lg:
    fontFamily: "Inter"
    fontSize: 40px
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: -0.02em
  body-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
\`\`\`

## Layout

\`\`\`yaml
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 48px
\`\`\`

## Elevation & Depth

Specify shadow vs. hairline-border elevation hierarchy.

## Shapes

\`\`\`yaml
rounded:
  sm: 4px
  md: 8px
  lg: 12px
\`\`\`

## Motion & Micro-interaction

\`\`\`yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
\`\`\`

## Voice & Content Strategy

Specify UI tone, capitalization, button action phrasing, and empty/error states.

## Do's and Don'ts

- Do maintain APCA / WCAG contrast thresholds across foreground and surface pairs.
- Don't bypass design tokens with ad-hoc inline colors or spacing literals.
`;
}

function parseArgs(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(HELP_TEXT);
    process.exit(0);
  }
  const cmd = argv[0];
  if (!cmd || cmd.startsWith("-")) {
    process.stderr.write(
      "Usage error: subcommand (lint|diff|export|scaffold) is required. Run with --help.\n",
    );
    process.exit(2);
  }
  const flags = {};
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      process.stderr.write(`Unknown argument '${arg}'. Run with --help.\n`);
      process.exit(2);
    }
    const key = arg.slice(2);
    const val = argv[++i];
    if (!val || val.startsWith("--")) {
      process.stderr.write(`Flag '${arg}' requires a value.\n`);
      process.exit(2);
    }
    flags[key] = val;
  }
  return { cmd, flags };
}

function main() {
  const { cmd, flags } = parseArgs(process.argv.slice(2));
  const allowedFlags = {
    lint: new Set(["file"]),
    diff: new Set(["before", "after"]),
    export: new Set(["file", "format", "out"]),
    scaffold: new Set(["name", "out", "palette"]),
  }[cmd];
  if (!allowedFlags) {
    process.stderr.write(`Unknown subcommand '${cmd}'. Run with --help.\n`);
    process.exit(2);
  }
  for (const k of Object.keys(flags)) {
    if (!allowedFlags.has(k)) {
      process.stderr.write(`Unknown flag '--${k}' for '${cmd}'. Run with --help.\n`);
      process.exit(2);
    }
  }

  if (cmd === "lint") {
    if (!flags.file) {
      process.stderr.write("Usage error: lint requires --file <DESIGN.md>.\n");
      process.exit(2);
    }
    const target = path.resolve(flags.file);
    if (!existsSync(target)) {
      process.stderr.write(`DESIGN.md not found: ${target}\n`);
      process.exit(1);
    }
    const res = lintDesignDocument(target, readFileSync(target, "utf8"));
    let shownFindings = res.findings.slice(0, 40);
    let truncated = res.findings.length > shownFindings.length;
    let payload = {
      ok: res.ok,
      file: target,
      summary: res.summary,
      truncated,
      findings: shownFindings,
    };
    let outJson = JSON.stringify(payload);
    while (outJson.length > 9800 && shownFindings.length > 0) {
      shownFindings = shownFindings.slice(0, -1);
      truncated = true;
      payload = {
        ok: res.ok,
        file: target,
        summary: res.summary,
        truncated,
        findings: shownFindings,
      };
      outJson = JSON.stringify(payload);
    }
    process.stdout.write(`${outJson}\n`);
    if (!res.ok) {
      for (const f of res.findings.filter((x) => x.severity === "error")) {
        process.stderr.write(`lint FAIL [${f.rule}] ${f.path}: ${f.message}\n`);
      }
      process.exit(1);
    }
    return;
  }

  if (cmd === "diff") {
    if (!flags.before || !flags.after) {
      process.stderr.write("Usage error: diff requires --before <v1.md> and --after <v2.md>.\n");
      process.exit(2);
    }
    const bPath = path.resolve(flags.before);
    const aPath = path.resolve(flags.after);
    if (!existsSync(bPath) || !existsSync(aPath)) {
      process.stderr.write("Both --before and --after DESIGN.md files must exist.\n");
      process.exit(1);
    }
    const res = diffDocuments(
      bPath,
      readFileSync(bPath, "utf8"),
      aPath,
      readFileSync(aPath, "utf8"),
    );
    let diffOut = JSON.stringify(res);
    let limit = 40;
    while (diffOut.length > 9800) {
      const cappedTokens = {};
      for (const [cat, bucket] of Object.entries(res.tokens)) {
        cappedTokens[cat] = {
          added: bucket.added.slice(0, limit),
          removed: bucket.removed.slice(0, limit),
          modified: bucket.modified.slice(0, limit),
        };
      }
      diffOut = JSON.stringify({
        ...res,
        truncated: true,
        tokens: cappedTokens,
      });
      if (limit === 0) break;
      limit = limit <= 1 ? 0 : Math.floor(limit / 2);
    }
    process.stdout.write(`${diffOut}\n`);
    if (!res.ok) process.exit(1);
    return;
  }

  if (cmd === "export") {
    if (!flags.file || !flags.format) {
      process.stderr.write(
        "Usage error: export requires --file <DESIGN.md> and --format <dtcg|css-tailwind|json-tailwind|css-vars>.\n",
      );
      process.exit(2);
    }
    const target = path.resolve(flags.file);
    if (!existsSync(target)) {
      process.stderr.write(`DESIGN.md not found: ${target}\n`);
      process.exit(1);
    }
    const lintRes = lintDesignDocument(target, readFileSync(target, "utf8"));
    if (!lintRes.ok) {
      process.stderr.write(
        `Cannot export invalid DESIGN.md (${lintRes.summary.errors} errors). Run lint first.\n`,
      );
      process.exit(1);
    }
    let exported;
    try {
      exported = exportTokens(lintRes.tokens, flags.format);
    } catch (err) {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(2);
    }
    if (flags.out) {
      const outPath = path.resolve(flags.out);
      mkdirSync(path.dirname(outPath), { recursive: true });
      writeFileSync(outPath, exported.content);
      process.stdout.write(
        `${JSON.stringify({ ok: true, format: flags.format, out: outPath, tokenCount: exported.tokenCount })}\n`,
      );
      return;
    }
    let serialized = JSON.stringify({
      ok: true,
      format: flags.format,
      tokenCount: exported.tokenCount,
      content: exported.content,
    });
    if (serialized.length > 9800) {
      let lo = 0;
      let hi = exported.content.length;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        const probe = JSON.stringify({
          ok: true,
          format: flags.format,
          tokenCount: exported.tokenCount,
          truncated: true,
          content: exported.content.slice(0, mid),
        });
        if (probe.length <= 9800) lo = mid;
        else hi = mid - 1;
      }
      serialized = JSON.stringify({
        ok: true,
        format: flags.format,
        tokenCount: exported.tokenCount,
        truncated: true,
        content: exported.content.slice(0, lo),
      });
    }
    process.stdout.write(`${serialized}\n`);
    return;
  }

  if (cmd === "scaffold") {
    if (!flags.name || !flags.out) {
      process.stderr.write(
        "Usage error: scaffold requires --name <theme-name> and --out <DESIGN.md>.\n",
      );
      process.exit(2);
    }
    let palette = null;
    if (flags.palette) {
      const pPath = path.resolve(flags.palette);
      if (!existsSync(pPath)) {
        process.stderr.write(`palette.json not found: ${pPath}\n`);
        process.exit(1);
      }
      palette = JSON.parse(readFileSync(pPath, "utf8"));
    }
    const outPath = path.resolve(flags.out);
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, buildScaffold(flags.name, palette));
    process.stdout.write(`${JSON.stringify({ ok: true, out: outPath, name: flags.name })}\n`);
  }
}

main();
