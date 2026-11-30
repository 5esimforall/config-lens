import { existsSync, readFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const readJson = (path) => JSON.parse(readFileSync(new URL(path, root), "utf8"));

const en = readJson("module/lang/en.json");
const cn = readJson("module/lang/cn.json");

const DYNAMIC_PREFIXES = {
  "CONFIGLENS.Domain.": [
    "ui-layout",
    "chat-rolls",
    "canvas-tokens",
    "combat-automation",
    "audio-visuals",
    "performance-rendering",
    "permissions-system",
    "other",
  ],
  "CONFIGLENS.Arrangement.": ["source", "domain", "ecosystem", "sourceHint", "domainHint", "ecosystemHint"],
  "CONFIGLENS.HitSource.": ["title", "hint", "choice", "module", "key", "english", "menu", "binding"],
  "CONFIGLENS.Scope.": ["world", "user", "client"],
  "CONFIGLENS.ScopeHint.": ["world", "user", "client"],
  "CONFIGLENS.Keybinding.Precedence.": ["priority", "normal", "deferred"],
  "CONFIGLENS.Snapshot.Status.": ["changed", "unchanged", "unregistered", "forbidden", "invalid"],
  "CONFIGLENS.Orphan.Status.": ["uninstalled", "disabled", "unknown-key"],
};

const usedKeys = new Set();
const scriptsUrl = new URL("module/scripts/", root);
if (existsSync(scriptsUrl)) {
  const files = readdirSync(scriptsUrl).filter((file) => file.endsWith(".mjs"));
  for (const file of files) {
    const source = readFileSync(new URL(file, scriptsUrl), "utf8");
    for (const [match] of source.matchAll(/\bCONFIGLENS\.[A-Za-z0-9_.-]+/g)) {
      if (match.endsWith(".")) {
        const suffixes = DYNAMIC_PREFIXES[match];
        if (suffixes) {
          for (const suffix of suffixes) usedKeys.add(`${match}${suffix}`);
        } else {
          console.error(`Unregistered dynamic key prefix in ${file}: ${match}`);
          process.exitCode = 1;
        }
      } else {
        usedKeys.add(match);
      }
    }
    for (const match of source.matchAll(/\b(?:l|t|fmt)\("([A-Za-z0-9_.-]+)"/g)) {
      const raw = match[1];
      if (raw.startsWith("CONFIGLENS.")) {
        if (!raw.endsWith(".")) usedKeys.add(raw);
      } else if (!/^[A-Z0-9_]+(?:\.|$)/.test(raw) && !raw.endsWith(".")) {
        usedKeys.add(`CONFIGLENS.${raw}`);
      }
    }
  }
}

for (const [prefix, suffixes] of Object.entries(DYNAMIC_PREFIXES)) {
  for (const suffix of suffixes) usedKeys.add(`${prefix}${suffix}`);
}

const missingEn = [...usedKeys].filter((key) => !Object.hasOwn(en, key));
const missingCn = [...usedKeys].filter((key) => !Object.hasOwn(cn, key));
const enOnly = Object.keys(en).filter((key) => !Object.hasOwn(cn, key));
const cnOnly = Object.keys(cn).filter((key) => !Object.hasOwn(en, key));
const emptyEn = Object.entries(en)
  .filter(([, value]) => typeof value !== "string" || value.trim().length === 0)
  .map(([key]) => key);
const emptyCn = Object.entries(cn)
  .filter(([, value]) => typeof value !== "string" || value.trim().length === 0)
  .map(([key]) => key);

const extractPlaceholders = (text) =>
  typeof text === "string"
    ? [...new Set([...text.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1]))].sort().join(",")
    : "";
const placeholderMismatch = Object.keys(en).filter(
  (key) => Object.hasOwn(cn, key) && extractPlaceholders(en[key]) !== extractPlaceholders(cn[key])
);

const issues = [
  ["Missing en", missingEn],
  ["Missing cn", missingCn],
  ["enOnly", enOnly],
  ["cnOnly", cnOnly],
  ["Empty en", emptyEn],
  ["Empty cn", emptyCn],
  ["Placeholder mismatch", placeholderMismatch],
];

for (const [label, list] of issues) {
  if (!list.length) continue;
  console.error(`${label} keys: ${list.join(", ")}`);
  process.exitCode = 1;
}

if (!process.exitCode) {
  console.log(
    `Localization OK: ${usedKeys.size} checked keys, ${Object.keys(en).length} en / ${Object.keys(cn).length} cn entries`
  );
}
