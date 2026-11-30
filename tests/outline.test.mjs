import test from "node:test";
import assert from "node:assert/strict";

import {buildConfigCatalog} from "../module/scripts/catalog.mjs";
import {
  buildPageOutline,
  normalizeArrangement,
  normalizeCustomGroupId,
  resolveModuleDomains
} from "../module/scripts/outline.mjs";

/**
 * Core settings that the core override table places in two different domains,
 * a system, a chat module (namespace hint), a module with a single setting in
 * each of two domains, a keybinding-only module, and an ecosystem pair.
 */
function createOutlineCatalog(isGM = true) {
  return buildConfigCatalog({
    isGM,
    locale: "en",
    system: {id: "dnd5e", title: "D&D 5e", active: true},
    modules: [
      {id: "chat-helper", title: "Chat Helper", active: true},
      {id: "zeta-tools", title: "Zeta Tools", active: true},
      {id: "keys-only", title: "Keys Only", active: true},
      {id: "midi-qol", title: "Midi QOL", active: true},
      {id: "dae", title: "DAE", active: true, requires: ["midi-qol"]}
    ],
    settings: [
      {namespace: "core", key: "chatBubbles", name: "Chat Bubbles", scope: "client", config: true, type: Boolean, default: true},
      {namespace: "core", key: "fontSize", name: "Font Size", scope: "client", config: true, type: Number, default: 5},
      {namespace: "dnd5e", key: "encumbrance", name: "Encumbrance", scope: "world", config: true, type: String, default: "none"},
      {namespace: "chat-helper", key: "whisperColor", name: "Whisper Color", scope: "client", config: true, type: String, default: ""},
      {namespace: "chat-helper", key: "timestamps", name: "Show Timestamps", scope: "client", config: true, type: Boolean, default: true},
      {namespace: "chat-helper", key: "secret", name: "GM Secret", scope: "world", config: true, type: Boolean, default: false},
      {namespace: "zeta-tools", key: "chatMessage", name: "Chat message roll card", scope: "client", config: true, type: Boolean, default: true},
      {namespace: "zeta-tools", key: "hidden", name: "Hidden", scope: "client", config: false, type: Boolean, default: true},
      {namespace: "midi-qol", key: "autoRoll", name: "Auto Roll Attack", scope: "world", config: true, type: Boolean, default: false},
      {namespace: "dae", key: "expiry", name: "Effect Expiry", scope: "world", config: true, type: Boolean, default: false}
    ],
    menus: [
      {namespace: "chat-helper", key: "presets", name: "Chat Presets", label: "Open", restricted: false}
    ],
    keybindings: [
      {namespace: "keys-only", action: "toggle", name: "Toggle Overlay", editable: [{key: "KeyO"}], precedence: 1, order: 1},
      {namespace: "chat-helper", action: "focus", name: "Focus Chat", editable: [{key: "KeyC", modifiers: ["Shift"]}], precedence: 1, order: 2}
    ]
  });
}

test("source arrangement lists core, system, then modules by title, hiding sections empty for the mode", () => {
  const catalog = createOutlineCatalog(true);
  const outline = buildPageOutline(catalog, {mode: "settings", arrangement: "source"});

  assert.equal(outline.groups.length, 1);
  assert.equal(outline.groups[0].kind, "all");
  assert.deepEqual(outline.sections.map(s => s.id), ["core", "dnd5e", "chat-helper", "dae", "midi-qol", "zeta-tools"]);
  assert.deepEqual(outline.groups[0].sectionIds, outline.sections.map(s => s.id));

  const chat = outline.sections.find(s => s.id === "chat-helper");
  assert.deepEqual(chat?.settingIds, ["chat-helper.whisperColor", "chat-helper.timestamps", "chat-helper.secret"], "registration order is kept");
  assert.deepEqual(chat?.menuIds, ["chat-helper.presets"]);
  assert.deepEqual(chat?.keybindingIds, ["chat-helper.focus"], "settings sections still know their keybindings");
  assert.deepEqual(outline.sections.find(s => s.id === "zeta-tools")?.settingIds, ["zeta-tools.chatMessage"], "config:false settings are not shown");

  const keys = buildPageOutline(catalog, {mode: "keybindings", arrangement: "source"});
  assert.deepEqual(keys.sections.map(s => s.id), ["chat-helper", "keys-only"], "keybinding page only lists sections with keybindings");

  const player = buildPageOutline(createOutlineCatalog(false), {mode: "settings", arrangement: "source"});
  assert.equal(player.sections.some(s => s.id === "dnd5e" || s.id === "midi-qol" || s.id === "dae"), false, "world-only sections are hidden for players");
  assert.deepEqual(player.sections.find(s => s.id === "chat-helper")?.settingIds, ["chat-helper.whisperColor", "chat-helper.timestamps"]);
});

test("domain arrangement keeps each module together and splits only core and the system by entry", () => {
  const catalog = createOutlineCatalog(true);
  const outline = buildPageOutline(catalog, {mode: "settings", arrangement: "domain"});

  for (const ns of ["chat-helper", "zeta-tools", "midi-qol", "dae"]) {
    assert.equal(outline.sections.filter(s => s.namespace === ns).length, 1, `${ns} appears exactly once`);
  }

  const coreParts = outline.sections.filter(s => s.namespace === "core");
  assert.deepEqual(coreParts.map(s => s.id).sort(), ["core@chat-rolls", "core@ui-layout"]);
  for (const part of coreParts) {
    assert.equal(part.domainPart, part.groupId);
    for (const id of part.settingIds) assert.equal(catalog.settings.get(id)?.domainId, part.domainPart);
  }
  assert.deepEqual(outline.sections.find(s => s.id === "core@chat-rolls")?.settingIds, ["core.chatBubbles"]);

  const chat = outline.sections.find(s => s.namespace === "chat-helper");
  assert.equal(chat?.groupId, "chat-rolls", "namespace hint plus entry votes put the chat module in chat & rolls");
  assert.equal(chat?.domainPart, null);

  // Group headings follow the builtin domain order with "other" last, and every section is listed once.
  const order = outline.groups.map(g => g.id);
  assert.ok(order.indexOf("ui-layout") < order.indexOf("chat-rolls"));
  if (order.includes("other")) assert.equal(order.at(-1), "other");
  assert.deepEqual(outline.groups.flatMap(g => g.sectionIds), outline.sections.map(s => s.id));
});

test("module domain votes, user overrides, custom groups, and invalid overrides", () => {
  const catalog = createOutlineCatalog(true);

  // Each module's domain is the most common domain of its own entries.
  const auto = resolveModuleDomains(catalog);
  for (const source of catalog.sourcesList) {
    if (source.kind !== "module") continue;
    const votes = new Map();
    for (const item of [...catalog.settingsList, ...catalog.menusList, ...catalog.keybindingsList]) {
      if (item.namespace === source.id && item.domainId !== "other") votes.set(item.domainId, (votes.get(item.domainId) ?? 0) + 1);
    }
    const top = Math.max(0, ...votes.values());
    const winners = [...votes.entries()].filter(([, count]) => count === top).map(([id]) => id);
    if (winners.length) assert.ok(winners.includes(auto.get(source.id)), `${source.id} joins one of its most common domains`);
    else assert.equal(auto.get(source.id), "other");
  }
  assert.equal(auto.has("core"), false, "core is split, never assigned");
  assert.equal(auto.has("dnd5e"), false, "the system is split, never assigned");

  // Overrides: builtin domain, custom group, and a stale value that no longer exists.
  const customGroups = [{id: "session", name: "Session Prep"}];
  const resolved = resolveModuleDomains(catalog, {
    moduleDomains: {"chat-helper": "audio-visuals", "zeta-tools": "custom:session", "midi-qol": "custom:deleted"},
    customGroups
  });
  assert.equal(resolved.get("chat-helper"), "audio-visuals");
  assert.equal(resolved.get("zeta-tools"), "custom:session");
  assert.equal(resolved.get("midi-qol"), auto.get("midi-qol"), "an override to a deleted group falls back to votes");

  const outline = buildPageOutline(catalog, {
    mode: "settings",
    arrangement: "domain",
    moduleDomains: {"zeta-tools": "custom:session"},
    customGroups
  });
  const custom = outline.groups.find(g => g.id === "custom:session");
  assert.equal(custom?.kind, "custom");
  assert.equal(custom?.label, "Session Prep");
  assert.deepEqual(custom?.sectionIds, ["zeta-tools"]);
  assert.equal(outline.groups.some(g => g.kind === "custom" && g.sectionIds.length === 0), false, "empty custom groups are omitted");
});

test("ecosystem arrangement nests extensions under their main module and lists each module once", () => {
  const catalog = createOutlineCatalog(true);
  const outline = buildPageOutline(catalog, {mode: "settings", arrangement: "ecosystem"});
  const ids = outline.sections.map(s => s.id);
  assert.equal(new Set(ids).size, ids.length, "no section is repeated");
  assert.deepEqual(ids.slice().sort(), ["chat-helper", "core", "dae", "dnd5e", "midi-qol", "zeta-tools"]);

  const midiGroup = outline.groups.find(g => g.sectionIds.includes("midi-qol"));
  assert.ok(midiGroup?.sectionIds.includes("dae"), "extension shares its main module's group");
  assert.equal(outline.sections.find(s => s.id === "dae")?.depth, 1);
  assert.equal(outline.groups.find(g => g.sectionIds.includes("core"))?.labelKey, "CONFIGLENS.Ecosystem.CoreSystem");
});

test("arrangement and custom group id normalization", () => {
  assert.equal(normalizeArrangement("domain"), "domain");
  assert.equal(normalizeArrangement("ecosystem"), "ecosystem");
  assert.equal(normalizeArrangement("domains"), "source", "unknown values from old preferences fall back to source");
  assert.equal(normalizeArrangement(undefined), "source");
  assert.equal(normalizeCustomGroupId("abc"), "custom:abc");
  assert.equal(normalizeCustomGroupId("custom:abc"), "custom:abc");
  assert.equal(normalizeCustomGroupId("  "), "");
});
