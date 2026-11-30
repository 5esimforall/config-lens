import test from "node:test";
import assert from "node:assert/strict";

import {
  deepClone,
  DEFAULT_PROTECTED_KEYS,
  MODIFIER_ORDER,
  addEditableKeybinding,
  areKeybindingListsEqual,
  clearChangePlan,
  comboSignature,
  createChangePlan,
  deepEqual,
  formatKeybindingCombo,
  formatKeybindingList,
  formatSettingValue,
  getEffectiveKeybindings,
  getEffectiveSettingValue,
  hasPendingChanges,
  mergeEffectiveKeybindings,
  normalizeKeybindingCombo,
  normalizeKeybindingCombos,
  normalizeModifiers,
  reconcileChangePlan,
  recordRecentChanges,
  removeDraftEntry,
  removeEditableKeybinding,
  replaceEditableKeybinding,
  revertDraftToCurrent,
  stageKeybindingChange,
  stageResetKeybindingToDefault,
  stageResetSettingToDefault,
  stageRollbackFromHistory,
  stageSettingChange,
  summarizeChangePlan,
  summarizeReloadImpact,
  validateKeybindingCombo,
  validateKeybindingList,
  validateSettingValue
} from "../module/scripts/change-plan.mjs";

/**
 * Helper to create a normalized SettingRecord fixture.
 * @param {Partial<import('../types/config-lens.d.ts').SettingRecord>} overrides
 * @returns {import('../types/config-lens.d.ts').SettingRecord}
 */
function makeSetting(overrides = {}) {
  const namespace = overrides.namespace ?? "mod-alpha";
  const key = overrides.key ?? "flag";
  return {
    kind: "setting",
    id: overrides.id ?? `${namespace}.${key}`,
    namespace,
    key,
    sourceKind: overrides.sourceKind ?? "module",
    sourceTitle: overrides.sourceTitle ?? "Alpha Module",
    name: overrides.name ?? "Alpha Flag",
    hint: overrides.hint ?? "",
    englishName: overrides.englishName ?? "Alpha Flag",
    englishHint: overrides.englishHint ?? "",
    scope: overrides.scope ?? "client",
    config: overrides.config ?? true,
    playerVisible: overrides.playerVisible ?? (overrides.scope !== "world"),
    editable: overrides.editable ?? true,
    controlKind: overrides.controlKind ?? "boolean",
    valueType: overrides.valueType ?? "boolean",
    choices: overrides.choices ?? null,
    range: overrides.range ?? null,
    filePicker: overrides.filePicker ?? null,
    defaultValue: overrides.defaultValue !== undefined ? overrides.defaultValue : false,
    currentValue: overrides.currentValue !== undefined ? overrides.currentValue : false,
    isModified: overrides.isModified ?? false,
    requiresReload: overrides.requiresReload ?? false,
    domainId: overrides.domainId ?? "other",
    customGroupIds: overrides.customGroupIds ?? [],
    starred: overrides.starred ?? false,
    nullable: overrides.nullable ?? false,
    integer: overrides.integer ?? false
  };
}

/**
 * Helper to create a normalized KeybindingRecord fixture.
 * @param {Partial<import('../types/config-lens.d.ts').KeybindingRecord>} overrides
 * @returns {import('../types/config-lens.d.ts').KeybindingRecord}
 */
function makeKeybinding(overrides = {}) {
  const namespace = overrides.namespace ?? "mod-alpha";
  const action = overrides.action ?? "togglePanel";
  const uneditable = overrides.uneditable ?? [];
  const defaultEditable = overrides.defaultEditable ?? [{ key: "KeyP", modifiers: ["Control"] }];
  const currentEditable = overrides.currentEditable ?? defaultEditable;
  return {
    kind: "keybinding",
    id: overrides.id ?? `${namespace}.${action}`,
    namespace,
    action,
    sourceKind: overrides.sourceKind ?? "module",
    sourceTitle: overrides.sourceTitle ?? "Alpha Module",
    name: overrides.name ?? "Toggle Panel",
    hint: overrides.hint ?? "",
    englishName: overrides.englishName ?? "Toggle Panel",
    englishHint: overrides.englishHint ?? "",
    restricted: overrides.restricted ?? false,
    playerVisible: overrides.playerVisible ?? !(overrides.restricted ?? false),
    repeat: overrides.repeat ?? false,
    precedence: overrides.precedence ?? 0,
    precedenceLabel: overrides.precedenceLabel ?? "normal",
    order: overrides.order ?? 1,
    reservedModifiers: overrides.reservedModifiers ?? [],
    uneditable,
    defaultEditable,
    currentEditable,
    effectiveBindings: [...uneditable, ...currentEditable],
    isModified: overrides.isModified ?? false,
    isUnbound: overrides.isUnbound ?? false,
    hasUneditable: overrides.hasUneditable ?? uneditable.length > 0,
    conflictKeys: overrides.conflictKeys ?? [],
    hasConflict: overrides.hasConflict ?? false,
    domainId: overrides.domainId ?? "ui-layout",
    customGroupIds: overrides.customGroupIds ?? [],
    starred: overrides.starred ?? false
  };
}

test("setting validation: numeric min, max, step, integer, and string coercion", () => {
  const slider = makeSetting({
    key: "opacity",
    controlKind: "range",
    valueType: "number",
    defaultValue: 0.5,
    currentValue: 0.5,
    range: { min: 0.1, max: 1.0, step: 0.1, integer: false }
  });

  // Floating-point step alignment should handle IEEE-754 cleanly (0.1 + 0.2 = 0.30000000000000004).
  const okFloat = validateSettingValue(slider, "0.3");
  assert.equal(okFloat.ok, true);
  assert.equal(okFloat.value, 0.3);

  const below = validateSettingValue(slider, 0.0);
  assert.equal(below.ok, false);
  assert.equal(below.issues[0].code, "below_min");

  const above = validateSettingValue(slider, 1.5);
  assert.equal(above.ok, false);
  assert.equal(above.issues[0].code, "above_max");

  const badStep = validateSettingValue(slider, 0.35);
  assert.equal(badStep.ok, false);
  assert.equal(badStep.issues[0].code, "invalid_step");

  const intSetting = makeSetting({
    key: "maxItems",
    controlKind: "number",
    valueType: "number",
    integer: true,
    defaultValue: 10,
    currentValue: 10,
    range: { min: 1, max: 20, step: 1, integer: true }
  });
  const nonInt = validateSettingValue(intSetting, 4.5);
  assert.equal(nonInt.ok, false);
  assert.ok(nonInt.issues.some((i) => i.code === "must_be_integer"));

  // Coercion safety: reject booleans, empty strings, NaN, Infinity, objects.
  for (const bad of [true, false, "", "   ", "abc", Number.NaN, Number.POSITIVE_INFINITY, {}, []]) {
    const res = validateSettingValue(intSetting, bad);
    assert.equal(res.ok, false, `Expected numeric rejection for ${String(bad)}`);
    assert.equal(res.issues[0].code, "invalid_number");
  }
});

test("setting validation: choices, JSON text, colors, booleans, strings, and nullable", () => {
  const selectSetting = makeSetting({
    key: "theme",
    controlKind: "select",
    valueType: "string",
    choices: [
      { value: "dark", label: "Dark", englishLabel: "Dark" },
      { value: "light", label: "Light", englishLabel: "Light" }
    ],
    defaultValue: "dark",
    currentValue: "dark"
  });
  assert.deepEqual(validateSettingValue(selectSetting, "light"), { ok: true, value: "light", issues: [] });
  const badChoice = validateSettingValue(selectSetting, "solarized");
  assert.equal(badChoice.ok, false);
  assert.equal(badChoice.issues[0].code, "invalid_choice");
  assert.equal(formatSettingValue("light", selectSetting), "Light");

  const numericSelect = makeSetting({
    key: "tier",
    controlKind: "select",
    valueType: "number",
    choices: [
      { value: "1", label: "Low", englishLabel: "Low" },
      { value: "2", label: "High", englishLabel: "High" }
    ],
    defaultValue: 1,
    currentValue: 1
  });
  const okNumChoice = validateSettingValue(numericSelect, "2");
  assert.equal(okNumChoice.ok, true);
  assert.equal(okNumChoice.value, 2);

  const jsonObjectSetting = makeSetting({
    key: "rules",
    controlKind: "json",
    valueType: "object",
    defaultValue: {},
    currentValue: {}
  });
  const okJson = validateSettingValue(jsonObjectSetting, '{"enabled": true, "count": 3}');
  assert.equal(okJson.ok, true);
  assert.deepEqual(okJson.value, { enabled: true, count: 3 });

  const malformedJson = validateSettingValue(jsonObjectSetting, "{bad json");
  assert.equal(malformedJson.ok, false);
  assert.equal(malformedJson.issues[0].code, "invalid_json");

  const wrongJsonShape = validateSettingValue(jsonObjectSetting, "[1, 2, 3]");
  assert.equal(wrongJsonShape.ok, false);
  assert.equal(wrongJsonShape.issues[0].code, "expected_object");

  const jsonArraySetting = makeSetting({
    key: "tags",
    controlKind: "json",
    valueType: "array",
    defaultValue: [],
    currentValue: []
  });
  assert.equal(validateSettingValue(jsonArraySetting, '{"a":1}').issues[0].code, "expected_array");
  assert.equal(validateSettingValue(jsonArraySetting, '["a","b"]').ok, true);

  const colorSetting = makeSetting({
    key: "accent",
    controlKind: "color",
    valueType: "string",
    defaultValue: "#ff00aa",
    currentValue: "#ff00aa"
  });
  assert.equal(validateSettingValue(colorSetting, "#112233").ok, true);
  assert.equal(validateSettingValue(colorSetting, "not-a-color").issues[0].code, "invalid_color");

  const stringSetting = makeSetting({
    key: "prefix",
    controlKind: "text",
    valueType: "string",
    defaultValue: "hello",
    currentValue: "hello"
  });
  // Coercion safety: non-string values must be rejected rather than stringified to "[object Object]".
  assert.equal(validateSettingValue(stringSetting, { a: 1 }).issues[0].code, "invalid_string");
  assert.equal(validateSettingValue(stringSetting, 123).issues[0].code, "invalid_string");
  assert.equal(validateSettingValue(stringSetting, null).issues[0].code, "required");

  const nullableNumber = makeSetting({
    key: "optionalLimit",
    controlKind: "number",
    valueType: "number",
    nullable: true,
    defaultValue: null,
    currentValue: null
  });
  assert.deepEqual(validateSettingValue(nullableNumber, null), { ok: true, value: null, issues: [] });
  assert.deepEqual(validateSettingValue(nullableNumber, ""), { ok: true, value: null, issues: [] });

  const boolSetting = makeSetting({
    key: "toggle",
    controlKind: "boolean",
    valueType: "boolean"
  });
  assert.equal(validateSettingValue(boolSetting, "true").value, true);
  assert.equal(validateSettingValue(boolSetting, "yes").issues[0].code, "invalid_boolean");
});

test("keybinding validation: protected keys, standalone modifiers, reservedModifiers, uneditable immutability, modifier normalization", () => {
  // Modifier normalization & deduplication.
  assert.deepEqual(normalizeModifiers(["SHIFT", "ctrl", "Shift", "ALT", "ControlLeft"]), ["Control", "Alt", "Shift"]);
  assert.deepEqual(MODIFIER_ORDER, ["Control", "Alt", "Shift", "Meta"]);

  // Default Foundry PROTECTED_KEYS rejected.
  for (const key of DEFAULT_PROTECTED_KEYS) {
    const res = validateKeybindingCombo({ key, modifiers: [] });
    assert.equal(res.ok, false, `Expected default protected key ${key} to be rejected`);
    assert.equal(res.issues[0].code, "protected_key");
  }

  // Custom configured PROTECTED_KEYS (e.g., Escape, Tab) rejected.
  const escRes = validateKeybindingCombo({ key: "Escape", modifiers: [] }, { protectedKeys: ["Escape", "Tab"] });
  assert.equal(escRes.ok, false);
  assert.equal(escRes.issues[0].code, "protected_key");

  const tabRes = validateKeybindingCombo({ key: "Tab", modifiers: ["Control"] }, { protectedKeys: ["Escape", "Tab"] });
  assert.equal(tabRes.ok, false);
  assert.equal(tabRes.issues[0].code, "protected_key");

  // Standalone Meta/OS/Shift/Control/Alt keys ALWAYS rejected even if protectedKeys is empty.
  for (const modKey of ["Meta", "MetaLeft", "OSLeft", "OsRight", "ControlLeft", "ShiftLeft", "AltRight"]) {
    const res = validateKeybindingCombo({ key: modKey, modifiers: [] }, { protectedKeys: [] });
    assert.equal(res.ok, false, `Expected standalone modifier ${modKey} to be rejected`);
    assert.equal(res.issues[0].code, "modifier_only_key");
  }

  // Reserved modifiers rejected (normalizing uppercase Foundry tokens).
  const reservedRes = validateKeybindingCombo(
    { key: "KeyG", modifiers: ["ALT", "Shift"] },
    { reservedModifiers: ["Alt"] }
  );
  assert.equal(reservedRes.ok, false);
  assert.equal(reservedRes.issues[0].code, "reserved_modifier");

  // Unknown modifiers rejected.
  const unknownModRes = validateKeybindingCombo({ key: "KeyG", modifiers: ["HyperSpace"] });
  assert.equal(unknownModRes.ok, false);
  assert.equal(unknownModRes.issues[0].code, "invalid_modifier");

  // Uneditable bindings preserved immutably and duplicates rejected.
  const uneditable = Object.freeze([Object.freeze({ key: "KeyE", modifiers: Object.freeze(["Control"]) })]);
  const dupUneditable = validateKeybindingCombo(
    { key: "KeyE", modifiers: ["CONTROL", "ctrl"] },
    { uneditable: /** @type {any} */ (uneditable) }
  );
  assert.equal(dupUneditable.ok, false);
  assert.equal(dupUneditable.issues[0].code, "duplicates_uneditable");

  // Deduplication & canonicalization in validateKeybindingList.
  const listRes = validateKeybindingList(
    [
      { key: "KeyK", modifiers: ["SHIFT", "Control", "shift"] },
      { key: "KeyK", modifiers: ["CONTROL", "Shift"] },
      { key: "KeyL", modifiers: [] }
    ],
    { uneditable: /** @type {any} */ (uneditable) }
  );
  assert.equal(listRes.ok, true);
  assert.deepEqual(listRes.value, [
    { key: "KeyK", modifiers: ["Control", "Shift"] },
    { key: "KeyL", modifiers: [] }
  ]);

  // mergeEffectiveKeybindings always preserves uneditable bindings immutably.
  const merged = mergeEffectiveKeybindings(/** @type {any} */ (uneditable), []);
  assert.deepEqual(merged, [{ key: "KeyE", modifiers: ["Control"] }]);
  merged[0].modifiers.push("Alt");
  assert.deepEqual(uneditable[0].modifiers, ["Control"]);

  // Action-level add/replace/remove helpers never mutate uneditable bindings.
  const kbRecord = makeKeybinding({
    uneditable: [{ key: "KeyE", modifiers: ["Control"] }],
    reservedModifiers: ["Alt"]
  });
  const added = addEditableKeybinding(kbRecord, kbRecord.currentEditable, { key: "KeyM", modifiers: ["Shift"] });
  assert.equal(added.ok, true);
  assert.equal(added.value?.length, 2);

  const replaced = replaceEditableKeybinding(kbRecord, added.value ?? [], 1, { key: "KeyN", modifiers: [] });
  assert.equal(replaced.ok, true);
  assert.equal(comboSignature(replaced.value?.[1] ?? { key: "", modifiers: [] }), "KeyN");

  const removed = removeEditableKeybinding(replaced.value ?? [], 0);
  assert.deepEqual(removed, [{ key: "KeyN", modifiers: [] }]);
  assert.deepEqual(kbRecord.uneditable, [{ key: "KeyE", modifiers: ["Control"] }]);

  assert.equal(formatKeybindingCombo({ key: "KeyA", modifiers: ["Shift", "Control"] }), "Ctrl + Shift + A");
  assert.equal(formatKeybindingList([]), "—");
});

test("unified change plan: staging, auto-pruning no-op edits, reset-to-default, undo, clear, and reload separation", () => {
  const worldReloadSetting = makeSetting({
    id: "core.gridSize",
    namespace: "core",
    key: "gridSize",
    sourceTitle: "Core",
    name: "Grid Size",
    scope: "world",
    controlKind: "number",
    valueType: "number",
    defaultValue: 100,
    currentValue: 100,
    requiresReload: true
  });
  const clientReloadSetting = makeSetting({
    id: "mod-alpha.shaderQuality",
    namespace: "mod-alpha",
    key: "shaderQuality",
    name: "Shader Quality",
    scope: "client",
    controlKind: "select",
    valueType: "string",
    choices: [
      { value: "low", label: "Low", englishLabel: "Low" },
      { value: "high", label: "High", englishLabel: "High" }
    ],
    defaultValue: "low",
    currentValue: "high",
    isModified: true,
    requiresReload: true
  });
  const instantUserSetting = makeSetting({
    id: "mod-alpha.soundVolume",
    namespace: "mod-alpha",
    key: "soundVolume",
    name: "Sound Volume",
    scope: "user",
    controlKind: "number",
    valueType: "number",
    defaultValue: 0.8,
    currentValue: 0.5,
    isModified: true,
    requiresReload: false
  });
  const keybinding = makeKeybinding({
    id: "mod-alpha.openHud",
    namespace: "mod-alpha",
    action: "openHud",
    name: "Open HUD",
    defaultEditable: [{ key: "KeyH", modifiers: [] }],
    currentEditable: [{ key: "KeyJ", modifiers: ["Shift"] }],
    isModified: true
  });

  let plan = createChangePlan();
  assert.equal(hasPendingChanges(plan), false);

  // Stage world setting edit.
  const r1 = stageSettingChange(plan, worldReloadSetting, 150);
  assert.equal(r1.staged, true);
  assert.equal(r1.pruned, false);
  plan = r1.plan;
  assert.equal(getEffectiveSettingValue(plan, worldReloadSetting), 150);

  // Auto-prune when changed back to committed currentValue.
  const r1Back = stageSettingChange(plan, worldReloadSetting, 100);
  assert.equal(r1Back.staged, false);
  assert.equal(r1Back.pruned, true);
  assert.equal(hasPendingChanges(r1Back.plan), false);

  // Stage world reload, client reload, instant user setting, and keybinding edit.
  plan = stageSettingChange(plan, clientReloadSetting, "low").plan;
  plan = stageSettingChange(plan, instantUserSetting, 0.9).plan;
  const kbRes = stageKeybindingChange(plan, keybinding, [{ key: "KeyK", modifiers: ["CONTROL", "Shift"] }]);
  assert.equal(kbRes.staged, true);
  plan = kbRes.plan;

  const summary = summarizeChangePlan(plan);
  assert.equal(summary.settingCount, 3);
  assert.equal(summary.keybindingCount, 1);
  assert.equal(summary.totalCount, 4);

  // Reload impact: distinguishes world vs client, excludes non-reload settings and keybindings.
  assert.equal(summary.reload.required, true);
  assert.equal(summary.reload.worldReloadRequired, true);
  assert.equal(summary.reload.clientReloadRequired, true);
  assert.deepEqual(summary.reload.worldEntries.map((e) => e.id), ["core.gridSize"]);
  assert.deepEqual(summary.reload.clientEntries.map((e) => e.id), ["mod-alpha.shaderQuality"]);
  assert.equal(summary.reload.allEntries.length, 2);

  // Keybindings NEVER require reload.
  const kbDraft = summary.entries.find((e) => e.kind === "keybinding");
  assert.ok(kbDraft);
  assert.equal(kbDraft.requiresReload, false);
  assert.equal(kbDraft.scope, "client");
  assert.equal(kbDraft.beforeDisplay, "Shift + J");
  assert.equal(kbDraft.afterDisplay, "Ctrl + Shift + K");

  // One-click reset-to-default stages default when modified...
  const resetInstant = stageResetSettingToDefault(plan, instantUserSetting);
  assert.equal(resetInstant.staged, true);
  assert.equal(resetInstant.plan.settings.get(instantUserSetting.id)?.isResetToDefault, true);
  assert.equal(resetInstant.plan.settings.get(instantUserSetting.id)?.afterValue, 0.8);

  // ...and auto-prunes draft when committed value is ALREADY default!
  const resetWorld = stageResetSettingToDefault(resetInstant.plan, worldReloadSetting);
  assert.equal(resetWorld.staged, false);
  assert.equal(resetWorld.pruned, true);
  assert.equal(resetWorld.plan.settings.has(worldReloadSetting.id), false);

  // Reset keybinding to default stages defaultEditable.
  const resetKb = stageResetKeybindingToDefault(resetWorld.plan, keybinding);
  assert.equal(resetKb.staged, true);
  assert.equal(resetKb.plan.keybindings.get(keybinding.id)?.isResetToDefault, true);
  assert.deepEqual(getEffectiveKeybindings(resetKb.plan, keybinding), [{ key: "KeyH", modifiers: [] }]);

  // Auto-prune keybinding draft when reverted to currentEditable (even with reordered modifiers).
  const kbRevert = stageKeybindingChange(resetKb.plan, keybinding, [{ key: "KeyJ", modifiers: ["SHIFT"] }]);
  assert.equal(kbRevert.staged, false);
  assert.equal(kbRevert.pruned, true);
  assert.equal(kbRevert.plan.keybindings.size, 0);

  // Remove single draft entry & revert alias.
  const afterUndo = removeDraftEntry(kbRevert.plan, "setting", clientReloadSetting.id);
  assert.equal(afterUndo.settings.has(clientReloadSetting.id), false);
  const reloadAfterUndo = summarizeReloadImpact(afterUndo);
  assert.equal(reloadAfterUndo.required, false);

  const afterRevert = revertDraftToCurrent(afterUndo, "setting", instantUserSetting.id);
  assert.equal(hasPendingChanges(afterRevert), false);

  // Clear plan.
  const cleared = clearChangePlan();
  assert.equal(hasPendingChanges(cleared), false);

  // Non-editable setting and restricted keybinding (for player) rejected.
  const lockedWorld = makeSetting({ id: "core.locked", scope: "world", editable: false });
  const deniedSetting = stageSettingChange(cleared, lockedWorld, true);
  assert.equal(deniedSetting.validation.ok, false);
  assert.equal(deniedSetting.validation.issues[0].code, "setting_not_editable");

  const restrictedKb = makeKeybinding({ id: "core.gmPause", restricted: true });
  const deniedKb = stageKeybindingChange(cleared, restrictedKb, [{ key: "Space", modifiers: [] }], { isGM: false });
  assert.equal(deniedKb.validation.ok, false);
  assert.equal(deniedKb.validation.issues[0].code, "keybinding_restricted");
});

test("reconcileChangePlan drops committed/unregistered entries and updates live before values", () => {
  const s1 = makeSetting({ id: "m.a", key: "a", currentValue: false, defaultValue: false });
  const s2 = makeSetting({ id: "m.b", key: "b", currentValue: "x", defaultValue: "x", controlKind: "text", valueType: "string" });
  const kb = makeKeybinding({ id: "m.act", action: "act", currentEditable: [{ key: "KeyA", modifiers: [] }] });

  let plan = createChangePlan();
  plan = stageSettingChange(plan, s1, true).plan;
  plan = stageSettingChange(plan, s2, "y").plan;
  plan = stageKeybindingChange(plan, kb, [{ key: "KeyB", modifiers: [] }]).plan;

  // Simulate s1 now committed as true, s2 changed externally to "z", kb removed.
  const refreshedCatalog = {
    settings: new Map([
      ["m.a", makeSetting({ id: "m.a", key: "a", currentValue: true, defaultValue: false })],
      ["m.b", makeSetting({ id: "m.b", key: "b", currentValue: "z", defaultValue: "x", controlKind: "text", valueType: "string" })]
    ]),
    keybindings: new Map()
  };

  const reconciled = reconcileChangePlan(plan, refreshedCatalog);
  assert.equal(reconciled.settings.has("m.a"), false);
  assert.equal(reconciled.settings.get("m.b")?.beforeValue, "z");
  assert.equal(reconciled.settings.get("m.b")?.afterValue, "y");
  assert.equal(reconciled.keybindings.size, 0);
});

test("recent change history ring buffer & one-click rollback staging with permission guard", () => {
  const s1 = makeSetting({ id: "m.one", key: "one", name: "One", scope: "client", currentValue: false, defaultValue: false });
  const s2 = makeSetting({ id: "m.two", key: "two", name: "Two", scope: "world", currentValue: false, defaultValue: false });
  const kb = makeKeybinding({
    id: "m.act",
    action: "act",
    name: "Act",
    currentEditable: [{ key: "KeyA", modifiers: [] }]
  });

  let plan = createChangePlan();
  plan = stageSettingChange(plan, s1, true).plan;
  plan = stageSettingChange(plan, s2, true).plan;
  plan = stageKeybindingChange(plan, kb, [{ key: "KeyB", modifiers: ["Control"] }]).plan;
  const summary = summarizeChangePlan(plan);

  // Cap at 2 entries to verify ring-buffer eviction.
  const history = recordRecentChanges([], summary.entries, { limit: 2, timestamp: 1000 });
  assert.equal(history.length, 2);
  assert.ok(history[0].timestamp > history[1].timestamp);

  // Full history without eviction for rollback tests.
  const fullHistory = recordRecentChanges([], summary.entries, { limit: 10, timestamp: 2000 });
  assert.equal(fullHistory.length, 3);

  // Live catalog after apply (values are now the afterValues).
  const gmCatalog = {
    isGM: true,
    settings: new Map([
      ["m.one", makeSetting({ id: "m.one", key: "one", scope: "client", currentValue: true })],
      ["m.two", makeSetting({ id: "m.two", key: "two", scope: "world", currentValue: true })]
    ]),
    allSettings: new Map([
      ["m.one", makeSetting({ id: "m.one", key: "one", scope: "client", currentValue: true })],
      ["m.two", makeSetting({ id: "m.two", key: "two", scope: "world", currentValue: true })]
    ]),
    keybindings: new Map([
      ["m.act", makeKeybinding({ id: "m.act", action: "act", currentEditable: [{ key: "KeyB", modifiers: ["Control"] }] })]
    ]),
    allKeybindings: new Map([
      ["m.act", makeKeybinding({ id: "m.act", action: "act", currentEditable: [{ key: "KeyB", modifiers: ["Control"] }] })]
    ])
  };

  const settingHist = fullHistory.find((r) => r.id === "m.one");
  const worldHist = fullHistory.find((r) => r.id === "m.two");
  const kbHist = fullHistory.find((r) => r.id === "m.act");
  assert.ok(settingHist && worldHist && kbHist);

  // Rollback setting & keybinding for GM.
  const rb1 = stageRollbackFromHistory(createChangePlan(), settingHist, gmCatalog);
  assert.equal(rb1.ok, true);
  assert.equal(rb1.staged, true);
  assert.equal(rb1.plan.settings.get("m.one")?.afterValue, false);

  const rbKb = stageRollbackFromHistory(rb1.plan, kbHist, gmCatalog);
  assert.equal(rbKb.ok, true);
  assert.equal(rbKb.staged, true);
  assert.deepEqual(rbKb.plan.keybindings.get("m.act")?.afterValue, [{ key: "KeyA", modifiers: [] }]);

  // Non-GM cannot rollback a world setting.
  const playerCatalog = {
    isGM: false,
    settings: new Map([["m.one", makeSetting({ id: "m.one", key: "one", scope: "client", currentValue: true })]]),
    allSettings: gmCatalog.allSettings,
    keybindings: gmCatalog.keybindings,
    allKeybindings: gmCatalog.allKeybindings
  };
  const deniedRb = stageRollbackFromHistory(createChangePlan(), worldHist, playerCatalog);
  assert.equal(deniedRb.ok, false);
  assert.equal(deniedRb.reasonCode, "forbidden");
  assert.equal(hasPendingChanges(deniedRb.plan), false);

  // Deep equality sanity checks.
  assert.equal(deepEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }), true);
  assert.equal(deepEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 3 }] }), false);
  assert.equal(areKeybindingListsEqual([{ key: "KeyA", modifiers: ["Shift", "Control"] }], [{ key: "KeyA", modifiers: ["CONTROL", "SHIFT"] }]), true);
  assert.deepEqual(normalizeKeybindingCombo({ key: "KeyA", modifiers: ["ALT", "alt"] }), { key: "KeyA", modifiers: ["Alt"] });
  assert.equal(normalizeKeybindingCombos([{ key: "KeyA", modifiers: [] }, { key: "KeyA", modifiers: [] }]).length, 1);
});

test("deepClone keeps class instances and Sets so drafts compare by meaning", () => {
  class Color extends Number {}
  const color = new Color(0xffcd00);
  assert.equal(deepClone(color), color, "Color objects are kept as-is instead of becoming {}");
  const set = new Set(["acr", "ath"]);
  const cloned = deepClone(set);
  assert.ok(cloned instanceof Set);
  assert.notEqual(cloned, set);
  assert.deepEqual([...cloned], ["acr", "ath"]);

  // A Set-valued setting at its default stays clean, and an equivalent draft prunes itself.
  const setting = {
    id: "dnd5e.defaultSkills", namespace: "dnd5e", key: "defaultSkills", name: "Default Skills", sourceTitle: "D&D 5e",
    scope: "world", editable: true, controlKind: "json", valueType: "array", choices: null, range: null,
    nullable: false, integer: false, requiresReload: false, defaultValue: [], currentValue: new Set()
  };
  const staged = stageSettingChange(createChangePlan(), setting, "[]");
  assert.equal(staged.validation.ok, true);
  assert.equal(staged.plan.settings.size, 0, "[] equals the empty Set, so no draft is kept");
  assert.equal(formatSettingValue(new Set(["b", "a"]), setting), '["a","b"]');
});
