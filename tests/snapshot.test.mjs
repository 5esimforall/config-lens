import test from "node:test";
import assert from "node:assert/strict";

import { createChangePlan } from "../module/scripts/change-plan.mjs";
import {
  SNAPSHOT_SCHEMA_VERSION,
  buildOrphanCleanupPlan,
  buildSnapshot,
  buildSnapshotCommitList,
  buildSnapshotDiffPreview,
  createRestorePoint,
  detectOrphanedSettings,
  parseSnapshot,
  previewRestorePoint,
  pushRestorePoint,
  removeRestorePoint,
  serializeSnapshot,
  setAllSnapshotDiffSelections,
  stageSnapshotDiffSelection,
  toggleSnapshotDiffSelection
} from "../module/scripts/snapshot.mjs";

/**
 * Helper to create a normalized SettingRecord fixture.
 * @param {Partial<import('../types/config-lens.d.ts').SettingRecord>} overrides
 * @returns {import('../types/config-lens.d.ts').SettingRecord}
 */
function makeSetting(overrides = {}) {
  const namespace = overrides.namespace ?? "mod-a";
  const key = overrides.key ?? "opt";
  const scope = overrides.scope ?? "client";
  return {
    kind: "setting",
    id: overrides.id ?? `${namespace}.${key}`,
    namespace,
    key,
    sourceKind: overrides.sourceKind ?? (namespace === "core" ? "core" : "module"),
    sourceTitle: overrides.sourceTitle ?? namespace,
    name: overrides.name ?? key,
    hint: overrides.hint ?? "",
    englishName: overrides.englishName ?? key,
    englishHint: overrides.englishHint ?? "",
    scope,
    config: overrides.config ?? true,
    playerVisible: overrides.playerVisible ?? (scope !== "world" && (overrides.config ?? true)),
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
  const namespace = overrides.namespace ?? "mod-a";
  const action = overrides.action ?? "doThing";
  const restricted = overrides.restricted ?? false;
  const defaultEditable = overrides.defaultEditable ?? [{ key: "KeyT", modifiers: [] }];
  const currentEditable = overrides.currentEditable ?? defaultEditable;
  return {
    kind: "keybinding",
    id: overrides.id ?? `${namespace}.${action}`,
    namespace,
    action,
    sourceKind: overrides.sourceKind ?? "module",
    sourceTitle: overrides.sourceTitle ?? namespace,
    name: overrides.name ?? action,
    hint: overrides.hint ?? "",
    englishName: overrides.englishName ?? action,
    englishHint: overrides.englishHint ?? "",
    restricted,
    playerVisible: overrides.playerVisible ?? !restricted,
    repeat: overrides.repeat ?? false,
    precedence: overrides.precedence ?? 0,
    precedenceLabel: overrides.precedenceLabel ?? "normal",
    order: overrides.order ?? 1,
    reservedModifiers: overrides.reservedModifiers ?? [],
    uneditable: overrides.uneditable ?? [],
    defaultEditable,
    currentEditable,
    effectiveBindings: [...(overrides.uneditable ?? []), ...currentEditable],
    isModified: overrides.isModified ?? false,
    isUnbound: overrides.isUnbound ?? false,
    hasUneditable: overrides.hasUneditable ?? false,
    conflictKeys: overrides.conflictKeys ?? [],
    hasConflict: overrides.hasConflict ?? false,
    domainId: overrides.domainId ?? "ui-layout",
    customGroupIds: overrides.customGroupIds ?? [],
    starred: overrides.starred ?? false
  };
}

/**
 * Build a minimal catalog fixture for GM or Player.
 * @param {boolean} isGM
 */
function makeCatalog(isGM) {
  const allSettingsList = [
    makeSetting({
      id: "core.worldRule",
      namespace: "core",
      key: "worldRule",
      scope: "world",
      defaultValue: false,
      currentValue: true,
      isModified: true,
      requiresReload: true,
      editable: isGM
    }),
    makeSetting({
      id: "mod-a.userTheme",
      namespace: "mod-a",
      key: "userTheme",
      scope: "user",
      controlKind: "select",
      valueType: "string",
      choices: [
        { value: "dark", label: "Dark", englishLabel: "Dark" },
        { value: "light", label: "Light", englishLabel: "Light" }
      ],
      defaultValue: "dark",
      currentValue: "light",
      isModified: true
    }),
    makeSetting({
      id: "mod-b.volume",
      namespace: "mod-b",
      key: "volume",
      scope: "client",
      controlKind: "range",
      valueType: "number",
      range: { min: 0, max: 1, step: 0.1, integer: false },
      defaultValue: 0.5,
      currentValue: 0.5,
      isModified: false
    }),
    makeSetting({
      id: "config-lens.userPrefs",
      namespace: "config-lens",
      key: "userPrefs",
      scope: "user",
      config: false,
      playerVisible: false,
      defaultValue: {},
      currentValue: { starred: ["mod-a.userTheme"] }
    })
  ];

  const allKeybindingsList = [
    makeKeybinding({
      id: "mod-a.openSheet",
      namespace: "mod-a",
      action: "openSheet",
      restricted: false,
      reservedModifiers: ["Alt"],
      defaultEditable: [{ key: "KeyC", modifiers: [] }],
      currentEditable: [{ key: "KeyC", modifiers: ["Shift"] }],
      isModified: true
    }),
    makeKeybinding({
      id: "mod-b.gmTools",
      namespace: "mod-b",
      action: "gmTools",
      restricted: true,
      defaultEditable: [{ key: "KeyG", modifiers: ["Control"] }],
      currentEditable: [{ key: "KeyG", modifiers: ["Control"] }],
      isModified: false
    })
  ];

  const visibleSettings = allSettingsList.filter((s) => s.config && (isGM || s.playerVisible));
  const visibleKeybindings = allKeybindingsList.filter((kb) => isGM || kb.playerVisible);

  return {
    isGM,
    settings: new Map(visibleSettings.map((s) => [s.id, s])),
    settingsList: visibleSettings,
    allSettings: new Map(allSettingsList.map((s) => [s.id, s])),
    keybindings: new Map(visibleKeybindings.map((kb) => [kb.id, kb])),
    keybindingsList: visibleKeybindings,
    allKeybindings: new Map(allKeybindingsList.map((kb) => [kb.id, kb]))
  };
}

test("snapshot export: filters, modified-only, keybindings toggle, and strict GM Player Recommended Preset", () => {
  const gmCatalog = makeCatalog(true);

  // Full export includes world/user/client configurable settings + keybindings, excludes hidden config:false settings.
  const full = buildSnapshot(gmCatalog, {
    worldId: "campaign-1",
    systemId: "dnd5e",
    label: "Full Backup",
    createdAt: "2026-11-30T00:00:00.000Z"
  });
  assert.equal(full.schemaVersion, SNAPSHOT_SCHEMA_VERSION);
  assert.equal(full.producer, "config-lens");
  assert.equal(full.worldId, "campaign-1");
  assert.equal(full.systemId, "dnd5e");
  assert.equal(full.label, "Full Backup");
  assert.deepEqual(Object.keys(full.settings), ["core.worldRule", "mod-a.userTheme", "mod-b.volume"]);
  assert.equal(Object.hasOwn(full.settings, "config-lens.userPrefs"), false);
  assert.deepEqual(Object.keys(full.keybindings), ["mod-a.openSheet", "mod-b.gmTools"]);

  // Module filter + disable keybindings.
  const modOnly = buildSnapshot(gmCatalog, {
    preset: "modules",
    modules: ["mod-a"],
    includeKeybindings: false
  });
  assert.deepEqual(Object.keys(modOnly.settings), ["mod-a.userTheme"]);
  assert.deepEqual(Object.keys(modOnly.keybindings), []);

  // Modified-only filter.
  const modified = buildSnapshot(gmCatalog, { preset: "modified" });
  assert.deepEqual(Object.keys(modified.settings), ["core.worldRule", "mod-a.userTheme"]);
  assert.deepEqual(Object.keys(modified.keybindings), ["mod-a.openSheet"]);

  // Scope filter (world only -> no client keybindings by default).
  const worldOnly = buildSnapshot(gmCatalog, { preset: "scopes", scopes: ["world"] });
  assert.deepEqual(Object.keys(worldOnly.settings), ["core.worldRule"]);
  assert.deepEqual(Object.keys(worldOnly.keybindings), []);

  // GM "Player Recommended Preset": strictly excludes world settings AND restricted keybindings,
  // even if someone passes scopes: ["world", "client", "user"].
  const playerPreset = buildSnapshot(gmCatalog, {
    preset: "player-preset",
    scopes: ["world", "user", "client"],
    includeKeybindings: true
  });
  assert.deepEqual(playerPreset.filters.scopes, ["user", "client"]);
  assert.deepEqual(Object.keys(playerPreset.settings), ["mod-a.userTheme", "mod-b.volume"]);
  assert.equal(Object.hasOwn(playerPreset.settings, "core.worldRule"), false);
  assert.deepEqual(Object.keys(playerPreset.keybindings), ["mod-a.openSheet"]);
  assert.equal(Object.hasOwn(playerPreset.keybindings, "mod-b.gmTools"), false);

  // Non-GM export can never include world settings or restricted keybindings.
  const playerCatalog = makeCatalog(false);
  const playerExport = buildSnapshot(playerCatalog, { preset: "all", scopes: ["world", "user", "client"] });
  assert.deepEqual(Object.keys(playerExport.settings), ["mod-a.userTheme", "mod-b.volume"]);
  assert.deepEqual(Object.keys(playerExport.keybindings), ["mod-a.openSheet"]);

  // Round-trip serialization & parsing succeeds cleanly.
  const parsed = parseSnapshot(serializeSnapshot(full));
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.snapshot?.settings, full.settings);
  assert.deepEqual(parsed.snapshot?.keybindings, full.keybindings);
});

test("snapshot parser: strict schema rejection for malformed JSON, unsupported versions, and invalid entries", () => {
  const empty = parseSnapshot("   ");
  assert.equal(empty.ok, false);
  assert.equal(empty.errors[0].code, "empty_input");

  const malformed = parseSnapshot("{ not valid json");
  assert.equal(malformed.ok, false);
  assert.equal(malformed.errors[0].code, "malformed_json");

  const arrayRoot = parseSnapshot("[]");
  assert.equal(arrayRoot.ok, false);
  assert.equal(arrayRoot.errors[0].code, "invalid_root");

  const missingVer = parseSnapshot({ settings: {} });
  assert.equal(missingVer.ok, false);
  assert.equal(missingVer.errors[0].code, "missing_schema_version");

  const futureVer = parseSnapshot({ schemaVersion: 2, settings: {} });
  assert.equal(futureVer.ok, false);
  assert.equal(futureVer.errors[0].code, "unsupported_schema_version");

  const wrongProducer = parseSnapshot({ schemaVersion: 1, producer: "other-tool", settings: {} });
  assert.equal(wrongProducer.ok, false);
  assert.equal(wrongProducer.errors[0].code, "invalid_producer");

  const missingPayload = parseSnapshot({ schemaVersion: 1 });
  assert.equal(missingPayload.ok, false);
  assert.equal(missingPayload.errors[0].code, "missing_payload");

  const badEntries = parseSnapshot({
    schemaVersion: 1,
    settings: {
      "noDotKey": { namespace: "noDot", key: "k", scope: "client", value: 1 },
      "mod-a.mismatch": { namespace: "mod-b", key: "mismatch", scope: "client", value: 1 },
      "mod-a.badScope": { namespace: "mod-a", key: "badScope", scope: "galactic", value: 1 },
      "mod-a.noVal": { namespace: "mod-a", key: "noVal", scope: "client" }
    },
    keybindings: {
      "mod-a.badKb": { namespace: "mod-a", action: "badKb", bindings: [{ key: "", modifiers: [123] }] }
    }
  });
  assert.equal(badEntries.ok, false);
  assert.equal(badEntries.errors.length, 5);
  assert.ok(badEntries.errors.some((e) => e.params?.reason === "malformed_id"));
  assert.ok(badEntries.errors.some((e) => e.params?.reason === "id_mismatch"));
  assert.ok(badEntries.errors.some((e) => e.params?.reason === "invalid_scope"));
  assert.ok(badEntries.errors.some((e) => e.params?.reason === "missing_value"));
  assert.ok(badEntries.errors.some((e) => e.params?.reason === "invalid_binding_shape"));
});

test("snapshot diff preview & selective apply: categorizes all 5 states and enforces non-GM permission boundary", () => {
  const incomingSnapshot = {
    schemaVersion: /** @type {const} */ (1),
    producer: /** @type {const} */ ("config-lens"),
    moduleVersion: "0.1.0",
    createdAt: "2026-11-30T00:00:00.000Z",
    worldId: "w1",
    systemId: "dnd5e",
    foundryVersion: "13.351",
    label: "Incoming",
    preset: /** @type {const} */ ("all"),
    filters: { modules: [], scopes: /** @type {any} */ (["world", "user", "client"]), modifiedOnly: false, includeKeybindings: true },
    settings: {
      // World setting (changed for GM, FORBIDDEN for player even if forged scope!)
      "core.worldRule": { namespace: "core", key: "worldRule", scope: /** @type {const} */ ("client"), value: false },
      // User setting changed ("light" -> "dark")
      "mod-a.userTheme": { namespace: "mod-a", key: "userTheme", scope: /** @type {const} */ ("user"), value: "dark" },
      // Client setting invalid (out of range 5.0 > 1.0)
      "mod-b.volume": { namespace: "mod-b", key: "volume", scope: /** @type {const} */ ("client"), value: 5.0 },
      // Hidden internal setting -> forbidden even for GM!
      "config-lens.userPrefs": { namespace: "config-lens", key: "userPrefs", scope: /** @type {const} */ ("user"), value: {} },
      // Unregistered module setting
      "ghost-mod.flag": { namespace: "ghost-mod", key: "flag", scope: /** @type {const} */ ("client"), value: true }
    },
    keybindings: {
      // Unchanged keybinding
      "mod-a.openSheet": { namespace: "mod-a", action: "openSheet", bindings: [{ key: "KeyC", modifiers: /** @type {any} */ (["Shift"]) }] },
      // Restricted GM keybinding (changed for GM, FORBIDDEN for player!)
      "mod-b.gmTools": { namespace: "mod-b", action: "gmTools", bindings: [{ key: "KeyG", modifiers: /** @type {any} */ (["Shift"]) }] }
    }
  };

  // Player preview MUST block both world setting (even with forged "client" scope!) and restricted keybinding without leaking currentValue.
  const playerCatalog = makeCatalog(false);
  const playerPreview = buildSnapshotDiffPreview(incomingSnapshot, playerCatalog);
  const byIdPlayer = new Map(playerPreview.entries.map((e) => [e.id, e]));

  assert.equal(byIdPlayer.get("core.worldRule")?.status, "forbidden");
  assert.equal(byIdPlayer.get("core.worldRule")?.currentValue, undefined);
  assert.equal(byIdPlayer.get("core.worldRule")?.selected, false);

  assert.equal(byIdPlayer.get("mod-b.gmTools")?.status, "forbidden");
  assert.equal(byIdPlayer.get("mod-b.gmTools")?.currentValue, undefined);
  assert.equal(byIdPlayer.get("mod-b.gmTools")?.selected, false);

  assert.equal(byIdPlayer.get("mod-a.userTheme")?.status, "changed");
  assert.equal(byIdPlayer.get("mod-a.userTheme")?.selected, true);

  assert.equal(byIdPlayer.get("mod-b.volume")?.status, "invalid");
  assert.equal(byIdPlayer.get("mod-b.volume")?.reasonCode, "above_max");

  assert.equal(byIdPlayer.get("ghost-mod.flag")?.status, "unregistered");
  assert.equal(byIdPlayer.get("mod-a.openSheet")?.status, "unchanged");

  assert.deepEqual(playerPreview.counts, {
    total: 7,
    selectable: 1,
    changed: 1,
    unchanged: 1,
    unregistered: 1,
    forbidden: 3,
    invalid: 1
  });

  // Attempting to force-select a forbidden entry via toggleSnapshotDiffSelection or explicit selectedIds fails safely.
  const toggledForbidden = toggleSnapshotDiffSelection(playerPreview, "core.worldRule", true);
  assert.equal(toggledForbidden.entries.find((e) => e.id === "core.worldRule")?.selected, false);

  const stageAttempt = stageSnapshotDiffSelection(
    createChangePlan(),
    playerPreview,
    playerCatalog,
    ["core.worldRule", "mod-b.gmTools", "mod-a.userTheme"]
  );
  assert.deepEqual(stageAttempt.stagedIds, ["mod-a.userTheme"]);
  assert.ok(stageAttempt.skippedIds.includes("core.worldRule"));
  assert.ok(stageAttempt.skippedIds.includes("mod-b.gmTools"));
  assert.equal(stageAttempt.plan.settings.size, 1);
  assert.equal(stageAttempt.plan.keybindings.size, 0);

  // GM preview can apply worldRule and gmTools (still blocks hidden internal setting config-lens.userPrefs).
  const gmCatalog = makeCatalog(true);
  const gmPreview = buildSnapshotDiffPreview(incomingSnapshot, gmCatalog);
  const byIdGm = new Map(gmPreview.entries.map((e) => [e.id, e]));
  assert.equal(byIdGm.get("core.worldRule")?.status, "changed");
  assert.equal(byIdGm.get("mod-b.gmTools")?.status, "changed");
  assert.equal(byIdGm.get("config-lens.userPrefs")?.status, "forbidden");

  // Select none -> empty commit list; select all -> 3 changed entries.
  const noneSelected = setAllSnapshotDiffSelections(gmPreview, false);
  assert.equal(buildSnapshotCommitList(noneSelected, gmCatalog).totalCount, 0);

  const commitAll = buildSnapshotCommitList(gmPreview, gmCatalog);
  assert.equal(commitAll.totalCount, 3);
  assert.equal(commitAll.reload.worldReloadRequired, true);
  assert.deepEqual(commitAll.reload.worldEntries.map((e) => e.id), ["core.worldRule"]);

  // Invalid keybinding (reserved modifier Alt on mod-a.openSheet) flagged as "invalid".
  const badKbSnap = {
    ...incomingSnapshot,
    settings: {},
    keybindings: {
      "mod-a.openSheet": {
        namespace: "mod-a",
        action: "openSheet",
        bindings: [{ key: "KeyC", modifiers: /** @type {any} */ (["Alt"]) }]
      }
    }
  };
  const badKbPreview = buildSnapshotDiffPreview(badKbSnap, gmCatalog);
  assert.equal(badKbPreview.entries[0].status, "invalid");
  assert.equal(badKbPreview.entries[0].reasonCode, "reserved_modifier");
});

test("local restore points: capture, bounded push cap, delete, and restore via same diff preview", () => {
  const gmCatalog = makeCatalog(true);
  const rp1 = createRestorePoint(gmCatalog, { id: "rp-1", label: "Before session", createdAt: "2026-11-30T01:00:00.000Z" });
  const rp2 = createRestorePoint(gmCatalog, { id: "rp-2", label: "Mid session", createdAt: "2026-11-30T02:00:00.000Z" });
  const rp3 = createRestorePoint(gmCatalog, { id: "rp-3", label: "After session", createdAt: "2026-11-30T03:00:00.000Z" });

  let points = pushRestorePoint([], rp1, 2);
  points = pushRestorePoint(points, rp2, 2);
  points = pushRestorePoint(points, rp3, 2);
  assert.deepEqual(points.map((p) => p.id), ["rp-3", "rp-2"]);

  const afterRemove = removeRestorePoint(points, "rp-2");
  assert.deepEqual(afterRemove.map((p) => p.id), ["rp-3"]);

  // Simulate live catalog drifting after batch edits, then preview restore point.
  const driftedCatalog = makeCatalog(true);
  const themeSetting = driftedCatalog.settings.get("mod-a.userTheme");
  assert.ok(themeSetting);
  themeSetting.currentValue = "dark";
  const restorePreview = previewRestorePoint(rp1, driftedCatalog);
  const themeDiff = restorePreview.entries.find((e) => e.id === "mod-a.userTheme");
  assert.equal(themeDiff?.status, "changed");
  assert.equal(themeDiff?.currentValue, "dark");
  assert.equal(themeDiff?.incomingValue, "light");
});

test("orphan detector & safe cleanup plan: protects core/system/active modules, classifies disabled vs uninstalled, enforces isGM", () => {
  /** @type {import('../types/config-lens.d.ts').OrphanDetectionInput} */
  const baseInput = {
    isGM: true,
    systemId: "dnd5e",
    registeredSettingKeys: new Set(["active-mod.registered"]),
    activeModuleIds: new Set(["active-mod"]),
    installedModules: [
      { id: "active-mod", title: "Active Mod", active: true },
      { id: "disabled-mod", title: "Disabled Mod", active: false }
    ],
    worldEntries: [
      // Core internals MUST NEVER be flagged even if not in registeredSettingKeys!
      { fullKey: "core.moduleConfiguration", namespace: "core", key: "moduleConfiguration", storageScope: "world", documentId: "doc-core", rawValue: {} },
      // Active system internals MUST NEVER be flagged!
      { fullKey: "dnd5e.systemMigrationVersion", namespace: "dnd5e", key: "systemMigrationVersion", storageScope: "world", documentId: "doc-sys", rawValue: "4.0" },
      // Active module unregistered/lazy key MUST NEVER be flagged!
      { fullKey: "active-mod.internalCache", namespace: "active-mod", key: "internalCache", storageScope: "world", documentId: "doc-act", rawValue: 1 },
      // Disabled module orphan (world)
      { fullKey: "disabled-mod.oldFlag", namespace: "disabled-mod", key: "oldFlag", storageScope: "world", documentId: "doc-dis-1", rawValue: true },
      // Uninstalled module orphan (world)
      { fullKey: "removed-mod.legacyData", namespace: "removed-mod", key: "legacyData", storageScope: "world", documentId: "doc-rem-1", rawValue: { a: 1 } }
    ],
    clientEntries: [
      // Non-namespaced browser storage key MUST be ignored!
      { fullKey: "debug", namespace: "", key: "debug", storageScope: "client", rawValue: "true" },
      // Core client key MUST NEVER be flagged!
      { fullKey: "core.sessionId", namespace: "core", key: "sessionId", storageScope: "client", rawValue: "abc" },
      // Active system client key MUST NEVER be flagged!
      { fullKey: "dnd5e.sheetTab", namespace: "dnd5e", key: "sheetTab", storageScope: "client", rawValue: "features" },
      // Disabled module orphan (client)
      { fullKey: "disabled-mod.localPanel", namespace: "disabled-mod", key: "localPanel", storageScope: "client", rawValue: "collapsed" },
      // Uninstalled module orphan (client, same fullKey as world orphan to test scoped cleanup!)
      { fullKey: "removed-mod.legacyData", namespace: "removed-mod", key: "legacyData", storageScope: "client", rawValue: "local-copy" }
    ]
  };

  const gmReport = detectOrphanedSettings(baseInput);
  assert.equal(gmReport.totalCount, 4);
  assert.equal(gmReport.worldCount, 2);
  assert.equal(gmReport.clientCount, 2);

  // Verify NO core, system, active module, or non-namespaced keys were flagged.
  assert.equal(gmReport.entries.some((e) => e.namespace === "core" || e.namespace === "dnd5e" || e.namespace === "active-mod"), false);

  const uninstalledGroup = gmReport.groups.find((g) => g.namespace === "removed-mod");
  const disabledGroup = gmReport.groups.find((g) => g.namespace === "disabled-mod");
  assert.ok(uninstalledGroup && disabledGroup);
  assert.equal(uninstalledGroup.status, "uninstalled");
  assert.equal(uninstalledGroup.moduleTitle, null);
  assert.equal(uninstalledGroup.worldCount, 1);
  assert.equal(uninstalledGroup.clientCount, 1);

  assert.equal(disabledGroup.status, "disabled");
  assert.equal(disabledGroup.moduleTitle, "Disabled Mod");

  // Safe explicit-selection cleanup: empty selection deletes nothing.
  const emptyCleanup = buildOrphanCleanupPlan(gmReport, [], { isGM: true });
  assert.equal(emptyCleanup.worldDeletes.length, 0);
  assert.equal(emptyCleanup.clientDeletes.length, 0);

  // Scoped selection deletes ONLY the chosen client copy of removed-mod.legacyData and disabled-mod.oldFlag world copy.
  const scopedCleanup = buildOrphanCleanupPlan(
    gmReport,
    ["client:removed-mod.legacyData", "world:disabled-mod.oldFlag"],
    { isGM: true }
  );
  assert.deepEqual(scopedCleanup.worldDeletes, [{ fullKey: "disabled-mod.oldFlag", documentId: "doc-dis-1" }]);
  assert.deepEqual(scopedCleanup.clientDeletes, [{ fullKey: "removed-mod.legacyData" }]);
  assert.deepEqual(scopedCleanup.skippedForbidden, []);

  // Player (non-GM) NEVER sees world orphans in detectOrphanedSettings...
  const playerReport = detectOrphanedSettings({ ...baseInput, isGM: false });
  assert.equal(playerReport.worldCount, 0);
  assert.equal(playerReport.clientCount, 2);
  assert.equal(playerReport.entries.every((e) => e.storageScope === "client"), true);

  // ...and even if passed a GM report, buildOrphanCleanupPlan with isGM: false blocks worldDeletes!
  const blockedWorldCleanup = buildOrphanCleanupPlan(
    gmReport,
    ["world:disabled-mod.oldFlag", "client:disabled-mod.localPanel"],
    { isGM: false }
  );
  assert.deepEqual(blockedWorldCleanup.worldDeletes, []);
  assert.deepEqual(blockedWorldCleanup.clientDeletes, [{ fullKey: "disabled-mod.localPanel" }]);
  assert.deepEqual(blockedWorldCleanup.skippedForbidden, ["disabled-mod.oldFlag"]);

  // Forged report containing a core.* entry is still refused by buildOrphanCleanupPlan!
  const forgedReport = {
    ...gmReport,
    entries: [
      ...gmReport.entries,
      {
        fullKey: "core.time",
        namespace: "core",
        key: "time",
        storageScope: /** @type {const} */ ("world"),
        status: /** @type {const} */ ("uninstalled"),
        moduleTitle: null,
        documentId: "doc-forged",
        valuePreview: "0",
        canDelete: true
      }
    ]
  };
  const coreGuardPlan = buildOrphanCleanupPlan(forgedReport, ["core.time"], { isGM: true });
  assert.deepEqual(coreGuardPlan.worldDeletes, []);
  assert.deepEqual(coreGuardPlan.skippedForbidden, ["core.time"]);
});
