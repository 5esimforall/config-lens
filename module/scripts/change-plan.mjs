// @ts-check

/**
 * Pure domain logic for Config Lens draft change plans, input validation,
 * reload-impact analysis, and recent change history.
 *
 * Zero Foundry runtime globals are required at import time.
 */

import {areSettingValuesEquivalent, canonicalizeSettingValue} from "./catalog.mjs";

/**
 * @typedef {import('../../types/config-lens.d.ts').ChangeKind} ChangeKind
 * @typedef {import('../../types/config-lens.d.ts').SettingScope} SettingScope
 * @typedef {import('../../types/config-lens.d.ts').ModifierKey} ModifierKey
 * @typedef {import('../../types/config-lens.d.ts').RawKeybindingCombo} RawKeybindingCombo
 * @typedef {import('../../types/config-lens.d.ts').KeybindingCombo} KeybindingCombo
 * @typedef {import('../../types/config-lens.d.ts').SettingRecord} SettingRecord
 * @typedef {import('../../types/config-lens.d.ts').KeybindingRecord} KeybindingRecord
 * @typedef {import('../../types/config-lens.d.ts').ConfigCatalog} ConfigCatalog
 * @typedef {import('../../types/config-lens.d.ts').ValidationIssue} ValidationIssue
 * @typedef {import('../../types/config-lens.d.ts').KeybindingValidationOptions} KeybindingValidationOptions
 * @typedef {import('../../types/config-lens.d.ts').SettingDraftEntry} SettingDraftEntry
 * @typedef {import('../../types/config-lens.d.ts').KeybindingDraftEntry} KeybindingDraftEntry
 * @typedef {import('../../types/config-lens.d.ts').ChangePlanEntry} ChangePlanEntry
 * @typedef {import('../../types/config-lens.d.ts').ChangePlanState} ChangePlanState
 * @typedef {import('../../types/config-lens.d.ts').ReloadImpactSummary} ReloadImpactSummary
 * @typedef {import('../../types/config-lens.d.ts').ChangePlanSummary} ChangePlanSummary
 * @typedef {import('../../types/config-lens.d.ts').RecentChangeRecord} RecentChangeRecord
 */

/**
 * @template [T=unknown]
 * @typedef {import('../../types/config-lens.d.ts').ValidationResult<T>} ValidationResult
 */

/**
 * Foundry V13 KeyboardManager.PROTECTED_KEYS default list.
 * Callers can override this via KeybindingValidationOptions.protectedKeys.
 */
export const DEFAULT_PROTECTED_KEYS = Object.freeze([
  "F5",
  "F11",
  "F12",
  "PrintScreen",
  "ScrollLock",
  "NumLock",
  "CapsLock"
]);

/**
 * Canonical display and comparison order for modifier keys.
 * @type {readonly ModifierKey[]}
 */
export const MODIFIER_ORDER = Object.freeze(["Control", "Alt", "Shift", "Meta"]);

/**
 * Default bounded capacity for the recent change history ring buffer.
 */
export const DEFAULT_RECENT_HISTORY_LIMIT = 50;

/** @type {ReadonlyMap<string, ModifierKey>} */
const MODIFIER_ALIASES = new Map([
  ["control", "Control"],
  ["ctrl", "Control"],
  ["controlleft", "Control"],
  ["controlright", "Control"],
  ["alt", "Alt"],
  ["altleft", "Alt"],
  ["altright", "Alt"],
  ["option", "Alt"],
  ["shift", "Shift"],
  ["shiftleft", "Shift"],
  ["shiftright", "Shift"],
  ["meta", "Meta"],
  ["metaleft", "Meta"],
  ["metaright", "Meta"],
  ["osleft", "Meta"],
  ["osright", "Meta"],
  ["command", "Meta"],
  ["cmd", "Meta"],
  ["super", "Meta"]
]);

/**
 * Standalone modifier key codes that cannot be bound as a primary key alone.
 */
const MODIFIER_ONLY_KEYS_LOWER = new Set([
  "control",
  "controlleft",
  "controlright",
  "ctrl",
  "shift",
  "shiftleft",
  "shiftright",
  "alt",
  "altleft",
  "altright",
  "altgraph",
  "meta",
  "metaleft",
  "metaright",
  "os",
  "osleft",
  "osright",
  "super",
  "hyper"
]);

/** @type {Readonly<Record<string, string>>} */
const KEY_DISPLAY_MAP = Object.freeze({
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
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
  Period: ".",
  Quote: "'",
  Semicolon: ";",
  Slash: "/",
  Space: "Space"
});

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/* -------------------------------------------------------------------------- */
/*  Pure Value & Keybinding Helpers                                           */
/* -------------------------------------------------------------------------- */

/**
 * Safe recursive deep clone for setting values: plain objects, arrays, Dates,
 * Sets, and Maps are copied; other class instances (for example Foundry
 * `Color`, which extends `Number`, or data models) are returned as-is so
 * their prototype and meaning survive.
 * @template T
 * @param {T} value
 * @returns {T}
 */
export function deepClone(value) {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return /** @type {T} */ (new Date(value.getTime()));
  const proto = Object.getPrototypeOf(value);
  const isPlain = proto === Object.prototype || proto === null;
  if (!isPlain && !Array.isArray(value) && !(value instanceof Set) && !(value instanceof Map)) return value;
  if (value instanceof Set) {
    return /** @type {T} */ (new Set([...value].map((item) => deepClone(item))));
  }
  if (value instanceof Map) {
    return /** @type {T} */ (new Map([...value.entries()].map(([k, v]) => [k, deepClone(v)])));
  }
  if (Array.isArray(value)) {
    return /** @type {T} */ (value.map((item) => deepClone(item)));
  }
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = deepClone(v);
  }
  return /** @type {T} */ (out);
}

/**
 * Structural deep equality for setting values.
 * @param {unknown} left
 * @param {unknown} right
 * @returns {boolean}
 */
export function deepEqual(left, right) {
  if (left === right) return true;
  if (typeof left === "number" && typeof right === "number" && Number.isNaN(left) && Number.isNaN(right)) {
    return true;
  }
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") {
    return false;
  }
  if (left instanceof Date || right instanceof Date) {
    return left instanceof Date && right instanceof Date && left.getTime() === right.getTime();
  }
  const leftIsArray = Array.isArray(left);
  const rightIsArray = Array.isArray(right);
  if (leftIsArray !== rightIsArray) return false;
  if (leftIsArray && rightIsArray) {
    if (left.length !== right.length) return false;
    for (let i = 0; i < left.length; i += 1) {
      if (!deepEqual(left[i], right[i])) return false;
    }
    return true;
  }
  const leftObj = /** @type {Record<string, unknown>} */ (left);
  const rightObj = /** @type {Record<string, unknown>} */ (right);
  const leftKeys = Object.keys(leftObj);
  const rightKeys = Object.keys(rightObj);
  if (leftKeys.length !== rightKeys.length) return false;
  for (const key of leftKeys) {
    if (!Object.prototype.hasOwnProperty.call(rightObj, key)) return false;
    if (!deepEqual(leftObj[key], rightObj[key])) return false;
  }
  return true;
}

/**
 * Normalize a raw modifier string (including Foundry uppercase variants) into a canonical ModifierKey.
 * @param {unknown} raw
 * @returns {ModifierKey | null}
 */
export function normalizeModifier(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  return MODIFIER_ALIASES.get(cleaned) ?? null;
}

/**
 * Normalize, deduplicate, and canonically sort a modifier array.
 * Unrecognized entries are dropped.
 * @param {readonly unknown[] | null | undefined} rawModifiers
 * @returns {ModifierKey[]}
 */
export function normalizeModifiers(rawModifiers) {
  if (!Array.isArray(rawModifiers)) return [];
  /** @type {Set<ModifierKey>} */
  const unique = new Set();
  for (const item of rawModifiers) {
    const normalized = normalizeModifier(item);
    if (normalized) unique.add(normalized);
  }
  return MODIFIER_ORDER.filter((mod) => unique.has(mod));
}

/**
 * Produce a canonical string signature for a keybinding combo.
 * @param {Pick<KeybindingCombo, "key" | "modifiers">} combo
 * @returns {string}
 */
export function comboSignature(combo) {
  const mods = normalizeModifiers(combo.modifiers);
  const key = typeof combo.key === "string" ? combo.key.trim() : "";
  return mods.length > 0 ? `${mods.join("+")}+${key}` : key;
}

/**
 * Normalize a single raw keybinding combo. Returns null when key is missing/empty.
 * @param {RawKeybindingCombo | KeybindingCombo | null | undefined} raw
 * @returns {KeybindingCombo | null}
 */
export function normalizeKeybindingCombo(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (typeof raw.key !== "string") return null;
  const key = raw.key.trim();
  if (!key) return null;
  /** @type {KeybindingCombo} */
  const normalized = {
    key,
    modifiers: normalizeModifiers(raw.modifiers)
  };
  if (typeof raw.logicalKey === "string" && raw.logicalKey.trim().length > 0) {
    normalized.logicalKey = raw.logicalKey.trim();
  }
  return normalized;
}

/**
 * Normalize and deduplicate a list of keybinding combos while preserving first occurrence order.
 * @param {readonly (RawKeybindingCombo | KeybindingCombo)[] | null | undefined} rawCombos
 * @returns {KeybindingCombo[]}
 */
export function normalizeKeybindingCombos(rawCombos) {
  if (!Array.isArray(rawCombos)) return [];
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {KeybindingCombo[]} */
  const result = [];
  for (const raw of rawCombos) {
    const normalized = normalizeKeybindingCombo(raw);
    if (!normalized) continue;
    const sig = comboSignature(normalized);
    if (seen.has(sig)) continue;
    seen.add(sig);
    result.push(normalized);
  }
  return result;
}

/**
 * Compare two keybinding combo lists semantically (ignoring duplicates, modifier order, and list order).
 * @param {readonly (RawKeybindingCombo | KeybindingCombo)[] | null | undefined} left
 * @param {readonly (RawKeybindingCombo | KeybindingCombo)[] | null | undefined} right
 * @returns {boolean}
 */
export function areKeybindingListsEqual(left, right) {
  const leftSigs = normalizeKeybindingCombos(left).map(comboSignature).sort();
  const rightSigs = normalizeKeybindingCombos(right).map(comboSignature).sort();
  if (leftSigs.length !== rightSigs.length) return false;
  for (let i = 0; i < leftSigs.length; i += 1) {
    if (leftSigs[i] !== rightSigs[i]) return false;
  }
  return true;
}

/**
 * Format a single keyboard code into a human-friendly label.
 * @param {string} key
 * @returns {string}
 */
function formatKeyCode(key) {
  if (Object.prototype.hasOwnProperty.call(KEY_DISPLAY_MAP, key)) {
    return KEY_DISPLAY_MAP[key];
  }
  if (/^Key[A-Z]$/.test(key)) return key.slice(3);
  if (/^Digit[0-9]$/.test(key)) return key.slice(5);
  return key;
}

/**
 * Format a keybinding combo for display in diff summaries and UI chips.
 * @param {RawKeybindingCombo | KeybindingCombo} combo
 * @returns {string}
 */
export function formatKeybindingCombo(combo) {
  const normalized = normalizeKeybindingCombo(combo);
  if (!normalized) return "—";
  /** @type {string[]} */
  const parts = normalized.modifiers.map((mod) => (mod === "Control" ? "Ctrl" : mod));
  parts.push(formatKeyCode(normalized.key));
  return parts.join(" + ");
}

/**
 * Format a list of keybinding combos into a compact display string.
 * @param {readonly (RawKeybindingCombo | KeybindingCombo)[] | null | undefined} combos
 * @param {string} [emptyLabel="—"]
 * @returns {string}
 */
export function formatKeybindingList(combos, emptyLabel = "—") {
  const normalized = normalizeKeybindingCombos(combos);
  if (normalized.length === 0) return emptyLabel;
  return normalized.map(formatKeybindingCombo).join(", ");
}

/**
 * Truncate long display text cleanly with an ellipsis.
 * @param {string} text
 * @param {number} [maxLength=120]
 * @returns {string}
 */
function truncateText(text, maxLength = 120) {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(1, maxLength - 1))}…`;
}

/**
 * Format a setting value for before/after diff display.
 * @param {unknown} value
 * @param {Pick<SettingRecord, "choices" | "controlKind"> | null} [setting=null]
 * @returns {string}
 */
export function formatSettingValue(value, setting = null) {
  if (value === undefined) return "—";
  if (value === null) return "null";
  if (setting?.choices && setting.choices.length > 0) {
    const strVal = String(value);
    const match = setting.choices.find((choice) => choice.value === strVal);
    if (match) return match.label || strVal;
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NaN";
  if (typeof value === "string") {
    return value.length === 0 ? '""' : truncateText(value);
  }
  try {
    return truncateText(JSON.stringify(canonicalizeSettingValue(value, setting?.controlKind ?? "unknown")));
  } catch {
    return String(value);
  }
}

/* -------------------------------------------------------------------------- */
/*  Setting & Keybinding Input Validation                                     */
/* -------------------------------------------------------------------------- */

/**
 * @param {string} code
 * @param {string} messageKey
 * @param {Record<string, unknown>} [params]
 * @returns {ValidationIssue}
 */
function makeIssue(code, messageKey, params) {
  return params ? { code, messageKey, params } : { code, messageKey };
}

/**
 * Validate and coerce a setting value against a SettingRecord's constraints:
 * numeric min/max/step/integer bounds, JSON text syntax & structure, choice
 * membership, color hex format, and safe non-empty/type coercion.
 *
 * @param {Pick<SettingRecord, "controlKind" | "valueType" | "choices" | "range" | "nullable" | "integer" | "defaultValue">} setting
 * @param {unknown} rawValue
 * @returns {ValidationResult<unknown>}
 */
export function validateSettingValue(setting, rawValue) {
  const controlKind = setting?.controlKind ?? "unknown";
  const valueType = setting?.valueType ?? "unknown";
  const nullable = Boolean(setting?.nullable);
  const hasChoices = Array.isArray(setting?.choices) && setting.choices.length > 0;
  const isNumeric = controlKind === "number" || controlKind === "range" || valueType === "number";
  const isBoolean = controlKind === "boolean" || valueType === "boolean";
  const isJson = controlKind === "json" || valueType === "object" || valueType === "array";
  const isColor = controlKind === "color";
  const isString = controlKind === "text" || controlKind === "file" || valueType === "string";

  if (rawValue === null || rawValue === undefined) {
    if (nullable) {
      return { ok: true, value: null, issues: [] };
    }
    return {
      ok: false,
      issues: [makeIssue("required", "CONFIGLENS.Validation.Required")]
    };
  }

  if (typeof rawValue === "string" && rawValue.trim() === "" && nullable && (isNumeric || isJson || isColor)) {
    return { ok: true, value: null, issues: [] };
  }

  // Choice membership takes precedence for select controls and choice-constrained values.
  if (hasChoices && setting.choices) {
    /** @type {unknown} */
    let coerced = rawValue;
    if (isNumeric) {
      if (typeof rawValue === "boolean" || typeof rawValue === "object" || (typeof rawValue === "string" && rawValue.trim() === "")) {
        return {
          ok: false,
          issues: [makeIssue("invalid_number", "CONFIGLENS.Validation.NumberInvalid")]
        };
      }
      const num = Number(rawValue);
      if (!Number.isFinite(num)) {
        return {
          ok: false,
          issues: [makeIssue("invalid_number", "CONFIGLENS.Validation.NumberInvalid")]
        };
      }
      coerced = num;
    } else if (isBoolean) {
      if (typeof rawValue === "boolean") {
        coerced = rawValue;
      } else if (typeof rawValue === "string" && (rawValue.trim().toLowerCase() === "true" || rawValue.trim().toLowerCase() === "false")) {
        coerced = rawValue.trim().toLowerCase() === "true";
      } else {
        return {
          ok: false,
          issues: [makeIssue("invalid_boolean", "CONFIGLENS.Validation.ChoiceInvalid")]
        };
      }
    } else if (typeof rawValue !== "string") {
      return {
        ok: false,
        issues: [makeIssue("invalid_choice", "CONFIGLENS.Validation.ChoiceInvalid", { value: String(rawValue) })]
      };
    }

    const stringified = String(coerced);
    const matched = setting.choices.some((choice) => {
      if (choice.value === stringified) return true;
      if (isNumeric && typeof coerced === "number") {
        const choiceNum = Number(choice.value);
        return Number.isFinite(choiceNum) && choiceNum === coerced;
      }
      return false;
    });
    if (!matched) {
      return {
        ok: false,
        issues: [makeIssue("invalid_choice", "CONFIGLENS.Validation.ChoiceInvalid", { value: stringified })]
      };
    }
    return { ok: true, value: coerced, issues: [] };
  }

  if (isBoolean) {
    if (typeof rawValue === "boolean") {
      return { ok: true, value: rawValue, issues: [] };
    }
    if (typeof rawValue === "string") {
      const lower = rawValue.trim().toLowerCase();
      if (lower === "true") return { ok: true, value: true, issues: [] };
      if (lower === "false") return { ok: true, value: false, issues: [] };
    }
    return {
      ok: false,
      issues: [makeIssue("invalid_boolean", "CONFIGLENS.Validation.ChoiceInvalid")]
    };
  }

  if (isNumeric) {
    if (typeof rawValue === "boolean" || typeof rawValue === "object" || typeof rawValue === "symbol" || typeof rawValue === "function") {
      return {
        ok: false,
        issues: [makeIssue("invalid_number", "CONFIGLENS.Validation.NumberInvalid")]
      };
    }
    if (typeof rawValue === "string" && rawValue.trim() === "") {
      return {
        ok: false,
        issues: [makeIssue("invalid_number", "CONFIGLENS.Validation.NumberInvalid")]
      };
    }
    const num = Number(rawValue);
    if (!Number.isFinite(num)) {
      return {
        ok: false,
        issues: [makeIssue("invalid_number", "CONFIGLENS.Validation.NumberInvalid")]
      };
    }

    /** @type {ValidationIssue[]} */
    const issues = [];
    const mustBeInteger = Boolean(setting.integer || setting.range?.integer);
    if (mustBeInteger && !Number.isInteger(num)) {
      issues.push(makeIssue("must_be_integer", "CONFIGLENS.Validation.NumberInteger", { value: num }));
    }

    const range = setting.range;
    if (range) {
      if (typeof range.min === "number" && Number.isFinite(range.min) && num < range.min) {
        issues.push(makeIssue("below_min", "CONFIGLENS.Validation.NumberMin", { min: range.min, value: num }));
      }
      if (typeof range.max === "number" && Number.isFinite(range.max) && num > range.max) {
        issues.push(makeIssue("above_max", "CONFIGLENS.Validation.NumberMax", { max: range.max, value: num }));
      }
      if (typeof range.step === "number" && Number.isFinite(range.step) && range.step > 0) {
        const base = typeof range.min === "number" && Number.isFinite(range.min) ? range.min : 0;
        const offset = num - base;
        const nearestSteps = Math.round(offset / range.step);
        const remainder = Math.abs(offset - nearestSteps * range.step);
        const tolerance = Math.max(1e-9, Math.abs(range.step) * 1e-6);
        if (remainder > tolerance) {
          issues.push(makeIssue("invalid_step", "CONFIGLENS.Validation.NumberStep", { step: range.step, min: base, value: num }));
        }
      }
    }

    if (issues.length > 0) {
      return { ok: false, issues };
    }
    return { ok: true, value: num, issues: [] };
  }

  if (isJson) {
    /** @type {unknown} */
    let parsed = rawValue;
    if (typeof rawValue === "string") {
      const trimmed = rawValue.trim();
      if (!trimmed) {
        return {
          ok: false,
          issues: [makeIssue("invalid_json", "CONFIGLENS.Validation.JsonInvalid", { detail: "Empty JSON input" })]
        };
      }
      try {
        parsed = JSON.parse(trimmed);
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          issues: [makeIssue("invalid_json", "CONFIGLENS.Validation.JsonInvalid", { detail })]
        };
      }
    } else if (typeof rawValue === "function" || typeof rawValue === "symbol") {
      return {
        ok: false,
        issues: [makeIssue("invalid_json", "CONFIGLENS.Validation.JsonInvalid", { detail: "Unsupported value type" })]
      };
    }

    if (valueType === "array" && !Array.isArray(parsed)) {
      return {
        ok: false,
        issues: [makeIssue("expected_array", "CONFIGLENS.Validation.JsonInvalid", { detail: "Expected a JSON array" })]
      };
    }
    if (valueType === "object" && (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))) {
      return {
        ok: false,
        issues: [makeIssue("expected_object", "CONFIGLENS.Validation.JsonInvalid", { detail: "Expected a JSON object" })]
      };
    }

    try {
      const serialized = JSON.stringify(parsed);
      if (serialized === undefined) {
        return {
          ok: false,
          issues: [makeIssue("invalid_json", "CONFIGLENS.Validation.JsonInvalid", { detail: "Value is not JSON-serializable" })]
        };
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        issues: [makeIssue("invalid_json", "CONFIGLENS.Validation.JsonInvalid", { detail })]
      };
    }

    return { ok: true, value: deepClone(parsed), issues: [] };
  }

  if (isColor) {
    if (typeof rawValue !== "string") {
      return {
        ok: false,
        issues: [makeIssue("invalid_color", "CONFIGLENS.Validation.ChoiceInvalid")]
      };
    }
    const trimmed = rawValue.trim();
    if (trimmed === "" && (nullable || setting.defaultValue === "")) {
      return { ok: true, value: "", issues: [] };
    }
    if (!HEX_COLOR_RE.test(trimmed)) {
      return {
        ok: false,
        issues: [makeIssue("invalid_color", "CONFIGLENS.Validation.ChoiceInvalid", { value: trimmed })]
      };
    }
    return { ok: true, value: trimmed, issues: [] };
  }

  if (isString) {
    if (typeof rawValue !== "string") {
      return {
        ok: false,
        issues: [makeIssue("invalid_string", "CONFIGLENS.Validation.Required")]
      };
    }
    return { ok: true, value: rawValue, issues: [] };
  }

  if (typeof rawValue === "function" || typeof rawValue === "symbol") {
    return {
      ok: false,
      issues: [makeIssue("invalid_value", "CONFIGLENS.Validation.Required")]
    };
  }
  return { ok: true, value: deepClone(rawValue), issues: [] };
}

/**
 * Validate a single keybinding combo against protected keys, standalone modifier keys,
 * valid modifier names, reservedModifiers conflicts, and uneditable duplicates.
 *
 * @param {RawKeybindingCombo | KeybindingCombo | unknown} rawCombo
 * @param {KeybindingValidationOptions} [options={}]
 * @returns {ValidationResult<KeybindingCombo>}
 */
export function validateKeybindingCombo(rawCombo, options = {}) {
  if (!rawCombo || typeof rawCombo !== "object" || Array.isArray(rawCombo)) {
    return {
      ok: false,
      issues: [makeIssue("invalid_combo", "CONFIGLENS.Validation.Required")]
    };
  }

  const candidate = /** @type {Record<string, unknown>} */ (rawCombo);
  if (typeof candidate.key !== "string" || candidate.key.trim().length === 0) {
    return {
      ok: false,
      issues: [makeIssue("empty_key", "CONFIGLENS.Validation.Required")]
    };
  }

  const key = candidate.key.trim();
  const keyLower = key.toLowerCase();
  /** @type {ValidationIssue[]} */
  const issues = [];

  const protectedList = options.protectedKeys !== undefined ? options.protectedKeys : DEFAULT_PROTECTED_KEYS;
  const protectedLower = new Set(protectedList.map((k) => String(k).trim().toLowerCase()).filter(Boolean));
  if (protectedLower.has(keyLower)) {
    issues.push(makeIssue("protected_key", "CONFIGLENS.Validation.ProtectedKey", { key }));
  } else if (MODIFIER_ONLY_KEYS_LOWER.has(keyLower)) {
    issues.push(makeIssue("modifier_only_key", "CONFIGLENS.Validation.ProtectedKey", { key }));
  }

  /** @type {Set<ModifierKey>} */
  const uniqueMods = new Set();
  if (candidate.modifiers !== undefined) {
    if (!Array.isArray(candidate.modifiers)) {
      issues.push(makeIssue("invalid_modifiers", "CONFIGLENS.Validation.ChoiceInvalid"));
    } else {
      for (const rawMod of candidate.modifiers) {
        const mod = normalizeModifier(rawMod);
        if (!mod) {
          issues.push(makeIssue("invalid_modifier", "CONFIGLENS.Validation.ChoiceInvalid", { modifier: String(rawMod) }));
        } else {
          uniqueMods.add(mod);
        }
      }
    }
  }

  const modifiers = MODIFIER_ORDER.filter((mod) => uniqueMods.has(mod));

  const reservedSet = new Set(normalizeModifiers(options.reservedModifiers));
  for (const mod of modifiers) {
    if (reservedSet.has(mod)) {
      issues.push(
        makeIssue("reserved_modifier", "CONFIGLENS.Validation.ReservedModifier", {
          modifier: mod,
          reserved: Array.from(reservedSet)
        })
      );
    }
  }

  /** @type {KeybindingCombo} */
  const normalized = { key, modifiers };
  if (typeof candidate.logicalKey === "string" && candidate.logicalKey.trim().length > 0) {
    normalized.logicalKey = candidate.logicalKey.trim();
  }

  if (Array.isArray(options.uneditable) && options.uneditable.length > 0) {
    const targetSig = comboSignature(normalized);
    const uneditableMatch = options.uneditable.some((u) => {
      const nu = normalizeKeybindingCombo(u);
      return nu !== null && comboSignature(nu) === targetSig;
    });
    if (uneditableMatch) {
      issues.push(
        makeIssue("duplicates_uneditable", "CONFIGLENS.Validation.DuplicateBinding", {
          combo: formatKeybindingCombo(normalized)
        })
      );
    }
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }
  return { ok: true, value: normalized, issues: [] };
}

/**
 * Validate and normalize an editable keybinding list.
 * Deduplicates combos and never mutates options.uneditable.
 *
 * @param {readonly RawKeybindingCombo[] | unknown} rawCombos
 * @param {KeybindingValidationOptions} [options={}]
 * @returns {ValidationResult<KeybindingCombo[]>}
 */
export function validateKeybindingList(rawCombos, options = {}) {
  if (!Array.isArray(rawCombos)) {
    return {
      ok: false,
      issues: [makeIssue("invalid_keybinding_list", "CONFIGLENS.Validation.Required")]
    };
  }

  /** @type {ValidationIssue[]} */
  const issues = [];
  /** @type {KeybindingCombo[]} */
  const normalizedList = [];
  /** @type {Set<string>} */
  const seen = new Set();

  for (let i = 0; i < rawCombos.length; i += 1) {
    const res = validateKeybindingCombo(rawCombos[i], options);
    if (!res.ok || !res.value) {
      for (const issue of res.issues) {
        issues.push({
          ...issue,
          params: { ...(issue.params ?? {}), index: i }
        });
      }
      continue;
    }
    const sig = comboSignature(res.value);
    if (!seen.has(sig)) {
      seen.add(sig);
      normalizedList.push(res.value);
    }
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }
  return { ok: true, value: normalizedList, issues: [] };
}

/**
 * Combine immutable uneditable bindings with normalized editable bindings into a fresh list.
 * Never mutates either input array or their entries.
 *
 * @param {readonly KeybindingCombo[] | null | undefined} uneditable
 * @param {readonly KeybindingCombo[] | null | undefined} editable
 * @returns {KeybindingCombo[]}
 */
export function mergeEffectiveKeybindings(uneditable, editable) {
  const safeUneditable = normalizeKeybindingCombos(uneditable);
  const uneditableSigs = new Set(safeUneditable.map(comboSignature));
  const safeEditable = normalizeKeybindingCombos(editable).filter((combo) => !uneditableSigs.has(comboSignature(combo)));
  return [...safeUneditable, ...safeEditable];
}

/**
 * Validate and append a new editable keybinding combo to an action's editable list.
 * Preserves uneditable bindings immutably.
 *
 * @param {Pick<KeybindingRecord, "reservedModifiers" | "uneditable">} record
 * @param {readonly KeybindingCombo[]} currentEditable
 * @param {RawKeybindingCombo} rawCombo
 * @param {Pick<KeybindingValidationOptions, "protectedKeys">} [options={}]
 * @returns {ValidationResult<KeybindingCombo[]>}
 */
export function addEditableKeybinding(record, currentEditable, rawCombo, options = {}) {
  const comboResult = validateKeybindingCombo(rawCombo, {
    protectedKeys: options.protectedKeys,
    reservedModifiers: record.reservedModifiers,
    uneditable: record.uneditable
  });
  if (!comboResult.ok || !comboResult.value) {
    return { ok: false, issues: comboResult.issues };
  }
  const next = normalizeKeybindingCombos([...(currentEditable ?? []), comboResult.value]);
  return { ok: true, value: next, issues: [] };
}

/**
 * Validate and replace an editable keybinding combo at a given index.
 * Never modifies uneditable bindings.
 *
 * @param {Pick<KeybindingRecord, "reservedModifiers" | "uneditable">} record
 * @param {readonly KeybindingCombo[]} currentEditable
 * @param {number} index
 * @param {RawKeybindingCombo} rawCombo
 * @param {Pick<KeybindingValidationOptions, "protectedKeys">} [options={}]
 * @returns {ValidationResult<KeybindingCombo[]>}
 */
export function replaceEditableKeybinding(record, currentEditable, index, rawCombo, options = {}) {
  const base = normalizeKeybindingCombos(currentEditable);
  if (!Number.isInteger(index) || index < 0 || index >= base.length) {
    return {
      ok: false,
      issues: [makeIssue("invalid_binding_index", "CONFIGLENS.Validation.ChoiceInvalid", { index })]
    };
  }
  const comboResult = validateKeybindingCombo(rawCombo, {
    protectedKeys: options.protectedKeys,
    reservedModifiers: record.reservedModifiers,
    uneditable: record.uneditable
  });
  if (!comboResult.ok || !comboResult.value) {
    return { ok: false, issues: comboResult.issues };
  }
  const updated = base.slice();
  updated[index] = comboResult.value;
  return { ok: true, value: normalizeKeybindingCombos(updated), issues: [] };
}

/**
 * Remove an editable keybinding combo at a given index without affecting uneditable bindings.
 *
 * @param {readonly KeybindingCombo[]} currentEditable
 * @param {number} index
 * @returns {KeybindingCombo[]}
 */
export function removeEditableKeybinding(currentEditable, index) {
  const base = normalizeKeybindingCombos(currentEditable);
  if (!Number.isInteger(index) || index < 0 || index >= base.length) {
    return base;
  }
  return base.filter((_, idx) => idx !== index);
}

/* -------------------------------------------------------------------------- */
/*  Unified Draft Change Plan Management                                      */
/* -------------------------------------------------------------------------- */

/**
 * Create an empty unified change plan.
 * @returns {ChangePlanState}
 */
export function createChangePlan() {
  return {
    settings: new Map(),
    keybindings: new Map()
  };
}

/**
 * Deep-clone a ChangePlanState so updates remain pure and side-effect free.
 * @param {ChangePlanState | null | undefined} plan
 * @returns {ChangePlanState}
 */
export function cloneChangePlan(plan) {
  /** @type {Map<string, SettingDraftEntry>} */
  const settings = new Map();
  /** @type {Map<string, KeybindingDraftEntry>} */
  const keybindings = new Map();
  if (plan?.settings) {
    for (const [id, entry] of plan.settings.entries()) {
      settings.set(id, deepClone(entry));
    }
  }
  if (plan?.keybindings) {
    for (const [id, entry] of plan.keybindings.entries()) {
      keybindings.set(id, deepClone(entry));
    }
  }
  return { settings, keybindings };
}

/**
 * Return true if the plan contains at least one staged setting or keybinding draft.
 * @param {ChangePlanState | null | undefined} plan
 * @returns {boolean}
 */
export function hasPendingChanges(plan) {
  return Boolean(plan && (plan.settings.size > 0 || plan.keybindings.size > 0));
}

/**
 * Get the effective setting value considering any staged draft.
 * @param {ChangePlanState | null | undefined} plan
 * @param {Pick<SettingRecord, "id" | "currentValue">} setting
 * @returns {unknown}
 */
export function getEffectiveSettingValue(plan, setting) {
  const draft = plan?.settings.get(setting.id);
  return draft ? deepClone(draft.afterValue) : deepClone(setting.currentValue);
}

/**
 * Get the effective editable keybindings considering any staged draft.
 * @param {ChangePlanState | null | undefined} plan
 * @param {Pick<KeybindingRecord, "id" | "currentEditable">} record
 * @returns {KeybindingCombo[]}
 */
export function getEffectiveKeybindings(plan, record) {
  const draft = plan?.keybindings.get(record.id);
  return draft ? normalizeKeybindingCombos(draft.afterValue) : normalizeKeybindingCombos(record.currentEditable);
}

/**
 * Stage a setting edit into the draft change plan.
 * Auto-prunes the draft entry when the validated value equals the setting's current committed value.
 *
 * @param {ChangePlanState} plan
 * @param {SettingRecord} setting
 * @param {unknown} rawNextValue
 * @param {{ skipValidation?: boolean; ignoreEditable?: boolean }} [options={}]
 * @returns {{ plan: ChangePlanState; validation: ValidationResult<unknown>; staged: boolean; pruned: boolean }}
 */
export function stageSettingChange(plan, setting, rawNextValue, options = {}) {
  if (!options.ignoreEditable && setting.editable === false) {
    return {
      plan,
      validation: {
        ok: false,
        issues: [makeIssue("setting_not_editable", "CONFIGLENS.Validation.ForbiddenScope", { id: setting.id })]
      },
      staged: false,
      pruned: false
    };
  }

  /** @type {ValidationResult<unknown>} */
  const validation = options.skipValidation
    ? { ok: true, value: deepClone(rawNextValue), issues: [] }
    : validateSettingValue(setting, rawNextValue);

  if (!validation.ok) {
    return { plan, validation, staged: false, pruned: false };
  }

  const nextValue = validation.value;
  const nextPlan = cloneChangePlan(plan);
  const hadDraft = nextPlan.settings.has(setting.id);

  if (areSettingValuesEquivalent(nextValue, setting.currentValue, setting)) {
    nextPlan.settings.delete(setting.id);
    return { plan: nextPlan, validation, staged: false, pruned: hadDraft };
  }

  /** @type {SettingDraftEntry} */
  const entry = {
    kind: "setting",
    id: setting.id,
    namespace: setting.namespace,
    key: setting.key,
    name: setting.name,
    sourceTitle: setting.sourceTitle,
    scope: setting.scope,
    requiresReload: Boolean(setting.requiresReload),
    beforeValue: deepClone(setting.currentValue),
    afterValue: deepClone(nextValue),
    defaultValue: deepClone(setting.defaultValue),
    isResetToDefault: areSettingValuesEquivalent(nextValue, setting.defaultValue, setting),
    beforeDisplay: formatSettingValue(setting.currentValue, setting),
    afterDisplay: formatSettingValue(nextValue, setting)
  };

  nextPlan.settings.set(setting.id, entry);
  return { plan: nextPlan, validation, staged: true, pruned: false };
}

/**
 * Stage a keybinding edit into the draft change plan.
 * Auto-prunes the draft entry when the normalized bindings match currentEditable.
 * Keybinding drafts always have scope "client" and requiresReload false.
 *
 * @param {ChangePlanState} plan
 * @param {KeybindingRecord} record
 * @param {readonly RawKeybindingCombo[]} rawNextEditable
 * @param {{ protectedKeys?: readonly string[]; skipValidation?: boolean; isGM?: boolean }} [options={}]
 * @returns {{ plan: ChangePlanState; validation: ValidationResult<KeybindingCombo[]>; staged: boolean; pruned: boolean }}
 */
export function stageKeybindingChange(plan, record, rawNextEditable, options = {}) {
  if (record.restricted && options.isGM === false) {
    return {
      plan,
      validation: {
        ok: false,
        issues: [makeIssue("keybinding_restricted", "CONFIGLENS.Validation.ForbiddenScope", { id: record.id })]
      },
      staged: false,
      pruned: false
    };
  }

  /** @type {ValidationResult<KeybindingCombo[]>} */
  const validation = options.skipValidation
    ? { ok: true, value: normalizeKeybindingCombos(rawNextEditable), issues: [] }
    : validateKeybindingList(rawNextEditable, {
        protectedKeys: options.protectedKeys,
        reservedModifiers: record.reservedModifiers,
        uneditable: record.uneditable
      });

  if (!validation.ok || !validation.value) {
    return { plan, validation, staged: false, pruned: false };
  }

  const nextEditable = validation.value;
  const nextPlan = cloneChangePlan(plan);
  const hadDraft = nextPlan.keybindings.has(record.id);

  if (areKeybindingListsEqual(nextEditable, record.currentEditable)) {
    nextPlan.keybindings.delete(record.id);
    return { plan: nextPlan, validation, staged: false, pruned: hadDraft };
  }

  /** @type {KeybindingDraftEntry} */
  const entry = {
    kind: "keybinding",
    id: record.id,
    namespace: record.namespace,
    action: record.action,
    name: record.name,
    sourceTitle: record.sourceTitle,
    scope: "client",
    requiresReload: false,
    beforeValue: normalizeKeybindingCombos(record.currentEditable),
    afterValue: nextEditable,
    defaultValue: normalizeKeybindingCombos(record.defaultEditable),
    isResetToDefault: areKeybindingListsEqual(nextEditable, record.defaultEditable),
    beforeDisplay: formatKeybindingList(record.currentEditable),
    afterDisplay: formatKeybindingList(nextEditable)
  };

  nextPlan.keybindings.set(record.id, entry);
  return { plan: nextPlan, validation, staged: true, pruned: false };
}

/**
 * One-click reset-to-default for a setting: stages defaultValue into the plan,
 * or removes the draft if the committed value already equals defaultValue.
 *
 * @param {ChangePlanState} plan
 * @param {SettingRecord} setting
 * @returns {{ plan: ChangePlanState; validation: ValidationResult<unknown>; staged: boolean; pruned: boolean }}
 */
export function stageResetSettingToDefault(plan, setting) {
  return stageSettingChange(plan, setting, setting.defaultValue, { skipValidation: true });
}

/**
 * One-click reset-to-default for a keybinding action: stages defaultEditable into
 * the plan, or removes the draft if currentEditable already matches defaultEditable.
 *
 * @param {ChangePlanState} plan
 * @param {KeybindingRecord} record
 * @param {{ isGM?: boolean }} [options={}]
 * @returns {{ plan: ChangePlanState; validation: ValidationResult<KeybindingCombo[]>; staged: boolean; pruned: boolean }}
 */
export function stageResetKeybindingToDefault(plan, record, options = {}) {
  return stageKeybindingChange(plan, record, record.defaultEditable, {
    skipValidation: true,
    isGM: options.isGM
  });
}

/**
 * Remove / undo a single staged draft entry by kind and id.
 * @param {ChangePlanState} plan
 * @param {ChangeKind} kind
 * @param {string} id
 * @returns {ChangePlanState}
 */
export function removeDraftEntry(plan, kind, id) {
  const nextPlan = cloneChangePlan(plan);
  if (kind === "setting") {
    nextPlan.settings.delete(id);
  } else if (kind === "keybinding") {
    nextPlan.keybindings.delete(id);
  }
  return nextPlan;
}

/**
 * Revert a single entry back to its current committed value (removes its draft).
 * @param {ChangePlanState} plan
 * @param {ChangeKind} kind
 * @param {string} id
 * @returns {ChangePlanState}
 */
export function revertDraftToCurrent(plan, kind, id) {
  return removeDraftEntry(plan, kind, id);
}

/**
 * Return a fresh empty change plan without mutating any existing reference.
 * @returns {ChangePlanState}
 */
export function clearChangePlan() {
  return createChangePlan();
}

/**
 * Reconcile a draft plan against a refreshed catalog (e.g. after partial apply or
 * after a third-party submenu changes a setting in the background).
 * Drops unregistered entries and prunes any draft whose target now matches live state.
 *
 * @param {ChangePlanState} plan
 * @param {Pick<ConfigCatalog, "settings" | "keybindings">} catalog
 * @returns {ChangePlanState}
 */
export function reconcileChangePlan(plan, catalog) {
  const nextPlan = createChangePlan();
  for (const [id, entry] of plan.settings.entries()) {
    const live = catalog.settings.get(id);
    if (!live || live.editable === false) continue;
    if (areSettingValuesEquivalent(entry.afterValue, live.currentValue, live)) continue;
    nextPlan.settings.set(id, {
      ...deepClone(entry),
      name: live.name,
      sourceTitle: live.sourceTitle,
      scope: live.scope,
      requiresReload: Boolean(live.requiresReload),
      beforeValue: deepClone(live.currentValue),
      defaultValue: deepClone(live.defaultValue),
      isResetToDefault: areSettingValuesEquivalent(entry.afterValue, live.defaultValue, live),
      beforeDisplay: formatSettingValue(live.currentValue, live),
      afterDisplay: formatSettingValue(entry.afterValue, live)
    });
  }
  for (const [id, entry] of plan.keybindings.entries()) {
    const live = catalog.keybindings.get(id);
    if (!live) continue;
    if (areKeybindingListsEqual(entry.afterValue, live.currentEditable)) continue;
    nextPlan.keybindings.set(id, {
      ...deepClone(entry),
      name: live.name,
      sourceTitle: live.sourceTitle,
      scope: "client",
      requiresReload: false,
      beforeValue: normalizeKeybindingCombos(live.currentEditable),
      defaultValue: normalizeKeybindingCombos(live.defaultEditable),
      isResetToDefault: areKeybindingListsEqual(entry.afterValue, live.defaultEditable),
      beforeDisplay: formatKeybindingList(live.currentEditable),
      afterDisplay: formatKeybindingList(entry.afterValue)
    });
  }
  return nextPlan;
}

/* -------------------------------------------------------------------------- */
/*  Reviewable Dirty-Diff & Reload Impact Summary                             */
/* -------------------------------------------------------------------------- */

/**
 * Deterministic comparator for draft entries in review lists.
 * @param {ChangePlanEntry} left
 * @param {ChangePlanEntry} right
 * @returns {number}
 */
function compareDraftEntries(left, right) {
  return (
    left.sourceTitle.localeCompare(right.sourceTitle) ||
    left.name.localeCompare(right.name) ||
    left.id.localeCompare(right.id)
  );
}

/**
 * Analyze reload impact for the current change plan.
 * Keybindings NEVER trigger reload; world-scope reloads and client/user-scope
 * reloads are clearly separated so callers can prompt appropriately.
 *
 * @param {ChangePlanState} plan
 * @returns {ReloadImpactSummary}
 */
export function summarizeReloadImpact(plan) {
  /** @type {SettingDraftEntry[]} */
  const worldEntries = [];
  /** @type {SettingDraftEntry[]} */
  const clientEntries = [];

  for (const entry of plan.settings.values()) {
    if (!entry.requiresReload) continue;
    const cloned = deepClone(entry);
    if (cloned.scope === "world") {
      worldEntries.push(cloned);
    } else {
      clientEntries.push(cloned);
    }
  }

  worldEntries.sort(compareDraftEntries);
  clientEntries.sort(compareDraftEntries);
  const allEntries = [...worldEntries, ...clientEntries];

  return {
    required: allEntries.length > 0,
    worldReloadRequired: worldEntries.length > 0,
    clientReloadRequired: clientEntries.length > 0,
    worldEntries,
    clientEntries,
    allEntries
  };
}

/**
 * Build a complete reviewable summary of all staged setting and keybinding drafts.
 * @param {ChangePlanState} plan
 * @returns {ChangePlanSummary}
 */
export function summarizeChangePlan(plan) {
  const settingEntries = Array.from(plan.settings.values(), (entry) => deepClone(entry)).sort(compareDraftEntries);
  const keybindingEntries = Array.from(plan.keybindings.values(), (entry) => deepClone(entry)).sort(compareDraftEntries);
  const entries = /** @type {ChangePlanEntry[]} */ ([...settingEntries, ...keybindingEntries]);
  return {
    totalCount: entries.length,
    settingCount: settingEntries.length,
    keybindingCount: keybindingEntries.length,
    entries,
    reload: summarizeReloadImpact(plan)
  };
}

/* -------------------------------------------------------------------------- */
/*  Recent Change History Ring Buffer                                         */
/* -------------------------------------------------------------------------- */

/**
 * Append applied change entries to a bounded recent change history ring buffer
 * (newest first). Returns a new array without mutating the input history.
 *
 * @param {readonly RecentChangeRecord[]} history
 * @param {readonly ChangePlanEntry[]} appliedEntries
 * @param {{ limit?: number; timestamp?: number }} [options={}]
 * @returns {RecentChangeRecord[]}
 */
export function recordRecentChanges(history, appliedEntries, options = {}) {
  const limit = Number.isInteger(options.limit) && (options.limit ?? 0) > 0
    ? /** @type {number} */ (options.limit)
    : DEFAULT_RECENT_HISTORY_LIMIT;
  const baseTimestamp = typeof options.timestamp === "number" && Number.isFinite(options.timestamp)
    ? options.timestamp
    : Date.now();

  /** @type {RecentChangeRecord[]} */
  const fresh = [];
  for (let i = 0; i < appliedEntries.length; i += 1) {
    const entry = appliedEntries[i];
    fresh.push({
      id: entry.id,
      kind: entry.kind,
      namespace: entry.namespace,
      label: entry.name,
      sourceTitle: entry.sourceTitle,
      scope: entry.scope,
      beforeValue: deepClone(entry.beforeValue),
      afterValue: deepClone(entry.afterValue),
      timestamp: baseTimestamp + i
    });
  }

  // Newest entries at index 0.
  fresh.reverse();
  const existing = Array.isArray(history) ? history.map((item) => deepClone(item)) : [];
  return [...fresh, ...existing].slice(0, limit);
}

/**
 * Stage a one-click rollback of a RecentChangeRecord into the draft change plan
 * by staging its captured beforeValue against the live catalog.
 *
 * @param {ChangePlanState} plan
 * @param {RecentChangeRecord} record
 * @param {Pick<ConfigCatalog, "isGM" | "settings" | "keybindings" | "allSettings" | "allKeybindings">} catalog
 * @param {{ protectedKeys?: readonly string[] }} [options={}]
 * @returns {{
 *   plan: ChangePlanState;
 *   ok: boolean;
 *   staged: boolean;
 *   pruned: boolean;
 *   reasonCode?: string;
 *   validation?: ValidationResult<unknown>;
 * }}
 */
export function stageRollbackFromHistory(plan, record, catalog, options = {}) {
  if (record.kind === "setting") {
    const visible = catalog.settings.get(record.id);
    const hiddenOrRestricted = catalog.allSettings?.get(record.id);
    if (!visible) {
      if (hiddenOrRestricted && (!catalog.isGM && (hiddenOrRestricted.scope === "world" || !hiddenOrRestricted.editable))) {
        return { plan, ok: false, staged: false, pruned: false, reasonCode: "forbidden" };
      }
      if (!catalog.isGM && record.scope === "world") {
        return { plan, ok: false, staged: false, pruned: false, reasonCode: "forbidden" };
      }
      return { plan, ok: false, staged: false, pruned: false, reasonCode: "unregistered" };
    }
    if (!visible.editable || (!catalog.isGM && visible.scope === "world")) {
      return { plan, ok: false, staged: false, pruned: false, reasonCode: "forbidden" };
    }
    const result = stageSettingChange(plan, visible, record.beforeValue);
    return {
      plan: result.plan,
      ok: result.validation.ok,
      staged: result.staged,
      pruned: result.pruned,
      reasonCode: result.validation.ok ? undefined : result.validation.issues[0]?.code,
      validation: result.validation
    };
  }

  const visibleKb = catalog.keybindings.get(record.id);
  const allKb = catalog.allKeybindings?.get(record.id);
  if (!visibleKb) {
    if (allKb && !catalog.isGM && allKb.restricted) {
      return { plan, ok: false, staged: false, pruned: false, reasonCode: "forbidden" };
    }
    return { plan, ok: false, staged: false, pruned: false, reasonCode: "unregistered" };
  }
  if (!catalog.isGM && visibleKb.restricted) {
    return { plan, ok: false, staged: false, pruned: false, reasonCode: "forbidden" };
  }

  const beforeBindings = Array.isArray(record.beforeValue) ? record.beforeValue : [];
  const result = stageKeybindingChange(plan, visibleKb, beforeBindings, {
    protectedKeys: options.protectedKeys,
    isGM: catalog.isGM
  });
  return {
    plan: result.plan,
    ok: result.validation.ok,
    staged: result.staged,
    pruned: result.pruned,
    reasonCode: result.validation.ok ? undefined : result.validation.issues[0]?.code,
    validation: result.validation
  };
}
