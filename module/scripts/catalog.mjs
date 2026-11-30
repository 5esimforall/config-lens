// @ts-check

/**
 * Pure domain catalog, normalization, permission filtering, value
 * equivalence, domain classification, ecosystem clustering, and conflict
 * detection for Config Lens.
 *
 * Zero Foundry globals are required at import time so every normalization,
 * domain classification, ecosystem clustering, and conflict-ordering rule is
 * directly testable in Node.
 */

/**
 * @typedef {import('../../types/config-lens.d.ts').WorkbenchMode} WorkbenchMode
 * @typedef {import('../../types/config-lens.d.ts').SettingScope} SettingScope
 * @typedef {import('../../types/config-lens.d.ts').SourceKind} SourceKind
 * @typedef {import('../../types/config-lens.d.ts').SettingControlKind} SettingControlKind
 * @typedef {import('../../types/config-lens.d.ts').BuiltinDomainId} BuiltinDomainId
 * @typedef {import('../../types/config-lens.d.ts').ModifierKey} ModifierKey
 * @typedef {import('../../types/config-lens.d.ts').PrecedenceLabel} PrecedenceLabel
 * @typedef {import('../../types/config-lens.d.ts').RawPackageMeta} RawPackageMeta
 * @typedef {import('../../types/config-lens.d.ts').RawSettingConfig} RawSettingConfig
 * @typedef {import('../../types/config-lens.d.ts').RawMenuConfig} RawMenuConfig
 * @typedef {import('../../types/config-lens.d.ts').RawKeybindingCombo} RawKeybindingCombo
 * @typedef {import('../../types/config-lens.d.ts').KeybindingCombo} KeybindingCombo
 * @typedef {import('../../types/config-lens.d.ts').RawKeybindingAction} RawKeybindingAction
 * @typedef {import('../../types/config-lens.d.ts').RawMouseAction} RawMouseAction
 * @typedef {import('../../types/config-lens.d.ts').CatalogBuildInput} CatalogBuildInput
 * @typedef {import('../../types/config-lens.d.ts').SettingChoiceOption} SettingChoiceOption
 * @typedef {import('../../types/config-lens.d.ts').SettingRange} SettingRange
 * @typedef {import('../../types/config-lens.d.ts').SettingRecord} SettingRecord
 * @typedef {import('../../types/config-lens.d.ts').MenuRecord} MenuRecord
 * @typedef {import('../../types/config-lens.d.ts').KeybindingRecord} KeybindingRecord
 * @typedef {import('../../types/config-lens.d.ts').MouseActionRecord} MouseActionRecord
 * @typedef {import('../../types/config-lens.d.ts').KeybindingConflictParticipant} KeybindingConflictParticipant
 * @typedef {import('../../types/config-lens.d.ts').KeybindingConflictGroup} KeybindingConflictGroup
 * @typedef {import('../../types/config-lens.d.ts').SourceDirectoryEntry} SourceDirectoryEntry
 * @typedef {import('../../types/config-lens.d.ts').EcosystemMemberNode} EcosystemMemberNode
 * @typedef {import('../../types/config-lens.d.ts').EcosystemNavGroup} EcosystemNavGroup
 * @typedef {import('../../types/config-lens.d.ts').ConfigCatalog} ConfigCatalog
 * @typedef {import('../../types/config-lens.d.ts').RecentChangeRecord} RecentChangeRecord
 */

export const KEYBINDING_PRECEDENCE = Object.freeze({
  PRIORITY: 0,
  NORMAL: 1,
  DEFERRED: 2
});

/** Physical modifier key codes that modules commonly bind as held-state keys. */
const HELD_MODIFIER_KEYS = new Set([
  "shiftleft", "shiftright", "altleft", "altright",
  "controlleft", "controlright", "metaleft", "metaright", "osleft", "osright"
]);

export const MODIFIER_ORDER = /** @type {readonly ModifierKey[]} */ (
  Object.freeze(["Control", "Alt", "Shift", "Meta"])
);

/**
 * @typedef {{
 *   id: BuiltinDomainId;
 *   labelKey: string;
 *   fallbackLabel: string;
 *   icon: string;
 * }} BuiltinDomainMeta
 */

/** @type {readonly BuiltinDomainMeta[]} */
export const BUILTIN_DOMAINS = Object.freeze([
  Object.freeze({
    id: "ui-layout",
    labelKey: "CONFIGLENS.Domain.ui-layout",
    fallbackLabel: "UI & Layout",
    icon: "fa-solid fa-table-columns"
  }),
  Object.freeze({
    id: "chat-rolls",
    labelKey: "CONFIGLENS.Domain.chat-rolls",
    fallbackLabel: "Chat & Rolls",
    icon: "fa-solid fa-comments"
  }),
  Object.freeze({
    id: "canvas-tokens",
    labelKey: "CONFIGLENS.Domain.canvas-tokens",
    fallbackLabel: "Canvas & Tokens",
    icon: "fa-solid fa-chess-pawn"
  }),
  Object.freeze({
    id: "combat-automation",
    labelKey: "CONFIGLENS.Domain.combat-automation",
    fallbackLabel: "Combat & Automation",
    icon: "fa-solid fa-swords"
  }),
  Object.freeze({
    id: "audio-visuals",
    labelKey: "CONFIGLENS.Domain.audio-visuals",
    fallbackLabel: "Audio & Visuals",
    icon: "fa-solid fa-volume-high"
  }),
  Object.freeze({
    id: "performance-rendering",
    labelKey: "CONFIGLENS.Domain.performance-rendering",
    fallbackLabel: "Performance & Rendering",
    icon: "fa-solid fa-gauge-high"
  }),
  Object.freeze({
    id: "permissions-system",
    labelKey: "CONFIGLENS.Domain.permissions-system",
    fallbackLabel: "Permissions & System",
    icon: "fa-solid fa-shield-halved"
  }),
  Object.freeze({
    id: "other",
    labelKey: "CONFIGLENS.Domain.other",
    fallbackLabel: "Other",
    icon: "fa-solid fa-sliders"
  })
]);

/** @type {Readonly<Record<string, string>>} */
const KEYCODE_DISPLAY_MAP = Object.freeze({
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Backquote: "`",
  Backslash: "\\",
  BracketLeft: "[",
  BracketRight: "]",
  Comma: ",",
  Equal: "=",
  Escape: "Esc",
  Minus: "-",
  NumpadAdd: "Numpad+",
  NumpadSubtract: "Numpad-",
  NumpadMultiply: "Numpad*",
  NumpadDivide: "Numpad/",
  NumpadDecimal: "Numpad.",
  NumpadEnter: "NumpadEnter",
  Period: ".",
  Quote: "'",
  Semicolon: ";",
  Slash: "/",
  Space: "Space",
  Backspace: "Backspace",
  Delete: "Delete",
  Enter: "Enter",
  Tab: "Tab",
  PageUp: "PageUp",
  PageDown: "PageDown",
  Home: "Home",
  End: "End",
  Insert: "Insert"
});

/** @type {Readonly<Record<string, BuiltinDomainId>>} */
const CORE_KEY_DOMAIN_OVERRIDES = Object.freeze({
  "core.uiConfig": "ui-layout",
  "core.fontSize": "ui-layout",
  "core.sheetTheme": "ui-layout",
  "core.colorScheme": "ui-layout",
  "core.leftClickRelease": "ui-layout",
  "core.dismiss": "ui-layout",
  "core.cycleView": "ui-layout",
  "core.toggleCharacterSheet": "ui-layout",
  "core.macroExecute": "ui-layout",
  "core.macroPageSwap": "ui-layout",
  "core.chatBubbles": "chat-rolls",
  "core.chatBubblesPan": "chat-rolls",
  "core.rollMode": "chat-rolls",
  "core.diceConfiguration": "chat-rolls",
  "core.focusChat": "chat-rolls",
  "core.combatTrackerConfig": "combat-automation",
  "core.combatTheme": "combat-automation",
  "core.tokenAutoRotate": "canvas-tokens",
  "core.defaultToken": "canvas-tokens",
  "core.gridTemplates": "canvas-tokens",
  "core.coneTemplateType": "canvas-tokens",
  "core.target": "canvas-tokens",
  "core.highlight": "canvas-tokens",
  "core.pan": "canvas-tokens",
  "core.panUp": "canvas-tokens",
  "core.panDown": "canvas-tokens",
  "core.panLeft": "canvas-tokens",
  "core.panRight": "canvas-tokens",
  "core.tokenMovement": "canvas-tokens",
  "core.selectAll": "canvas-tokens",
  "core.copy": "canvas-tokens",
  "core.paste": "canvas-tokens",
  "core.undo": "canvas-tokens",
  "core.globalAmbientVolume": "audio-visuals",
  "core.globalInterfaceVolume": "audio-visuals",
  "core.globalPlaylistVolume": "audio-visuals",
  "core.rtcWorldSettings": "audio-visuals",
  "core.rtcClientSettings": "audio-visuals",
  "core.photosensitiveMode": "audio-visuals",
  "core.maxFPS": "performance-rendering",
  "core.performanceMode": "performance-rendering",
  "core.pixelRatioResolutionScaling": "performance-rendering",
  "core.mipmap": "performance-rendering",
  "core.visionAnimation": "performance-rendering",
  "core.lightAnimation": "performance-rendering",
  "core.softShadows": "performance-rendering",
  "core.noCanvas": "performance-rendering",
  "core.permissions": "permissions-system",
  "core.language": "permissions-system",
  "core.moduleConfiguration": "permissions-system",
  "core.compendiumConfiguration": "permissions-system",
  "core.telemetry": "permissions-system",
  "core.pause": "permissions-system",
  "core.keybindings": "permissions-system",
  "core.notesDisplayToggle": "canvas-tokens"
});

/** @type {ReadonlyArray<{ pattern: RegExp; domain: BuiltinDomainId }>} */
const NAMESPACE_DOMAIN_HINTS = Object.freeze([
  { pattern: /(sidebar|layout|theme|tidy|minimal-ui|popout|hotbar|hud|ui-|argon|monks-little-details|window-controls)/i, domain: "ui-layout" },
  { pattern: /(dice-so-nice|chat-|chat-lens|polyglot|whisper|roll-?mode|df-chat|dice-?tray|dice-?calc)/i, domain: "chat-rolls" },
  { pattern: /(midi-qol|dae|chris-premades|combat-|carousel-combat|times-up|active-auras|ready-set-roll|itemacro|automated-?combat|monks-combat)/i, domain: "combat-automation" },
  { pattern: /(token-|wall-height|levels|betterroofs|drag-ruler|elevation-ruler|vision-|truesight|monks-active-tiles|grid-|canvas-|tagger|pings)/i, domain: "canvas-tokens" },
  { pattern: /(jb2a|sequencer|automated-animations|fxmaster|sound|audio|playlist|ambient|weather|lighting|color|visual|video|webrtc|livekit)/i, domain: "audio-visuals" },
  { pattern: /(quick-fps|runtime-monitor|perf|fps|potato|render|webgl|pixi|cache|throttle)/i, domain: "performance-rendering" },
  { pattern: /(mod-manager|config-lens|event-trace|babele|mod-i18n|lib-wrapper|socketlib|permission|telemetry|backup|debug|sync|compendium)/i, domain: "permissions-system" }
]);

/** @type {Readonly<Record<Exclude<BuiltinDomainId, "other">, readonly string[]>>} */
const DOMAIN_KEYWORDS = Object.freeze({
  "ui-layout": [
    "ui", "layout", "sidebar", "theme", "font", "fontsize", "window", "sheet",
    "panel", "hud", "hotbar", "tooltip", "toolbar", "compact", "drawer", "dock",
    "tab", "header", "footer", "colorscheme", "darkmode", "lightmode", "interface",
    "macro", "menu", "icon", "style", "appearance", "collapse", "tray",
    "界面", "布局", "侧栏", "主题", "字体", "字号", "窗口", "面板", "工具栏",
    "提示框", "快捷栏", "选项卡", "外观", "皮肤", "折叠", "停靠", "表单", "角色卡"
  ],
  "chat-rolls": [
    "chat", "roll", "dice", "whisper", "message", "bubble", "card", "formula",
    "critical", "fumble", "blind", "speaker", "portrait", "flavor", "table",
    "聊天", "掷骰", "骰子", "私聊", "密语", "消息", "气泡", "暴击", "大成功",
    "大失败", "检定", "豁免", "聊天卡", "头像", "公式"
  ],
  "canvas-tokens": [
    "canvas", "token", "grid", "scene", "wall", "door", "vision", "sight",
    "fog", "ruler", "template", "measure", "tile", "drawing", "pan", "zoom",
    "target", "elevation", "ping", "map", "movement", "rotate", "bar", "aura",
    "highlight", "select", "snap", "border", "overhead", "roof", "note",
    "画布", "指示物", "网格", "场景", "墙壁", "门", "视野", "迷雾", "标尺",
    "模板", "测量", "图块", "平移", "缩放", "目标", "高度", "血条", "地图",
    "移动", "旋转", "标记", "吸附", "标注"
  ],
  "combat-automation": [
    "combat", "initiative", "turn", "round", "attack", "damage", "heal",
    "spell", "effect", "automation", "automate", "workflow", "trigger",
    "condition", "concentration", "reaction", "encounter", "tracker", "action",
    "auto-roll", "autoroll", "applydamage", "savingthrow",
    "战斗", "先攻", "回合", "轮次", "攻击", "伤害", "治疗", "法术", "效果",
    "自动化", "自动", "触发", "状态", "专注", "反应", "遭遇", "追踪器"
  ],
  "audio-visuals": [
    "audio", "sound", "volume", "music", "playlist", "ambient", "video",
    "rtc", "webrtc", "mic", "microphone", "voice", "animation", "fx", "vfx",
    "sfx", "particle", "shader", "light", "lighting", "shadow", "weather",
    "glow", "flash", "photosensitive", "media", "playback", "mute",
    "音频", "音效", "音量", "音乐", "播放列表", "环境音", "语音", "麦克风",
    "动画", "特效", "光照", "灯光", "阴影", "天气", "视觉", "光敏", "静音"
  ],
  "performance-rendering": [
    "performance", "fps", "framerate", "render", "rendering", "gpu", "webgl",
    "pixi", "mipmap", "resolution", "pixel", "throttle", "debounce", "cache",
    "memory", "optimize", "optimization", "lag", "quality", "antialias",
    "softshadow", "nocanvas", "hardware", "latency", "cpu", "frame",
    "性能", "帧率", "帧数", "渲染", "分辨率", "像素", "缓存", "内存", "优化",
    "节流", "画质", "抗锯齿", "无画布", "流畅", "卡顿"
  ],
  "permissions-system": [
    "permission", "role", "gamemaster", "assistant", "player", "security",
    "access", "admin", "world", "system", "language", "locale", "i18n",
    "translation", "compendium", "module", "backup", "export", "import",
    "sync", "debug", "logging", "trace", "telemetry", "reload", "native",
    "migration", "pause", "keybinding", "control", "storage", "orphan",
    "权限", "角色", "主持人", "玩家", "安全", "系统", "核心", "语言", "翻译",
    "本地化", "合集", "模组", "备份", "导出", "导入", "调试", "日志", "遥测",
    "重载", "原生", "暂停", "迁移", "存储", "残留"
  ]
});

/**
 * Safely resolve a locale string for Intl operations.
 * @param {string | undefined} locale
 * @returns {string}
 */
export function safeLocale(locale) {
  try {
    const value = String(locale || "en");
    Intl.getCanonicalLocales(value);
    return value;
  } catch {
    return "en";
  }
}

/**
 * Deep structural equality check safe for settings values (primitives, NaN,
 * arrays, plain objects, Dates, RegExps, Maps, Sets, circular references).
 * @param {unknown} left
 * @param {unknown} right
 * @param {WeakMap<object, WeakSet<object>>} [seen]
 * @returns {boolean}
 */
export function deepEqual(left, right, seen = new WeakMap()) {
  if (left === right) return true;
  if (Number.isNaN(left) && Number.isNaN(right)) return true;
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") {
    return false;
  }

  let pairSet = seen.get(left);
  if (pairSet?.has(right)) return true;
  if (!pairSet) {
    pairSet = new WeakSet();
    seen.set(left, pairSet);
  }
  pairSet.add(right);

  if (left instanceof Date || right instanceof Date) {
    if (!(left instanceof Date && right instanceof Date)) return false;
    return Object.is(left.getTime(), right.getTime());
  }

  if (left instanceof RegExp || right instanceof RegExp) {
    if (!(left instanceof RegExp && right instanceof RegExp)) return false;
    return left.source === right.source && left.flags === right.flags;
  }

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!(Array.isArray(left) && Array.isArray(right))) return false;
    if (left.length !== right.length) return false;
    for (let i = 0; i < left.length; i++) {
      if (!deepEqual(left[i], right[i], seen)) return false;
    }
    return true;
  }

  if (left instanceof Set || right instanceof Set) {
    if (!(left instanceof Set && right instanceof Set)) return false;
    if (left.size !== right.size) return false;
    for (const item of left) {
      if (right.has(item)) continue;
      let matched = false;
      for (const candidate of right) {
        if (deepEqual(item, candidate, seen)) {
          matched = true;
          break;
        }
      }
      if (!matched) return false;
    }
    return true;
  }

  if (left instanceof Map || right instanceof Map) {
    if (!(left instanceof Map && right instanceof Map)) return false;
    if (left.size !== right.size) return false;
    for (const [k, v] of left) {
      if (!right.has(k) || !deepEqual(v, right.get(k), seen)) return false;
    }
    return true;
  }

  const leftObj = /** @type {Record<string, unknown>} */ (left);
  const rightObj = /** @type {Record<string, unknown>} */ (right);
  const leftKeys = Object.keys(leftObj);
  const rightKeys = Object.keys(rightObj);
  if (leftKeys.length !== rightKeys.length) return false;
  for (const key of leftKeys) {
    if (!Object.hasOwn(rightObj, key)) return false;
    if (!deepEqual(leftObj[key], rightObj[key], seen)) return false;
  }
  return true;
}

/** CSS named colors that modules commonly use as setting defaults. */
const NAMED_COLORS = Object.freeze(/** @type {Record<string, string>} */ ({
  white: "#ffffff",
  black: "#000000",
  red: "#ff0000",
  lime: "#00ff00",
  green: "#008000",
  blue: "#0000ff",
  yellow: "#ffff00",
  cyan: "#00ffff",
  aqua: "#00ffff",
  magenta: "#ff00ff",
  fuchsia: "#ff00ff",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  maroon: "#800000",
  olive: "#808000",
  purple: "#800080",
  teal: "#008080",
  navy: "#000080",
  orange: "#ffa500"
}));

/**
 * Normalize a color setting value into lowercase `#rrggbb` form when possible.
 * Accepts Foundry `Color` instances (which extend `Number`), integers, hex
 * strings in short or long form, and common CSS color names. Empty values
 * normalize to `null`; unrecognized strings are returned trimmed and lowercased.
 * @param {unknown} value
 * @returns {unknown}
 */
export function normalizeColorValue(value) {
  let raw = value;
  if (raw instanceof Number) raw = raw.valueOf();
  if (typeof raw === "number") {
    return Number.isInteger(raw) && raw >= 0 && raw <= 0xffffff
      ? `#${raw.toString(16).padStart(6, "0")}`
      : raw;
  }
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") return raw;
  const text = raw.trim().toLowerCase();
  if (!text) return null;
  if (Object.hasOwn(NAMED_COLORS, text)) return NAMED_COLORS[text];
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(text);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  return text;
}

/**
 * Read a value as a color when it unambiguously is one: a Foundry `Color`
 * object (a `Number` subclass), a hex string, or a CSS color name.
 * @param {unknown} value
 * @returns {string | null}
 */
function asColorValue(value) {
  if (value instanceof Number && value.constructor !== Number) {
    const normalized = normalizeColorValue(value);
    return typeof normalized === "string" ? normalized : null;
  }
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(text) && !Object.hasOwn(NAMED_COLORS, text)) return null;
  const normalized = normalizeColorValue(text);
  return typeof normalized === "string" ? normalized : null;
}

/**
 * @param {unknown} left
 * @param {unknown} right
 * @returns {number}
 */
function compareCanonicalValues(left, right) {
  const a = JSON.stringify(left) ?? "";
  const b = JSON.stringify(right) ?? "";
  return a < b ? -1 : (a > b ? 1 : 0);
}

/**
 * Convert a setting value into a canonical JSON-like structure for semantic
 * comparison: unwraps primitive wrapper objects, turns Sets into sorted arrays
 * and Maps into key-sorted objects, serializes data models through `toJSON`,
 * and normalizes colors for color controls.
 * @param {unknown} value
 * @param {SettingControlKind} [controlKind]
 * @param {WeakSet<object>} [seen]
 * @returns {unknown}
 */
export function canonicalizeSettingValue(value, controlKind = "unknown", seen = new WeakSet()) {
  if (controlKind === "color") return normalizeColorValue(value);
  if (value === undefined) return null;
  if (value instanceof Number || value instanceof String || value instanceof Boolean) return value.valueOf();
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return null;
  seen.add(value);

  if (value instanceof Date) return value.getTime();
  if (value instanceof Set) {
    return [...value].map(item => canonicalizeSettingValue(item, "unknown", seen)).sort(compareCanonicalValues);
  }
  if (Array.isArray(value)) {
    return value.map(item => canonicalizeSettingValue(item, "unknown", seen));
  }

  /** @type {Array<[string, unknown]>} */
  let entries;
  if (value instanceof Map) {
    entries = [...value.entries()].map(([k, v]) => [String(k), v]);
  } else {
    const proto = Object.getPrototypeOf(value);
    const toJSON = /** @type {{ toJSON?: unknown }} */ (value).toJSON;
    if (proto !== Object.prototype && proto !== null && typeof toJSON === "function") {
      try {
        return canonicalizeSettingValue(toJSON.call(value), "unknown", seen);
      } catch {
        // Fall through to own enumerable properties.
      }
    }
    entries = Object.entries(/** @type {Record<string, unknown>} */ (value));
  }

  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [k, v] of entries.sort(([a], [b]) => (a < b ? -1 : (a > b ? 1 : 0)))) {
    if (v === undefined) continue;
    out[k] = canonicalizeSettingValue(v, "unknown", seen);
  }
  return out;
}

/**
 * Decide whether two values of the same setting mean the same thing.
 *
 * Values are compared after canonicalization, so a Set equals the array with
 * the same members, a Foundry `Color` equals its hex string, and `white`
 * equals `#ffffff`. Select keys compare as strings (Foundry stores choice keys
 * as strings), numeric settings compare numerically, and string-like settings
 * treat `""`, `null`, and `undefined` as the same empty value.
 *
 * @param {unknown} left
 * @param {unknown} right
 * @param {Partial<Pick<SettingRecord, "controlKind" | "valueType">>} [setting]
 * @returns {boolean}
 */
export function areSettingValuesEquivalent(left, right, setting = {}) {
  if (deepEqual(left, right)) return true;
  const controlKind = setting.controlKind ?? "unknown";
  const valueType = setting.valueType ?? "unknown";
  const a = canonicalizeSettingValue(left, controlKind);
  const b = canonicalizeSettingValue(right, controlKind);
  if (deepEqual(a, b)) return true;

  const stringLike = valueType === "string"
    || controlKind === "text"
    || controlKind === "file"
    || controlKind === "color"
    || controlKind === "select";
  const isEmpty = (/** @type {unknown} */ v) => v === null || v === "";
  if (stringLike && isEmpty(a) && isEmpty(b)) return true;

  // Colors stored as plain strings or Foundry Color objects outside a color field.
  const leftColor = asColorValue(left);
  const rightColor = asColorValue(right);
  if (leftColor !== null && rightColor !== null) return leftColor === rightColor;

  const isPrimitive = (/** @type {unknown} */ v) => typeof v === "string" || typeof v === "number" || typeof v === "boolean";
  if (!isPrimitive(a) || !isPrimitive(b)) return false;
  // Choice keys are stored as strings; some modules register a default that differs only in case.
  if (controlKind === "select" && String(a).toLowerCase() === String(b).toLowerCase()) return true;
  if (valueType === "number" && a !== "" && b !== "") {
    const numA = Number(a);
    const numB = Number(b);
    if (Number.isFinite(numA) && numA === numB) return true;
  }
  return false;
}

/**
 * Normalize a single modifier key name to canonical Foundry casing.
 * @param {unknown} raw
 * @returns {ModifierKey | null}
 */
export function normalizeModifier(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  if (cleaned === "control" || cleaned === "ctrl" || cleaned === "controlleft" || cleaned === "controlright") {
    return "Control";
  }
  if (cleaned === "alt" || cleaned === "option" || cleaned === "altleft" || cleaned === "altright") {
    return "Alt";
  }
  if (cleaned === "shift" || cleaned === "shiftleft" || cleaned === "shiftright") {
    return "Shift";
  }
  if (
    cleaned === "meta"
    || cleaned === "metaleft"
    || cleaned === "metaright"
    || cleaned === "os"
    || cleaned === "osleft"
    || cleaned === "osright"
    || cleaned === "command"
    || cleaned === "cmd"
  ) {
    return "Meta";
  }
  return null;
}

/**
 * Deduplicate and canonically order an array of modifier keys.
 * @param {readonly unknown[] | null | undefined} modifiers
 * @returns {ModifierKey[]}
 */
export function normalizeModifiers(modifiers) {
  if (!Array.isArray(modifiers) || modifiers.length === 0) return [];
  /** @type {Set<ModifierKey>} */
  const set = new Set();
  for (const raw of modifiers) {
    const mod = normalizeModifier(raw);
    if (mod) set.add(mod);
  }
  return MODIFIER_ORDER.filter(mod => set.has(mod));
}

/**
 * Normalize a single raw keybinding combo.
 * @param {RawKeybindingCombo | KeybindingCombo | null | undefined} raw
 * @returns {KeybindingCombo | null}
 */
export function normalizeKeybindingCombo(raw) {
  if (!raw || typeof raw !== "object") return null;
  const key = typeof raw.key === "string" ? raw.key.trim() : "";
  if (!key) return null;
  const modifiers = normalizeModifiers(raw.modifiers);
  const logicalKey = typeof raw.logicalKey === "string" && raw.logicalKey.trim()
    ? raw.logicalKey.trim()
    : undefined;
  return logicalKey ? { key, modifiers, logicalKey } : { key, modifiers };
}

/**
 * Compute a deterministic canonical key string for a normalized combo.
 * @param {RawKeybindingCombo | KeybindingCombo} combo
 * @returns {string}
 */
export function getComboKey(combo) {
  const normalized = normalizeKeybindingCombo(combo);
  if (!normalized) return "";
  return normalized.modifiers.length > 0
    ? `${normalized.modifiers.join("+")}+${normalized.key}`
    : normalized.key;
}

/**
 * Normalize and deduplicate a list of keybinding combos.
 * @param {readonly (RawKeybindingCombo | KeybindingCombo)[] | null | undefined} list
 * @returns {KeybindingCombo[]}
 */
export function normalizeKeybindingList(list) {
  if (!Array.isArray(list) || list.length === 0) return [];
  /** @type {KeybindingCombo[]} */
  const result = [];
  /** @type {Set<string>} */
  const seen = new Set();
  for (const raw of list) {
    const combo = normalizeKeybindingCombo(raw);
    if (!combo) continue;
    const key = getComboKey(combo);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(combo);
  }
  return result;
}

/**
 * Compare two keybinding binding arrays ignoring modifier ordering, casing,
 * and combo order.
 * @param {readonly (RawKeybindingCombo | KeybindingCombo)[] | null | undefined} left
 * @param {readonly (RawKeybindingCombo | KeybindingCombo)[] | null | undefined} right
 * @returns {boolean}
 */
export function areKeybindingsEqual(left, right) {
  const leftKeys = normalizeKeybindingList(left).map(getComboKey).sort();
  const rightKeys = normalizeKeybindingList(right).map(getComboKey).sort();
  if (leftKeys.length !== rightKeys.length) return false;
  for (let i = 0; i < leftKeys.length; i++) {
    if (leftKeys[i] !== rightKeys[i]) return false;
  }
  return true;
}

/**
 * Format a single KeyboardEvent.code into a human-friendly key label.
 * @param {string} keyCode
 * @returns {string}
 */
export function formatKeyCode(keyCode) {
  const code = String(keyCode || "").trim();
  if (!code) return "";
  if (Object.hasOwn(KEYCODE_DISPLAY_MAP, code)) {
    return KEYCODE_DISPLAY_MAP[code];
  }
  if (/^Key([A-Z])$/.test(code)) {
    return code.slice(3);
  }
  if (/^Digit([0-9])$/.test(code)) {
    return code.slice(5);
  }
  if (/^Numpad([0-9])$/.test(code)) {
    return `Num${code.slice(6)}`;
  }
  return code;
}

/**
 * Format a keybinding combo for display (e.g. "Ctrl + Shift + A").
 * @param {RawKeybindingCombo | KeybindingCombo | null | undefined} combo
 * @param {{ mac?: boolean; separator?: string }} [options]
 * @returns {string}
 */
export function formatComboDisplay(combo, options = {}) {
  const normalized = normalizeKeybindingCombo(combo);
  if (!normalized) return "";
  const separator = options.separator ?? " + ";
  const mac = options.mac === true;
  /** @type {string[]} */
  const parts = normalized.modifiers.map(mod => {
    if (mod === "Control") return mac ? "⌘" : "Ctrl";
    if (mod === "Alt") return mac ? "⌥" : "Alt";
    if (mod === "Shift") return "Shift";
    if (mod === "Meta") return mac ? "⌘" : "Meta";
    return mod;
  });
  parts.push(formatKeyCode(normalized.key));
  return parts.join(separator);
}

/**
 * Convert numeric Foundry precedence to a readable label.
 * @param {number | undefined} precedence
 * @returns {PrecedenceLabel}
 */
export function getPrecedenceLabel(precedence) {
  const num = Number.isFinite(precedence) ? /** @type {number} */ (precedence) : KEYBINDING_PRECEDENCE.NORMAL;
  if (num <= KEYBINDING_PRECEDENCE.PRIORITY) return "priority";
  if (num >= KEYBINDING_PRECEDENCE.DEFERRED) return "deferred";
  return "normal";
}

/**
 * Normalize a Foundry setting scope string.
 * @param {unknown} rawScope
 * @returns {SettingScope}
 */
export function normalizeScope(rawScope) {
  if (rawScope === "world" || rawScope === "user" || rawScope === "client") {
    return rawScope;
  }
  return "client";
}

/**
 * Resolve source kind and title for a given namespace.
 * @param {string} namespace
 * @param {RawPackageMeta | null | undefined} system
 * @param {Map<string, RawPackageMeta>} moduleMetaMap
 * @returns {{ sourceKind: SourceKind; sourceTitle: string }}
 */
function resolveSourceInfo(namespace, system, moduleMetaMap) {
  if (namespace === "core") {
    return { sourceKind: "core", sourceTitle: "Core" };
  }
  if (system && namespace === system.id) {
    return { sourceKind: "system", sourceTitle: String(system.title || system.id) };
  }
  const mod = moduleMetaMap.get(namespace);
  if (mod) {
    const kind = mod.kind === "core" || mod.kind === "system" ? mod.kind : "module";
    return { sourceKind: kind, sourceTitle: String(mod.title || mod.id) };
  }
  return { sourceKind: "module", sourceTitle: namespace };
}

/**
 * Extract normalized choice options from a setting config or DataField.
 * @param {Record<string, unknown> | null | undefined} choicesObj
 * @param {Record<string, unknown> | null | undefined} englishChoicesObj
 * @returns {SettingChoiceOption[] | null}
 */
function normalizeChoices(choicesObj, englishChoicesObj) {
  if (!choicesObj || typeof choicesObj !== "object" || Array.isArray(choicesObj)) {
    return null;
  }
  const entries = Object.entries(choicesObj);
  if (entries.length === 0) return null;
  const eng = englishChoicesObj && typeof englishChoicesObj === "object" ? englishChoicesObj : null;
  return entries.map(([value, rawLabel]) => {
    const label = String(rawLabel ?? value);
    const englishLabel = eng && Object.hasOwn(eng, value) ? String(eng[value] ?? label) : label;
    return { value, label, englishLabel };
  });
}

/**
 * Infer control kind, value type, choices, range, filePicker, integer, and
 * nullable metadata from a raw Foundry setting config.
 * @param {RawSettingConfig} raw
 * @returns {{
 *   controlKind: SettingControlKind;
 *   valueType: SettingRecord["valueType"];
 *   choices: SettingChoiceOption[] | null;
 *   range: SettingRange | null;
 *   filePicker: string | null;
 *   integer: boolean;
 *   nullable: boolean;
 * }}
 */
export function inferSettingControl(raw) {
  const typeRef = raw.type;
  const typeObj = typeRef && typeof typeRef === "object" ? /** @type {Record<string, unknown>} */ (typeRef) : null;
  const ctorRef = /** @type {{ name?: unknown } | null | undefined} */ (typeObj?.constructor);
  const ctorName = typeof ctorRef?.name === "string" && ctorRef.name !== "Object" ? ctorRef.name : "";
  const typeName = String(raw.typeName || ctorName || (typeof typeRef === "function" ? typeRef.name : "") || "");
  const lowerTypeName = typeName.toLowerCase();

  const fieldChoices = typeObj?.choices && typeof typeObj.choices === "object" && !Array.isArray(typeObj.choices)
    ? /** @type {Record<string, unknown>} */ (typeObj.choices)
    : null;
  const choices = normalizeChoices(raw.choices ?? fieldChoices, raw.englishChoices);

  const nullable = Boolean(raw.nullable ?? typeObj?.nullable ?? false);
  const integer = Boolean(raw.integer ?? typeObj?.integer ?? false);

  const rawRange = raw.range ?? (
    typeof typeObj?.min === "number" && typeof typeObj?.max === "number"
      ? {
          min: typeObj.min,
          max: typeObj.max,
          step: typeof typeObj.step === "number" ? typeObj.step : undefined
        }
      : null
  );

  /** @type {SettingRange | null} */
  const range = rawRange && Number.isFinite(rawRange.min) && Number.isFinite(rawRange.max)
    ? {
        min: rawRange.min,
        max: rawRange.max,
        step: typeof rawRange.step === "number" && Number.isFinite(rawRange.step) && rawRange.step > 0
          ? rawRange.step
          : (integer ? 1 : (rawRange.max - rawRange.min <= 1 ? 0.05 : 1)),
        integer
      }
    : null;

  /** @type {string | null} */
  let filePicker = null;
  if (typeof raw.filePicker === "string" && raw.filePicker.trim()) {
    filePicker = raw.filePicker.trim();
  } else if (raw.filePicker === true) {
    filePicker = "any";
  } else if (lowerTypeName.includes("filepath")) {
    const categories = Array.isArray(typeObj?.categories) ? typeObj.categories : [];
    filePicker = categories.length === 1 && typeof categories[0] === "string"
      ? categories[0].toLowerCase()
      : "any";
  }

  const sample = raw.default !== undefined ? raw.default : raw.value;

  /** @type {SettingRecord["valueType"]} */
  let valueType = "unknown";
  if (typeRef === Boolean || lowerTypeName === "boolean" || lowerTypeName === "booleanfield") {
    valueType = "boolean";
  } else if (
    typeRef === Number
    || lowerTypeName === "number"
    || lowerTypeName === "numberfield"
    || lowerTypeName === "alpha"
    || lowerTypeName === "alphafield"
    || range !== null
  ) {
    valueType = "number";
  } else if (
    typeRef === String
    || lowerTypeName === "string"
    || lowerTypeName === "stringfield"
    || lowerTypeName === "htmlfield"
    || lowerTypeName === "colorfield"
    || lowerTypeName === "color"
    || lowerTypeName === "filepathfield"
    || filePicker !== null
  ) {
    valueType = "string";
  } else if (
    typeRef === Array
    || lowerTypeName === "array"
    || lowerTypeName === "arrayfield"
    || lowerTypeName === "setfield"
  ) {
    valueType = "array";
  } else if (
    typeRef === Object
    || lowerTypeName === "object"
    || lowerTypeName === "objectfield"
    || lowerTypeName === "schemafield"
    || lowerTypeName === "jsonfield"
    || lowerTypeName === "datamodel"
    || lowerTypeName.endsWith("datamodel")
  ) {
    valueType = "object";
  } else if (typeof sample === "boolean") {
    valueType = "boolean";
  } else if (typeof sample === "number") {
    valueType = "number";
  } else if (typeof sample === "string") {
    valueType = "string";
  } else if (Array.isArray(sample)) {
    valueType = "array";
  } else if (sample !== null && typeof sample === "object") {
    valueType = "object";
  }

  /** @type {SettingControlKind} */
  let controlKind = "unknown";
  if (choices) {
    controlKind = "select";
  } else if (filePicker) {
    controlKind = "file";
  } else if (lowerTypeName === "colorfield" || lowerTypeName === "color") {
    controlKind = "color";
  } else if (valueType === "boolean") {
    controlKind = "boolean";
  } else if (range) {
    controlKind = "range";
  } else if (valueType === "number") {
    controlKind = "number";
  } else if (valueType === "object" || valueType === "array" || lowerTypeName === "jsonfield") {
    controlKind = "json";
  } else if (valueType === "string") {
    controlKind = "text";
  }

  return {
    controlKind,
    valueType,
    choices,
    range,
    filePicker,
    integer,
    nullable
  };
}

/**
 * Heuristically classify a setting, submenu, or keybinding into one of the
 * 8 built-in functional domains.
 * @param {{
 *   id: string;
 *   namespace: string;
 *   keyOrAction: string;
 *   sourceTitle?: string;
 *   name?: string;
 *   hint?: string;
 *   englishName?: string;
 *   englishHint?: string;
 *   choicesText?: string;
 * }} item
 * @returns {BuiltinDomainId}
 */
export function classifyFunctionalDomain(item) {
  if (Object.hasOwn(CORE_KEY_DOMAIN_OVERRIDES, item.id)) {
    return CORE_KEY_DOMAIN_OVERRIDES[item.id];
  }

  /** @type {Record<Exclude<BuiltinDomainId, "other">, number>} */
  const scores = {
    "ui-layout": 0,
    "chat-rolls": 0,
    "canvas-tokens": 0,
    "combat-automation": 0,
    "audio-visuals": 0,
    "performance-rendering": 0,
    "permissions-system": 0
  };

  for (const hint of NAMESPACE_DOMAIN_HINTS) {
    if (hint.pattern.test(item.namespace) || hint.pattern.test(item.sourceTitle || "")) {
      if (hint.domain !== "other") {
        scores[hint.domain] += 6;
      }
    }
  }

  const primaryText = [
    item.keyOrAction,
    item.name || "",
    item.englishName || ""
  ].join(" ").toLowerCase();

  const namespaceText = [
    item.namespace,
    item.sourceTitle || ""
  ].join(" ").toLowerCase();

  const secondaryText = [
    item.hint || "",
    item.englishHint || "",
    item.choicesText || ""
  ].join(" ").toLowerCase();

  const domains = /** @type {Array<Exclude<BuiltinDomainId, "other">>} */ (Object.keys(DOMAIN_KEYWORDS));
  for (const domain of domains) {
    const keywords = DOMAIN_KEYWORDS[domain];
    for (const kw of keywords) {
      const isAscii = /^[\x00-\x7f]+$/.test(kw);
      const matcher = isAscii && kw.length <= 3
        ? new RegExp(`(^|[^a-z0-9])${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`)
        : null;
      const matches = (/** @type {string} */ text) => (matcher ? matcher.test(text) : text.includes(kw));
      if (matches(primaryText)) scores[domain] += 3;
      if (matches(namespaceText)) scores[domain] += 2;
      if (matches(secondaryText)) scores[domain] += 1;
    }
  }

  /** @type {BuiltinDomainId} */
  let bestDomain = "other";
  let bestScore = 0;
  for (const domain of domains) {
    if (scores[domain] > bestScore) {
      bestScore = scores[domain];
      bestDomain = domain;
    }
  }
  return bestDomain;
}

/**
 * Normalize a raw Foundry setting configuration into a SettingRecord.
 * @param {RawSettingConfig} raw
 * @param {{
 *   isGM: boolean;
 *   system?: RawPackageMeta | null;
 *   moduleMetaMap: Map<string, RawPackageMeta>;
 *   starredSettings: Set<string>;
 *   recentSettings?: Set<string>;
 * }} ctx
 * @returns {SettingRecord | null}
 */
export function normalizeSettingRecord(raw, ctx) {
  if (!raw || typeof raw !== "object") return null;
  const namespace = String(raw.namespace || "").trim();
  const key = String(raw.key || "").trim();
  if (!namespace || !key) return null;

  const id = raw.fullKey && String(raw.fullKey).trim()
    ? String(raw.fullKey).trim()
    : `${namespace}.${key}`;
  const scope = normalizeScope(raw.scope);
  const config = raw.config === true;
  const playerVisible = config && scope !== "world";
  const editable = ctx.isGM || scope !== "world";
  const { sourceKind, sourceTitle } = resolveSourceInfo(namespace, ctx.system, ctx.moduleMetaMap);
  const name = String(raw.name || key);
  const hint = String(raw.hint || "");
  const englishName = String(raw.englishName || name);
  const englishHint = String(raw.englishHint || hint);
  const inferred = inferSettingControl(raw);

  const defaultValue = raw.default;
  const currentValue = raw.value !== undefined ? raw.value : defaultValue;
  const isModified = !areSettingValuesEquivalent(currentValue, defaultValue, inferred);
  const choicesText = inferred.choices
    ? inferred.choices.map(c => `${c.label} ${c.englishLabel}`).join(" ")
    : "";

  const domainId = classifyFunctionalDomain({
    id,
    namespace,
    keyOrAction: key,
    sourceTitle,
    name,
    hint,
    englishName,
    englishHint,
    choicesText
  });

  return {
    kind: "setting",
    id,
    namespace,
    key,
    sourceKind,
    sourceTitle,
    name,
    hint,
    englishName,
    englishHint,
    scope,
    config,
    playerVisible,
    editable,
    controlKind: inferred.controlKind,
    valueType: inferred.valueType,
    choices: inferred.choices,
    range: inferred.range,
    filePicker: inferred.filePicker,
    defaultValue,
    currentValue,
    isModified,
    requiresReload: raw.requiresReload === true,
    domainId,
    starred: ctx.starredSettings.has(id),
    recentlyChanged: ctx.recentSettings?.has(id) ?? false,
    nullable: inferred.nullable,
    integer: inferred.integer
  };
}

/**
 * Normalize a raw Foundry `registerMenu` configuration into a MenuRecord.
 * @param {RawMenuConfig} raw
 * @param {{
 *   system?: RawPackageMeta | null;
 *   moduleMetaMap: Map<string, RawPackageMeta>;
 *   starredMenus: Set<string>;
 * }} ctx
 * @returns {MenuRecord | null}
 */
export function normalizeMenuRecord(raw, ctx) {
  if (!raw || typeof raw !== "object") return null;
  const namespace = String(raw.namespace || "").trim();
  const key = String(raw.key || "").trim();
  if (!namespace || !key) return null;

  const id = raw.fullKey && String(raw.fullKey).trim()
    ? String(raw.fullKey).trim()
    : `${namespace}.${key}`;
  const restricted = raw.restricted === true;
  const { sourceKind, sourceTitle } = resolveSourceInfo(namespace, ctx.system, ctx.moduleMetaMap);
  const name = String(raw.name || raw.label || key);
  const label = String(raw.label || raw.name || key);
  const hint = String(raw.hint || "");
  const englishName = String(raw.englishName || name);
  const englishLabel = String(raw.englishLabel || label);
  const englishHint = String(raw.englishHint || hint);

  const domainId = classifyFunctionalDomain({
    id,
    namespace,
    keyOrAction: key,
    sourceTitle,
    name: `${name} ${label}`,
    hint,
    englishName: `${englishName} ${englishLabel}`,
    englishHint
  });

  return {
    kind: "menu",
    id,
    namespace,
    key,
    sourceKind,
    sourceTitle,
    name,
    label,
    hint,
    englishName,
    englishLabel,
    englishHint,
    icon: String(raw.icon || "fa-solid fa-sliders"),
    restricted,
    playerVisible: !restricted,
    domainId,
    starred: ctx.starredMenus.has(id)
  };
}

/**
 * Extract the editable portion from a combined Foundry bindings list by
 * subtracting matching uneditable bindings.
 * @param {readonly KeybindingCombo[]} combined
 * @param {readonly KeybindingCombo[]} uneditable
 * @returns {KeybindingCombo[]}
 */
function stripUneditableBindings(combined, uneditable) {
  if (uneditable.length === 0) return [...combined];
  const uneditableSet = new Set(uneditable.map(getComboKey));
  return combined.filter(combo => !uneditableSet.has(getComboKey(combo)));
}

/**
 * Normalize a raw Foundry keybinding action into a KeybindingRecord.
 * @param {RawKeybindingAction} raw
 * @param {number} fallbackOrder
 * @param {{
 *   system?: RawPackageMeta | null;
 *   moduleMetaMap: Map<string, RawPackageMeta>;
 *   starredKeybindings: Set<string>;
 * }} ctx
 * @returns {KeybindingRecord | null}
 */
export function normalizeKeybindingRecord(raw, fallbackOrder, ctx) {
  if (!raw || typeof raw !== "object") return null;
  const namespace = String(raw.namespace || "").trim();
  const action = String(raw.action || "").trim();
  if (!namespace || !action) return null;

  const id = raw.id && String(raw.id).trim()
    ? String(raw.id).trim()
    : `${namespace}.${action}`;
  const restricted = raw.restricted === true;
  const { sourceKind, sourceTitle } = resolveSourceInfo(namespace, ctx.system, ctx.moduleMetaMap);
  const name = String(raw.name || action);
  const hint = String(raw.hint || "");
  const englishName = String(raw.englishName || name);
  const englishHint = String(raw.englishHint || hint);
  const precedence = Number.isFinite(raw.precedence)
    ? /** @type {number} */ (raw.precedence)
    : KEYBINDING_PRECEDENCE.NORMAL;
  const order = Number.isFinite(raw.order)
    ? /** @type {number} */ (raw.order)
    : fallbackOrder;
  const reservedModifiers = normalizeModifiers(raw.reservedModifiers);
  const uneditable = normalizeKeybindingList(raw.uneditable);
  const defaultEditable = normalizeKeybindingList(raw.editable);

  /** @type {KeybindingCombo[]} */
  let currentEditable;
  if (raw.currentEditable !== undefined) {
    currentEditable = normalizeKeybindingList(raw.currentEditable);
  } else if (raw.current !== undefined) {
    currentEditable = stripUneditableBindings(normalizeKeybindingList(raw.current), uneditable);
  } else {
    currentEditable = defaultEditable.map(c => ({ ...c, modifiers: [...c.modifiers] }));
  }

  const effectiveBindings = normalizeKeybindingList([...uneditable, ...currentEditable]);
  const isModified = !areKeybindingsEqual(currentEditable, defaultEditable);

  const domainId = classifyFunctionalDomain({
    id,
    namespace,
    keyOrAction: action,
    sourceTitle,
    name,
    hint,
    englishName,
    englishHint
  });

  return {
    kind: "keybinding",
    id,
    namespace,
    action,
    sourceKind,
    sourceTitle,
    name,
    hint,
    englishName,
    englishHint,
    restricted,
    playerVisible: !restricted,
    repeat: raw.repeat === true,
    precedence,
    precedenceLabel: getPrecedenceLabel(precedence),
    order,
    reservedModifiers,
    uneditable,
    defaultEditable,
    currentEditable,
    effectiveBindings,
    isModified,
    isUnbound: effectiveBindings.length === 0,
    hasUneditable: uneditable.length > 0,
    conflictKeys: [],
    hasConflict: false,
    domainId,
    starred: ctx.starredKeybindings.has(id)
  };
}

/**
 * Normalize a readonly mouse action description.
 * @param {RawMouseAction} raw
 * @returns {MouseActionRecord | null}
 */
export function normalizeMouseActionRecord(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.id || "").trim();
  const name = String(raw.name || "").trim();
  const binding = String(raw.binding || "").trim();
  if (!id || !name) return null;
  const restricted = raw.restricted === true;
  const hint = String(raw.hint || "");
  return {
    kind: "mouse",
    id,
    category: String(raw.category || "core"),
    name,
    hint,
    englishName: String(raw.englishName || name),
    englishHint: String(raw.englishHint || hint),
    binding,
    modifiers: normalizeModifiers(raw.modifiers),
    restricted,
    playerVisible: !restricted
  };
}

/**
 * Compare two keybinding actions in Foundry's exact execution order:
 * lower precedence runs first (PRIORITY=0 < NORMAL=1 < DEFERRED=2), then
 * lower registration order runs first.
 * @param {{ precedence: number; order: number; actionId?: string; id?: string }} a
 * @param {{ precedence: number; order: number; actionId?: string; id?: string }} b
 * @returns {number}
 */
export function compareKeybindingExecutionOrder(a, b) {
  return (a.precedence - b.precedence)
    || (a.order - b.order)
    || String(a.actionId || a.id || "").localeCompare(String(b.actionId || b.id || ""));
}

/**
 * Detect keybinding conflicts across visible keybindings (optionally overlaid
 * with draft editable bindings from a pending ChangePlan).
 *
 * Groups active combos by normalized `comboKey`, flags conflicts where 2+
 * distinct visible actions share the same combo, and sorts participants by
 * Foundry `precedence` and registration `order`.
 *
 * @param {readonly KeybindingRecord[]} keybindings
 * @param {{
 *   draftBindings?: ReadonlyMap<string, readonly RawKeybindingCombo[]> | Record<string, readonly RawKeybindingCombo[]>;
 *   mac?: boolean;
 * }} [options]
 * @returns {{
 *   conflicts: Map<string, KeybindingConflictGroup>;
 *   comboIndex: Map<string, KeybindingConflictGroup>;
 *   conflictKeysByAction: Map<string, string[]>;
 * }}
 */
export function detectKeybindingConflicts(keybindings, options = {}) {
  const draftBindings = options.draftBindings;
  /**
   * @param {string} actionId
   * @returns {readonly RawKeybindingCombo[] | undefined}
   */
  const getDraft = actionId => {
    if (!draftBindings) return undefined;
    if (draftBindings instanceof Map) return draftBindings.get(actionId);
    const obj = /** @type {Record<string, readonly RawKeybindingCombo[]>} */ (draftBindings);
    return Object.hasOwn(obj, actionId) ? obj[actionId] : undefined;
  };

  /** @type {Map<string, { combo: KeybindingCombo; participantsByAction: Map<string, KeybindingConflictParticipant> }>} */
  const buckets = new Map();

  for (const record of keybindings) {
    const uneditableSet = new Set(record.uneditable.map(getComboKey));
    const draftEditable = getDraft(record.id);
    const effective = draftEditable !== undefined
      ? normalizeKeybindingList([...record.uneditable, ...normalizeKeybindingList(draftEditable)])
      : record.effectiveBindings;

    for (const combo of effective) {
      const comboKey = getComboKey(combo);
      if (!comboKey) continue;
      let bucket = buckets.get(comboKey);
      if (!bucket) {
        bucket = { combo, participantsByAction: new Map() };
        buckets.set(comboKey, bucket);
      }
      const existing = bucket.participantsByAction.get(record.id);
      const isUneditable = uneditableSet.has(comboKey);
      if (!existing || (!existing.uneditable && isUneditable)) {
        bucket.participantsByAction.set(record.id, {
          actionId: record.id,
          namespace: record.namespace,
          sourceTitle: record.sourceTitle,
          name: record.name,
          precedence: record.precedence,
          precedenceLabel: record.precedenceLabel,
          order: record.order,
          uneditable: isUneditable,
          restricted: record.restricted,
          rank: 1,
          combo
        });
      }
    }
  }

  /** @type {Map<string, KeybindingConflictGroup>} */
  const comboIndex = new Map();
  /** @type {Map<string, KeybindingConflictGroup>} */
  const conflicts = new Map();
  /** @type {Map<string, string[]>} */
  const conflictKeysByAction = new Map();

  for (const [comboKey, bucket] of buckets) {
    const participants = [...bucket.participantsByAction.values()].sort(compareKeybindingExecutionOrder);
    for (let i = 0; i < participants.length; i++) {
      participants[i].rank = i + 1;
    }
    // Bare modifier keys (Shift, Alt, Control, Meta) are read as held state by
    // many modules at once, so sharing them is expected rather than a conflict.
    const isHeldModifier = HELD_MODIFIER_KEYS.has(bucket.combo.key.toLowerCase()) && bucket.combo.modifiers.length === 0;
    const isConflict = participants.length >= 2 && !isHeldModifier;
    /** @type {KeybindingConflictGroup} */
    const group = {
      comboKey,
      combo: bucket.combo,
      displayCombo: formatComboDisplay(bucket.combo, { mac: options.mac }),
      participants,
      isConflict
    };
    comboIndex.set(comboKey, group);
    if (isConflict) {
      conflicts.set(comboKey, group);
      for (const participant of participants) {
        const list = conflictKeysByAction.get(participant.actionId) ?? [];
        list.push(comboKey);
        conflictKeysByAction.set(participant.actionId, list);
      }
    }
  }

  return { conflicts, comboIndex, conflictKeysByAction };
}

/**
 * Build dependency-based Module Ecosystems navigation groups, adapting
 * Mod Manager's shared-library separation and transitive-reduced tree layout
 * while hiding empty-shell modules that have zero visible items.
 *
 * @param {Map<string, SourceDirectoryEntry>} sources
 * @param {Map<string, RawPackageMeta>} moduleMetaMap
 * @param {RawPackageMeta | null} system
 * @param {string} locale
 * @returns {EcosystemNavGroup[]}
 */
function buildEcosystemNavGroups(sources, moduleMetaMap, system, locale) {
  /** @type {EcosystemNavGroup[]} */
  const result = [];

  /**
   * @param {string} id
   * @param {number} depth
   * @param {string | null} parentId
   * @returns {EcosystemMemberNode}
   */
  const toMemberNode = (id, depth, parentId) => {
    const src = sources.get(id);
    return {
      id,
      title: src?.title ?? moduleMetaMap.get(id)?.title ?? id,
      depth,
      parentId,
      settingCount: src?.settingCount ?? 0,
      menuCount: src?.menuCount ?? 0,
      keybindingCount: src?.keybindingCount ?? 0,
      modifiedSettingCount: src?.modifiedSettingCount ?? 0,
      modifiedKeybindingCount: src?.modifiedKeybindingCount ?? 0,
      conflictCount: src?.conflictKeybindingCount ?? 0
    };
  };

  /**
   * @param {EcosystemMemberNode[]} members
   */
  const sumCounts = members => {
    let settingCount = 0;
    let menuCount = 0;
    let keybindingCount = 0;
    let modifiedSettingCount = 0;
    let modifiedKeybindingCount = 0;
    let conflictCount = 0;
    for (const m of members) {
      settingCount += m.settingCount;
      menuCount += m.menuCount;
      keybindingCount += m.keybindingCount;
      modifiedSettingCount += m.modifiedSettingCount;
      modifiedKeybindingCount += m.modifiedKeybindingCount;
      conflictCount += m.conflictCount;
    }
    return {
      settingCount,
      menuCount,
      keybindingCount,
      modifiedSettingCount,
      modifiedKeybindingCount,
      conflictCount
    };
  };

  // 1. Core & System anchor group.
  /** @type {EcosystemMemberNode[]} */
  const coreSystemMembers = [];
  if (sources.has("core")) {
    coreSystemMembers.push(toMemberNode("core", 0, null));
  }
  if (system && sources.has(system.id) && system.id !== "core") {
    coreSystemMembers.push(toMemberNode(system.id, 0, null));
  }
  if (coreSystemMembers.length > 0) {
    const groupId = "eco:core-system";
    for (const member of coreSystemMembers) {
      const src = sources.get(member.id);
      if (src) src.ecosystemId = groupId;
    }
    result.push({
      id: groupId,
      kind: "core-system",
      title: coreSystemMembers.map(m => m.title).join(" & "),
      anchorIds: coreSystemMembers.map(m => m.id),
      members: coreSystemMembers,
      ...sumCounts(coreSystemMembers)
    });
  }

  // 2. Build module dependency graph across all known active/present modules
  // (excluding core & system) so intermediate libraries preserve connectivity.
  const excludedIds = new Set(["core", ...(system ? [system.id] : [])]);
  /** @type {Map<string, RawPackageMeta>} */
  const graphModules = new Map();
  for (const [id, meta] of moduleMetaMap) {
    if (excludedIds.has(id)) continue;
    if (meta.active === false && !sources.has(id)) continue;
    graphModules.set(id, meta);
  }
  for (const [id, src] of sources) {
    if (excludedIds.has(id)) continue;
    if (!graphModules.has(id)) {
      graphModules.set(id, {
        id,
        title: src.title,
        version: src.version,
        active: true,
        kind: "module",
        requires: src.requires,
        recommends: src.recommends
      });
    }
  }

  /**
   * @param {string} a
   * @param {string} b
   * @returns {number}
   */
  const compareTitles = (a, b) =>
    (graphModules.get(a)?.title || a).localeCompare(graphModules.get(b)?.title || b, locale)
    || a.localeCompare(b);

  /** @type {Map<string, string[]>} */
  const installedReqs = new Map();
  /** @type {Map<string, Set<string>>} */
  const directDepSets = new Map([...graphModules.keys()].map(id => [id, new Set()]));

  for (const [id, meta] of graphModules) {
    /** @type {Set<string>} */
    const reqSet = new Set();
    for (const reqId of meta.requires ?? []) {
      if (reqId !== id && graphModules.has(reqId)) {
        reqSet.add(reqId);
        directDepSets.get(reqId)?.add(id);
      }
    }
    installedReqs.set(id, [...reqSet]);
  }

  /** @type {Map<string, string[]>} */
  const directDeps = new Map(
    [...directDepSets.entries()].map(([id, set]) => [id, [...set]])
  );

  // Broad shared foundation libraries: 0 internal requirements and supporting
  // multiple sub-hubs (or a sub-hub with many direct dependents).
  /** @type {Set<string>} */
  const sharedLibraryIds = new Set();
  for (const id of graphModules.keys()) {
    if ((installedReqs.get(id)?.length ?? 0) > 0) continue;
    const deps = directDeps.get(id) ?? [];
    let subHubCount = 0;
    for (const depId of deps) {
      if ((directDeps.get(depId)?.length ?? 0) > 0) subHubCount++;
    }
    if (subHubCount >= 2 || (subHubCount >= 1 && deps.length >= 5)) {
      sharedLibraryIds.add(id);
    }
  }

  // Weakly connected components over non-shared modules.
  const nonShared = [...graphModules.keys()]
    .filter(id => !sharedLibraryIds.has(id))
    .sort(compareTitles);
  /** @type {Map<string, Set<string>>} */
  const adj = new Map(nonShared.map(id => [id, new Set()]));
  for (const id of nonShared) {
    for (const reqId of installedReqs.get(id) ?? []) {
      if (sharedLibraryIds.has(reqId)) continue;
      adj.get(id)?.add(reqId);
      adj.get(reqId)?.add(id);
    }
  }

  /** @type {Set<string>} */
  const visited = new Set();
  /** @type {string[][]} */
  const components = [];
  for (const startId of nonShared) {
    if (visited.has(startId)) continue;
    visited.add(startId);
    /** @type {string[]} */
    const component = [];
    const queue = [startId];
    while (queue.length > 0) {
      const current = queue.shift();
      if (current === undefined) continue;
      component.push(current);
      for (const next of adj.get(current) ?? []) {
        if (visited.has(next)) continue;
        visited.add(next);
        queue.push(next);
      }
    }
    components.push(component);
  }

  /** @type {EcosystemNavGroup[]} */
  const ecosystemGroups = [];
  /** @type {Map<string, string[]>} */
  const libraryConsumers = new Map([...sharedLibraryIds].map(id => [id, []]));
  /** @type {string[]} */
  const standaloneIds = [];

  for (const members of components) {
    if (members.length >= 2) {
      const built = buildSingleEcosystem(members, sources, graphModules, installedReqs, directDeps, compareTitles, toMemberNode, sumCounts);
      if (built.members.length >= 2) {
        ecosystemGroups.push(built);
      } else if (built.members.length === 1) {
        standaloneIds.push(built.members[0].id);
      }
      continue;
    }
    const id = members[0];
    if (!sources.has(id)) continue;
    const sharedReqs = (installedReqs.get(id) ?? []).filter(reqId => sharedLibraryIds.has(reqId));
    if (sharedReqs.length > 0) {
      sharedReqs.sort((a, b) => (directDeps.get(a)?.length ?? 0) - (directDeps.get(b)?.length ?? 0) || compareTitles(a, b));
      libraryConsumers.get(sharedReqs[0])?.push(id);
    } else {
      standaloneIds.push(id);
    }
  }

  /** @type {EcosystemNavGroup[]} */
  const libraryGroups = [];
  /** @type {string[]} */
  const unmatchedVisibleLibs = [];

  for (const libId of [...sharedLibraryIds].sort(compareTitles)) {
    const visibleConsumers = (libraryConsumers.get(libId) ?? []).filter(id => sources.has(id)).sort(compareTitles);
    const libVisible = sources.has(libId);

    if (libVisible && visibleConsumers.length > 0) {
      /** @type {EcosystemMemberNode[]} */
      const members = [
        toMemberNode(libId, 0, null),
        ...visibleConsumers.map(cid => toMemberNode(cid, 1, libId))
      ];
      libraryGroups.push({
        id: `lib:${libId}`,
        kind: "library",
        title: graphModules.get(libId)?.title || libId,
        anchorIds: [libId],
        members,
        ...sumCounts(members)
      });
    } else if (libVisible) {
      unmatchedVisibleLibs.push(libId);
    } else if (visibleConsumers.length >= 2) {
      /** @type {EcosystemMemberNode[]} */
      const members = visibleConsumers.map(cid => toMemberNode(cid, 0, null));
      libraryGroups.push({
        id: `lib:${libId}`,
        kind: "library",
        title: graphModules.get(libId)?.title || libId,
        anchorIds: [libId],
        members,
        ...sumCounts(members)
      });
    } else if (visibleConsumers.length === 1) {
      standaloneIds.push(visibleConsumers[0]);
    }
  }

  ecosystemGroups.sort((a, b) =>
    b.members.length - a.members.length
    || a.title.localeCompare(b.title, locale)
    || a.id.localeCompare(b.id)
  );
  libraryGroups.sort((a, b) =>
    b.members.length - a.members.length
    || a.title.localeCompare(b.title, locale)
    || a.id.localeCompare(b.id)
  );

  for (const group of ecosystemGroups) {
    for (const member of group.members) {
      const src = sources.get(member.id);
      if (src) src.ecosystemId = group.id;
    }
    result.push(group);
  }

  for (const group of libraryGroups) {
    for (const member of group.members) {
      const src = sources.get(member.id);
      if (src) src.ecosystemId = group.id;
    }
    result.push(group);
  }

  if (unmatchedVisibleLibs.length > 0) {
    unmatchedVisibleLibs.sort((a, b) => (directDeps.get(b)?.length ?? 0) - (directDeps.get(a)?.length ?? 0) || compareTitles(a, b));
    const members = unmatchedVisibleLibs.map(id => toMemberNode(id, 0, null));
    const groupId = "eco:libraries";
    for (const member of members) {
      const src = sources.get(member.id);
      if (src) src.ecosystemId = groupId;
    }
    result.push({
      id: groupId,
      kind: "library",
      title: "Shared Libraries",
      anchorIds: [],
      members,
      ...sumCounts(members)
    });
  }

  const visibleStandalone = [...new Set(standaloneIds)].filter(id => sources.has(id)).sort(compareTitles);
  if (visibleStandalone.length > 0) {
    const members = visibleStandalone.map(id => toMemberNode(id, 0, null));
    const groupId = "eco:standalone";
    for (const member of members) {
      const src = sources.get(member.id);
      if (src) src.ecosystemId = groupId;
    }
    result.push({
      id: groupId,
      kind: "standalone",
      title: "Standalone Modules",
      anchorIds: [],
      members,
      ...sumCounts(members)
    });
  }

  return result;
}

/**
 * Build a single collapsible ecosystem tree for a connected component,
 * computing transitive-reduced parent pointers, breaking any cycles, and
 * pruning hidden empty-shell nodes while re-parenting surviving descendants.
 *
 * @param {string[]} members
 * @param {Map<string, SourceDirectoryEntry>} sources
 * @param {Map<string, RawPackageMeta>} graphModules
 * @param {Map<string, string[]>} installedReqs
 * @param {Map<string, string[]>} directDeps
 * @param {(a: string, b: string) => number} compareTitles
 * @param {(id: string, depth: number, parentId: string | null) => EcosystemMemberNode} toMemberNode
 * @param {(nodes: EcosystemMemberNode[]) => {
 *   settingCount: number;
 *   menuCount: number;
 *   keybindingCount: number;
 *   modifiedSettingCount: number;
 *   modifiedKeybindingCount: number;
 *   conflictCount: number;
 * }} sumCounts
 * @returns {EcosystemNavGroup}
 */
function buildSingleEcosystem(
  members,
  sources,
  graphModules,
  installedReqs,
  directDeps,
  compareTitles,
  toMemberNode,
  sumCounts
) {
  const memberSet = new Set(members);
  /** @type {Map<string, string[]>} */
  const inReqs = new Map();
  /** @type {Map<string, string[]>} */
  const inDirectDeps = new Map();

  for (const id of members) {
    inReqs.set(id, (installedReqs.get(id) ?? []).filter(reqId => memberSet.has(reqId)));
    inDirectDeps.set(id, (directDeps.get(id) ?? []).filter(depId => memberSet.has(depId)));
  }

  /** @type {Map<string, number>} */
  const inTransDeps = new Map();
  for (const id of members) {
    const seen = new Set([id]);
    const queue = [...(inDirectDeps.get(id) ?? [])];
    while (queue.length > 0) {
      const depId = queue.shift();
      if (depId === undefined || seen.has(depId)) continue;
      seen.add(depId);
      for (const next of inDirectDeps.get(depId) ?? []) queue.push(next);
    }
    inTransDeps.set(id, seen.size - 1);
  }

  /** @type {Map<string, Set<string>>} */
  const inReqReach = new Map();
  for (const id of members) {
    /** @type {Set<string>} */
    const seen = new Set();
    const queue = [...(inReqs.get(id) ?? [])];
    while (queue.length > 0) {
      const reqId = queue.shift();
      if (reqId === undefined || seen.has(reqId)) continue;
      seen.add(reqId);
      for (const next of inReqs.get(reqId) ?? []) queue.push(next);
    }
    inReqReach.set(id, seen);
  }

  /** @type {Map<string, string | null>} */
  const primaryParent = new Map();
  for (const id of members) {
    const reqs = inReqs.get(id) ?? [];
    if (reqs.length === 0) {
      primaryParent.set(id, null);
      continue;
    }
    const reduced = reqs.filter(r =>
      !reqs.some(r2 => r2 !== r && inReqReach.get(r2)?.has(r) && !inReqReach.get(r)?.has(r2))
    );
    const candidates = reduced.length > 0 ? reduced : [...reqs];
    candidates.sort((a, b) =>
      ((inReqs.get(b)?.length ?? 0) > 0 ? 1 : 0) - ((inReqs.get(a)?.length ?? 0) > 0 ? 1 : 0)
      || (inTransDeps.get(b) ?? 0) - (inTransDeps.get(a) ?? 0)
      || compareTitles(a, b)
    );
    primaryParent.set(id, candidates[0]);
  }

  // Deterministically break parent cycles.
  /** @type {Set<string>} */
  const verified = new Set();
  for (const startId of [...members].sort(compareTitles)) {
    if (verified.has(startId)) continue;
    /** @type {string[]} */
    const path = [];
    /** @type {Map<string, number>} */
    const indexById = new Map();
    /** @type {string | null | undefined} */
    let cursor = startId;
    while (cursor && !verified.has(cursor)) {
      const cycleStart = indexById.get(cursor);
      if (cycleStart !== undefined) {
        const cycle = path.slice(cycleStart);
        cycle.sort((a, b) => (inTransDeps.get(b) ?? 0) - (inTransDeps.get(a) ?? 0) || compareTitles(a, b));
        primaryParent.set(cycle[0], null);
        break;
      }
      indexById.set(cursor, path.length);
      path.push(cursor);
      cursor = primaryParent.get(cursor);
    }
    for (const nodeId of path) verified.add(nodeId);
  }

  /** @type {Map<string, string[]>} */
  const childrenMap = new Map(members.map(id => [id, []]));
  /** @type {string[]} */
  const roots = [];
  for (const id of members) {
    const parentId = primaryParent.get(id);
    if (parentId && childrenMap.has(parentId)) {
      childrenMap.get(parentId)?.push(id);
    } else {
      roots.push(id);
    }
  }

  roots.sort((a, b) =>
    (inTransDeps.get(b) ?? 0) - (inTransDeps.get(a) ?? 0)
    || (directDeps.get(b)?.length ?? 0) - (directDeps.get(a)?.length ?? 0)
    || compareTitles(a, b)
  );
  for (const list of childrenMap.values()) {
    list.sort((a, b) => (inTransDeps.get(b) ?? 0) - (inTransDeps.get(a) ?? 0) || compareTitles(a, b));
  }

  /** @type {EcosystemMemberNode[]} */
  const visibleNodes = [];
  /**
   * @param {string} id
   * @param {number} depth
   * @param {string | null} visibleParentId
   */
  const visit = (id, depth, visibleParentId) => {
    const isVisible = sources.has(id);
    let nextParent = visibleParentId;
    let nextDepth = depth;
    if (isVisible) {
      visibleNodes.push(toMemberNode(id, depth, visibleParentId));
      nextParent = id;
      nextDepth = depth + 1;
    }
    for (const childId of childrenMap.get(id) ?? []) {
      visit(childId, nextDepth, nextParent);
    }
  };
  for (const rootId of roots) visit(rootId, 0, null);

  const majorRoots = roots.filter(id => (inTransDeps.get(id) ?? 0) >= 2);
  const anchorIds = (majorRoots.length > 0 ? majorRoots : [roots[0]]).slice(0, 2);
  const title = anchorIds.map(id => graphModules.get(id)?.title || id).join(" · ");

  return {
    id: `eco:${anchorIds[0]}`,
    kind: "ecosystem",
    title,
    anchorIds,
    members: visibleNodes,
    ...sumCounts(visibleNodes)
  };
}

/**
 * Build the complete normalized ConfigCatalog from raw Foundry setting, menu,
 * keybinding, mouse action, package, and user preference inputs.
 *
 * Enforces strict GM vs Player visibility boundaries across every returned
 * list, map, conflict group, and navigation view while keeping `allSettings`
 * and `allKeybindings` available for snapshot permission diffing.
 *
 * @param {CatalogBuildInput} input
 * @returns {ConfigCatalog}
 */
export function buildConfigCatalog(input) {
  const isGM = input?.isGM === true;
  const locale = safeLocale(input?.locale);
  const system = input?.system ?? null;
  const prefs = input?.prefs ?? null;
  const recentChanges = Array.isArray(input?.recentChanges) ? input.recentChanges : [];
  const recentSettings = new Set(recentChanges.filter(r => r && r.kind === "setting").map(r => String(r.id)));

  const starredSettings = new Set(prefs?.starredSettings ?? []);
  const starredMenus = new Set(prefs?.starredMenus ?? []);
  const starredKeybindings = new Set(prefs?.starredKeybindings ?? []);

  /** @type {Map<string, RawPackageMeta>} */
  const moduleMetaMap = new Map();
  for (const mod of input?.modules ?? []) {
    if (!mod || !mod.id) continue;
    moduleMetaMap.set(String(mod.id), mod);
  }
  if (system?.id) {
    moduleMetaMap.set(String(system.id), { ...system, kind: "system", active: true });
  }

  // 1. Normalize settings (permission-filtered into visible `settings` map).
  /** @type {Map<string, SettingRecord>} */
  const allSettings = new Map();
  /** @type {Map<string, SettingRecord>} */
  const settings = new Map();
  /** @type {SettingRecord[]} */
  const settingsList = [];

  for (const raw of input?.settings ?? []) {
    const record = normalizeSettingRecord(raw, { isGM, system, moduleMetaMap, starredSettings, recentSettings });
    if (!record) continue;
    allSettings.set(record.id, record);
    const visible = record.config && (isGM || record.scope !== "world");
    if (visible) {
      settings.set(record.id, record);
      settingsList.push(record);
    }
  }

  // 2. Normalize menus (permission-filtered).
  /** @type {Map<string, MenuRecord>} */
  const menus = new Map();
  /** @type {MenuRecord[]} */
  const menusList = [];

  for (const raw of input?.menus ?? []) {
    const record = normalizeMenuRecord(raw, { system, moduleMetaMap, starredMenus });
    if (!record) continue;
    if (!isGM && record.restricted) continue;
    menus.set(record.id, record);
    menusList.push(record);
  }

  // 3. Normalize keybindings (permission-filtered into visible `keybindings` map).
  /** @type {Map<string, KeybindingRecord>} */
  const allKeybindings = new Map();
  /** @type {Map<string, KeybindingRecord>} */
  const keybindings = new Map();
  /** @type {KeybindingRecord[]} */
  const keybindingsList = [];

  const rawKeybindings = input?.keybindings ?? [];
  for (let i = 0; i < rawKeybindings.length; i++) {
    const record = normalizeKeybindingRecord(rawKeybindings[i], i, {
      system,
      moduleMetaMap,
      starredKeybindings
    });
    if (!record) continue;
    allKeybindings.set(record.id, record);
    if (!isGM && record.restricted) continue;
    keybindings.set(record.id, record);
    keybindingsList.push(record);
  }

  // 4. Detect keybinding conflicts across visible keybindings only.
  const { conflicts, comboIndex, conflictKeysByAction } = detectKeybindingConflicts(keybindingsList);
  for (const record of keybindingsList) {
    const keys = conflictKeysByAction.get(record.id) ?? [];
    record.conflictKeys = keys;
    record.hasConflict = keys.length > 0;
  }

  // 5. Normalize readonly mouse actions (permission-filtered).
  /** @type {MouseActionRecord[]} */
  const mouseActions = [];
  for (const raw of input?.mouseActions ?? []) {
    const record = normalizeMouseActionRecord(raw);
    if (!record) continue;
    if (!isGM && record.restricted) continue;
    mouseActions.push(record);
  }

  // 6. Build Source Directory (hiding empty shells with 0 visible items).
  /** @type {Map<string, SourceDirectoryEntry>} */
  const sourceDrafts = new Map();

  /**
   * @param {string} namespace
   * @returns {SourceDirectoryEntry}
   */
  const ensureSource = namespace => {
    let entry = sourceDrafts.get(namespace);
    if (entry) return entry;
    const { sourceKind, sourceTitle } = resolveSourceInfo(namespace, system, moduleMetaMap);
    const meta = moduleMetaMap.get(namespace);
    entry = {
      id: namespace,
      kind: sourceKind,
      title: sourceTitle,
      version: String(meta?.version || ""),
      settingCount: 0,
      menuCount: 0,
      keybindingCount: 0,
      modifiedSettingCount: 0,
      modifiedKeybindingCount: 0,
      conflictKeybindingCount: 0,
      totalVisibleSettingsMode: 0,
      totalVisibleKeybindingsMode: 0,
      ecosystemId: "eco:standalone",
      requires: Array.isArray(meta?.requires) ? [...meta.requires] : [],
      recommends: Array.isArray(meta?.recommends) ? [...meta.recommends] : []
    };
    sourceDrafts.set(namespace, entry);
    return entry;
  };

  for (const s of settingsList) {
    const src = ensureSource(s.namespace);
    src.settingCount++;
    if (s.isModified) src.modifiedSettingCount++;
  }
  for (const m of menusList) {
    const src = ensureSource(m.namespace);
    src.menuCount++;
  }
  for (const k of keybindingsList) {
    const src = ensureSource(k.namespace);
    src.keybindingCount++;
    if (k.isModified) src.modifiedKeybindingCount++;
    if (k.hasConflict) src.conflictKeybindingCount++;
  }

  /** @type {SourceDirectoryEntry[]} */
  const sourcesList = [];
  for (const src of sourceDrafts.values()) {
    src.totalVisibleSettingsMode = src.settingCount + src.menuCount;
    src.totalVisibleKeybindingsMode = src.keybindingCount;
    if (src.totalVisibleSettingsMode > 0 || src.totalVisibleKeybindingsMode > 0) {
      sourcesList.push(src);
    }
  }

  const kindOrder = /** @type {Record<SourceKind, number>} */ ({ core: 0, system: 1, module: 2 });
  sourcesList.sort((a, b) =>
    (kindOrder[a.kind] - kindOrder[b.kind])
    || a.title.localeCompare(b.title, locale)
    || a.id.localeCompare(b.id)
  );

  /** @type {Map<string, SourceDirectoryEntry>} */
  const sources = new Map(sourcesList.map(s => [s.id, s]));

  // 7. Build Module Ecosystems navigation groups.
  const ecosystems = buildEcosystemNavGroups(sources, moduleMetaMap, system, locale);

  return {
    isGM,
    locale,
    settings,
    settingsList,
    allSettings,
    menus,
    menusList,
    keybindings,
    keybindingsList,
    allKeybindings,
    mouseActions,
    sources,
    sourcesList,
    ecosystems,
    conflicts,
    comboIndex
  };
}
