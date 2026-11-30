// @ts-check

/**
 * Foundry V13 runtime storage adapter for Config Lens.
 * Bridges live `game.settings`, `game.keybindings`, `game.modules`, `game.i18n`,
 * native fallback apps, submenu launchers, FilePicker, and optional sibling modules
 * to pure-domain contracts without coupling domain logic to Foundry globals.
 */

/**
 * @typedef {import('../../types/config-lens.d.ts').ApplyChangePlanResult} ApplyChangePlanResult
 * @typedef {import('../../types/config-lens.d.ts').CatalogBuildInput} CatalogBuildInput
 * @typedef {import('../../types/config-lens.d.ts').ChangePlanSummary} ChangePlanSummary
 * @typedef {import('../../types/config-lens.d.ts').CustomDomainGroup} CustomDomainGroup
 * @typedef {import('../../types/config-lens.d.ts').KeybindingCombo} KeybindingCombo
 * @typedef {import('../../types/config-lens.d.ts').KeybindingDraftEntry} KeybindingDraftEntry
 * @typedef {import('../../types/config-lens.d.ts').OrphanCleanupPlan} OrphanCleanupPlan
 * @typedef {import('../../types/config-lens.d.ts').OrphanCleanupResult} OrphanCleanupResult
 * @typedef {import('../../types/config-lens.d.ts').OrphanDetectionInput} OrphanDetectionInput
 * @typedef {import('../../types/config-lens.d.ts').RawKeybindingAction} RawKeybindingAction
 * @typedef {import('../../types/config-lens.d.ts').RawKeybindingCombo} RawKeybindingCombo
 * @typedef {import('../../types/config-lens.d.ts').RawMenuConfig} RawMenuConfig
 * @typedef {import('../../types/config-lens.d.ts').RawMouseAction} RawMouseAction
 * @typedef {import('../../types/config-lens.d.ts').RawPackageMeta} RawPackageMeta
 * @typedef {import('../../types/config-lens.d.ts').RawSettingConfig} RawSettingConfig
 * @typedef {import('../../types/config-lens.d.ts').RawStoredKeyEntry} RawStoredKeyEntry
 * @typedef {import('../../types/config-lens.d.ts').RecentChangeRecord} RecentChangeRecord
 * @typedef {import('../../types/config-lens.d.ts').ReloadImpactSummary} ReloadImpactSummary
 * @typedef {import('../../types/config-lens.d.ts').RestorePointRecord} RestorePointRecord
 * @typedef {import('../../types/config-lens.d.ts').SettingDraftEntry} SettingDraftEntry
 * @typedef {import('../../types/config-lens.d.ts').UserPreferences} UserPreferences
 * @typedef {import('../../types/config-lens.d.ts').WindowPositionPref} WindowPositionPref
 * @typedef {import('../../types/config-lens.d.ts').WorkbenchAnchor} WorkbenchAnchor
 * @typedef {import('../../types/config-lens.d.ts').WorkbenchMode} WorkbenchMode
 * @typedef {import('../../types/config-lens.d.ts').PageArrangement} PageArrangement
 */

import {
  createDefaultKeybindingsFilter,
  createDefaultSettingsFilter,
  normalizeKeybindingsFilter,
  normalizeSettingsFilter
} from "./search.mjs";

export const MODULE_ID = "config-lens";

export const SETTINGS = Object.freeze({
  USE_NATIVE_SETTINGS: "useNativeSettings",
  USE_NATIVE_CONTROLS: "useNativeControls",
  USER_PREFS: "userPrefs",
  RECENT_CHANGES: "recentChanges",
  RESTORE_POINTS: "restorePoints",
  WINDOW_POSITION: "windowPosition"
});

/** @type {readonly string[]} */
export const DEFAULT_PROTECTED_KEYS = Object.freeze([
  "Escape",
  "Tab",
  "F5",
  "F11",
  "F12",
  "PrintScreen",
  "ScrollLock",
  "NumLock",
  "CapsLock",
  "MetaLeft",
  "MetaRight",
  "OSLeft",
  "OSRight",
  "ControlLeft",
  "ControlRight",
  "ShiftLeft",
  "ShiftRight",
  "AltLeft",
  "AltRight"
]);

/** @returns {UserPreferences} */
export function createDefaultUserPreferences() {
  return {
    starredSettings: [],
    starredMenus: [],
    starredKeybindings: [],
    customGroups: [],
    moduleDomains: {},
    lastMode: "settings",
    lastArrangement: "source",
    collapsedSections: [],
    lastAnchors: {
      settings: null,
      keybindings: null
    },
    lastFilters: {
      settings: createDefaultSettingsFilter(),
      keybindings: createDefaultKeybindingsFilter()
    },
    troubleshootMode: false
  };
}

/**
 * Resolve a translation dictionary value supporting both flat keys and nested objects.
 * @param {Record<string, unknown> | null | undefined} dict
 * @param {string} key
 * @returns {string | null}
 */
function lookupTranslation(dict, key) {
  if (!dict || typeof dict !== "object" || !key) return null;
  if (Object.prototype.hasOwnProperty.call(dict, key)) {
    const direct = dict[key];
    if (typeof direct === "string") return direct;
  }
  if (!key.includes(".")) return null;
  const parts = key.split(".");
  /** @type {unknown} */
  let cursor = dict;
  for (const part of parts) {
    if (!cursor || typeof cursor !== "object" || !Object.prototype.hasOwnProperty.call(cursor, part)) {
      return null;
    }
    cursor = /** @type {Record<string, unknown>} */ (cursor)[part];
  }
  return typeof cursor === "string" ? cursor : null;
}

/**
 * Resolve both the active localized string and original English string for an i18n key or raw text.
 * @param {unknown} raw
 * @returns {{ localized: string, english: string }}
 */
export function resolveLocalizedPair(raw) {
  if (raw === null || raw === undefined) return {localized: "", english: ""};
  const key = String(raw);
  if (!key) return {localized: "", english: ""};

  const i18n = typeof game !== "undefined" ? game?.i18n : undefined;
  if (!i18n) return {localized: key, english: key};

  const localized = typeof i18n.localize === "function" ? String(i18n.localize(key) ?? key) : key;
  const lang = String(i18n.lang ?? "en").toLowerCase();
  if (lang === "en" || lang.startsWith("en-")) {
    return {localized, english: localized};
  }

  const i18nInternal = /** @type {{ _fallback?: Record<string, unknown>, translations?: Record<string, unknown> }} */ (
    /** @type {unknown} */ (i18n)
  );
  const fallbackHit = lookupTranslation(i18nInternal._fallback, key);
  if (fallbackHit !== null) {
    return {localized, english: fallbackHit};
  }

  // If the key is plain literal text rather than an i18n key (not present in active translations), keep it as English too.
  const hasOwnTranslation = typeof i18n.has === "function"
    ? i18n.has(key, false)
    : lookupTranslation(i18nInternal.translations, key) !== null;
  if (!hasOwnTranslation && localized === key) {
    return {localized, english: key};
  }
  return {localized, english: ""};
}

/**
 * Extract relationship IDs safely from Foundry V13 relationship Sets, Arrays, or plain objects.
 * @param {unknown} list
 * @returns {string[]}
 */
function extractRelationIds(list) {
  if (!list) return [];
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  /** @param {unknown} item */
  const pushItem = item => {
    const id = typeof item === "string"
      ? item.trim()
      : (item && typeof item === "object" && "id" in item && typeof item.id === "string" ? item.id.trim() : "");
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  };
  if (Array.isArray(list)) {
    for (const item of list) pushItem(item);
  } else if (typeof (/** @type {{ [Symbol.iterator]?: unknown }} */ (list))[Symbol.iterator] === "function") {
    for (const item of /** @type {Iterable<unknown>} */ (list)) pushItem(item);
  }
  return out;
}

/**
 * Convert a Foundry package (Module or System) into a `RawPackageMeta`.
 * @param {unknown} pkg
 * @param {"system" | "module"} kind
 * @returns {RawPackageMeta | null}
 */
function normalizePackageMeta(pkg, kind) {
  if (!pkg || typeof pkg !== "object") return null;
  const p = /** @type {Record<string, unknown>} */ (pkg);
  const id = typeof p.id === "string" ? p.id.trim() : "";
  if (!id) return null;
  const rel = /** @type {Record<string, unknown> | undefined} */ (
    p.relationships && typeof p.relationships === "object" ? p.relationships : undefined
  );
  return {
    id,
    title: typeof p.title === "string" && p.title.trim() ? p.title.trim() : id,
    version: typeof p.version === "string" ? p.version : "",
    active: kind === "system" ? true : Boolean(p.active),
    kind,
    description: typeof p.description === "string" ? p.description : "",
    requires: extractRelationIds(rel?.requires),
    recommends: extractRelationIds(rel?.recommends),
    conflicts: extractRelationIds(rel?.conflicts)
  };
}

/**
 * Iterate a Map, Collection, Array, or generic Iterable into values.
 * @template T
 * @param {unknown} collection
 * @returns {T[]}
 */
function iterateValues(collection) {
  if (!collection) return [];
  if (Array.isArray(collection)) return /** @type {T[]} */ (collection);
  if (collection instanceof Map) return Array.from(collection.values());
  const maybeObj = /** @type {{ values?: () => Iterable<T>, [Symbol.iterator]?: () => Iterator<T> }} */ (collection);
  if (typeof maybeObj.values === "function") return Array.from(maybeObj.values());
  if (typeof maybeObj[Symbol.iterator] === "function") return Array.from(/** @type {Iterable<T>} */ (collection));
  return [];
}

/**
 * Derive a stable runtime type name from a Foundry setting `type` definition.
 * @param {unknown} settingType
 * @returns {string}
 */
function resolveSettingTypeName(settingType) {
  if (settingType === Boolean) return "Boolean";
  if (settingType === Number) return "Number";
  if (settingType === String) return "String";
  if (settingType === Object) return "Object";
  if (settingType === Array) return "Array";
  if (typeof settingType === "function") {
    return settingType.name || "Function";
  }
  if (settingType && typeof settingType === "object") {
    const ctorName = settingType.constructor?.name;
    if (ctorName && ctorName !== "Object") return ctorName;
  }
  return "";
}

/**
 * Normalize a Foundry setting's `choices` dictionary (supporting both direct config and DataField choices).
 * @param {unknown} rawChoices
 * @returns {{ choices: Record<string, string> | null, englishChoices: Record<string, string> | null }}
 */
function resolveChoices(rawChoices) {
  const source = typeof rawChoices === "function"
    ? safeCall(/** @type {() => unknown} */ (rawChoices))
    : rawChoices;
  if (!source || typeof source !== "object") {
    return {choices: null, englishChoices: null};
  }
  /** @type {Record<string, string>} */
  const choices = {};
  /** @type {Record<string, string>} */
  const englishChoices = {};
  let count = 0;

  if (Array.isArray(source)) {
    for (const item of source) {
      const val = String(item);
      const pair = resolveLocalizedPair(val);
      choices[val] = pair.localized;
      englishChoices[val] = pair.english;
      count++;
    }
  } else {
    for (const [k, v] of Object.entries(source)) {
      const labelRaw = v && typeof v === "object" && "label" in v
        ? /** @type {{ label?: unknown }} */ (v).label
        : v;
      const pair = resolveLocalizedPair(labelRaw ?? k);
      choices[k] = pair.localized;
      englishChoices[k] = pair.english;
      count++;
    }
  }
  return count > 0 ? {choices, englishChoices} : {choices: null, englishChoices: null};
}

/**
 * @template T
 * @param {() => T} fn
 * @returns {T | undefined}
 */
function safeCall(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

/**
 * Extract numeric range metadata from either `cfg.range` or a V13 `NumberField`.
 * @param {Record<string, unknown>} cfg
 * @returns {{ range: { min: number, max: number, step?: number } | null, integer: boolean, nullable: boolean }}
 */
function resolveNumericMeta(cfg) {
  const field = cfg.type && typeof cfg.type === "object" ? /** @type {Record<string, unknown>} */ (cfg.type) : null;
  const fieldOpts = field?.options && typeof field.options === "object"
    ? /** @type {Record<string, unknown>} */ (field.options)
    : null;
  const integer = Boolean(cfg.integer ?? field?.integer ?? fieldOpts?.integer);
  const nullable = Boolean(cfg.nullable ?? field?.nullable ?? fieldOpts?.nullable);

  const rawRange = cfg.range && typeof cfg.range === "object" ? /** @type {Record<string, unknown>} */ (cfg.range) : null;
  if (rawRange && Number.isFinite(Number(rawRange.min)) && Number.isFinite(Number(rawRange.max))) {
    const step = Number(rawRange.step);
    return {
      range: {
        min: Number(rawRange.min),
        max: Number(rawRange.max),
        step: Number.isFinite(step) && step > 0 ? step : (integer ? 1 : 0.1)
      },
      integer,
      nullable
    };
  }

  const fieldMin = field?.min ?? fieldOpts?.min;
  const fieldMax = field?.max ?? fieldOpts?.max;
  if (fieldMin !== undefined && fieldMin !== null && fieldMax !== undefined && fieldMax !== null) {
    const min = Number(fieldMin);
    const max = Number(fieldMax);
    if (Number.isFinite(min) && Number.isFinite(max)) {
      const rawStep = field?.step ?? fieldOpts?.step;
      const step = Number(rawStep);
      return {
        range: {
          min,
          max,
          step: Number.isFinite(step) && step > 0 ? step : (integer ? 1 : 0.1)
        },
        integer,
        nullable
      };
    }
  }
  return {range: null, integer, nullable};
}

/**
 * Resolve file picker type hint from `cfg.filePicker` or a V13 `FilePathField`.
 * @param {Record<string, unknown>} cfg
 * @param {string} typeName
 * @returns {string | boolean | null}
 */
function resolveFilePicker(cfg, typeName) {
  if (typeof cfg.filePicker === "string" && cfg.filePicker.trim()) return cfg.filePicker.trim();
  if (cfg.filePicker === true) return "any";
  if (typeName === "FilePathField") {
    const field = /** @type {Record<string, unknown>} */ (cfg.type);
    const categories = Array.isArray(field?.categories) ? field.categories : [];
    const first = categories.find(c => typeof c === "string");
    if (typeof first === "string") return first.toLowerCase();
    return "any";
  }
  return null;
}

/**
 * Normalize raw combo signature for stripping uneditable bindings from combined binding lists.
 * @param {RawKeybindingCombo} combo
 * @returns {string}
 */
function comboMatchKey(combo) {
  const mods = Array.isArray(combo.modifiers)
    ? combo.modifiers.map(m => String(m).trim().toLowerCase()).sort().join("+")
    : "";
  return `${mods}|${String(combo.key ?? "").trim()}`;
}

/**
 * Subtract `uneditable` bindings from a combined active binding list to recover editable bindings.
 * @param {readonly RawKeybindingCombo[]} combined
 * @param {readonly RawKeybindingCombo[]} uneditable
 * @returns {RawKeybindingCombo[]}
 */
function subtractUneditable(combined, uneditable) {
  if (!uneditable.length) return combined.map(c => ({
    key: String(c.key),
    modifiers: Array.isArray(c.modifiers) ? c.modifiers.map(String) : [],
    ...(c.logicalKey ? {logicalKey: String(c.logicalKey)} : {})
  }));
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const u of uneditable) {
    const sig = comboMatchKey(u);
    counts.set(sig, (counts.get(sig) ?? 0) + 1);
  }
  /** @type {RawKeybindingCombo[]} */
  const editable = [];
  for (const item of combined) {
    const sig = comboMatchKey(item);
    const remaining = counts.get(sig) ?? 0;
    if (remaining > 0) {
      counts.set(sig, remaining - 1);
      continue;
    }
    editable.push({
      key: String(item.key),
      modifiers: Array.isArray(item.modifiers) ? item.modifiers.map(String) : [],
      ...(item.logicalKey ? {logicalKey: String(item.logicalKey)} : {})
    });
  }
  return editable;
}

/**
 * Curated Foundry V13 readonly mouse actions, localized through `game.i18n` with graceful fallbacks.
 * @returns {RawMouseAction[]}
 */
export function readMouseActions() {
  const isZh = typeof game !== "undefined" && /^(zh|cn)/i.test(String(game?.i18n?.lang ?? ""));

  /**
   * @param {string} i18nKey
   * @param {string} enFallback
   * @param {string} zhFallback
   * @returns {{ localized: string, english: string }}
   */
  const pickLabel = (i18nKey, enFallback, zhFallback) => {
    const i18n = typeof game !== "undefined" ? game?.i18n : undefined;
    if (i18n?.has?.(i18nKey)) {
      const pair = resolveLocalizedPair(i18nKey);
      return {
        localized: pair.localized || (isZh ? zhFallback : enFallback),
        english: pair.english || enFallback
      };
    }
    return {
      localized: isZh ? zhFallback : enFallback,
      english: enFallback
    };
  };

  /** @type {Array<{ id: string, category: string, i18n: string, en: string, zh: string, hintEn: string, hintZh: string, bindingEn: string, bindingZh: string, modifiers?: string[], restricted?: boolean }>} */
  const specs = [
    {
      id: "mouse.canvasPan",
      category: isZh ? "画布导航" : "Canvas Navigation",
      i18n: "CONTROLS.CanvasPan",
      en: "Pan Canvas",
      zh: "平移画布",
      hintEn: "Click and drag with the right mouse button to pan across the scene canvas.",
      hintZh: "按住鼠标右键并拖动以平移场景画布。",
      bindingEn: "Right-Click + Drag",
      bindingZh: "右键拖动"
    },
    {
      id: "mouse.canvasZoom",
      category: isZh ? "画布导航" : "Canvas Navigation",
      i18n: "CONTROLS.CanvasZoom",
      en: "Zoom Canvas",
      zh: "缩放画布",
      hintEn: "Scroll the mouse wheel up or down to zoom the scene view in or out.",
      hintZh: "向上或向下滚动鼠标滚轮以放大或缩小画布视图。",
      bindingEn: "Mouse Wheel",
      bindingZh: "鼠标滚轮"
    },
    {
      id: "mouse.select",
      category: isZh ? "对象选择与交互" : "Selection & Interaction",
      i18n: "CONTROLS.SelectObject",
      en: "Select / Control Object",
      zh: "选中 / 控制对象",
      hintEn: "Left-click a token or placeable object to select or control it.",
      hintZh: "左键点击指示物或画布对象以选中或控制。",
      bindingEn: "Left-Click",
      bindingZh: "左键点击"
    },
    {
      id: "mouse.multiSelect",
      category: isZh ? "对象选择与交互" : "Selection & Interaction",
      i18n: "CONTROLS.MultiSelect",
      en: "Multi-Select Objects",
      zh: "框选 / 多选对象",
      hintEn: "Drag a selection box or hold Shift while left-clicking to select multiple objects.",
      hintZh: "左键拖拽框选，或按住 Shift 左键点击多个对象。",
      bindingEn: "Left-Click Drag / Shift + Left-Click",
      bindingZh: "左键拖拽 / Shift + 左键",
      modifiers: ["Shift"]
    },
    {
      id: "mouse.openSheet",
      category: isZh ? "对象选择与交互" : "Selection & Interaction",
      i18n: "CONTROLS.OpenSheet",
      en: "Open Sheet / Configure",
      zh: "打开角色卡 / 配置窗口",
      hintEn: "Double left-click an object or token to open its configuration or actor sheet.",
      hintZh: "双击左键打开指示物角色卡或画布对象配置。",
      bindingEn: "Double Left-Click",
      bindingZh: "双击左键"
    },
    {
      id: "mouse.openHud",
      category: isZh ? "对象选择与交互" : "Selection & Interaction",
      i18n: "CONTROLS.OpenHUD",
      en: "Toggle Object HUD",
      zh: "打开对象快捷面板 (HUD)",
      hintEn: "Right-click a token, tile, or drawing to open its quick HUD controls.",
      hintZh: "右键点击指示物、图块或绘图以切换其快捷操作面板。",
      bindingEn: "Right-Click",
      bindingZh: "右键点击"
    },
    {
      id: "mouse.targetToken",
      category: isZh ? "对象选择与交互" : "Selection & Interaction",
      i18n: "CONTROLS.TargetToken",
      en: "Target Token",
      zh: "锁定目标指示物",
      hintEn: "Double right-click any token to toggle targeting on it (Shift to keep existing targets).",
      hintZh: "双击右键切换目标锁定（按住 Shift 保留已有目标）。",
      bindingEn: "Double Right-Click",
      bindingZh: "双击右键"
    },
    {
      id: "mouse.rotateFine",
      category: isZh ? "旋转与测量" : "Rotation & Measurement",
      i18n: "CONTROLS.RotateObject",
      en: "Rotate Object (Fine / Coarse)",
      zh: "旋转对象（微调 / 步进）",
      hintEn: "Hold Shift + Mouse Wheel for coarse rotation, or Ctrl + Mouse Wheel for fine rotation.",
      hintZh: "按住 Shift + 滚轮大步进旋转，或 Ctrl + 滚轮精细旋转。",
      bindingEn: "Shift / Ctrl + Mouse Wheel",
      bindingZh: "Shift / Ctrl + 滚轮",
      modifiers: ["Shift", "Control"]
    },
    {
      id: "mouse.ruler",
      category: isZh ? "旋转与测量" : "Rotation & Measurement",
      i18n: "CONTROLS.MeasureDistance",
      en: "Measure Distance (Ruler)",
      zh: "快速标尺测距",
      hintEn: "Hold Ctrl and drag with the left mouse button to measure distance; right-click to add waypoints.",
      hintZh: "按住 Ctrl 并左键拖拽测量距离；途中点击右键添加路径点。",
      bindingEn: "Ctrl + Left-Click Drag",
      bindingZh: "Ctrl + 左键拖拽",
      modifiers: ["Control"]
    },
    {
      id: "mouse.ping",
      category: isZh ? "协作与提示" : "Collaboration & Pings",
      i18n: "CONTROLS.CanvasPing",
      en: "Ping Canvas Location",
      zh: "画布信号定位 (Ping)",
      hintEn: "Press and hold the left mouse button on the canvas to send a visual ping to all players.",
      hintZh: "在画布空白处长按鼠标左键向所有玩家发送位置提示。",
      bindingEn: "Left-Click Hold",
      bindingZh: "长按左键"
    },
    {
      id: "mouse.alertPing",
      category: isZh ? "协作与提示" : "Collaboration & Pings",
      i18n: "CONTROLS.AlertPing",
      en: "Pull View / Alert Ping",
      zh: "警示信号 / 强制聚焦视野",
      hintEn: "Hold Shift + Left-Click Hold to pull all players' camera views to the pinged location (GM).",
      hintZh: "按住 Shift 并长按左键发出警示信号，GM 可将全员视野拉至该处。",
      bindingEn: "Shift + Left-Click Hold",
      bindingZh: "Shift + 长按左键",
      modifiers: ["Shift"],
      restricted: true
    }
  ];

  return specs.map(spec => {
    const label = pickLabel(spec.i18n, spec.en, spec.zh);
    return {
      id: spec.id,
      category: spec.category,
      name: label.localized,
      hint: isZh ? spec.hintZh : spec.hintEn,
      englishName: label.english,
      englishHint: spec.hintEn,
      binding: isZh ? spec.bindingZh : spec.bindingEn,
      modifiers: spec.modifiers ?? [],
      restricted: Boolean(spec.restricted)
    };
  });
}

/**
 * Extract normalized `{ namespace, key, fullKey }` from a Foundry Map key and config object.
 * In live Foundry V13, `game.settings.menus` stores `menu.key` already prefixed with
 * `"namespace."` (e.g. `"core.uiConfigMenu"`), so stripping any redundant leading
 * `${namespace}.` avoids double-prefixed IDs like `"core.core.uiConfigMenu"`.
 * @param {string} mapKey
 * @param {Record<string, unknown>} cfg
 * @returns {{ namespace: string, key: string, fullKey: string } | null}
 */
export function resolveNamespacedKey(mapKey, cfg) {
  const rawMapKey = String(mapKey ?? "");
  const dotIdx = rawMapKey.indexOf(".");
  const namespace = typeof cfg.namespace === "string" && cfg.namespace
    ? cfg.namespace
    : (dotIdx > 0 ? rawMapKey.slice(0, dotIdx) : "");
  if (!namespace) return null;

  const prefix = `${namespace}.`;
  const rawKey = typeof cfg.key === "string" && cfg.key
    ? cfg.key
    : (rawMapKey.startsWith(prefix) ? rawMapKey.slice(prefix.length) : rawMapKey);
  const key = rawKey.startsWith(prefix) ? rawKey.slice(prefix.length) : rawKey;
  if (!key) return null;
  const fullKey = `${namespace}.${key}`;
  return {namespace, key, fullKey};
}

/**
 * Convert normalized keybinding combos to Foundry V13 `game.keybindings.set` payloads.
 * Foundry V13 `KeyboardManager.MODIFIER_KEYS` only accepts Control / Shift / Alt
 * (mapping Mac Command/Meta to Control), so normalizing `"Meta"` to `"Control"` prevents
 * validation rejections on imported or cross-platform combos.
 * @param {readonly KeybindingCombo[]} combos
 * @returns {KeybindingCombo[]}
 */
export function toFoundryKeybindings(combos) {
  /** @type {readonly import('../../types/config-lens.d.ts').ModifierKey[]} */
  const order = ["Control", "Alt", "Shift"];
  return combos.map(combo => {
    /** @type {Set<import('../../types/config-lens.d.ts').ModifierKey>} */
    const mods = new Set();
    for (const m of combo.modifiers ?? []) {
      mods.add(m === "Meta" ? "Control" : m);
    }
    const sorted = order.filter(m => mods.has(m));
    return {
      key: combo.key,
      modifiers: sorted,
      ...(combo.logicalKey ? {logicalKey: combo.logicalKey} : {})
    };
  });
}

/**
 * Read live Foundry V13 state into a `CatalogBuildInput` ready for `buildConfigCatalog`.
 * @param {{
 *   isGM?: boolean,
 *   prefs?: Partial<UserPreferences> | null,
 *   recentChanges?: readonly RecentChangeRecord[]
 * }} [options]
 * @returns {CatalogBuildInput}
 */
export function readCatalogInput(options = {}) {
  const hasGame = typeof game !== "undefined" && Boolean(game);
  const isGM = typeof options.isGM === "boolean"
    ? options.isGM
    : Boolean(hasGame ? game.user?.isGM : false);
  const locale = hasGame ? String(game.i18n?.lang ?? "en") : "en";

  const system = hasGame ? normalizePackageMeta(game.system, "system") : null;
  /** @type {RawPackageMeta[]} */
  const modules = [];
  if (hasGame && game.modules) {
    for (const mod of iterateValues(game.modules)) {
      const normalized = normalizePackageMeta(mod, "module");
      if (normalized) modules.push(normalized);
    }
  }

  /** @type {RawSettingConfig[]} */
  const settings = [];
  if (hasGame && game.settings?.settings) {
    const entries = game.settings.settings instanceof Map
      ? Array.from(game.settings.settings.entries())
      : Object.entries(game.settings.settings);
    for (const [mapKey, rawCfg] of entries) {
      if (!rawCfg || typeof rawCfg !== "object") continue;
      const cfg = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (rawCfg));
      const resolved = resolveNamespacedKey(String(mapKey), cfg);
      if (!resolved) continue;
      const {namespace, key, fullKey} = resolved;
      const namePair = resolveLocalizedPair(cfg.name ?? key);
      const hintPair = resolveLocalizedPair(cfg.hint ?? "");
      const typeName = resolveSettingTypeName(cfg.type);
      const fieldObj = cfg.type && typeof cfg.type === "object"
        ? /** @type {Record<string, unknown>} */ (cfg.type)
        : null;
      const {choices, englishChoices} = resolveChoices(cfg.choices ?? fieldObj?.choices);
      const {range, integer, nullable} = resolveNumericMeta(cfg);
      const filePicker = resolveFilePicker(cfg, typeName);
      const defaultValue = cfg.default !== undefined
        ? cfg.default
        : (fieldObj && "initial" in fieldObj ? fieldObj.initial : undefined);

      let currentValue = defaultValue;
      try {
        currentValue = /** @type {(ns: string, k: string) => unknown} */ (
          /** @type {unknown} */ (game.settings.get.bind(game.settings))
        )(namespace, key);
      } catch {
        currentValue = defaultValue;
      }

      settings.push({
        fullKey,
        namespace,
        key,
        name: namePair.localized || key,
        hint: hintPair.localized,
        englishName: namePair.english || (namePair.localized || key),
        englishHint: hintPair.english,
        scope: typeof cfg.scope === "string" ? cfg.scope : "client",
        config: Boolean(cfg.config),
        type: cfg.type,
        typeName,
        choices,
        englishChoices,
        range,
        filePicker,
        default: defaultValue,
        value: currentValue,
        requiresReload: Boolean(cfg.requiresReload),
        integer,
        nullable
      });
    }
  }

  /** @type {RawMenuConfig[]} */
  const menus = [];
  if (hasGame && game.settings?.menus) {
    const entries = game.settings.menus instanceof Map
      ? Array.from(game.settings.menus.entries())
      : Object.entries(game.settings.menus);
    for (const [mapKey, rawMenu] of entries) {
      if (!rawMenu || typeof rawMenu !== "object") continue;
      const menu = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (rawMenu));
      const resolved = resolveNamespacedKey(String(mapKey), menu);
      if (!resolved) continue;
      const {namespace, key, fullKey} = resolved;
      const namePair = resolveLocalizedPair(menu.name ?? key);
      const labelPair = resolveLocalizedPair(menu.label ?? menu.name ?? key);
      const hintPair = resolveLocalizedPair(menu.hint ?? "");
      menus.push({
        fullKey,
        namespace,
        key,
        name: namePair.localized || key,
        label: labelPair.localized || namePair.localized || key,
        hint: hintPair.localized,
        englishName: namePair.english || namePair.localized || key,
        englishLabel: labelPair.english || labelPair.localized || key,
        englishHint: hintPair.english,
        icon: typeof menu.icon === "string" ? menu.icon : "fa-solid fa-sliders",
        restricted: Boolean(menu.restricted),
        type: menu.type
      });
    }
  }

  /** @type {Record<string, unknown> | null} */
  let storedKeybindingsMap = null;
  if (hasGame && game.settings) {
    try {
      const rawStored = /** @type {(ns: string, k: string) => unknown} */ (
        /** @type {unknown} */ (game.settings.get.bind(game.settings))
      )("core", "keybindings");
      if (rawStored && typeof rawStored === "object") {
        storedKeybindingsMap = /** @type {Record<string, unknown>} */ (rawStored);
      }
    } catch {
      storedKeybindingsMap = null;
    }
  }

  /** @type {RawKeybindingAction[]} */
  const keybindings = [];
  if (hasGame && game.keybindings?.actions) {
    const entries = game.keybindings.actions instanceof Map
      ? Array.from(game.keybindings.actions.entries())
      : Object.entries(game.keybindings.actions);
    let fallbackOrder = 0;
    for (const [actionId, rawAction] of entries) {
      if (!rawAction || typeof rawAction !== "object") continue;
      const cfg = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (rawAction));
      const namespace = typeof cfg.namespace === "string" && cfg.namespace
        ? cfg.namespace
        : String(actionId).split(".")[0] ?? "";
      const action = String(actionId).startsWith(`${namespace}.`)
        ? String(actionId).slice(namespace.length + 1)
        : String(actionId);
      if (!namespace || !action) continue;
      const id = `${namespace}.${action}`;

      const namePair = resolveLocalizedPair(cfg.name ?? action);
      const hintPair = resolveLocalizedPair(cfg.hint ?? "");
      const uneditable = Array.isArray(cfg.uneditable)
        ? /** @type {RawKeybindingCombo[]} */ (cfg.uneditable)
        : [];
      const defaultEditable = Array.isArray(cfg.editable)
        ? /** @type {RawKeybindingCombo[]} */ (cfg.editable)
        : [];

      /** @type {RawKeybindingCombo[] | null} */
      let currentEditable = null;
      if (storedKeybindingsMap && Object.prototype.hasOwnProperty.call(storedKeybindingsMap, id)) {
        const stored = storedKeybindingsMap[id];
        if (Array.isArray(stored)) {
          currentEditable = /** @type {RawKeybindingCombo[]} */ (stored);
        }
      }

      /** @type {RawKeybindingCombo[] | undefined} */
      let currentRaw;
      try {
        const fetched = game.keybindings.get(namespace, action);
        if (Array.isArray(fetched)) currentRaw = /** @type {RawKeybindingCombo[]} */ (fetched);
      } catch {
        currentRaw = undefined;
      }

      if (currentEditable === null) {
        if (currentRaw) {
          currentEditable = subtractUneditable(currentRaw, uneditable);
        } else {
          currentEditable = defaultEditable;
        }
      }

      const reservedModifiers = Array.isArray(cfg.reservedModifiers)
        ? cfg.reservedModifiers.map(String)
        : [];

      const precedence = typeof cfg.precedence === "number" && Number.isFinite(cfg.precedence)
        ? cfg.precedence
        : 1;
      const order = typeof cfg.order === "number" && Number.isFinite(cfg.order)
        ? cfg.order
        : fallbackOrder;
      fallbackOrder++;

      keybindings.push({
        id,
        namespace,
        action,
        name: namePair.localized || action,
        hint: hintPair.localized,
        englishName: namePair.english || namePair.localized || action,
        englishHint: hintPair.english,
        editable: defaultEditable,
        uneditable,
        current: currentRaw,
        currentEditable,
        reservedModifiers,
        precedence,
        order,
        restricted: Boolean(cfg.restricted),
        repeat: Boolean(cfg.repeat)
      });
    }
  }

  return {
    isGM,
    locale,
    system,
    modules,
    settings,
    menus,
    keybindings,
    mouseActions: readMouseActions(),
    prefs: options.prefs !== undefined ? options.prefs : readUserPreferences(),
    recentChanges: options.recentChanges !== undefined ? options.recentChanges : readRecentChanges()
  };
}

/**
 * Read raw world and client storage entries for orphaned settings analysis.
 * @param {{ isGM?: boolean }} [options]
 * @returns {OrphanDetectionInput}
 */
export function readOrphanDetectionInput(options = {}) {
  const hasGame = typeof game !== "undefined" && Boolean(game);
  const isGM = typeof options.isGM === "boolean"
    ? options.isGM
    : Boolean(hasGame ? game.user?.isGM : false);
  const systemId = hasGame ? String(game.system?.id ?? "") : "";

  /** @type {Set<string>} */
  const registeredSettingKeys = new Set();
  if (hasGame && game.settings?.settings) {
    if (game.settings.settings instanceof Map) {
      for (const k of game.settings.settings.keys()) registeredSettingKeys.add(String(k));
    } else {
      for (const k of Object.keys(game.settings.settings)) registeredSettingKeys.add(String(k));
    }
  }

  /** @type {Set<string>} */
  const activeModuleIds = new Set();
  /** @type {RawPackageMeta[]} */
  const installedModules = [];
  if (hasGame && game.modules) {
    for (const mod of iterateValues(game.modules)) {
      const normalized = normalizePackageMeta(mod, "module");
      if (!normalized) continue;
      installedModules.push(normalized);
      if (normalized.active) activeModuleIds.add(normalized.id);
    }
  }

  /** @type {RawStoredKeyEntry[]} */
  const worldEntries = [];
  const worldStorage = hasGame ? game.settings?.storage?.get?.("world") : undefined;
  if (worldStorage) {
    for (const doc of iterateValues(worldStorage)) {
      if (!doc || typeof doc !== "object") continue;
      const d = /** @type {Record<string, unknown>} */ (doc);
      const fullKey = typeof d.key === "string" ? d.key : "";
      const dot = fullKey.indexOf(".");
      if (dot <= 0 || dot === fullKey.length - 1) continue;
      // User-scoped Setting documents belong to specific users; avoid exposing another user's private settings to non-GMs.
      const docUser = typeof d.user === "string" ? d.user : null;
      const currentUserId = hasGame ? game.user?.id ?? null : null;
      if (!isGM && docUser && docUser !== currentUserId) continue;
      worldEntries.push({
        fullKey,
        namespace: fullKey.slice(0, dot),
        key: fullKey.slice(dot + 1),
        storageScope: "world",
        documentId: typeof d.id === "string" ? d.id : (typeof d._id === "string" ? d._id : null),
        rawValue: d.value
      });
    }
  }

  /** @type {RawStoredKeyEntry[]} */
  const clientEntries = [];
  const clientStorage = hasGame ? game.settings?.storage?.get?.("client") : undefined;
  if (clientStorage && typeof (/** @type {Storage} */ (clientStorage)).length === "number") {
    const storage = /** @type {Storage} */ (clientStorage);
    for (let i = 0; i < storage.length; i++) {
      const fullKey = storage.key(i);
      if (!fullKey) continue;
      const dot = fullKey.indexOf(".");
      if (dot <= 0 || dot === fullKey.length - 1) continue;
      let rawValue = null;
      try {
        rawValue = storage.getItem(fullKey);
      } catch {
        rawValue = null;
      }
      clientEntries.push({
        fullKey,
        namespace: fullKey.slice(0, dot),
        key: fullKey.slice(dot + 1),
        storageScope: "client",
        documentId: null,
        rawValue
      });
    }
  }

  return {
    isGM,
    systemId,
    registeredSettingKeys,
    activeModuleIds,
    installedModules,
    worldEntries,
    clientEntries,
    protectedNamespaces: ["core", systemId, MODULE_ID, "foundry", "tour", "prosemirror"].filter(Boolean)
  };
}

/**
 * Commit a reviewed change plan to live Foundry storage (`game.settings.set` & `game.keybindings.set`).
 * @param {ChangePlanSummary} summary
 * @param {{ restorePoint?: RestorePointRecord | null }} [options]
 * @returns {Promise<ApplyChangePlanResult>}
 */
export async function applyChangePlan(summary, options = {}) {
  /** @type {string[]} */
  const appliedSettings = [];
  /** @type {string[]} */
  const appliedKeybindings = [];
  /** @type {Array<{ id: string, kind: "setting" | "keybinding", error: string }>} */
  const failed = [];
  /** @type {SettingDraftEntry[]} */
  const appliedWorldReload = [];
  /** @type {SettingDraftEntry[]} */
  const appliedClientReload = [];

  const hasGame = typeof game !== "undefined" && Boolean(game);
  const setSetting = hasGame && game.settings
    ? /** @type {(ns: string, k: string, v: unknown) => Promise<unknown>} */ (
      /** @type {unknown} */ (game.settings.set.bind(game.settings))
    )
    : null;
  const setKeybinding = hasGame && game.keybindings
    ? /** @type {(ns: string, act: string, bindings?: KeybindingCombo[]) => Promise<void>} */ (
      /** @type {unknown} */ (game.keybindings.set.bind(game.keybindings))
    )
    : null;

  for (const entry of summary.entries) {
    if (entry.kind === "setting") {
      if (!setSetting) {
        failed.push({id: entry.id, kind: "setting", error: "game.settings unavailable"});
        continue;
      }
      try {
        await setSetting(entry.namespace, entry.key, entry.afterValue);
        appliedSettings.push(entry.id);
        if (entry.requiresReload) {
          if (entry.scope === "world") appliedWorldReload.push(entry);
          else appliedClientReload.push(entry);
        }
      } catch (error) {
        failed.push({
          id: entry.id,
          kind: "setting",
          error: error instanceof Error ? error.message : String(error)
        });
      }
    } else {
      if (!setKeybinding) {
        failed.push({id: entry.id, kind: "keybinding", error: "game.keybindings unavailable"});
        continue;
      }
      try {
        if (entry.isResetToDefault) {
          await setKeybinding(entry.namespace, entry.action, undefined);
        } else {
          await setKeybinding(entry.namespace, entry.action, toFoundryKeybindings(entry.afterValue));
        }
        appliedKeybindings.push(entry.id);
      } catch (error) {
        failed.push({
          id: entry.id,
          kind: "keybinding",
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }

  /** @type {ReloadImpactSummary} */
  const reload = {
    required: appliedWorldReload.length > 0 || appliedClientReload.length > 0,
    worldReloadRequired: appliedWorldReload.length > 0,
    clientReloadRequired: appliedClientReload.length > 0,
    worldEntries: appliedWorldReload,
    clientEntries: appliedClientReload,
    allEntries: [...appliedWorldReload, ...appliedClientReload]
  };

  return {
    appliedSettings,
    appliedKeybindings,
    failed,
    reload,
    restorePoint: options.restorePoint ?? null
  };
}

/**
 * Trigger a client reload or Foundry's world-wide reload flow when explicitly requested by the user.
 * @param {{ worldReload?: boolean }} [options]
 * @returns {Promise<boolean>}
 */
export async function triggerReload(options = {}) {
  const worldReload = Boolean(options.worldReload);
  if (worldReload) {
    const SettingsConfigClass = typeof foundry !== "undefined"
      ? /** @type {{ reloadConfirm?: (opts?: { world?: boolean }) => Promise<unknown> } | undefined} */ (
        /** @type {unknown} */ (foundry?.applications?.settings?.SettingsConfig)
      )
      : undefined;
    if (typeof SettingsConfigClass?.reloadConfirm === "function") {
      await SettingsConfigClass.reloadConfirm({world: true});
      return true;
    }
    if (typeof game !== "undefined" && game.socket?.emit) {
      game.socket.emit("reload");
    }
  }
  if (typeof foundry !== "undefined" && typeof foundry?.utils?.debouncedReload === "function") {
    foundry.utils.debouncedReload();
    return true;
  }
  if (typeof window !== "undefined" && typeof window.location?.reload === "function") {
    window.location.reload();
    return true;
  }
  return false;
}

/**
 * Execute an explicitly confirmed orphan cleanup plan.
 * @param {OrphanCleanupPlan} plan
 * @returns {Promise<OrphanCleanupResult>}
 */
export async function executeOrphanCleanup(plan) {
  /** @type {string[]} */
  const deletedWorld = [];
  /** @type {string[]} */
  const deletedClient = [];
  /** @type {Array<{ fullKey: string, error: string }>} */
  const failed = [];

  const hasGame = typeof game !== "undefined" && Boolean(game);
  const isGM = Boolean(hasGame ? game.user?.isGM : false);

  if (plan.worldDeletes.length > 0) {
    if (!isGM) {
      for (const item of plan.worldDeletes) {
        failed.push({fullKey: item.fullKey, error: "GM permission required"});
      }
    } else {
      const worldStorage = game.settings?.storage?.get?.("world");
      const docs = worldStorage ? iterateValues(worldStorage) : [];
      /** @type {Map<string, Record<string, unknown>>} */
      const byId = new Map();
      /** @type {Map<string, Record<string, unknown>[]>} */
      const byKey = new Map();
      for (const doc of docs) {
        if (!doc || typeof doc !== "object") continue;
        const d = /** @type {Record<string, unknown>} */ (doc);
        const id = typeof d.id === "string" ? d.id : (typeof d._id === "string" ? d._id : "");
        const key = typeof d.key === "string" ? d.key : "";
        if (id) byId.set(id, d);
        if (key) {
          const list = byKey.get(key) ?? [];
          list.push(d);
          byKey.set(key, list);
        }
      }

      for (const target of plan.worldDeletes) {
        const matchedDocs = target.documentId && byId.has(target.documentId)
          ? [/** @type {Record<string, unknown>} */ (byId.get(target.documentId))]
          : (byKey.get(target.fullKey) ?? []);
        if (!matchedDocs.length) {
          failed.push({fullKey: target.fullKey, error: "Setting document not found"});
          continue;
        }
        try {
          for (const doc of matchedDocs) {
            if (typeof doc.delete === "function") {
              await /** @type {() => Promise<unknown>} */ (doc.delete)();
            }
          }
          deletedWorld.push(target.fullKey);
        } catch (error) {
          failed.push({
            fullKey: target.fullKey,
            error: error instanceof Error ? error.message : String(error)
          });
        }
      }
    }
  }

  if (plan.clientDeletes.length > 0) {
    const clientStorage = hasGame ? game.settings?.storage?.get?.("client") : undefined;
    const storage = /** @type {Storage | undefined} */ (clientStorage);
    for (const target of plan.clientDeletes) {
      if (!storage || typeof storage.removeItem !== "function") {
        failed.push({fullKey: target.fullKey, error: "Client storage unavailable"});
        continue;
      }
      try {
        storage.removeItem(target.fullKey);
        deletedClient.push(target.fullKey);
      } catch (error) {
        failed.push({
          fullKey: target.fullKey,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }

  return {deletedWorld, deletedClient, failed};
}

/* -------------------------------------------------------------------------- */
/*  Per-User Preferences & Hidden Storage Helpers                             */
/* -------------------------------------------------------------------------- */

/**
 * Normalize partial user preferences into a clean, safe `UserPreferences` object.
 * @param {unknown} raw
 * @returns {UserPreferences}
 */
export function normalizeUserPreferences(raw) {
  const base = createDefaultUserPreferences();
  if (!raw || typeof raw !== "object") return base;
  const obj = /** @type {Record<string, unknown>} */ (raw);

  /** @param {unknown} list @returns {string[]} */
  const strArray = list => Array.isArray(list)
    ? Array.from(new Set(list.filter(item => typeof item === "string" && item.trim()).map(item => item.trim())))
    : [];

  /** @type {CustomDomainGroup[]} */
  const customGroups = [];
  if (Array.isArray(obj.customGroups)) {
    const seenIds = new Set();
    for (const entry of obj.customGroups) {
      if (!entry || typeof entry !== "object") continue;
      const e = /** @type {Record<string, unknown>} */ (entry);
      const rawId = typeof e.id === "string" ? e.id.trim() : "";
      const id = rawId && !rawId.startsWith("custom:") ? `custom:${rawId}` : rawId;
      const name = typeof e.name === "string" ? e.name.trim() : "";
      if (!id || !name || seenIds.has(id)) continue;
      seenIds.add(id);
      customGroups.push({id, name});
    }
  }

  /** @type {Record<string, string>} */
  const moduleDomains = {};
  if (obj.moduleDomains && typeof obj.moduleDomains === "object" && !Array.isArray(obj.moduleDomains)) {
    for (const [moduleId, domainId] of Object.entries(/** @type {Record<string, unknown>} */ (obj.moduleDomains))) {
      if (moduleId.trim() && typeof domainId === "string" && domainId.trim()) {
        moduleDomains[moduleId.trim()] = domainId.trim();
      }
    }
  }

  /** @type {WorkbenchMode} */
  const lastMode = obj.lastMode === "keybindings" ? "keybindings" : "settings";
  /** @type {PageArrangement} */
  const lastArrangement = obj.lastArrangement === "domain" || obj.lastArrangement === "ecosystem"
    ? obj.lastArrangement
    : "source";

  /**
   * @param {unknown} raw
   * @returns {WorkbenchAnchor | null}
   */
  const toAnchor = raw => {
    if (!raw || typeof raw !== "object") return null;
    const a = /** @type {Record<string, unknown>} */ (raw);
    if ((a.kind !== "setting" && a.kind !== "menu" && a.kind !== "keybinding") || typeof a.id !== "string" || !a.id) {
      return null;
    }
    return {
      kind: a.kind,
      id: a.id,
      ...(typeof a.namespace === "string" && a.namespace ? {namespace: a.namespace} : {})
    };
  };
  const rawAnchors = obj.lastAnchors && typeof obj.lastAnchors === "object"
    ? /** @type {Record<string, unknown>} */ (obj.lastAnchors)
    : {};
  const rawFilters = obj.lastFilters && typeof obj.lastFilters === "object"
    ? /** @type {Record<string, unknown>} */ (obj.lastFilters)
    : {};

  return {
    starredSettings: strArray(obj.starredSettings),
    starredMenus: strArray(obj.starredMenus),
    starredKeybindings: strArray(obj.starredKeybindings),
    customGroups,
    moduleDomains,
    lastMode,
    lastArrangement,
    collapsedSections: strArray(obj.collapsedSections),
    lastAnchors: {
      settings: toAnchor(rawAnchors.settings),
      keybindings: toAnchor(rawAnchors.keybindings)
    },
    lastFilters: {
      settings: normalizeSettingsFilter(/** @type {Partial<import('../../types/config-lens.d.ts').SettingsFilterState> | null} */ (rawFilters.settings ?? null)),
      keybindings: normalizeKeybindingsFilter(/** @type {Partial<import('../../types/config-lens.d.ts').KeybindingsFilterState> | null} */ (rawFilters.keybindings ?? null))
    },
    troubleshootMode: Boolean(obj.troubleshootMode)
  };
}

/** @returns {UserPreferences} */
export function readUserPreferences() {
  try {
    const raw = typeof game !== "undefined" ? game.settings?.get(MODULE_ID, SETTINGS.USER_PREFS) : undefined;
    return normalizeUserPreferences(raw);
  } catch {
    return createDefaultUserPreferences();
  }
}

/**
 * @param {Partial<UserPreferences>} prefs
 * @returns {Promise<UserPreferences>}
 */
export async function saveUserPreferences(prefs) {
  const normalized = normalizeUserPreferences(prefs);
  try {
    if (typeof game !== "undefined" && game.settings) {
      await game.settings.set(MODULE_ID, SETTINGS.USER_PREFS, normalized);
    }
  } catch (error) {
    console.warn(`${MODULE_ID} | Failed to persist user preferences`, error);
  }
  return normalized;
}

/** @returns {RecentChangeRecord[]} */
export function readRecentChanges() {
  try {
    const raw = typeof game !== "undefined" ? game.settings?.get(MODULE_ID, SETTINGS.RECENT_CHANGES) : [];
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

/**
 * @param {RecentChangeRecord[]} records
 * @returns {Promise<void>}
 */
export async function saveRecentChanges(records) {
  try {
    if (typeof game !== "undefined" && game.settings) {
      await game.settings.set(MODULE_ID, SETTINGS.RECENT_CHANGES, records);
    }
  } catch (error) {
    console.warn(`${MODULE_ID} | Failed to persist recent changes`, error);
  }
}

/** @returns {RestorePointRecord[]} */
export function readRestorePoints() {
  try {
    const raw = typeof game !== "undefined" ? game.settings?.get(MODULE_ID, SETTINGS.RESTORE_POINTS) : [];
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

/**
 * @param {RestorePointRecord[]} points
 * @returns {Promise<void>}
 */
export async function saveRestorePoints(points) {
  try {
    if (typeof game !== "undefined" && game.settings) {
      await game.settings.set(MODULE_ID, SETTINGS.RESTORE_POINTS, points);
    }
  } catch (error) {
    console.warn(`${MODULE_ID} | Failed to persist restore points`, error);
  }
}

/** @returns {WindowPositionPref | null} */
export function readWindowPosition() {
  try {
    const saved = typeof game !== "undefined" ? game.settings?.get(MODULE_ID, SETTINGS.WINDOW_POSITION) : undefined;
    if (!saved || typeof saved !== "object") return null;
    const width = Number(saved.width);
    const height = Number(saved.height);
    const left = Number(saved.left);
    const top = Number(saved.top);
    if (![width, height, left, top].every(Number.isFinite) || width < 760 || height < 520) return null;
    const maxW = typeof window !== "undefined" ? Math.max(760, window.innerWidth - 24) : width;
    const maxH = typeof window !== "undefined" ? Math.max(520, window.innerHeight - 24) : height;
    const clampedW = Math.min(width, maxW);
    const clampedH = Math.min(height, maxH);
    const winW = typeof window !== "undefined" ? window.innerWidth : clampedW + left + 16;
    const winH = typeof window !== "undefined" ? window.innerHeight : clampedH + top + 16;
    return {
      width: clampedW,
      height: clampedH,
      left: Math.max(8, Math.min(left, winW - clampedW - 8)),
      top: Math.max(8, Math.min(top, winH - clampedH - 8))
    };
  } catch {
    return null;
  }
}

/**
 * @param {WindowPositionPref} position
 * @returns {Promise<void>}
 */
export async function saveWindowPosition(position) {
  try {
    if (typeof game !== "undefined" && game.settings) {
      await game.settings.set(MODULE_ID, SETTINGS.WINDOW_POSITION, position);
    }
  } catch (error) {
    console.warn(`${MODULE_ID} | Failed to persist window position`, error);
  }
}

/** @returns {boolean} */
export function isUsingNativeSettings() {
  try {
    return Boolean(typeof game !== "undefined" ? game.settings?.get(MODULE_ID, SETTINGS.USE_NATIVE_SETTINGS) : false);
  } catch {
    return false;
  }
}

/** @returns {boolean} */
export function isUsingNativeControls() {
  try {
    return Boolean(typeof game !== "undefined" ? game.settings?.get(MODULE_ID, SETTINGS.USE_NATIVE_CONTROLS) : false);
  } catch {
    return false;
  }
}

/** @returns {string[]} */
export function readProtectedKeys() {
  const fromFoundry = typeof foundry !== "undefined"
    ? foundry?.helpers?.interaction?.KeyboardManager?.PROTECTED_KEYS
    : undefined;
  const merged = new Set(DEFAULT_PROTECTED_KEYS);
  if (Array.isArray(fromFoundry)) {
    for (const key of fromFoundry) {
      if (typeof key === "string" && key) merged.add(key);
    }
  }
  return Array.from(merged);
}

/* -------------------------------------------------------------------------- */
/*  Native Launchers, Submenus, FilePicker & Sibling Integrations             */
/* -------------------------------------------------------------------------- */

/**
 * Open Foundry's native SettingsConfig window directly (bypassing sidebar click interception).
 * @returns {unknown}
 */
export function openNativeSettings() {
  if (typeof game !== "undefined" && game.settings?.sheet) {
    return game.settings.sheet.render({force: true});
  }
  const SettingsConfigClass = typeof foundry !== "undefined"
    ? foundry?.applications?.settings?.SettingsConfig
    : undefined;
  if (typeof SettingsConfigClass === "function") {
    return new SettingsConfigClass().render({force: true});
  }
  return null;
}

/**
 * Open Foundry's native ControlsConfig (keybindings) window directly.
 * @returns {unknown}
 */
export function openNativeControls() {
  const ControlsConfigClass = typeof foundry !== "undefined"
    ? foundry?.applications?.sidebar?.apps?.ControlsConfig
    : undefined;
  if (typeof ControlsConfigClass === "function") {
    return new ControlsConfigClass().render({force: true});
  }
  return null;
}

/**
 * Launch a registered `registerMenu` submenu application without touching Config Lens drafts.
 * Supports both Foundry V13 ApplicationV2 and legacy FormApplication/ApplicationV1 subclasses.
 * @param {string} fullKey
 * @returns {boolean}
 */
export function openSettingSubmenu(fullKey) {
  if (typeof game === "undefined" || !game.settings?.menus) return false;
  const menu = game.settings.menus.get(fullKey);
  if (!menu || typeof menu.type !== "function") return false;
  if (menu.restricted && !game.user?.isGM) return false;
  const AppClass = /** @type {new () => { render: (arg?: unknown) => unknown, _renderHTML?: unknown }} */ (
    /** @type {unknown} */ (menu.type)
  );
  const instance = new AppClass();
  const isV2 = (typeof foundry !== "undefined" &&
    typeof foundry?.applications?.api?.ApplicationV2 === "function" &&
    instance instanceof foundry.applications.api.ApplicationV2) ||
    typeof instance._renderHTML === "function";
  if (isV2) {
    instance.render({force: true});
  } else {
    instance.render(true);
  }
  return true;
}

/**
 * Open Foundry's FilePicker when available, invoking `onSelect` with the chosen path.
 * @param {{ type?: string | null, current?: string, onSelect: (path: string) => void }} options
 * @returns {boolean}
 */
export function openFilePicker(options) {
  const FilePickerNs = typeof foundry !== "undefined"
    ? foundry?.applications?.apps?.FilePicker
    : undefined;
  const PickerClass = /** @type {(new (cfg: Record<string, unknown>) => { browse?: () => unknown, render?: (arg?: unknown) => unknown }) | undefined} */ (
    /** @type {unknown} */ (
      (FilePickerNs && "implementation" in FilePickerNs ? FilePickerNs.implementation : undefined) ??
      FilePickerNs
    )
  );
  if (typeof PickerClass !== "function") return false;
  const picker = new PickerClass({
    type: options.type && options.type !== "any" ? options.type : "any",
    current: options.current ?? "",
    callback: (/** @type {string} */ path) => {
      options.onSelect(String(path ?? ""));
    }
  });
  if (typeof picker.browse === "function") {
    picker.browse();
  } else if (typeof picker.render === "function") {
    picker.render({force: true});
  }
  return true;
}

/**
 * Detect active sibling workspace modules for optional zero-dependency quick jumps.
 * @returns {{
 *   hasModManager: boolean,
 *   hasEventTrace: boolean,
 *   hasRuntimeMonitor: boolean,
 *   openModManager: (moduleId: string) => Promise<unknown>,
 *   openEventTrace: (options: { moduleId?: string, query?: string }) => Promise<unknown>,
 *   openRuntimeMonitor: (options: { moduleId?: string, tab?: string }) => Promise<unknown>
 * }}
 */
export function getSiblingIntegrations() {
  const getMod = /** @param {string} id */ id => {
    if (typeof game === "undefined" || !game.modules) return null;
    if (typeof game.modules.get === "function") return game.modules.get(id) ?? null;
    return null;
  };

  const modManager = /** @type {{ active?: boolean, api?: { open?: (opts?: Record<string, unknown>) => Promise<unknown> } } | null} */ (
    getMod("mod-manager")
  );
  const eventTrace = /** @type {{ active?: boolean, api?: { open?: (filter?: Record<string, unknown>) => Promise<unknown> } } | null} */ (
    getMod("event-trace")
  );
  const runtimeMonitor = /** @type {{ active?: boolean, api?: { open?: (focus?: Record<string, unknown>) => Promise<unknown> } } | null} */ (
    getMod("runtime-monitor")
  );

  return {
    hasModManager: Boolean(modManager?.active && typeof modManager.api?.open === "function"),
    hasEventTrace: Boolean(eventTrace?.active && typeof eventTrace.api?.open === "function"),
    hasRuntimeMonitor: Boolean(runtimeMonitor?.active && typeof runtimeMonitor.api?.open === "function"),
    async openModManager(moduleId) {
      if (!modManager?.active || typeof modManager.api?.open !== "function") return null;
      return modManager.api.open({query: moduleId});
    },
    async openEventTrace(opts) {
      if (!eventTrace?.active || typeof eventTrace.api?.open !== "function") return null;
      return eventTrace.api.open({
        kind: "document",
        ...(opts.moduleId ? {moduleId: opts.moduleId} : {}),
        ...(opts.query ? {query: opts.query} : {})
      });
    },
    async openRuntimeMonitor(opts) {
      if (!runtimeMonitor?.active || typeof runtimeMonitor.api?.open !== "function") return null;
      return runtimeMonitor.api.open({
        tab: opts.tab ?? "hooks",
        ...(opts.moduleId ? {moduleId: opts.moduleId} : {})
      });
    }
  };
}
