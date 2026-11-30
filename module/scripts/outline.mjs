// @ts-check

/**
 * Pure page-outline builder for Config Lens.
 *
 * Each workbench mode shows every visible entry on one continuous page. The
 * page is split into sections — core, the game system, and one per module —
 * and an arrangement decides only the order of those sections and the group
 * headings above them:
 *
 * - `source`: core and system first, then modules by title.
 * - `domain`: modules grouped by functional domain. Each module joins exactly
 *   one domain so its settings stay together; core and the game system span
 *   many topics and are split per entry.
 * - `ecosystem`: main modules followed by their extensions and patches.
 *
 * Zero Foundry globals are required at import time.
 */

import {BUILTIN_DOMAINS} from "./catalog.mjs";

/**
 * @typedef {import('../../types/config-lens.d.ts').BuiltinDomainId} BuiltinDomainId
 * @typedef {import('../../types/config-lens.d.ts').ConfigCatalog} ConfigCatalog
 * @typedef {import('../../types/config-lens.d.ts').CustomDomainGroup} CustomDomainGroup
 * @typedef {import('../../types/config-lens.d.ts').PageArrangement} PageArrangement
 * @typedef {import('../../types/config-lens.d.ts').PageGroup} PageGroup
 * @typedef {import('../../types/config-lens.d.ts').PageOutline} PageOutline
 * @typedef {import('../../types/config-lens.d.ts').PageOutlineOptions} PageOutlineOptions
 * @typedef {import('../../types/config-lens.d.ts').PageSection} PageSection
 * @typedef {import('../../types/config-lens.d.ts').SourceDirectoryEntry} SourceDirectoryEntry
 * @typedef {import('../../types/config-lens.d.ts').WorkbenchMode} WorkbenchMode
 */

/** @type {readonly PageArrangement[]} */
export const PAGE_ARRANGEMENTS = Object.freeze(["source", "domain", "ecosystem"]);

const BUILTIN_DOMAIN_IDS = new Set(BUILTIN_DOMAINS.map(d => d.id));

/** Ranking used to break domain-vote ties in the builtin display order. */
const DOMAIN_ORDER = new Map(BUILTIN_DOMAINS.map((d, i) => [d.id, i]));

/**
 * @param {unknown} raw
 * @returns {PageArrangement}
 */
export function normalizeArrangement(raw) {
  return raw === "domain" || raw === "ecosystem" ? raw : "source";
}

/**
 * Normalize a custom domain group id to the `custom:` namespace.
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeCustomGroupId(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return "";
  return trimmed.startsWith("custom:") ? trimmed : `custom:${trimmed}`;
}

/**
 * Whether a source's entries are split across domains instead of joining one.
 * Core and the game system register settings for many unrelated topics.
 * @param {Pick<SourceDirectoryEntry, "kind">} source
 * @returns {boolean}
 */
export function isSplitAcrossDomains(source) {
  return source.kind === "core" || source.kind === "system";
}

/**
 * Resolve the one domain each module joins in the domain arrangement.
 *
 * A user assignment wins when it names a builtin domain or an existing custom
 * group. Otherwise every setting, submenu, and keybinding of the module votes
 * with its own heuristic domain; `other` votes count only when nothing else
 * voted, and ties follow the builtin domain order.
 *
 * @param {ConfigCatalog} catalog
 * @param {{ moduleDomains?: Readonly<Record<string, string>> | null; customGroups?: readonly CustomDomainGroup[] | null }} [options]
 * @returns {Map<string, string>}
 */
export function resolveModuleDomains(catalog, options = {}) {
  const customIds = new Set((options.customGroups ?? []).map(g => normalizeCustomGroupId(g.id)).filter(Boolean));
  const overrides = options.moduleDomains ?? {};

  /** @type {Map<string, Map<string, number>>} */
  const votes = new Map();
  /** @param {{ namespace: string; domainId: string }} item */
  const vote = item => {
    let tally = votes.get(item.namespace);
    if (!tally) {
      tally = new Map();
      votes.set(item.namespace, tally);
    }
    tally.set(item.domainId, (tally.get(item.domainId) ?? 0) + 1);
  };
  for (const s of catalog.settingsList) vote(s);
  for (const m of catalog.menusList) vote(m);
  for (const k of catalog.keybindingsList) vote(k);

  /** @type {Map<string, string>} */
  const result = new Map();
  for (const source of catalog.sourcesList) {
    if (isSplitAcrossDomains(source)) continue;
    const override = overrides[source.id];
    if (typeof override === "string" && BUILTIN_DOMAIN_IDS.has(/** @type {BuiltinDomainId} */ (override))) {
      result.set(source.id, override);
      continue;
    }
    if (typeof override === "string" && customIds.has(normalizeCustomGroupId(override))) {
      result.set(source.id, normalizeCustomGroupId(override));
      continue;
    }

    const tally = votes.get(source.id) ?? new Map();
    let best = "other";
    let bestCount = 0;
    for (const [domainId, count] of tally) {
      if (domainId === "other") continue;
      const better = count > bestCount
        || (count === bestCount && (DOMAIN_ORDER.get(/** @type {BuiltinDomainId} */ (domainId)) ?? 99) < (DOMAIN_ORDER.get(/** @type {BuiltinDomainId} */ (best)) ?? 99));
      if (better) {
        best = domainId;
        bestCount = count;
      }
    }
    result.set(source.id, best);
  }
  return result;
}

/**
 * @param {SourceDirectoryEntry} source
 * @param {string} groupId
 * @param {number} depth
 * @returns {PageSection}
 */
function createSection(source, groupId, depth) {
  return {
    id: source.id,
    namespace: source.id,
    sourceKind: source.kind,
    title: source.title,
    version: source.version,
    groupId,
    depth,
    domainPart: null,
    settingIds: [],
    menuIds: [],
    keybindingIds: []
  };
}

/**
 * @param {PageSection} section
 * @param {WorkbenchMode} mode
 * @returns {boolean}
 */
function sectionHasEntries(section, mode) {
  return mode === "keybindings"
    ? section.keybindingIds.length > 0
    : section.settingIds.length + section.menuIds.length > 0;
}

/**
 * Index catalog entries by namespace while keeping registration order.
 * @param {ConfigCatalog} catalog
 */
function indexEntriesByNamespace(catalog) {
  /** @type {Map<string, { settings: Array<{ id: string; domainId: string }>; menus: Array<{ id: string; domainId: string }>; keybindings: Array<{ id: string; domainId: string }> }>} */
  const byNamespace = new Map();
  /** @param {string} ns */
  const bucket = ns => {
    let entry = byNamespace.get(ns);
    if (!entry) {
      entry = {settings: [], menus: [], keybindings: []};
      byNamespace.set(ns, entry);
    }
    return entry;
  };
  for (const s of catalog.settingsList) bucket(s.namespace).settings.push(s);
  for (const m of catalog.menusList) bucket(m.namespace).menus.push(m);
  for (const k of catalog.keybindingsList) bucket(k.namespace).keybindings.push(k);
  return byNamespace;
}

/**
 * Build the ordered page outline for one workbench mode and arrangement.
 *
 * Sections without entries for the mode are omitted, so modules whose only
 * entries are hidden from the current user never appear. In settings mode a
 * section still lists its keybinding ids for the embedded keybinding block.
 *
 * @param {ConfigCatalog} catalog
 * @param {PageOutlineOptions} options
 * @returns {PageOutline}
 */
export function buildPageOutline(catalog, options) {
  const mode = options.mode === "keybindings" ? "keybindings" : "settings";
  const arrangement = normalizeArrangement(options.arrangement);
  const entries = indexEntriesByNamespace(catalog);

  /** @type {PageGroup[]} */
  const groups = [];
  /** @type {PageSection[]} */
  const sections = [];

  /**
   * @param {PageSection} section
   * @param {{ domainPart?: string | null }} [filter]
   */
  const fill = (section, filter = {}) => {
    const bucket = entries.get(section.namespace);
    if (!bucket) return;
    const keep = (/** @type {{ domainId: string }} */ item) => !filter.domainPart || item.domainId === filter.domainPart;
    section.settingIds = bucket.settings.filter(keep).map(s => s.id);
    section.menuIds = bucket.menus.filter(keep).map(m => m.id);
    section.keybindingIds = bucket.keybindings.filter(keep).map(k => k.id);
  };

  if (arrangement === "source") {
    /** @type {PageGroup} */
    const group = {id: "all", kind: "all", labelKey: null, label: "", icon: "", sectionIds: []};
    for (const source of catalog.sourcesList) {
      const section = createSection(source, group.id, 0);
      fill(section);
      if (!sectionHasEntries(section, mode)) continue;
      sections.push(section);
      group.sectionIds.push(section.id);
    }
    if (group.sectionIds.length) groups.push(group);
    return {mode, arrangement, groups, sections};
  }

  if (arrangement === "domain") {
    const customGroups = (options.customGroups ?? [])
      .map(g => ({id: normalizeCustomGroupId(g.id), name: String(g.name ?? "").trim()}))
      .filter(g => g.id && g.name);
    const moduleDomains = resolveModuleDomains(catalog, {
      moduleDomains: options.moduleDomains,
      customGroups
    });

    /** @type {Map<string, PageGroup>} */
    const groupById = new Map();
    for (const meta of BUILTIN_DOMAINS) {
      if (meta.id === "other") continue;
      groupById.set(meta.id, {id: meta.id, kind: "domain", labelKey: meta.labelKey, label: meta.fallbackLabel, icon: meta.icon, sectionIds: []});
    }
    for (const custom of customGroups) {
      groupById.set(custom.id, {id: custom.id, kind: "custom", labelKey: null, label: custom.name, icon: "fa-solid fa-bookmark", sectionIds: []});
    }
    const otherMeta = BUILTIN_DOMAINS.find(d => d.id === "other");
    if (otherMeta) {
      groupById.set("other", {id: "other", kind: "domain", labelKey: otherMeta.labelKey, label: otherMeta.fallbackLabel, icon: otherMeta.icon, sectionIds: []});
    }

    /** @type {Map<string, PageSection[]>} */
    const sectionsByGroup = new Map();
    /**
     * @param {string} groupId
     * @param {PageSection} section
     */
    const place = (groupId, section) => {
      const target = groupById.has(groupId) ? groupId : "other";
      section.groupId = target;
      const list = sectionsByGroup.get(target) ?? [];
      list.push(section);
      sectionsByGroup.set(target, list);
    };

    for (const source of catalog.sourcesList) {
      if (isSplitAcrossDomains(source)) {
        for (const domainId of groupById.keys()) {
          if (domainId.startsWith("custom:")) continue;
          const section = createSection(source, domainId, 0);
          section.id = `${source.id}@${domainId}`;
          section.domainPart = domainId;
          fill(section, {domainPart: domainId});
          if (sectionHasEntries(section, mode)) place(domainId, section);
        }
        continue;
      }
      const section = createSection(source, "", 0);
      fill(section);
      if (!sectionHasEntries(section, mode)) continue;
      place(moduleDomains.get(source.id) ?? "other", section);
    }

    for (const group of groupById.values()) {
      const list = sectionsByGroup.get(group.id) ?? [];
      if (!list.length) continue;
      group.sectionIds = list.map(s => s.id);
      groups.push(group);
      sections.push(...list);
    }
    return {mode, arrangement, groups, sections};
  }

  // Ecosystem arrangement.
  /** @type {Set<string>} */
  const placed = new Set();
  for (const eco of catalog.ecosystems) {
    /** @type {PageGroup} */
    const group = {
      id: `eco:${eco.id}`,
      kind: "ecosystem",
      labelKey: eco.kind === "core-system"
        ? "CONFIGLENS.Ecosystem.CoreSystem"
        : (eco.kind === "standalone" ? "CONFIGLENS.Ecosystem.Standalone" : (eco.id === "eco:libraries" ? "CONFIGLENS.Ecosystem.Libraries" : null)),
      label: eco.title || eco.id,
      icon: eco.kind === "ecosystem" ? "fa-solid fa-diagram-project" : (eco.kind === "library" ? "fa-solid fa-book" : "fa-solid fa-cubes"),
      sectionIds: []
    };
    for (const member of eco.members) {
      if (placed.has(member.id)) continue;
      const source = catalog.sources.get(member.id);
      if (!source) continue;
      const section = createSection(source, group.id, Math.min(3, member.depth));
      fill(section);
      if (!sectionHasEntries(section, mode)) continue;
      placed.add(member.id);
      sections.push(section);
      group.sectionIds.push(section.id);
    }
    if (group.sectionIds.length) groups.push(group);
  }

  /** @type {PageGroup} */
  const rest = {id: "eco:unplaced", kind: "ecosystem", labelKey: "CONFIGLENS.Ecosystem.Standalone", label: "", icon: "fa-solid fa-cubes", sectionIds: []};
  for (const source of catalog.sourcesList) {
    if (placed.has(source.id)) continue;
    const section = createSection(source, rest.id, 0);
    fill(section);
    if (!sectionHasEntries(section, mode)) continue;
    sections.push(section);
    rest.sectionIds.push(section.id);
  }
  if (rest.sectionIds.length) groups.push(rest);

  return {mode, arrangement, groups, sections};
}
