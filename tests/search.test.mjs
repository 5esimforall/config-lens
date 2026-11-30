import test from "node:test";
import assert from "node:assert/strict";

import { KEYBINDING_PRECEDENCE, buildConfigCatalog } from "../module/scripts/catalog.mjs";
import {
  createDefaultKeybindingsFilter,
  createDefaultSettingsFilter,
  getCharPinyin,
  hasActiveKeybindingsFilter,
  hasActiveSettingsFilter,
  lookupKeybindingByCombo,
  matchFieldText,
  matchPinyin,
  mergeHighlightRanges,
  normalizeRecordedCombo,
  searchCatalog,
  toPinyinStrings
} from "../module/scripts/search.mjs";

function createSearchCatalog(isGM = true) {
  return buildConfigCatalog({
    isGM,
    locale: "zh-CN",
    system: { id: "dnd5e", title: "D&D 5e", active: true },
    modules: [
      { id: "chat-lens", title: "聊天透镜", active: true },
      { id: "midi-qol", title: "Midi QOL 战斗自动化", active: true },
      { id: "dice-so-nice", title: "3D 骰子美化", active: true }
    ],
    settings: [
      {
        namespace: "core",
        key: "chatBubbles",
        name: "聊天气泡",
        hint: "在画布指示物上方显示角色发言气泡",
        englishName: "Chat Bubbles",
        englishHint: "Display speech bubbles above speaking tokens on the canvas.",
        scope: "client",
        config: true,
        type: Boolean,
        default: true,
        value: false,
        requiresReload: false
      },
      {
        namespace: "core",
        key: "maxFPS",
        name: "最大帧率上限",
        hint: "控制画布渲染帧数，需要重载才能应用部分变更",
        englishName: "Maximum Framerate",
        englishHint: "Limit canvas rendering FPS.",
        scope: "client",
        config: true,
        type: Number,
        default: 60,
        value: 60,
        requiresReload: true
      },
      {
        namespace: "dnd5e",
        key: "encumbrance",
        name: "负重规则",
        hint: "选择队伍使用的负重计算模式",
        englishName: "Encumbrance Mode",
        englishHint: "Choose how carrying capacity is calculated.",
        scope: "world",
        config: true,
        type: String,
        choices: {
          none: "禁用负重",
          normal: "标准负重",
          variant: "变体精细负重"
        },
        englishChoices: {
          none: "No Encumbrance",
          normal: "Standard Encumbrance",
          variant: "Variant Detailed Weight"
        },
        default: "normal",
        value: "variant",
        requiresReload: true
      },
      {
        namespace: "midi-qol",
        key: "autoCheckHits",
        name: "自动检定命中",
        hint: "攻击掷骰后自动对比目标护甲等级",
        englishName: "Auto Check Hits",
        englishHint: "Automatically compare attack rolls against target AC.",
        scope: "world",
        config: true,
        type: Boolean,
        default: false,
        value: true,
        requiresReload: false
      },
      {
        namespace: "dice-so-nice",
        key: "sfxVolume",
        name: "骰子音效音量",
        hint: "调整掷骰时播放的桌面碰撞声大小",
        englishName: "Dice Sound Volume",
        englishHint: "Adjust rolling dice sound effect volume.",
        scope: "user",
        config: true,
        type: Number,
        default: 0.8,
        value: 0.5,
        requiresReload: false
      }
    ],
    menus: [
      {
        namespace: "midi-qol",
        key: "workflowSettings",
        name: "工作流高级面板",
        label: "配置战斗工作流",
        hint: "打开 Midi QOL 详细自动化子菜单",
        englishName: "Workflow Settings",
        englishLabel: "Configure Workflow",
        englishHint: "Open advanced combat automation panel.",
        restricted: true
      },
      {
        namespace: "dice-so-nice",
        key: "diceAppearance",
        name: "骰子皮肤工坊",
        label: "定制 3D 骰子外观",
        hint: "更换骰子材质与发光配色",
        englishName: "3D Dice Appearance",
        englishLabel: "Customize Dice Theme",
        englishHint: "Customize dice materials and glow colors.",
        restricted: false
      }
    ],
    keybindings: [
      {
        namespace: "core",
        action: "target",
        name: "标记目标指示物",
        hint: "将鼠标悬停的指示物设为目标",
        englishName: "Target Token",
        englishHint: "Toggle target status for hovered token.",
        editable: [{ key: "KeyT" }],
        uneditable: [{ key: "KeyT", modifiers: ["Control"] }],
        currentEditable: [{ key: "KeyT" }],
        reservedModifiers: ["Shift"],
        precedence: KEYBINDING_PRECEDENCE.NORMAL,
        order: 1,
        restricted: false
      },
      {
        namespace: "chat-lens",
        action: "focusSearch",
        name: "聚焦聊天检索",
        hint: "打开并聚焦聊天记录搜索框",
        englishName: "Focus Chat Search",
        editable: [{ key: "KeyF", modifiers: ["Control", "Shift"] }],
        currentEditable: [{ key: "KeyT" }],
        precedence: KEYBINDING_PRECEDENCE.PRIORITY,
        order: 2,
        restricted: false
      },
      {
        namespace: "midi-qol",
        action: "gmOverride",
        name: "主持人强制覆写",
        hint: "跳过确认直接结算伤害",
        englishName: "GM Force Override",
        editable: [{ key: "KeyP", modifiers: ["Control", "Shift"] }],
        currentEditable: [{ key: "KeyP", modifiers: ["Control", "Shift"] }],
        precedence: KEYBINDING_PRECEDENCE.PRIORITY,
        order: 0,
        restricted: true
      },
      {
        namespace: "dice-so-nice",
        action: "replayRoll",
        name: "重播上次掷骰",
        hint: "在画布上重新播放上次 3D 骰子动画",
        englishName: "Replay Last Roll",
        editable: [{ key: "KeyR", modifiers: ["Alt"] }],
        currentEditable: [],
        precedence: KEYBINDING_PRECEDENCE.DEFERRED,
        order: 3,
        restricted: false
      }
    ],
    prefs: {
      starredSettings: ["core.chatBubbles", "dice-so-nice.sfxVolume"],
      starredMenus: ["dice-so-nice.diceAppearance"],
      starredKeybindings: ["core.target"]
    },
    recentChanges: [
      { id: "core.maxFPS", kind: "setting", namespace: "core", label: "最大帧率上限", sourceTitle: "Core", scope: "client", beforeValue: 30, afterValue: 60, timestamp: 1 }
    ]
  });
}

test("built-in lightweight pinyin supports full syllables, initials, polyphones, collator fallback, and highlight mapping", () => {
  assert.ok(getCharPinyin("重").includes("chong"));
  assert.ok(getCharPinyin("重").includes("zhong"));
  assert.ok(getCharPinyin("骰").includes("tou"));
  assert.ok(getCharPinyin("骰").includes("shai"));

  // Uncommon CJK char falls back to Intl.Collator pinyin initial cleanly.
  const uncommon = getCharPinyin("饕");
  assert.deepEqual(uncommon, ["t"]);

  const py = toPinyinStrings("聊天气泡");
  assert.equal(py.full, "liaotianqipao");
  assert.equal(py.initials, "ltqp");

  const fullMatch = matchPinyin("聊天气泡", "liaotian");
  assert.ok(fullMatch);
  assert.equal(fullMatch.matchType, "full");
  assert.deepEqual(fullMatch.ranges, [{ start: 0, end: 2 }]);

  const prefixMatch = matchPinyin("聊天气泡", "liaoti");
  assert.ok(prefixMatch);
  assert.deepEqual(prefixMatch.ranges, [{ start: 0, end: 2 }]);

  const initialsMatch = matchPinyin("聊天气泡", "ltqp");
  assert.ok(initialsMatch);
  assert.equal(initialsMatch.matchType, "initials");
  assert.deepEqual(initialsMatch.ranges, [{ start: 0, end: 4 }]);

  // Polyphone matching works for both readings.
  assert.ok(matchPinyin("需要重载", "chongzai"));
  assert.ok(matchPinyin("需要重载", "cz"));
  assert.ok(matchPinyin("需要重载", "zhongzai"));
  assert.ok(matchPinyin("骰子音效音量", "touzi"));
  assert.ok(matchPinyin("骰子音效音量", "shaizi"));
  assert.ok(matchPinyin("骰子音效音量", "tzyl") === null); // non-contiguous skipped chars don't falsely match
  assert.ok(matchPinyin("骰子音效音量", "yl"));

  // Non-CJK and empty inputs return null.
  assert.equal(matchPinyin("Chat Bubbles", "chat"), null);
  assert.equal(matchPinyin("聊天气泡", ""), null);
  assert.equal(matchPinyin("聊天气泡", "123"), null);
});

test("mergeHighlightRanges merges overlaps and clamps bounds", () => {
  assert.deepEqual(
    mergeHighlightRanges([{ start: -2, end: 2 }, { start: 2, end: 4 }, { start: 6, end: 20 }], 8),
    [{ start: 0, end: 4 }, { start: 6, end: 8 }]
  );
  assert.deepEqual(mergeHighlightRanges([], 10), []);
});

test("searchCatalog matches across all 8 hit sources with highlights and group distribution", () => {
  const catalog = createSearchCatalog(true);

  // 1. Title (Chinese & pinyin)
  const titleRes = searchCatalog(catalog, { mode: "settings", query: "聊天气泡" });
  assert.equal(titleRes.total, 1);
  assert.equal(titleRes.items[0].id, "core.chatBubbles");
  assert.equal(titleRes.items[0].primarySource, "title");
  assert.deepEqual(titleRes.items[0].hits[0].ranges, [{ start: 0, end: 4 }]);

  const pinyinRes = searchCatalog(catalog, { mode: "settings", query: "ltqp" });
  assert.equal(pinyinRes.items[0].id, "core.chatBubbles");
  assert.equal(pinyinRes.items[0].primarySource, "title");
  assert.deepEqual(pinyinRes.items[0].hits[0].ranges, [{ start: 0, end: 4 }]);

  // 2. English original fallback while UI is Chinese
  const engRes = searchCatalog(catalog, { mode: "settings", query: "Maximum Framerate" });
  assert.equal(engRes.total, 1);
  assert.equal(engRes.items[0].id, "core.maxFPS");
  assert.equal(engRes.items[0].primarySource, "english");

  // 3. Key (`namespace.key`)
  const keyRes = searchCatalog(catalog, { mode: "settings", query: "midi-qol.autoCheckHits" });
  assert.equal(keyRes.total, 1);
  assert.equal(keyRes.items[0].id, "midi-qol.autoCheckHits");
  assert.equal(keyRes.items[0].primarySource, "key");

  // 4. Choice label (localized & English)
  const choiceRes = searchCatalog(catalog, { mode: "settings", query: "变体精细负重" });
  assert.equal(choiceRes.total, 1);
  assert.equal(choiceRes.items[0].id, "dnd5e.encumbrance");
  assert.equal(choiceRes.items[0].primarySource, "choice");

  // 5. Hint
  const hintRes = searchCatalog(catalog, { mode: "settings", query: "桌面碰撞声" });
  assert.equal(hintRes.total, 1);
  assert.equal(hintRes.items[0].id, "dice-so-nice.sfxVolume");
  assert.equal(hintRes.items[0].primarySource, "hint");

  // 6. Module title / id
  const modRes = searchCatalog(catalog, { mode: "settings", query: "dnd5e" });
  assert.equal(modRes.items[0].namespace, "dnd5e");

  // 7. Submenu (`menu`)
  const menuRes = searchCatalog(catalog, { mode: "settings", query: "骰子皮肤工坊" });
  assert.equal(menuRes.total, 1);
  assert.equal(menuRes.items[0].kind, "menu");
  assert.equal(menuRes.items[0].id, "dice-so-nice.diceAppearance");
  assert.equal(menuRes.items[0].primarySource, "menu");

  // 8. Keybinding formatted combo (`binding`), including space-free "ctrl+shift+p"
  const bindingRes = searchCatalog(catalog, { mode: "keybindings", query: "ctrl+shift+p" });
  assert.equal(bindingRes.total, 1);
  assert.equal(bindingRes.items[0].id, "midi-qol.gmOverride");
  assert.equal(bindingRes.items[0].primarySource, "binding");

  // Multi-token cross-field query
  const multiRes = searchCatalog(catalog, { mode: "settings", query: "midi 护甲" });
  assert.equal(multiRes.total, 1);
  assert.equal(multiRes.items[0].id, "midi-qol.autoCheckHits");

  // Multi-token rejects when one token is missing
  const multiMiss = searchCatalog(catalog, { mode: "settings", query: "midi 不存在的词" });
  assert.equal(multiMiss.total, 0);

  // Fuzzy subsequence matching stays inside one word and ranks as a weak match
  const fuzzyRes = searchCatalog(catalog, { mode: "settings", query: "bubls" });
  assert.equal(fuzzyRes.items[0]?.id, "core.chatBubbles");
  assert.equal(fuzzyRes.items[0]?.tier, "weak");
  assert.equal(titleRes.items[0].tier, "strong");
  assert.equal(searchCatalog(catalog, { mode: "settings", query: "chtbbl" }).total, 0, "letters are never stitched across words");
  assert.equal(matchFieldText("A very long description text with unrelated words scattered far apart here", "azx", { allowFuzzy: true }), null);

  // Distribution by source and total vs limit
  const allSettingsRes = searchCatalog(catalog, { mode: "settings", query: "", limit: 2 });
  assert.equal(allSettingsRes.total, 7);
  assert.equal(allSettingsRes.items.length, 2);
  assert.ok(allSettingsRes.distribution.reduce((sum, d) => sum + d.count, 0) === 7);
});

test("fuzzy matching rejects cross-word and cross-key noise while keeping in-word and pinyin hits", () => {
  // Regression: "fps" used to match these by picking letters from separate words or key parts.
  for (const noisy of ["psfx.psfxLocation", "hideForAllPlayers", "Disable Persistent Effect Tips", "dramatic-rolls.disable-npc-rolls"]) {
    assert.equal(matchFieldText(noisy, "fps"), null, `"fps" must not match ${noisy}`);
  }
  assert.equal(matchFieldText("core.maxFPS", "fps")?.fuzzy, false, "substring stays a strong match");
  assert.equal(matchFieldText("performance", "prfrmnce")?.fuzzy, true, "in-word fuzzy still matches");
  assert.equal(matchFieldText("自动旋转指示物", "自动指示物")?.fuzzy, true, "CJK run counts as one word");
  assert.equal(matchFieldText("聊天气泡", "lt")?.fuzzy, false, "pinyin initials are strong");
  assert.equal(matchFieldText("max frame rate", "mxf"), null, "multi-word fuzzy is rejected");
});

test("combinable filter chips work for both Settings mode and Keybindings mode", () => {
  const catalog = createSearchCatalog(true);

  assert.equal(hasActiveSettingsFilter(createDefaultSettingsFilter()), false);
  assert.equal(hasActiveKeybindingsFilter(createDefaultKeybindingsFilter()), false);

  // Scope + modified + reload combined
  const worldModifiedReload = searchCatalog(catalog, {
    mode: "settings",
    query: "",
    settingsFilter: { scopes: ["world"], modifiedOnly: true, reloadOnly: true }
  });
  assert.deepEqual(worldModifiedReload.items.map(i => i.id), ["dnd5e.encumbrance"]);

  // Menus only + starred
  const starredMenus = searchCatalog(catalog, {
    mode: "settings",
    query: "",
    settingsFilter: { menusOnly: true, starredOnly: true }
  });
  assert.deepEqual(starredMenus.items.map(i => i.id), ["dice-so-nice.diceAppearance"]);

  // Player-visible only (for GM auditing) excludes world settings and restricted menus
  const playerAudited = searchCatalog(catalog, {
    mode: "settings",
    query: "",
    settingsFilter: { playerVisibleOnly: true }
  });
  assert.equal(playerAudited.items.some(i => i.id === "dnd5e.encumbrance"), false);
  assert.equal(playerAudited.items.some(i => i.id === "midi-qol.workflowSettings"), false);
  assert.equal(playerAudited.items.some(i => i.id === "core.chatBubbles"), true);
  assert.equal(playerAudited.items.some(i => i.id === "dice-so-nice.diceAppearance"), true);

  // Recent only: settings changed through the workbench
  const recent = searchCatalog(catalog, {
    mode: "settings",
    query: "",
    settingsFilter: { recentOnly: true }
  });
  assert.deepEqual(recent.items.map(i => i.id), ["core.maxFPS"]);
  assert.equal(hasActiveSettingsFilter({ ...createDefaultSettingsFilter(), recentOnly: true }), true);

  // Keybindings filters: conflictsOnly
  const conflictsOnly = searchCatalog(catalog, {
    mode: "keybindings",
    query: "",
    keybindingsFilter: { conflictsOnly: true }
  });
  assert.deepEqual(conflictsOnly.items.map(i => i.id).sort(), ["chat-lens.focusSearch", "core.target"]);

  // Keybindings filters: conflictsOnly + hasUneditableOnly + starredOnly
  const comboFilter = searchCatalog(catalog, {
    mode: "keybindings",
    query: "",
    keybindingsFilter: { conflictsOnly: true, hasUneditableOnly: true, starredOnly: true }
  });
  assert.deepEqual(comboFilter.items.map(i => i.id), ["core.target"]);

  // Keybindings filters: unboundOnly + modifiedOnly
  const unboundModified = searchCatalog(catalog, {
    mode: "keybindings",
    query: "",
    keybindingsFilter: { unboundOnly: true, modifiedOnly: true }
  });
  assert.deepEqual(unboundModified.items.map(i => i.id), ["dice-so-nice.replayRoll"]);
});

test("searchCatalog enforces player permission boundaries", () => {
  const playerCatalog = createSearchCatalog(false);

  // Player cannot find world settings or restricted menus or restricted keybindings by key or name.
  assert.equal(searchCatalog(playerCatalog, { mode: "settings", query: "encumbrance" }).total, 0);
  assert.equal(searchCatalog(playerCatalog, { mode: "settings", query: "workflowSettings" }).total, 0);
  assert.equal(searchCatalog(playerCatalog, { mode: "keybindings", query: "gmOverride" }).total, 0);
  assert.equal(searchCatalog(playerCatalog, { mode: "settings", query: "chatBubbles" }).total, 1);
});

test("key-combo reverse lookup normalizes events, respects precedence/order, reservedModifiers, drafts, and player permissions", () => {
  const gmCatalog = createSearchCatalog(true);
  const playerCatalog = createSearchCatalog(false);

  // Standalone modifier presses return null.
  assert.equal(normalizeRecordedCombo({ code: "ControlLeft", ctrlKey: true }), null);
  assert.equal(normalizeRecordedCombo({ code: "ShiftRight", shiftKey: true }), null);
  assert.equal(normalizeRecordedCombo(null), null);

  // KeyboardEvent-like object normalization.
  const recorded = normalizeRecordedCombo({ code: "KeyP", ctrlKey: true, shiftKey: true });
  assert.deepEqual(recorded, { key: "KeyP", modifiers: ["Control", "Shift"] });

  const macRecorded = normalizeRecordedCombo(
    { code: "KeyP", metaKey: true, shiftKey: true },
    { treatMetaAsControl: true }
  );
  assert.deepEqual(macRecorded, { key: "KeyP", modifiers: ["Control", "Shift"] });

  // Exact conflict lookup for KeyT returns PRIORITY action before NORMAL action.
  const tLookup = lookupKeybindingByCombo(gmCatalog, { code: "KeyT" });
  assert.equal(tLookup.comboKey, "KeyT");
  assert.equal(tLookup.displayCombo, "T");
  assert.equal(tLookup.hasConflict, true);
  assert.deepEqual(
    tLookup.matches.map(m => [m.actionId, m.rank, m.precedenceLabel]),
    [
      ["chat-lens.focusSearch", 1, "priority"],
      ["core.target", 2, "normal"]
    ]
  );

  // Foundry reservedModifiers match: Shift + KeyT triggers core.target (which reserves Shift), NOT chat-lens.focusSearch.
  const shiftTLookup = lookupKeybindingByCombo(gmCatalog, { code: "KeyT", shiftKey: true });
  assert.equal(shiftTLookup.hasConflict, false);
  assert.deepEqual(shiftTLookup.matches.map(m => m.actionId), ["core.target"]);

  // Alt + KeyT does NOT match because Alt is not a reserved modifier on core.target.
  const altTLookup = lookupKeybindingByCombo(gmCatalog, { code: "KeyT", altKey: true });
  assert.equal(altTLookup.matches.length, 0);

  // includeReservedModifiers: false restricts to exact matches only.
  const strictShiftT = lookupKeybindingByCombo(
    gmCatalog,
    { code: "KeyT", shiftKey: true },
    { includeReservedModifiers: false }
  );
  assert.equal(strictShiftT.matches.length, 0);

  // GM sees restricted Ctrl+Shift+P; Player gets 0 matches!
  assert.deepEqual(
    lookupKeybindingByCombo(gmCatalog, { code: "KeyP", ctrlKey: true, shiftKey: true }).matches.map(m => m.actionId),
    ["midi-qol.gmOverride"]
  );
  assert.equal(
    lookupKeybindingByCombo(playerCatalog, { code: "KeyP", ctrlKey: true, shiftKey: true }).matches.length,
    0
  );

  // Draft overlay reflects pending rebinds immediately.
  const draftLookup = lookupKeybindingByCombo(
    playerCatalog,
    { code: "KeyK", altKey: true },
    {
      draftBindings: new Map([
        ["dice-so-nice.replayRoll", [{ key: "KeyK", modifiers: ["Alt"] }]]
      ])
    }
  );
  assert.deepEqual(draftLookup.matches.map(m => m.actionId), ["dice-so-nice.replayRoll"]);

  // Invalid combo input returns safe empty result.
  const emptyLookup = lookupKeybindingByCombo(gmCatalog, { code: "ShiftLeft", shiftKey: true });
  assert.equal(emptyLookup.comboKey, "");
  assert.equal(emptyLookup.matches.length, 0);
  assert.equal(emptyLookup.hasConflict, false);
});
