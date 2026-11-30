import test from "node:test";
import assert from "node:assert/strict";

import {
  BUILTIN_DOMAINS,
  KEYBINDING_PRECEDENCE,
  areKeybindingsEqual,
  areSettingValuesEquivalent,
  buildConfigCatalog,
  canonicalizeSettingValue,
  classifyFunctionalDomain,
  compareKeybindingExecutionOrder,
  deepEqual,
  detectKeybindingConflicts,
  formatComboDisplay,
  formatKeyCode,
  getComboKey,
  getPrecedenceLabel,
  inferSettingControl,
  normalizeKeybindingCombo,
  normalizeColorValue,
  normalizeKeybindingList,
  normalizeModifier,
  normalizeModifiers
} from "../module/scripts/catalog.mjs";

test("deepEqual handles primitives, NaN, signed zero, nested structures, and cycles", () => {
  assert.equal(deepEqual(1, 1), true);
  assert.equal(deepEqual(0, -0), true);
  assert.equal(deepEqual(Number.NaN, Number.NaN), true);
  assert.equal(deepEqual(null, undefined), false);
  assert.equal(deepEqual([1, { a: 2, b: [3, 4] }], [1, { b: [3, 4], a: 2 }]), true);
  assert.equal(deepEqual({ a: 1 }, { a: 1, b: undefined }), false);
  assert.equal(deepEqual(new Date(1000), new Date(1000)), true);
  assert.equal(deepEqual(new Date(1000), new Date(2000)), false);
  assert.equal(deepEqual(/abc/gi, /abc/gi), true);
  assert.equal(deepEqual(/abc/g, /abc/i), false);
  assert.equal(deepEqual(new Set([1, 2]), new Set([2, 1])), true);
  assert.equal(deepEqual(new Map([["a", 1]]), new Map([["a", 1]])), true);

  const cycleA = { name: "self" };
  cycleA.self = cycleA;
  const cycleB = { name: "self" };
  cycleB.self = cycleB;
  assert.equal(deepEqual(cycleA, cycleB), true);
});

test("modifier and keybinding combo normalization, equality, and display formatting", () => {
  assert.equal(normalizeModifier("CONTROL"), "Control");
  assert.equal(normalizeModifier("ctrl"), "Control");
  assert.equal(normalizeModifier("SHIFT"), "Shift");
  assert.equal(normalizeModifier("alt"), "Alt");
  assert.equal(normalizeModifier("Command"), "Meta");
  assert.equal(normalizeModifier("unknown"), null);
  assert.equal(normalizeModifier(null), null);

  assert.deepEqual(
    normalizeModifiers(["SHIFT", "control", "Alt", "ctrl", "invalid"]),
    ["Control", "Alt", "Shift"]
  );

  assert.equal(normalizeKeybindingCombo(null), null);
  assert.equal(normalizeKeybindingCombo({ key: "   " }), null);

  const combo = normalizeKeybindingCombo({ key: "KeyP", modifiers: ["SHIFT", "CONTROL"] });
  assert.deepEqual(combo, { key: "KeyP", modifiers: ["Control", "Shift"] });
  assert.equal(getComboKey(combo), "Control+Shift+KeyP");
  assert.equal(formatComboDisplay(combo), "Ctrl + Shift + P");
  assert.equal(formatComboDisplay(combo, { mac: true }), "⌘ + Shift + P");
  assert.equal(formatKeyCode("Digit4"), "4");
  assert.equal(formatKeyCode("ArrowUp"), "↑");
  assert.equal(formatKeyCode("NumpadAdd"), "Numpad+");

  const deduped = normalizeKeybindingList([
    { key: "KeyA", modifiers: ["Shift", "Control"] },
    { key: "KeyA", modifiers: ["CONTROL", "SHIFT"] },
    { key: "" },
    { key: "KeyB" }
  ]);
  assert.equal(deduped.length, 2);

  assert.equal(
    areKeybindingsEqual(
      [{ key: "KeyA", modifiers: ["SHIFT", "CONTROL"] }, { key: "KeyB" }],
      [{ key: "KeyB", modifiers: [] }, { key: "KeyA", modifiers: ["Control", "Shift"] }]
    ),
    true
  );
  assert.equal(
    areKeybindingsEqual([{ key: "KeyA" }], [{ key: "KeyA", modifiers: ["Alt"] }]),
    false
  );

  assert.equal(getPrecedenceLabel(KEYBINDING_PRECEDENCE.PRIORITY), "priority");
  assert.equal(getPrecedenceLabel(KEYBINDING_PRECEDENCE.NORMAL), "normal");
  assert.equal(getPrecedenceLabel(KEYBINDING_PRECEDENCE.DEFERRED), "deferred");
});

test("inferSettingControl detects Foundry V13 primitive types and DataField shapes", () => {
  const boolCtrl = inferSettingControl({ namespace: "m", key: "b", type: Boolean, default: false });
  assert.equal(boolCtrl.controlKind, "boolean");
  assert.equal(boolCtrl.valueType, "boolean");

  const rangeCtrl = inferSettingControl({
    namespace: "m",
    key: "r",
    type: { constructor: { name: "NumberField" }, min: 0, max: 100, step: 5, integer: true },
    default: 50
  });
  assert.equal(rangeCtrl.controlKind, "range");
  assert.equal(rangeCtrl.valueType, "number");
  assert.deepEqual(rangeCtrl.range, { min: 0, max: 100, step: 5, integer: true });

  const selectCtrl = inferSettingControl({
    namespace: "m",
    key: "s",
    type: Number,
    choices: { 0: "关闭", 1: "开启" },
    englishChoices: { 0: "Off", 1: "On" },
    default: 0
  });
  assert.equal(selectCtrl.controlKind, "select");
  assert.equal(selectCtrl.valueType, "number");
  assert.deepEqual(selectCtrl.choices, [
    { value: "0", label: "关闭", englishLabel: "Off" },
    { value: "1", label: "开启", englishLabel: "On" }
  ]);

  const colorCtrl = inferSettingControl({
    namespace: "m",
    key: "c",
    typeName: "ColorField",
    default: "#ff0000"
  });
  assert.equal(colorCtrl.controlKind, "color");

  const fileCtrl = inferSettingControl({
    namespace: "m",
    key: "f",
    type: { constructor: { name: "FilePathField" }, categories: ["AUDIO"] },
    default: ""
  });
  assert.equal(fileCtrl.controlKind, "file");
  assert.equal(fileCtrl.filePicker, "audio");

  const jsonCtrl = inferSettingControl({
    namespace: "m",
    key: "j",
    type: Object,
    default: { enabled: true }
  });
  assert.equal(jsonCtrl.controlKind, "json");
  assert.equal(jsonCtrl.valueType, "object");

  const unknownCtrl = inferSettingControl({ namespace: "m", key: "u" });
  assert.equal(unknownCtrl.controlKind, "unknown");
  assert.equal(unknownCtrl.valueType, "unknown");
});

test("classifyFunctionalDomain maps core, bilingual, and module settings into 8 domains", () => {
  assert.equal(classifyFunctionalDomain({ id: "core.fontSize", namespace: "core", keyOrAction: "fontSize" }), "ui-layout");
  assert.equal(classifyFunctionalDomain({ id: "core.chatBubbles", namespace: "core", keyOrAction: "chatBubbles" }), "chat-rolls");
  assert.equal(classifyFunctionalDomain({ id: "core.tokenAutoRotate", namespace: "core", keyOrAction: "tokenAutoRotate" }), "canvas-tokens");
  assert.equal(classifyFunctionalDomain({ id: "core.combatTrackerConfig", namespace: "core", keyOrAction: "combatTrackerConfig" }), "combat-automation");
  assert.equal(classifyFunctionalDomain({ id: "core.globalAmbientVolume", namespace: "core", keyOrAction: "globalAmbientVolume" }), "audio-visuals");
  assert.equal(classifyFunctionalDomain({ id: "core.maxFPS", namespace: "core", keyOrAction: "maxFPS" }), "performance-rendering");
  assert.equal(classifyFunctionalDomain({ id: "core.permissions", namespace: "core", keyOrAction: "permissions" }), "permissions-system");

  assert.equal(
    classifyFunctionalDomain({
      id: "custom.cn1",
      namespace: "my-mod",
      keyOrAction: "x",
      name: "战斗先攻自动掷骰"
    }),
    "combat-automation"
  );
  assert.equal(
    classifyFunctionalDomain({
      id: "custom.cn2",
      namespace: "my-mod",
      keyOrAction: "y",
      name: "画布指示物血条高度"
    }),
    "canvas-tokens"
  );
  assert.equal(
    classifyFunctionalDomain({
      id: "mystery.foo",
      namespace: "mystery",
      keyOrAction: "qux",
      name: "Zzz"
    }),
    "other"
  );
  assert.equal(BUILTIN_DOMAINS.length, 8);
});

function createRichCatalogInput(isGM) {
  return {
    isGM,
    locale: "zh-CN",
    system: { id: "dnd5e", title: "D&D 5e", version: "4.0.0", kind: "system", active: true },
    modules: [
      { id: "lib-wrapper", title: "libWrapper", version: "1.13.0", active: true, requires: [] },
      { id: "midi-qol", title: "Midi QOL", version: "12.0.0", active: true, requires: ["lib-wrapper"] },
      { id: "dae", title: "DAE", version: "12.0.0", active: true, requires: ["lib-wrapper", "midi-qol"] },
      { id: "chris-premades", title: "Cauldron of Plentiful Resources", version: "1.0.0", active: true, requires: ["midi-qol", "dae"] },
      { id: "token-action-hud", title: "Token Action HUD", version: "2.0.0", active: true, requires: ["lib-wrapper"] },
      { id: "token-action-hud-dnd5e", title: "TAH D&D5e", version: "2.0.0", active: true, requires: ["token-action-hud"] },
      { id: "dice-so-nice", title: "Dice So Nice", version: "5.0.0", active: true, requires: ["lib-wrapper"] },
      { id: "standalone-notes", title: "Standalone Notes", version: "1.0.0", active: true, requires: [] },
      { id: "empty-shell", title: "Empty Shell Mod", version: "1.0.0", active: true, requires: [] },
      { id: "world-only-mod", title: "GM Only Mod", version: "1.0.0", active: true, requires: [] }
    ],
    settings: [
      {
        namespace: "core",
        key: "maxFPS",
        name: "最大帧率",
        englishName: "Maximum Framerate",
        scope: "client",
        config: true,
        type: Number,
        range: { min: 10, max: 144, step: 1 },
        default: 60,
        value: 120,
        requiresReload: false
      },
      {
        namespace: "core",
        key: "hiddenInternal",
        name: "Hidden",
        scope: "client",
        config: false,
        type: String,
        default: "a",
        value: "b"
      },
      {
        namespace: "dnd5e",
        key: "diagonalMovement",
        name: "对角移动规则",
        englishName: "Diagonal Movement",
        scope: "world",
        config: true,
        type: String,
        choices: { "555": "5-5-5", "5105": "5-10-5" },
        default: "555",
        value: "5105",
        requiresReload: true
      },
      {
        namespace: "midi-qol",
        key: "autoRollAttack",
        name: "自动掷攻击骰",
        englishName: "Auto Roll Attack",
        scope: "world",
        config: true,
        type: Boolean,
        default: false,
        value: true,
        requiresReload: true
      },
      {
        namespace: "midi-qol",
        key: "fastForward",
        name: "快速掷骰",
        englishName: "Fast Forward Rolls",
        scope: "user",
        config: true,
        type: Boolean,
        default: false,
        value: false
      },
      {
        namespace: "dae",
        key: "showInline",
        name: "显示效果",
        scope: "client",
        config: true,
        type: Object,
        default: { a: 1, b: [2, 3] },
        value: { b: [2, 3], a: 1 }
      },
      {
        namespace: "chris-premades",
        key: "automateSpells",
        name: "自动化法术",
        scope: "client",
        config: true,
        type: Boolean,
        default: true,
        value: true
      },
      {
        namespace: "token-action-hud",
        key: "scale",
        name: "HUD 缩放",
        scope: "client",
        config: true,
        type: Number,
        default: 1,
        value: 1.2
      },
      {
        namespace: "token-action-hud-dnd5e",
        key: "showSpellSlots",
        name: "显示法术位",
        scope: "user",
        config: true,
        type: Boolean,
        default: true,
        value: true
      },
      {
        namespace: "dice-so-nice",
        key: "enabled",
        name: "启用 3D 骰子",
        scope: "user",
        config: true,
        type: Boolean,
        default: true,
        value: false
      },
      {
        namespace: "lib-wrapper",
        key: "highPerformance",
        name: "高性能模式",
        scope: "client",
        config: true,
        type: Boolean,
        default: true,
        value: true
      },
      {
        namespace: "standalone-notes",
        key: "fontSize",
        name: "笔记字号",
        scope: "client",
        config: true,
        type: Number,
        default: 14,
        value: 14
      },
      {
        namespace: "world-only-mod",
        key: "secretRule",
        name: "GM 专属规则",
        scope: "world",
        config: true,
        type: Boolean,
        default: false,
        value: true
      },
      // Invalid entries should be ignored safely.
      { namespace: "", key: "broken", config: true },
      { namespace: "core", key: "", config: true }
    ],
    menus: [
      {
        namespace: "midi-qol",
        key: "workflowMenu",
        name: "工作流配置",
        label: "打开工作流",
        hint: "管理战斗自动化流程",
        icon: "fa-solid fa-gear",
        restricted: true
      },
      {
        namespace: "dice-so-nice",
        key: "appearance",
        name: "骰子外观",
        label: "配置外观",
        hint: "自定义 3D 骰子材质与颜色",
        icon: "fa-solid fa-dice-d20",
        restricted: false
      }
    ],
    keybindings: [
      {
        namespace: "core",
        action: "pause",
        name: "暂停游戏",
        englishName: "Toggle Pause",
        editable: [{ key: "Space" }],
        uneditable: [],
        precedence: KEYBINDING_PRECEDENCE.NORMAL,
        order: 1,
        restricted: true
      },
      {
        namespace: "core",
        action: "target",
        name: "标记目标",
        englishName: "Target Token",
        editable: [{ key: "KeyT" }],
        uneditable: [{ key: "KeyT", modifiers: ["Control"] }],
        current: [
          { key: "KeyT", modifiers: ["Control"] },
          { key: "KeyT" }
        ],
        reservedModifiers: ["Shift"],
        precedence: KEYBINDING_PRECEDENCE.NORMAL,
        order: 2,
        restricted: false
      },
      {
        namespace: "midi-qol",
        action: "fastRoll",
        name: "快速施法",
        englishName: "Fast Cast",
        editable: [{ key: "KeyF", modifiers: ["Shift"] }],
        currentEditable: [{ key: "KeyT" }],
        precedence: KEYBINDING_PRECEDENCE.PRIORITY,
        order: 10,
        restricted: false
      },
      {
        namespace: "standalone-notes",
        action: "quickNote",
        name: "快速笔记",
        editable: [{ key: "KeyN" }],
        currentEditable: [{ key: "KeyT" }],
        precedence: KEYBINDING_PRECEDENCE.DEFERRED,
        order: 0,
        restricted: false
      },
      {
        namespace: "dice-so-nice",
        action: "reroll",
        name: "重掷",
        editable: [{ key: "KeyR" }],
        currentEditable: [],
        precedence: KEYBINDING_PRECEDENCE.NORMAL,
        order: 5,
        restricted: false
      },
      {
        namespace: "world-only-mod",
        action: "gmShock",
        name: "GM 快捷动作",
        editable: [{ key: "KeyT" }],
        precedence: KEYBINDING_PRECEDENCE.PRIORITY,
        order: 0,
        restricted: true
      }
    ],
    mouseActions: [
      { id: "core.pan", category: "Canvas", name: "右键平移", binding: "Right Drag", restricted: false },
      { id: "core.gmPing", category: "Canvas", name: "GM 强制聚焦", binding: "Shift + Left Hold", restricted: true }
    ],
    prefs: {
      starredSettings: ["core.maxFPS", "world-only-mod.secretRule"],
      starredMenus: ["dice-so-nice.appearance"],
      starredKeybindings: ["core.target", "core.pause"],
      customGroups: [
        {
          id: "session-prep",
          name: "开团前检查",
          itemIds: ["core.maxFPS", "world-only-mod.secretRule", "dice-so-nice.appearance", "core.target", "core.pause"]
        }
      ]
    },
    recentChanges: [
      {
        id: "core.maxFPS",
        kind: "setting",
        namespace: "core",
        label: "最大帧率",
        sourceTitle: "Core",
        scope: "client",
        beforeValue: 60,
        afterValue: 120,
        timestamp: 200
      },
      {
        id: "world-only-mod.secretRule",
        kind: "setting",
        namespace: "world-only-mod",
        label: "GM 专属规则",
        sourceTitle: "GM Only Mod",
        scope: "world",
        beforeValue: false,
        afterValue: true,
        timestamp: 300
      },
      {
        id: "core.maxFPS",
        kind: "setting",
        namespace: "core",
        label: "最大帧率",
        sourceTitle: "Core",
        scope: "client",
        beforeValue: 30,
        afterValue: 60,
        timestamp: 100
      }
    ]
  };
}

test("buildConfigCatalog enforces GM vs Player permissions, deep-equal isModified, and empty-shell hiding", () => {
  const gmCatalog = buildConfigCatalog(createRichCatalogInput(true));
  const playerCatalog = buildConfigCatalog(createRichCatalogInput(false));

  // Hidden setting excluded from visible map, kept in allSettings.
  assert.equal(gmCatalog.settings.has("core.hiddenInternal"), false);
  assert.equal(gmCatalog.allSettings.has("core.hiddenInternal"), true);

  // Deep-equal object setting is NOT falsely marked modified.
  assert.equal(gmCatalog.settings.get("dae.showInline")?.isModified, false);
  assert.equal(gmCatalog.settings.get("core.maxFPS")?.isModified, true);

  // GM sees world settings, restricted menus, restricted keybindings, and restricted mouse actions.
  assert.equal(gmCatalog.settings.has("world-only-mod.secretRule"), true);
  assert.equal(gmCatalog.menus.has("midi-qol.workflowMenu"), true);
  assert.equal(gmCatalog.keybindings.has("core.pause"), true);
  assert.equal(gmCatalog.mouseActions.length, 2);

  // Player CANNOT see world settings, restricted menus, restricted keybindings, or restricted mouse actions.
  assert.equal(playerCatalog.settings.has("world-only-mod.secretRule"), false);
  assert.equal(playerCatalog.settings.has("dnd5e.diagonalMovement"), false);
  assert.equal(playerCatalog.allSettings.has("world-only-mod.secretRule"), true);
  assert.equal(playerCatalog.allSettings.get("world-only-mod.secretRule")?.editable, false);
  assert.equal(playerCatalog.menus.has("midi-qol.workflowMenu"), false);
  assert.equal(playerCatalog.menus.has("dice-so-nice.appearance"), true);
  assert.equal(playerCatalog.keybindings.has("core.pause"), false);
  assert.equal(playerCatalog.keybindings.has("world-only-mod.gmShock"), false);
  assert.equal(playerCatalog.allKeybindings.has("core.pause"), true);
  assert.equal(playerCatalog.mouseActions.length, 1);

  // Empty shells hidden from Source Directory (and world-only-mod hidden for player!).
  assert.equal(gmCatalog.sources.has("empty-shell"), false);
  assert.equal(gmCatalog.sources.has("world-only-mod"), true);
  assert.equal(playerCatalog.sources.has("world-only-mod"), false);
  assert.equal(playerCatalog.sources.has("dnd5e"), false);

  // Source ordering: core first, then system, then modules.
  assert.equal(gmCatalog.sourcesList[0].id, "core");
  assert.equal(gmCatalog.sourcesList[1].id, "dnd5e");

  // Keybinding current/uneditable stripping does not mark unmodified action as modified.
  const targetKb = gmCatalog.keybindings.get("core.target");
  assert.equal(targetKb?.isModified, false);
  assert.equal(targetKb?.hasUneditable, true);
  assert.equal(targetKb?.effectiveBindings.length, 2);

  const rerollKb = gmCatalog.keybindings.get("dice-so-nice.reroll");
  assert.equal(rerollKb?.isUnbound, true);
  assert.equal(rerollKb?.isModified, true);
});

test("keybinding conflict detector sorts by precedence then order and respects player visibility", () => {
  const gmCatalog = buildConfigCatalog(createRichCatalogInput(true));
  const playerCatalog = buildConfigCatalog(createRichCatalogInput(false));

  // GM sees 4 actions bound to KeyT:
  // 1. world-only-mod.gmShock (PRIORITY=0, order=0)
  // 2. midi-qol.fastRoll (PRIORITY=0, order=10)
  // 3. core.target (NORMAL=1, order=2)
  // 4. standalone-notes.quickNote (DEFERRED=2, order=0)
  const gmConflict = gmCatalog.conflicts.get("KeyT");
  assert.ok(gmConflict);
  assert.equal(gmConflict.isConflict, true);
  assert.deepEqual(
    gmConflict.participants.map(p => [p.actionId, p.rank, p.precedenceLabel]),
    [
      ["world-only-mod.gmShock", 1, "priority"],
      ["midi-qol.fastRoll", 2, "priority"],
      ["core.target", 3, "normal"],
      ["standalone-notes.quickNote", 4, "deferred"]
    ]
  );

  // Player MUST NOT see world-only-mod.gmShock in conflicts!
  const playerConflict = playerCatalog.conflicts.get("KeyT");
  assert.ok(playerConflict);
  assert.deepEqual(
    playerConflict.participants.map(p => [p.actionId, p.rank]),
    [
      ["midi-qol.fastRoll", 1],
      ["core.target", 2],
      ["standalone-notes.quickNote", 3]
    ]
  );

  // Non-conflicting combo is in comboIndex with isConflict: false, not in conflicts.
  assert.equal(gmCatalog.conflicts.has("Space"), false);
  assert.equal(gmCatalog.comboIndex.get("Space")?.isConflict, false);

  // Draft override resolves or updates conflicts dynamically without mutating catalog.
  const draftResult = detectKeybindingConflicts(playerCatalog.keybindingsList, {
    draftBindings: new Map([
      ["midi-qol.fastRoll", [{ key: "KeyG", modifiers: ["Alt"] }]],
      ["standalone-notes.quickNote", [{ key: "KeyH" }]]
    ])
  });
  assert.equal(draftResult.conflicts.size, 0);
  assert.equal(playerCatalog.conflicts.size, 1);

  // Direct comparison helper check.
  assert.ok(
    compareKeybindingExecutionOrder(
      { precedence: 0, order: 99, actionId: "z" },
      { precedence: 1, order: 0, actionId: "a" }
    ) < 0
  );
});

test("ecosystems separate shared libraries, and records carry starred and recently-changed flags", () => {
  const gmCatalog = buildConfigCatalog(createRichCatalogInput(true));
  const playerCatalog = buildConfigCatalog(createRichCatalogInput(false));

  // Module Ecosystems: shared lib-wrapper separated; midi-qol & tah stay distinct ecosystems.
  const ecoKinds = new Map(gmCatalog.ecosystems.map(g => [g.id, g]));
  assert.ok(ecoKinds.has("eco:core-system"));
  assert.equal(ecoKinds.get("eco:core-system")?.kind, "core-system");

  const midiEco = ecoKinds.get("eco:midi-qol");
  assert.ok(midiEco);
  assert.equal(midiEco.kind, "ecosystem");
  assert.deepEqual(
    midiEco.members.map(m => [m.id, m.depth, m.parentId]),
    [
      ["midi-qol", 0, null],
      ["dae", 1, "midi-qol"],
      ["chris-premades", 2, "dae"]
    ]
  );

  const tahEco = ecoKinds.get("eco:token-action-hud");
  assert.ok(tahEco);
  assert.deepEqual(
    tahEco.members.map(m => [m.id, m.depth, m.parentId]),
    [
      ["token-action-hud", 0, null],
      ["token-action-hud-dnd5e", 1, "token-action-hud"]
    ]
  );

  const libGroup = ecoKinds.get("lib:lib-wrapper");
  assert.ok(libGroup);
  assert.equal(libGroup.kind, "library");
  assert.deepEqual(libGroup.members.map(m => m.id), ["lib-wrapper", "dice-so-nice"]);

  const standaloneGroup = ecoKinds.get("eco:standalone");
  assert.ok(standaloneGroup);
  assert.ok(standaloneGroup.members.some(m => m.id === "standalone-notes"));
  assert.equal(standaloneGroup.members.some(m => m.id === "empty-shell"), false);

  // Starred and recently-changed flags drive the status filter chips.
  assert.equal(gmCatalog.settings.get("core.maxFPS")?.starred, true);
  assert.equal(gmCatalog.menus.get("dice-so-nice.appearance")?.starred, true);
  assert.equal(gmCatalog.keybindings.get("core.target")?.starred, true);
  assert.equal(gmCatalog.settings.get("core.maxFPS")?.recentlyChanged, true);
  assert.equal(gmCatalog.settings.get("world-only-mod.secretRule")?.recentlyChanged, true);
  assert.equal(gmCatalog.settings.get("midi-qol.autoRollAttack")?.recentlyChanged, false);
  assert.equal(playerCatalog.settings.has("world-only-mod.secretRule"), false, "player never receives world settings");
});

test("areSettingValuesEquivalent treats same-meaning values as unmodified and keeps real differences", () => {
  class Color extends Number {}

  // Equivalent representations of the same value.
  assert.equal(areSettingValuesEquivalent(new Set(), [], {controlKind: "json", valueType: "array"}), true, "empty Set equals empty array");
  assert.equal(areSettingValuesEquivalent(new Set(["b", "a"]), ["a", "b"], {controlKind: "json", valueType: "array"}), true, "Set order is irrelevant");
  assert.equal(areSettingValuesEquivalent(new Color(0xffcd00), "#ffcd00", {controlKind: "color", valueType: "string"}), true, "Color object equals hex");
  assert.equal(areSettingValuesEquivalent(new Color(0x41aa7d), "#41AA7D", {controlKind: "unknown"}), true, "Color object outside a color field");
  assert.equal(areSettingValuesEquivalent("#ffffff", "white", {controlKind: "text", valueType: "string"}), true, "named color in a text setting");
  assert.equal(areSettingValuesEquivalent("#abc", "#AABBCC", {controlKind: "color", valueType: "string"}), true, "short and long hex");
  assert.equal(areSettingValuesEquivalent("4", 4, {controlKind: "select", valueType: "number"}), true, "choice keys stored as strings");
  assert.equal(areSettingValuesEquivalent("none", "None", {controlKind: "select", valueType: "string"}), true, "choice key case");
  assert.equal(areSettingValuesEquivalent("", null, {controlKind: "file", valueType: "string"}), true, "empty path");
  assert.equal(areSettingValuesEquivalent({b: 1, a: undefined}, {b: 1}, {controlKind: "json", valueType: "object"}), true, "undefined members");

  // Real differences stay modified.
  assert.equal(areSettingValuesEquivalent("#ffffff", "#fffffe", {controlKind: "color", valueType: "string"}), false);
  assert.equal(areSettingValuesEquivalent("red", "blue", {controlKind: "text", valueType: "string"}), false);
  assert.equal(areSettingValuesEquivalent("Hello", "hello", {controlKind: "text", valueType: "string"}), false, "text keeps case");
  assert.equal(areSettingValuesEquivalent("0", false, {controlKind: "select", valueType: "string"}), false, "unknowable choice stays flagged");
  assert.equal(areSettingValuesEquivalent(new Set(["a"]), [], {controlKind: "json", valueType: "array"}), false);
  assert.equal(areSettingValuesEquivalent(2, null, {controlKind: "select", valueType: "number"}), false);

  // isModified uses the same rule.
  const catalog = buildConfigCatalog({
    isGM: true,
    settings: [
      {namespace: "dnd5e", key: "defaultSkills", name: "Default Skills", scope: "world", config: true, typeName: "SetField", default: [], value: new Set()},
      {namespace: "dock", key: "color", name: "Color", scope: "world", config: true, typeName: "ColorField", default: "#ffcd00", value: new Color(0xffcd00)},
      {namespace: "dfreds", key: "perm", name: "Permission", scope: "world", config: true, type: Number, choices: {1: "Player", 4: "GM"}, default: 4, value: "4"},
      {namespace: "dock", key: "speed", name: "Speed", scope: "client", config: true, type: Number, default: 1, value: 2}
    ]
  });
  assert.equal(catalog.settings.get("dnd5e.defaultSkills")?.isModified, false);
  assert.equal(catalog.settings.get("dock.color")?.isModified, false);
  assert.equal(catalog.settings.get("dfreds.perm")?.isModified, false);
  assert.equal(catalog.settings.get("dock.speed")?.isModified, true);
  assert.equal(normalizeColorValue("WHITE"), "#ffffff");
  assert.deepEqual(canonicalizeSettingValue(new Map([["z", 1], ["a", new Set([2, 1])]])), {a: [1, 2], z: 1});
});

test("bare modifier keys shared as held-state bindings are not reported as conflicts", () => {
  const records = buildConfigCatalog({
    isGM: true,
    keybindings: [
      {namespace: "dnd5e", action: "skipDialog", name: "Skip Dialog", editable: [{key: "ShiftLeft"}], precedence: 1, order: 1},
      {namespace: "sequencer", action: "multi", name: "Play Multiple", editable: [{key: "ShiftLeft"}], precedence: 1, order: 2},
      {namespace: "item-piles", action: "force", name: "Force Drop", editable: [{key: "OsLeft"}], precedence: 1, order: 3},
      {namespace: "dnd5e", action: "drag", name: "Force Move", editable: [{key: "OSLeft"}], precedence: 1, order: 4},
      {namespace: "core", action: "chat", name: "Focus Chat", editable: [{key: "KeyC", modifiers: ["Shift"]}], precedence: 0, order: 5},
      {namespace: "mass-edit", action: "copy", name: "Copy", editable: [{key: "KeyC", modifiers: ["Shift"]}], precedence: 1, order: 6}
    ]
  });
  assert.equal(records.keybindings.get("dnd5e.skipDialog")?.hasConflict, false, "ShiftLeft shared by held-state readers");
  assert.equal(records.keybindings.get("item-piles.force")?.hasConflict, false, "OS key spelled either way");
  assert.equal(records.keybindings.get("mass-edit.copy")?.hasConflict, true, "real combo conflicts still report");
  const shiftC = getComboKey({key: "KeyC", modifiers: ["Shift"]});
  assert.deepEqual([...records.conflicts.keys()], [shiftC], "only the real combo is a conflict");
  assert.equal(records.comboIndex.get(getComboKey({key: "ShiftLeft", modifiers: []}))?.participants.length, 2, "held modifiers stay available for reverse lookup");
});

test("ecosystem builder breaks dependency cycles and re-parents when intermediate module has no visible items", () => {
  const catalog = buildConfigCatalog({
    isGM: true,
    modules: [
      { id: "cycle-a", title: "Cycle A", active: true, requires: ["cycle-b"] },
      { id: "cycle-b", title: "Cycle B", active: true, requires: ["cycle-a"] },
      { id: "root-mod", title: "Root Mod", active: true, requires: [] },
      { id: "bridge-empty", title: "Bridge Empty", active: true, requires: ["root-mod"] },
      { id: "leaf-mod", title: "Leaf Mod", active: true, requires: ["bridge-empty"] }
    ],
    settings: [
      { namespace: "cycle-a", key: "k", config: true, type: Boolean, default: false, value: false },
      { namespace: "cycle-b", key: "k", config: true, type: Boolean, default: false, value: false },
      { namespace: "root-mod", key: "k", config: true, type: Boolean, default: false, value: false },
      { namespace: "leaf-mod", key: "k", config: true, type: Boolean, default: false, value: false }
    ]
  });

  const cycleEco = catalog.ecosystems.find(g => g.members.some(m => m.id === "cycle-a"));
  assert.ok(cycleEco);
  assert.equal(cycleEco.members.length, 2);

  const rootEco = catalog.ecosystems.find(g => g.id === "eco:root-mod");
  assert.ok(rootEco);
  assert.deepEqual(
    rootEco.members.map(m => [m.id, m.depth, m.parentId]),
    [
      ["root-mod", 0, null],
      ["leaf-mod", 1, "root-mod"]
    ]
  );
});
