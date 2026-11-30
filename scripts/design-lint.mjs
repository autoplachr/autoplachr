// Report-only static scan against DESIGN.md / SKILL.md (never changes files, never gates a build).
// Usage: node scripts/design-lint.mjs [--json] [--in-scope]
// Rules: coloured-shadow, hex-literal, tailwind-palette, raw-white (token-scope files only),
// curve, transition-all, animated-layout, overlay-timing.
import { readFile, readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";

const json = process.argv.includes("--json");
const onlyScope = process.argv.includes("--in-scope");
const IOS = /cubic-bezier\(\s*0?\.22\s*,\s*1\s*,\s*0?\.36\s*,\s*1\s*\)/;
const SPRING = /cubic-bezier\(\s*0?\.34\s*,\s*1\.56\s*,\s*0?\.64\s*,\s*1\s*\)/;
const GOOGLE = new Set(["#4285F4", "#34A853", "#FBBC05", "#EA4335"]);
const PALETTE = /\b(?:bg|text|border|ring|fill|stroke|from|to|via|shadow|outline|divide|decoration|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g;
const LAYOUT_PROPS = /^(?:width|height|min-width|min-height|max-width|max-height|top|left|right|bottom|inset|margin(?:-\w+)?|padding(?:-\w+)?)$/;

// Token scope (bugfix.md 1.16) and shadow scope (1.13).
const TOKEN_SCOPE = {
  "app/account.tsx": lines => lines.findIndex(line => line.includes("Razgovori (")) + 1 || Infinity, // messaging, favourites and B2B views
  "app/autokuce-directory.tsx": () => 1,
  "app/faq-accordion.tsx": () => 1,
  "app/detail.tsx": () => 1,
};
const SHADOW_SCOPE = new Set(["app/filter-rail.tsx"]);

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const files = await Promise.all(entries.map(entry => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  }));
  return files.flat();
}
const files = [...await walk("app"), ...await walk("src")].filter(file => /\.(tsx?|css)$/.test(file));
const findings = [];
const add = (file, line, rule, text, extra = {}) => findings.push({ file, line, rule, text: text.trim().slice(0, 160), inScope: false, exception: false, ...extra });

function exceptionFor(file, text, hex) {
  if (GOOGLE.has(hex.toUpperCase())) return "Google sign-in colours (GoogleIcon)";
  if (/bg-\[#111318\][^"]*dark:bg-white/.test(text)) return "navbar A mark (SKILL.md)";
  if (file === "app/account.tsx" && /bg-\[#111318\] p-12/.test(text)) return "obsidian auth panel (DESIGN.md §4c)";
  if (file === "app/account.tsx" && /rounded-\[8px\] bg-white[^"]*text-\[#111318\]">A/.test(text)) return "auth panel emblem (DESIGN.md §4c)";
  return null;
}

for (const path of files) {
  const file = relative(".", path).split(sep).join("/");
  const source = await readFile(path, "utf8");
  const lines = source.split(/\r?\n/);
  const scopeStart = TOKEN_SCOPE[file]?.(lines) ?? Infinity;
  if (file.endsWith(".css")) {
    let inTokens = 0, keyframes = null, depth = 0;
    lines.forEach((text, index) => {
      const n = index + 1;
      if (/^\s*(:root|html\.dark)\b[^{]*\{/.test(text)) inTokens = depth + 1;
      const kf = /@keyframes\s+([\w-]+)/.exec(text);
      if (kf) keyframes = { name: kf[1], depth: depth + 1 };
      for (const char of text) { if (char === "{") depth++; if (char === "}") depth--; }
      if (inTokens && depth < inTokens) inTokens = 0;
      if (keyframes && depth < keyframes.depth) keyframes = null;
      const code = text.replace(/\/\*.*?\*\//g, "");
      if (/(?:box-shadow|shadow)[^;]*rgba?\(\s*(?:29\s*,?\s*78\s*,?\s*216|37\s*,?\s*99\s*,?\s*235)/.test(code)) add(file, n, "coloured-shadow", text);
      if (!inTokens) for (const [hex] of code.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) add(file, n, "hex-literal", text, { value: hex });
      for (const [, decl, value] of code.matchAll(/\b(transition|animation|transition-timing-function|animation-timing-function)\s*:\s*([^;}]+)/g)) {
        const cleaned = value.replace(/var\(--ease-(?:ios|spring)\)/g, "").replace(IOS, "").replace(SPRING, "");
        if (/\b(ease-out|ease-in-out|ease-in|ease|linear)\b|cubic-bezier\(/.test(cleaned) && !/^\s*none\b/.test(value)) add(file, n, "curve", text, { decl });
        if (/\ball\b/.test(value) && decl === "transition") add(file, n, "transition-all", text);
        if (decl === "transition") for (const part of value.split(",")) {
          const prop = part.trim().split(/\s+/)[0];
          if (LAYOUT_PROPS.test(prop)) add(file, n, "animated-layout", text, { property: prop });
        }
      }
      if (keyframes) for (const [, prop] of code.matchAll(/(?:^|[{;\s])([a-z-]+)\s*:/g)) {
        if (LAYOUT_PROPS.test(prop)) add(file, n, "animated-layout", text, { keyframes: keyframes.name, property: prop });
      }
    });
    // Overlay timings (bugfix.md 1.14): sheets/drawers 280 ms, dialogs/menus 200 ms, --ease-ios.
    for (const [selector, ms] of [[".ap-sheet[open]", 280], [".ap-menu:not([hidden])", 280], [".dialog[open]", 200]]) {
      lines.forEach((text, index) => {
        if (!text.includes(selector + " {") && !text.includes(selector + "{")) return;
        const animation = /animation\s*:\s*([^;}]+)/.exec(text)?.[1];
        if (!animation) return;
        const duration = /(\d+)ms/.exec(animation)?.[1];
        if (Number(duration) !== ms || !/var\(--ease-ios\)/.test(animation)) add(file, index + 1, "overlay-timing", text, { selector, expected: ms + "ms var(--ease-ios)", actual: animation.trim() });
      });
    }
    continue;
  }
  lines.forEach((text, index) => {
    const n = index + 1;
    const inTokenScope = n >= scopeStart;
    if (/shadow-\[[^\]]*rgba\((?:29,78,216|37,99,235)/.test(text) || /boxShadow[^,}]*rgba\(\s*(?:29|37)\s*,\s*(?:78|99)/.test(text)) {
      add(file, n, "coloured-shadow", text, { inScope: SHADOW_SCOPE.has(file) });
    }
    for (const [hex] of text.matchAll(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![0-9a-fA-F-])/g)) {
      if (/(?:href|id|aria-controls)=["'{][^"']*#/.test(text) && !/\[#|fill=|stroke=|color/.test(text)) continue; // anchors like href="#glavni-sadrzaj"
      const exception = exceptionFor(file, text, hex);
      add(file, n, "hex-literal", text, { value: hex, inScope: inTokenScope && !exception, exception: !!exception, reason: exception ?? undefined });
    }
    for (const [value] of text.matchAll(PALETTE)) add(file, n, "tailwind-palette", text, { value, inScope: inTokenScope });
    if (inTokenScope && TOKEN_SCOPE[file]) for (const [value] of text.matchAll(/\b(?:bg|text)-white\b(?!\/)/g)) {
      const exception = exceptionFor(file, text, "");
      add(file, n, "raw-white", text, { value, inScope: !exception, exception: !!exception, reason: exception ?? undefined });
    }
    if (/\btransition-all\b/.test(text)) add(file, n, "transition-all", text);
    if (/\bease-(?:out|in-out|in|linear)\b/.test(text)) add(file, n, "curve", text);
    if (/transition-\[(?:width|height|top|left|right|bottom|margin|padding|inset)/.test(text)) add(file, n, "animated-layout", text);
  });
}

const shown = onlyScope ? findings.filter(finding => finding.inScope) : findings;
if (json) console.log(JSON.stringify({ kind: "design-lint", createdAt: new Date().toISOString(), findings: shown }, null, 1));
else {
  for (const finding of shown) console.log(`${finding.file}:${finding.line} ${finding.rule}${finding.inScope ? " [in-scope]" : ""}${finding.exception ? " [exception: " + finding.reason + "]" : ""}  ${finding.value ?? finding.property ?? ""}`);
  const byRule = shown.reduce((map, finding) => ({ ...map, [finding.rule]: (map[finding.rule] ?? 0) + 1 }), {});
  console.log("design-lint:", shown.length, "findings", JSON.stringify(byRule), "in scope:", findings.filter(finding => finding.inScope).length);
}
