// @ts-check

/**
 * Pure domain logic for Config Lens portable configuration snapshots,
 * strict schema validation, item-level diff previews, local restore points,
 * and safe orphaned setting detection & cleanup planning.
 *
 * Zero Foundry runtime globals are required at import time.
 */

import {areSettingValuesEquivalent} from "./catalog.mjs";
import {
  areKeybindingListsEqual,
  createChangePlan,
  deepClone,
  formatKeybindingList,
  formatSettingValue,
  normalizeKeybindingCombos,
  stageKeybindingChange,
  stageSettingChange,
  summarizeChangePlan,
  validateKeybindingList,
  validateSettingValue
} from "./change-plan.mjs";

/**
 * @typedef {import('../../types/config-lens.d.ts').ChangeKind} ChangeKind
 * @typedef {import('../../types/config-lens.d.ts').SettingScope} SettingScope
 * @typedef {import('../../types/config-lens.d.ts').KeybindingCombo} KeybindingCombo
 * @typedef {import('../../types/config-lens.d.ts').RawPackageMeta} RawPackageMeta
 * @typedef {import('../../types/config-lens.d.ts').SettingRecord} SettingRecord
 * @typedef {import('../../types/config-lens.d.ts').KeybindingRecord} KeybindingRecord
 * @typedef {import('../../types/config-lens.d.ts').ConfigCatalog} ConfigCatalog
 * @typedef {import('../../types/config-lens.d.ts').ValidationIssue} ValidationIssue
 * @typedef {import('../../types/config-lens.d.ts').ChangePlanState} ChangePlanState
 * @typedef {import('../../types/config-lens.d.ts').ChangePlanSummary} ChangePlanSummary
 * @typedef {import('../../types/config-lens.d.ts').SnapshotSchemaVersion} SnapshotSchemaVersion
 * @typedef {import('../../types/config-lens.d.ts').SnapshotPresetMode} SnapshotPresetMode
 * @typedef {import('../../types/config-lens.d.ts').SnapshotExportOptions} SnapshotExportOptions
 * @typedef {import('../../types/config-lens.d.ts').SnapshotSettingEntry} SnapshotSettingEntry
 * @typedef {import('../../types/config-lens.d.ts').SnapshotKeybindingEntry} SnapshotKeybindingEntry
 * @typedef {import('../../types/config-lens.d.ts').ConfigSnapshotEnvelope} ConfigSnapshotEnvelope
 * @typedef {import('../../types/config-lens.d.ts').SnapshotParseResult} SnapshotParseResult
 * @typedef {import('../../types/config-lens.d.ts').SnapshotDiffStatus} SnapshotDiffStatus
 * @typedef {import('../../types/config-lens.d.ts').SnapshotDiffEntry} SnapshotDiffEntry
 * @typedef {import('../../types/config-lens.d.ts').SnapshotDiffPreview} SnapshotDiffPreview
 * @typedef {import('../../types/config-lens.d.ts').RestorePointRecord} RestorePointRecord
 * @typedef {import('../../types/config-lens.d.ts').OrphanStorageScope} OrphanStorageScope
 * @typedef {import('../../types/config-lens.d.ts').OrphanNamespaceStatus} OrphanNamespaceStatus
 * @typedef {import('../../types/config-lens.d.ts').RawStoredKeyEntry} RawStoredKeyEntry
 * @typedef {import('../../types/config-lens.d.ts').OrphanDetectionInput} OrphanDetectionInput
 * @typedef {import('../../types/config-lens.d.ts').OrphanSettingRecord} OrphanSettingRecord
 * @typedef {import('../../types/config-lens.d.ts').OrphanNamespaceGroup} OrphanNamespaceGroup
 * @typedef {import('../../types/config-lens.d.ts').OrphanReport} OrphanReport
 * @typedef {import('../../types/config-lens.d.ts').OrphanCleanupPlan} OrphanCleanupPlan
 */

/** @type {SnapshotSchemaVersion} */
export const SNAPSHOT_SCHEMA_VERSION = 1;

export const SNAPSHOT_PRODUCER = "config-lens";

export const DEFAULT_RESTORE_POINT_LIMIT = 10;

/** @type {readonly SettingScope[]} */
export const VALID_SETTING_SCOPES = Object.freeze(["world", "user", "client"]);

/** @type {readonly SnapshotPresetMode[]} */
export const VALID_SNAPSHOT_PRESETS = Object.freeze([
  "all",
  "modules",
  "scopes",
  "modified",
  "player-preset",
  "restore-point"
]);

/** @type {ReadonlySet<string>} */
const VALID_SCOPE_SET = new Set(VALID_SETTING_SCOPES);

/** @type {ReadonlySet<string>} */
const VALID_PRESET_SET = new Set(VALID_SNAPSHOT_PRESETS);

/** @type {Readonly<Record<SnapshotDiffStatus, number>>} */
const DIFF_STATUS_ORDER = Object.freeze({
  changed: 0,
  invalid: 1,
  forbidden: 2,
  unregistered: 3,
  unchanged: 4
});

/* -------------------------------------------------------------------------- */
/*  Internal Helpers                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Check if a value is a non-null plain object (not an array).
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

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
 * Split a valid "namespace.key" string into non-empty parts.
 * @param {string} fullKey
 * @returns {{ namespace: string; key: string } | null}
 */
function splitFullKey(fullKey) {
  if (typeof fullKey !== "string") return null;
  const dotIndex = fullKey.indexOf(".");
  if (dotIndex <= 0 || dotIndex === fullKey.length - 1) return null;
  const namespace = fullKey.slice(0, dotIndex).trim();
  const key = fullKey.slice(dotIndex + 1).trim();
  if (!namespace || !key) return null;
  return { namespace, key };
}

/**
 * Convert an array or Set of strings into a normalized Set.
 * @param {ReadonlySet<string> | readonly string[] | null | undefined} collection
 * @returns {Set<string>}
 */
function toStringSet(collection) {
  /** @type {Set<string>} */
  const set = new Set();
  if (!collection) return set;
  for (const item of collection) {
    if (typeof item === "string" && item.trim().length > 0) {
      set.add(item.trim());
    }
  }
  return set;
}

/**
 * Format an arbitrary raw stored value into a compact safe preview string.
 * @param {unknown} rawValue
 * @param {number} [maxLength=100]
 * @returns {string}
 */
function formatValuePreview(rawValue, maxLength = 100) {
  if (rawValue === undefined) return "—";
  if (rawValue === null) return "null";
  let text = "";
  if (typeof rawValue === "string") {
    text = rawValue.length === 0 ? '""' : rawValue;
  } else {
    try {
      text = JSON.stringify(rawValue) ?? String(rawValue);
    } catch {
      text = String(rawValue);
    }
  }
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(1, maxLength - 1))}…`;
}

/* -------------------------------------------------------------------------- */
/*  Snapshot Export & Serialization                                           */
/* -------------------------------------------------------------------------- */

/**
 * Export a portable, versioned ConfigSnapshotEnvelope (schemaVersion: 1)
 * from the live catalog with flexible filters and strict permission boundaries.
 *
 * - "player-preset" strictly restricts output to client + user scopes and
 *   non-restricted keybindings, unconditionally excluding world settings and
 *   restricted/hidden entries.
 * - Non-GM users can never export world settings or restricted keybindings.
 *
 * @param {Pick<ConfigCatalog, "isGM" | "settingsList" | "keybindingsList">} catalog
 * @param {SnapshotExportOptions} [options={}]
 * @returns {ConfigSnapshotEnvelope}
 */
export function buildSnapshot(catalog, options = {}) {
  const preset = options.preset && VALID_PRESET_SET.has(options.preset) ? options.preset : "all";
  const isPlayerPreset = preset === "player-preset";
  const isGM = Boolean(catalog.isGM);

  /** @type {SettingScope[]} */
  const maxAllowedScopes = isPlayerPreset || !isGM ? ["user", "client"] : ["world", "user", "client"];
  const allowedScopeSet = new Set(maxAllowedScopes);

  /** @type {SettingScope[]} */
  let effectiveScopes;
  if (Array.isArray(options.scopes) && options.scopes.length > 0) {
    /** @type {Set<SettingScope>} */
    const requested = new Set();
    for (const scope of options.scopes) {
      if (allowedScopeSet.has(scope)) {
        requested.add(scope);
      }
    }
    effectiveScopes = VALID_SETTING_SCOPES.filter((scope) => requested.has(scope));
  } else {
    effectiveScopes = [...maxAllowedScopes];
  }
  const effectiveScopeSet = new Set(effectiveScopes);

  const moduleList = Array.isArray(options.modules)
    ? Array.from(new Set(options.modules.map((m) => String(m).trim()).filter(Boolean))).sort()
    : [];
  const filterByModules = moduleList.length > 0 || preset === "modules";
  const moduleSet = new Set(moduleList);

  const modifiedOnly = Boolean(options.modifiedOnly || preset === "modified");

  const includeKeybindings =
    typeof options.includeKeybindings === "boolean"
      ? options.includeKeybindings
      : preset === "scopes"
        ? effectiveScopeSet.has("client")
        : true;

  /** @type {Record<string, SnapshotSettingEntry>} */
  const settings = {};
  const sortedSettings = [...(catalog.settingsList ?? [])].sort((a, b) => a.id.localeCompare(b.id));

  for (const setting of sortedSettings) {
    if (setting.config === false) continue;
    if (!effectiveScopeSet.has(setting.scope)) continue;
    if ((isPlayerPreset || !isGM) && (setting.scope === "world" || !setting.playerVisible)) continue;
    if (filterByModules && !moduleSet.has(setting.namespace)) continue;
    if (modifiedOnly && !setting.isModified) continue;

    settings[setting.id] = {
      namespace: setting.namespace,
      key: setting.key,
      scope: setting.scope,
      value: deepClone(setting.currentValue)
    };
  }

  /** @type {Record<string, SnapshotKeybindingEntry>} */
  const keybindings = {};
  if (includeKeybindings) {
    const sortedKeybindings = [...(catalog.keybindingsList ?? [])].sort((a, b) => a.id.localeCompare(b.id));
    for (const kb of sortedKeybindings) {
      if ((isPlayerPreset || !isGM) && (kb.restricted || !kb.playerVisible)) continue;
      if (filterByModules && !moduleSet.has(kb.namespace)) continue;
      if (modifiedOnly && !kb.isModified) continue;

      keybindings[kb.id] = {
        namespace: kb.namespace,
        action: kb.action,
        bindings: normalizeKeybindingCombos(kb.currentEditable)
      };
    }
  }

  return {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    producer: SNAPSHOT_PRODUCER,
    moduleVersion: typeof options.moduleVersion === "string" ? options.moduleVersion : "0.1.0",
    createdAt: typeof options.createdAt === "string" && options.createdAt.trim() ? options.createdAt : new Date().toISOString(),
    worldId: typeof options.worldId === "string" ? options.worldId : "",
    systemId: typeof options.systemId === "string" ? options.systemId : "",
    foundryVersion: typeof options.foundryVersion === "string" ? options.foundryVersion : "",
    label: typeof options.label === "string" ? options.label : "",
    preset,
    filters: {
      modules: moduleList,
      scopes: effectiveScopes,
      modifiedOnly,
      includeKeybindings
    },
    settings,
    keybindings
  };
}

/**
 * Serialize a ConfigSnapshotEnvelope into formatted JSON text.
 * @param {ConfigSnapshotEnvelope} snapshot
 * @param {number} [indent=2]
 * @returns {string}
 */
export function serializeSnapshot(snapshot, indent = 2) {
  return JSON.stringify(snapshot, null, indent);
}

/* -------------------------------------------------------------------------- */
/*  Strict Snapshot Import Parser & Schema Validator                          */
/* -------------------------------------------------------------------------- */

/**
 * Parse and strictly validate a portable Config Lens JSON snapshot (string or object).
 * Rejects malformed JSON, unsupported schema versions, invalid metadata, and
 * invalid setting/keybinding entry shapes with clear structured ValidationIssues.
 *
 * @param {unknown} input
 * @returns {SnapshotParseResult}
 */
export function parseSnapshot(input) {
  /** @type {unknown} */
  let raw = input;
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) {
      return {
        ok: false,
        errors: [makeIssue("empty_input", "CONFIGLENS.Validation.SnapshotMalformedJson", { detail: "Empty input" })]
      };
    }
    try {
      raw = JSON.parse(trimmed);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        errors: [makeIssue("malformed_json", "CONFIGLENS.Validation.SnapshotMalformedJson", { detail })]
      };
    }
  }

  if (!isPlainObject(raw)) {
    return {
      ok: false,
      errors: [makeIssue("invalid_root", "CONFIGLENS.Validation.SnapshotInvalidStructure")]
    };
  }

  /** @type {ValidationIssue[]} */
  const errors = [];

  if (typeof raw.schemaVersion !== "number" || !Number.isInteger(raw.schemaVersion)) {
    errors.push(makeIssue("missing_schema_version", "CONFIGLENS.Validation.SnapshotInvalidStructure"));
  } else if (raw.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) {
    errors.push(
      makeIssue("unsupported_schema_version", "CONFIGLENS.Validation.SnapshotUnsupportedVersion", {
        version: raw.schemaVersion,
        supported: SNAPSHOT_SCHEMA_VERSION
      })
    );
  }

  if (raw.producer !== undefined && raw.producer !== SNAPSHOT_PRODUCER) {
    errors.push(
      makeIssue("invalid_producer", "CONFIGLENS.Validation.SnapshotInvalidStructure", {
        producer: String(raw.producer)
      })
    );
  }

  const optionalStringFields = ["moduleVersion", "createdAt", "worldId", "systemId", "foundryVersion", "label"];
  for (const field of optionalStringFields) {
    if (raw[field] !== undefined && typeof raw[field] !== "string") {
      errors.push(
        makeIssue("invalid_metadata", "CONFIGLENS.Validation.SnapshotInvalidStructure", { field })
      );
    }
  }

  /** @type {SnapshotPresetMode} */
  let preset = "all";
  if (raw.preset !== undefined) {
    if (typeof raw.preset !== "string" || !VALID_PRESET_SET.has(raw.preset)) {
      errors.push(
        makeIssue("invalid_preset", "CONFIGLENS.Validation.SnapshotInvalidStructure", { preset: String(raw.preset) })
      );
    } else {
      preset = /** @type {SnapshotPresetMode} */ (raw.preset);
    }
  }

  /** @type {string[]} */
  let filterModules = [];
  /** @type {SettingScope[]} */
  let filterScopes = [...VALID_SETTING_SCOPES];
  let filterModifiedOnly = false;
  let filterIncludeKeybindings = true;

  if (raw.filters !== undefined) {
    if (!isPlainObject(raw.filters)) {
      errors.push(makeIssue("invalid_filters", "CONFIGLENS.Validation.SnapshotInvalidStructure"));
    } else {
      if (raw.filters.modules !== undefined) {
        if (!Array.isArray(raw.filters.modules) || !raw.filters.modules.every((m) => typeof m === "string")) {
          errors.push(makeIssue("invalid_filters", "CONFIGLENS.Validation.SnapshotInvalidStructure", { field: "modules" }));
        } else {
          filterModules = [...raw.filters.modules];
        }
      }
      if (raw.filters.scopes !== undefined) {
        if (
          !Array.isArray(raw.filters.scopes) ||
          !raw.filters.scopes.every((s) => typeof s === "string" && VALID_SCOPE_SET.has(s))
        ) {
          errors.push(makeIssue("invalid_filters", "CONFIGLENS.Validation.SnapshotInvalidStructure", { field: "scopes" }));
        } else {
          filterScopes = /** @type {SettingScope[]} */ ([...raw.filters.scopes]);
        }
      }
      if (raw.filters.modifiedOnly !== undefined) {
        if (typeof raw.filters.modifiedOnly !== "boolean") {
          errors.push(makeIssue("invalid_filters", "CONFIGLENS.Validation.SnapshotInvalidStructure", { field: "modifiedOnly" }));
        } else {
          filterModifiedOnly = raw.filters.modifiedOnly;
        }
      }
      if (raw.filters.includeKeybindings !== undefined) {
        if (typeof raw.filters.includeKeybindings !== "boolean") {
          errors.push(
            makeIssue("invalid_filters", "CONFIGLENS.Validation.SnapshotInvalidStructure", { field: "includeKeybindings" })
          );
        } else {
          filterIncludeKeybindings = raw.filters.includeKeybindings;
        }
      }
    }
  }

  if (raw.settings === undefined && raw.keybindings === undefined) {
    errors.push(makeIssue("missing_payload", "CONFIGLENS.Validation.SnapshotInvalidStructure"));
  }

  /** @type {Record<string, SnapshotSettingEntry>} */
  const normalizedSettings = {};
  if (raw.settings !== undefined) {
    if (!isPlainObject(raw.settings)) {
      errors.push(makeIssue("invalid_settings_map", "CONFIGLENS.Validation.SnapshotInvalidStructure"));
    } else {
      for (const [id, rawEntry] of Object.entries(raw.settings)) {
        const parts = splitFullKey(id);
        if (!parts) {
          errors.push(
            makeIssue("invalid_setting_entry", "CONFIGLENS.Validation.SnapshotInvalidEntry", {
              id,
              reason: "malformed_id"
            })
          );
          continue;
        }
        if (!isPlainObject(rawEntry)) {
          errors.push(
            makeIssue("invalid_setting_entry", "CONFIGLENS.Validation.SnapshotInvalidEntry", {
              id,
              reason: "not_an_object"
            })
          );
          continue;
        }
        const ns = rawEntry.namespace;
        const key = rawEntry.key;
        const scope = rawEntry.scope;
        if (typeof ns !== "string" || !ns.trim() || typeof key !== "string" || !key.trim()) {
          errors.push(
            makeIssue("invalid_setting_entry", "CONFIGLENS.Validation.SnapshotInvalidEntry", {
              id,
              reason: "missing_namespace_or_key"
            })
          );
          continue;
        }
        if (`${ns}.${key}` !== id) {
          errors.push(
            makeIssue("invalid_setting_entry", "CONFIGLENS.Validation.SnapshotInvalidEntry", {
              id,
              reason: "id_mismatch"
            })
          );
          continue;
        }
        if (typeof scope !== "string" || !VALID_SCOPE_SET.has(scope)) {
          errors.push(
            makeIssue("invalid_setting_entry", "CONFIGLENS.Validation.SnapshotInvalidEntry", {
              id,
              reason: "invalid_scope"
            })
          );
          continue;
        }
        if (!Object.prototype.hasOwnProperty.call(rawEntry, "value") || rawEntry.value === undefined) {
          errors.push(
            makeIssue("invalid_setting_entry", "CONFIGLENS.Validation.SnapshotInvalidEntry", {
              id,
              reason: "missing_value"
            })
          );
          continue;
        }
        normalizedSettings[id] = {
          namespace: ns,
          key,
          scope: /** @type {SettingScope} */ (scope),
          value: deepClone(rawEntry.value)
        };
      }
    }
  }

  /** @type {Record<string, SnapshotKeybindingEntry>} */
  const normalizedKeybindings = {};
  if (raw.keybindings !== undefined) {
    if (!isPlainObject(raw.keybindings)) {
      errors.push(makeIssue("invalid_keybindings_map", "CONFIGLENS.Validation.SnapshotInvalidStructure"));
    } else {
      for (const [id, rawEntry] of Object.entries(raw.keybindings)) {
        const parts = splitFullKey(id);
        if (!parts) {
          errors.push(
            makeIssue("invalid_keybinding_entry", "CONFIGLENS.Validation.SnapshotInvalidEntry", {
              id,
              reason: "malformed_id"
            })
          );
          continue;
        }
        if (!isPlainObject(rawEntry)) {
          errors.push(
            makeIssue("invalid_keybinding_entry", "CONFIGLENS.Validation.SnapshotInvalidEntry", {
              id,
              reason: "not_an_object"
            })
          );
          continue;
        }
        const ns = rawEntry.namespace;
        const action = rawEntry.action;
        const rawBindings = rawEntry.bindings;
        if (typeof ns !== "string" || !ns.trim() || typeof action !== "string" || !action.trim()) {
          errors.push(
            makeIssue("invalid_keybinding_entry", "CONFIGLENS.Validation.SnapshotInvalidEntry", {
              id,
              reason: "missing_namespace_or_action"
            })
          );
          continue;
        }
        if (`${ns}.${action}` !== id) {
          errors.push(
            makeIssue("invalid_keybinding_entry", "CONFIGLENS.Validation.SnapshotInvalidEntry", {
              id,
              reason: "id_mismatch"
            })
          );
          continue;
        }
        if (!Array.isArray(rawBindings)) {
          errors.push(
            makeIssue("invalid_keybinding_entry", "CONFIGLENS.Validation.SnapshotInvalidEntry", {
              id,
              reason: "bindings_not_array"
            })
          );
          continue;
        }

        let bindingShapeValid = true;
        /** @type {KeybindingCombo[]} */
        const cleanedBindings = [];
        for (const item of rawBindings) {
          if (!isPlainObject(item) || typeof item.key !== "string" || !item.key.trim()) {
            bindingShapeValid = false;
            break;
          }
          if (
            item.modifiers !== undefined &&
            (!Array.isArray(item.modifiers) || !item.modifiers.every((m) => typeof m === "string"))
          ) {
            bindingShapeValid = false;
            break;
          }
          if (item.logicalKey !== undefined && typeof item.logicalKey !== "string") {
            bindingShapeValid = false;
            break;
          }
          /** @type {KeybindingCombo} */
          const combo = {
            key: item.key.trim(),
            // Preserve raw string modifiers here if unrecognized so diff preview can flag "invalid" per-item,
            // while still casting to ModifierKey[] only when all strings are valid or deferring semantic check.
            modifiers: /** @type {import('../../types/config-lens.d.ts').ModifierKey[]} */ (
              Array.isArray(item.modifiers) ? item.modifiers.map((m) => m.trim()) : []
            )
          };
          if (typeof item.logicalKey === "string" && item.logicalKey.trim()) {
            combo.logicalKey = item.logicalKey.trim();
          }
          cleanedBindings.push(combo);
        }

        if (!bindingShapeValid) {
          errors.push(
            makeIssue("invalid_keybinding_entry", "CONFIGLENS.Validation.SnapshotInvalidEntry", {
              id,
              reason: "invalid_binding_shape"
            })
          );
          continue;
        }

        normalizedKeybindings[id] = {
          namespace: ns,
          action,
          bindings: cleanedBindings
        };
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  /** @type {ConfigSnapshotEnvelope} */
  const snapshot = {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    producer: SNAPSHOT_PRODUCER,
    moduleVersion: typeof raw.moduleVersion === "string" ? raw.moduleVersion : "",
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    worldId: typeof raw.worldId === "string" ? raw.worldId : "",
    systemId: typeof raw.systemId === "string" ? raw.systemId : "",
    foundryVersion: typeof raw.foundryVersion === "string" ? raw.foundryVersion : "",
    label: typeof raw.label === "string" ? raw.label : "",
    preset,
    filters: {
      modules: filterModules,
      scopes: filterScopes,
      modifiedOnly: filterModifiedOnly,
      includeKeybindings: filterIncludeKeybindings
    },
    settings: normalizedSettings,
    keybindings: normalizedKeybindings
  };

  return { ok: true, snapshot, errors: [] };
}

/* -------------------------------------------------------------------------- */
/*  Item-Level Diff Preview & Selective Apply                                 */
/* -------------------------------------------------------------------------- */

/**
 * Compare a parsed snapshot against the live ConfigCatalog, strictly enforcing
 * Foundry isGM permission boundaries (non-GM cannot view/import world settings
 * or restricted keybindings) and validating every incoming value/combo.
 *
 * @param {ConfigSnapshotEnvelope} snapshot
 * @param {Pick<ConfigCatalog, "isGM" | "settings" | "allSettings" | "keybindings" | "allKeybindings">} catalog
 * @param {{ protectedKeys?: readonly string[] }} [options={}]
 * @returns {SnapshotDiffPreview}
 */
export function buildSnapshotDiffPreview(snapshot, catalog, options = {}) {
  const isGM = Boolean(catalog.isGM);
  /** @type {SnapshotDiffEntry[]} */
  const entries = [];

  for (const [id, snapEntry] of Object.entries(snapshot.settings ?? {})) {
    const visibleRecord = catalog.settings.get(id);
    const liveRecord = visibleRecord ?? catalog.allSettings?.get(id) ?? null;

    const isWorldOrPlayerForbidden =
      !isGM &&
      (snapEntry.scope === "world" ||
        (liveRecord !== null && (liveRecord.scope === "world" || !liveRecord.playerVisible || !liveRecord.editable)));

    if (isWorldOrPlayerForbidden) {
      entries.push({
        id,
        kind: "setting",
        namespace: snapEntry.namespace,
        keyOrAction: snapEntry.key,
        name: liveRecord?.name ?? id,
        sourceTitle: liveRecord?.sourceTitle ?? snapEntry.namespace,
        scope: liveRecord?.scope ?? snapEntry.scope,
        status: "forbidden",
        selected: false,
        requiresReload: false,
        currentValue: undefined,
        incomingValue: deepClone(snapEntry.value),
        currentDisplay: "—",
        incomingDisplay: formatSettingValue(snapEntry.value),
        reasonCode: "gm_only_world_setting"
      });
      continue;
    }

    if (!liveRecord) {
      entries.push({
        id,
        kind: "setting",
        namespace: snapEntry.namespace,
        keyOrAction: snapEntry.key,
        name: id,
        sourceTitle: snapEntry.namespace,
        scope: snapEntry.scope,
        status: "unregistered",
        selected: false,
        requiresReload: false,
        currentValue: undefined,
        incomingValue: deepClone(snapEntry.value),
        currentDisplay: "—",
        incomingDisplay: formatSettingValue(snapEntry.value),
        reasonCode: "setting_not_registered"
      });
      continue;
    }

    if (liveRecord.config === false) {
      entries.push({
        id,
        kind: "setting",
        namespace: liveRecord.namespace,
        keyOrAction: liveRecord.key,
        name: liveRecord.name,
        sourceTitle: liveRecord.sourceTitle,
        scope: liveRecord.scope,
        status: "forbidden",
        selected: false,
        requiresReload: false,
        currentValue: undefined,
        incomingValue: deepClone(snapEntry.value),
        currentDisplay: "—",
        incomingDisplay: formatSettingValue(snapEntry.value, liveRecord),
        reasonCode: "hidden_setting"
      });
      continue;
    }

    if (!liveRecord.editable) {
      entries.push({
        id,
        kind: "setting",
        namespace: liveRecord.namespace,
        keyOrAction: liveRecord.key,
        name: liveRecord.name,
        sourceTitle: liveRecord.sourceTitle,
        scope: liveRecord.scope,
        status: "forbidden",
        selected: false,
        requiresReload: false,
        currentValue: undefined,
        incomingValue: deepClone(snapEntry.value),
        currentDisplay: "—",
        incomingDisplay: formatSettingValue(snapEntry.value, liveRecord),
        reasonCode: "not_editable"
      });
      continue;
    }

    const validation = validateSettingValue(liveRecord, snapEntry.value);
    if (!validation.ok) {
      entries.push({
        id,
        kind: "setting",
        namespace: liveRecord.namespace,
        keyOrAction: liveRecord.key,
        name: liveRecord.name,
        sourceTitle: liveRecord.sourceTitle,
        scope: liveRecord.scope,
        status: "invalid",
        selected: false,
        requiresReload: Boolean(liveRecord.requiresReload),
        currentValue: deepClone(liveRecord.currentValue),
        incomingValue: deepClone(snapEntry.value),
        currentDisplay: formatSettingValue(liveRecord.currentValue, liveRecord),
        incomingDisplay: formatSettingValue(snapEntry.value, liveRecord),
        reasonCode: validation.issues[0]?.code ?? "invalid_value"
      });
      continue;
    }

    const coerced = validation.value;
    const isSame = areSettingValuesEquivalent(coerced, liveRecord.currentValue, liveRecord);
    entries.push({
      id,
      kind: "setting",
      namespace: liveRecord.namespace,
      keyOrAction: liveRecord.key,
      name: liveRecord.name,
      sourceTitle: liveRecord.sourceTitle,
      scope: liveRecord.scope,
      status: isSame ? "unchanged" : "changed",
      selected: !isSame,
      requiresReload: Boolean(liveRecord.requiresReload),
      currentValue: deepClone(liveRecord.currentValue),
      incomingValue: deepClone(coerced),
      currentDisplay: formatSettingValue(liveRecord.currentValue, liveRecord),
      incomingDisplay: formatSettingValue(coerced, liveRecord)
    });
  }

  for (const [id, snapEntry] of Object.entries(snapshot.keybindings ?? {})) {
    const visibleRecord = catalog.keybindings.get(id);
    const liveRecord = visibleRecord ?? catalog.allKeybindings?.get(id) ?? null;

    if (!isGM && liveRecord && (liveRecord.restricted || !liveRecord.playerVisible)) {
      entries.push({
        id,
        kind: "keybinding",
        namespace: snapEntry.namespace,
        keyOrAction: snapEntry.action,
        name: liveRecord.name,
        sourceTitle: liveRecord.sourceTitle,
        scope: "client",
        status: "forbidden",
        selected: false,
        requiresReload: false,
        currentValue: undefined,
        incomingValue: deepClone(snapEntry.bindings),
        currentDisplay: "—",
        incomingDisplay: formatKeybindingList(snapEntry.bindings),
        reasonCode: "gm_only_keybinding"
      });
      continue;
    }

    if (!liveRecord) {
      entries.push({
        id,
        kind: "keybinding",
        namespace: snapEntry.namespace,
        keyOrAction: snapEntry.action,
        name: id,
        sourceTitle: snapEntry.namespace,
        scope: "client",
        status: "unregistered",
        selected: false,
        requiresReload: false,
        currentValue: undefined,
        incomingValue: deepClone(snapEntry.bindings),
        currentDisplay: "—",
        incomingDisplay: formatKeybindingList(snapEntry.bindings),
        reasonCode: "keybinding_not_registered"
      });
      continue;
    }

    const validation = validateKeybindingList(snapEntry.bindings, {
      protectedKeys: options.protectedKeys,
      reservedModifiers: liveRecord.reservedModifiers,
      uneditable: liveRecord.uneditable
    });
    if (!validation.ok || !validation.value) {
      entries.push({
        id,
        kind: "keybinding",
        namespace: liveRecord.namespace,
        keyOrAction: liveRecord.action,
        name: liveRecord.name,
        sourceTitle: liveRecord.sourceTitle,
        scope: "client",
        status: "invalid",
        selected: false,
        requiresReload: false,
        currentValue: normalizeKeybindingCombos(liveRecord.currentEditable),
        incomingValue: deepClone(snapEntry.bindings),
        currentDisplay: formatKeybindingList(liveRecord.currentEditable),
        incomingDisplay: formatKeybindingList(snapEntry.bindings),
        reasonCode: validation.issues[0]?.code ?? "invalid_keybinding"
      });
      continue;
    }

    const incomingCombos = validation.value;
    const isSame = areKeybindingListsEqual(incomingCombos, liveRecord.currentEditable);
    entries.push({
      id,
      kind: "keybinding",
      namespace: liveRecord.namespace,
      keyOrAction: liveRecord.action,
      name: liveRecord.name,
      sourceTitle: liveRecord.sourceTitle,
      scope: "client",
      status: isSame ? "unchanged" : "changed",
      selected: !isSame,
      requiresReload: false,
      currentValue: normalizeKeybindingCombos(liveRecord.currentEditable),
      incomingValue: incomingCombos,
      currentDisplay: formatKeybindingList(liveRecord.currentEditable),
      incomingDisplay: formatKeybindingList(incomingCombos)
    });
  }

  entries.sort((left, right) => {
    return (
      DIFF_STATUS_ORDER[left.status] - DIFF_STATUS_ORDER[right.status] ||
      left.kind.localeCompare(right.kind) ||
      left.sourceTitle.localeCompare(right.sourceTitle) ||
      left.name.localeCompare(right.name) ||
      left.id.localeCompare(right.id)
    );
  });

  const counts = {
    total: entries.length,
    selectable: 0,
    changed: 0,
    unchanged: 0,
    unregistered: 0,
    forbidden: 0,
    invalid: 0
  };
  for (const entry of entries) {
    counts[entry.status] += 1;
    if (entry.status === "changed") counts.selectable += 1;
  }

  return {
    snapshot: deepClone(snapshot),
    entries,
    counts
  };
}

/**
 * Pure helper to toggle checkbox selection on a single diff preview entry.
 * Only entries with status "changed" can be selected.
 *
 * @param {SnapshotDiffPreview} preview
 * @param {string} id
 * @param {boolean} selected
 * @param {ChangeKind} [kind]
 * @returns {SnapshotDiffPreview}
 */
export function toggleSnapshotDiffSelection(preview, id, selected, kind) {
  return {
    ...preview,
    entries: preview.entries.map((entry) => {
      if (entry.id !== id) return entry;
      if (kind && entry.kind !== kind) return entry;
      if (entry.status !== "changed") return { ...entry, selected: false };
      return { ...entry, selected: Boolean(selected) };
    })
  };
}

/**
 * Pure helper to select or deselect all selectable ("changed") diff preview entries.
 *
 * @param {SnapshotDiffPreview} preview
 * @param {boolean} selected
 * @returns {SnapshotDiffPreview}
 */
export function setAllSnapshotDiffSelections(preview, selected) {
  return {
    ...preview,
    entries: preview.entries.map((entry) =>
      entry.status === "changed" ? { ...entry, selected: Boolean(selected) } : { ...entry, selected: false }
    )
  };
}

/**
 * Stage selected entries from a SnapshotDiffPreview into a ChangePlanState.
 * Strictly ignores non-"changed" entries and re-enforces catalog permission boundaries.
 *
 * @param {ChangePlanState} plan
 * @param {SnapshotDiffPreview} preview
 * @param {Pick<ConfigCatalog, "isGM" | "settings" | "keybindings">} catalog
 * @param {ReadonlySet<string> | readonly string[] | null} [selectedIds=null]
 * @param {{ protectedKeys?: readonly string[] }} [options={}]
 * @returns {{
 *   plan: ChangePlanState;
 *   stagedIds: string[];
 *   skippedIds: string[];
 *   errors: Array<{ id: string; kind: ChangeKind; reasonCode: string }>;
 * }}
 */
export function stageSnapshotDiffSelection(plan, preview, catalog, selectedIds = null, options = {}) {
  const explicitSelection = selectedIds !== null && selectedIds !== undefined ? toStringSet(selectedIds) : null;
  let nextPlan = plan;
  /** @type {string[]} */
  const stagedIds = [];
  /** @type {string[]} */
  const skippedIds = [];
  /** @type {Array<{ id: string; kind: ChangeKind; reasonCode: string }>} */
  const errors = [];

  for (const entry of preview.entries) {
    const isChosen = explicitSelection
      ? explicitSelection.has(entry.id) || explicitSelection.has(`${entry.kind}:${entry.id}`)
      : entry.selected;
    if (!isChosen) continue;

    if (entry.status !== "changed") {
      skippedIds.push(entry.id);
      continue;
    }

    if (entry.kind === "setting") {
      const setting = catalog.settings.get(entry.id);
      if (!setting || (!catalog.isGM && (setting.scope === "world" || !setting.playerVisible)) || !setting.editable) {
        skippedIds.push(entry.id);
        errors.push({ id: entry.id, kind: "setting", reasonCode: "forbidden" });
        continue;
      }
      const res = stageSettingChange(nextPlan, setting, entry.incomingValue);
      if (!res.validation.ok) {
        skippedIds.push(entry.id);
        errors.push({ id: entry.id, kind: "setting", reasonCode: res.validation.issues[0]?.code ?? "invalid_value" });
        continue;
      }
      nextPlan = res.plan;
      if (res.staged) stagedIds.push(entry.id);
    } else {
      const kb = catalog.keybindings.get(entry.id);
      if (!kb || (!catalog.isGM && (kb.restricted || !kb.playerVisible))) {
        skippedIds.push(entry.id);
        errors.push({ id: entry.id, kind: "keybinding", reasonCode: "forbidden" });
        continue;
      }
      const incoming = Array.isArray(entry.incomingValue) ? entry.incomingValue : [];
      const res = stageKeybindingChange(nextPlan, kb, incoming, {
        protectedKeys: options.protectedKeys,
        isGM: catalog.isGM
      });
      if (!res.validation.ok) {
        skippedIds.push(entry.id);
        errors.push({
          id: entry.id,
          kind: "keybinding",
          reasonCode: res.validation.issues[0]?.code ?? "invalid_keybinding"
        });
        continue;
      }
      nextPlan = res.plan;
      if (res.staged) stagedIds.push(entry.id);
    }
  }

  return {
    plan: nextPlan,
    stagedIds,
    skippedIds,
    errors
  };
}

/**
 * Build a standalone reviewable ChangePlanSummary from selected diff preview entries.
 *
 * @param {SnapshotDiffPreview} preview
 * @param {Pick<ConfigCatalog, "isGM" | "settings" | "keybindings">} catalog
 * @param {ReadonlySet<string> | readonly string[] | null} [selectedIds=null]
 * @param {{ protectedKeys?: readonly string[] }} [options={}]
 * @returns {ChangePlanSummary}
 */
export function buildSnapshotCommitList(preview, catalog, selectedIds = null, options = {}) {
  const staged = stageSnapshotDiffSelection(createChangePlan(), preview, catalog, selectedIds, options);
  return summarizeChangePlan(staged.plan);
}

/* -------------------------------------------------------------------------- */
/*  Local Restore Points                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Capture a pre-batch-change local restore point from the current catalog.
 *
 * @param {Pick<ConfigCatalog, "isGM" | "settingsList" | "keybindingsList">} catalog
 * @param {SnapshotExportOptions & { id?: string }} [options={}]
 * @returns {RestorePointRecord}
 */
export function createRestorePoint(catalog, options = {}) {
  const createdAt =
    typeof options.createdAt === "string" && options.createdAt.trim() ? options.createdAt : new Date().toISOString();
  const label = typeof options.label === "string" && options.label.trim() ? options.label.trim() : createdAt;
  const snapshot = buildSnapshot(catalog, {
    ...options,
    preset: "restore-point",
    label,
    createdAt,
    includeKeybindings: options.includeKeybindings ?? true
  });
  const id =
    typeof options.id === "string" && options.id.trim()
      ? options.id.trim()
      : `rp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    label,
    createdAt,
    settingCount: Object.keys(snapshot.settings).length,
    keybindingCount: Object.keys(snapshot.keybindings).length,
    snapshot
  };
}

/**
 * Prepend a restore point into a bounded list (newest first), deduplicating by id.
 * Pure helper; does not mutate the input list.
 *
 * @param {readonly RestorePointRecord[]} restorePoints
 * @param {RestorePointRecord} restorePoint
 * @param {number} [maxCount=DEFAULT_RESTORE_POINT_LIMIT]
 * @returns {RestorePointRecord[]}
 */
export function pushRestorePoint(restorePoints, restorePoint, maxCount = DEFAULT_RESTORE_POINT_LIMIT) {
  const cap = Number.isInteger(maxCount) && maxCount > 0 ? maxCount : DEFAULT_RESTORE_POINT_LIMIT;
  const existing = Array.isArray(restorePoints)
    ? restorePoints.filter((rp) => rp && rp.id !== restorePoint.id).map((rp) => deepClone(rp))
    : [];
  return [deepClone(restorePoint), ...existing].slice(0, cap);
}

/**
 * Remove a restore point by id without mutating the input list.
 *
 * @param {readonly RestorePointRecord[]} restorePoints
 * @param {string} id
 * @returns {RestorePointRecord[]}
 */
export function removeRestorePoint(restorePoints, id) {
  if (!Array.isArray(restorePoints)) return [];
  return restorePoints.filter((rp) => rp && rp.id !== id).map((rp) => deepClone(rp));
}

/**
 * Preview restoring a saved RestorePointRecord through the exact same
 * item-level diff preview pipeline used for snapshot imports.
 *
 * @param {RestorePointRecord} restorePoint
 * @param {Pick<ConfigCatalog, "isGM" | "settings" | "allSettings" | "keybindings" | "allKeybindings">} catalog
 * @param {{ protectedKeys?: readonly string[] }} [options={}]
 * @returns {SnapshotDiffPreview}
 */
export function previewRestorePoint(restorePoint, catalog, options = {}) {
  return buildSnapshotDiffPreview(restorePoint.snapshot, catalog, options);
}

/* -------------------------------------------------------------------------- */
/*  Orphaned Setting Detector & Safe Cleanup Plan                             */
/* -------------------------------------------------------------------------- */

/**
 * Normalize installedModules input (Map or array) into a lookup Map.
 * @param {OrphanDetectionInput["installedModules"]} installedModules
 * @returns {Map<string, { id: string; title: string; active: boolean }>}
 */
function buildInstalledModuleMap(installedModules) {
  /** @type {Map<string, { id: string; title: string; active: boolean }>} */
  const map = new Map();
  if (!installedModules) return map;
  if (Array.isArray(installedModules)) {
    for (const meta of installedModules) {
      if (!meta || typeof meta.id !== "string" || !meta.id.trim()) continue;
      const normalizedId = meta.id.trim();
      map.set(normalizedId, {
        id: normalizedId,
        title: typeof meta.title === "string" && meta.title.trim() ? meta.title.trim() : normalizedId,
        active: Boolean(meta.active)
      });
    }
    return map;
  }
  const mapLike = /** @type {ReadonlyMap<string, { id: string; title?: string; active?: boolean }>} */ (installedModules);
  for (const [id, meta] of mapLike.entries()) {
    const normalizedId = String(meta?.id ?? id).trim();
    if (!normalizedId) continue;
    map.set(normalizedId, {
      id: normalizedId,
      title: typeof meta?.title === "string" && meta.title.trim() ? meta.title.trim() : normalizedId,
      active: Boolean(meta?.active)
    });
  }
  return map;
}

/**
 * Detect orphaned settings from raw world and client storage entries.
 *
 * Safety invariants:
 * - "core" namespace is ALWAYS protected and never flagged.
 * - Active system namespace (systemId) is ALWAYS protected and never flagged.
 * - Active module namespaces (activeModuleIds) are ALWAYS protected and never flagged.
 * - Custom protectedNamespaces and any key present in registeredSettingKeys are never flagged.
 * - Non-namespaced or malformed storage keys are ignored.
 * - Non-GM users never receive world-storage entries (client-only visibility).
 *
 * @param {OrphanDetectionInput} input
 * @returns {OrphanReport}
 */
export function detectOrphanedSettings(input) {
  const isGM = Boolean(input.isGM);
  const registeredKeys = toStringSet(input.registeredSettingKeys);
  const activeModules = toStringSet(input.activeModuleIds);
  const installedMap = buildInstalledModuleMap(input.installedModules);
  const protectedNamespaces = toStringSet(input.protectedNamespaces);

  // Core and active system internals must NEVER be flagged as orphans.
  protectedNamespaces.add("core");
  if (typeof input.systemId === "string" && input.systemId.trim().length > 0) {
    protectedNamespaces.add(input.systemId.trim());
  }
  for (const activeId of activeModules) {
    protectedNamespaces.add(activeId);
  }
  for (const [id, meta] of installedMap.entries()) {
    if (meta.active) {
      protectedNamespaces.add(id);
    }
  }

  /** @type {RawStoredKeyEntry[]} */
  const rawCandidates = [];
  if (isGM && Array.isArray(input.worldEntries)) {
    rawCandidates.push(...input.worldEntries);
  }
  if (Array.isArray(input.clientEntries)) {
    rawCandidates.push(...input.clientEntries);
  }

  /** @type {Set<string>} */
  const seenScopedKeys = new Set();
  /** @type {OrphanSettingRecord[]} */
  const entries = [];

  for (const raw of rawCandidates) {
    if (!raw || typeof raw !== "object") continue;
    const storageScope = raw.storageScope;
    if (storageScope !== "world" && storageScope !== "client") continue;
    if (storageScope === "world" && !isGM) continue;

    const fullKey =
      typeof raw.fullKey === "string" && raw.fullKey.trim()
        ? raw.fullKey.trim()
        : raw.namespace && raw.key
          ? `${raw.namespace}.${raw.key}`
          : "";
    const parsed = splitFullKey(fullKey);
    if (!parsed) continue;

    const namespace = typeof raw.namespace === "string" && raw.namespace.trim() ? raw.namespace.trim() : parsed.namespace;
    const key = typeof raw.key === "string" && raw.key.trim() ? raw.key.trim() : parsed.key;
    if (`${namespace}.${key}` !== fullKey) continue;

    if (registeredKeys.has(fullKey)) continue;
    if (protectedNamespaces.has(namespace)) continue;

    const dedupeKey = `${storageScope}:${fullKey}`;
    if (seenScopedKeys.has(dedupeKey)) continue;
    seenScopedKeys.add(dedupeKey);

    const installed = installedMap.get(namespace);
    /** @type {OrphanNamespaceStatus} */
    const status = installed ? "disabled" : "uninstalled";
    const moduleTitle = installed ? installed.title : null;

    entries.push({
      fullKey,
      namespace,
      key,
      storageScope,
      status,
      moduleTitle,
      documentId: storageScope === "world" ? (raw.documentId ?? null) : null,
      valuePreview: formatValuePreview(raw.rawValue),
      canDelete: storageScope === "world" ? isGM : true
    });
  }

  entries.sort((a, b) => {
    return (
      a.namespace.localeCompare(b.namespace) ||
      a.storageScope.localeCompare(b.storageScope) ||
      a.key.localeCompare(b.key)
    );
  });

  /** @type {Map<string, OrphanNamespaceGroup>} */
  const groupMap = new Map();
  let worldCount = 0;
  let clientCount = 0;

  for (const entry of entries) {
    if (entry.storageScope === "world") worldCount += 1;
    else clientCount += 1;

    let group = groupMap.get(entry.namespace);
    if (!group) {
      group = {
        namespace: entry.namespace,
        moduleTitle: entry.moduleTitle,
        status: entry.status,
        entries: [],
        worldCount: 0,
        clientCount: 0
      };
      groupMap.set(entry.namespace, group);
    }
    group.entries.push(entry);
    if (entry.storageScope === "world") group.worldCount += 1;
    else group.clientCount += 1;
  }

  /** @type {Readonly<Record<OrphanNamespaceStatus, number>>} */
  const statusRank = { uninstalled: 0, disabled: 1, "unknown-key": 2 };
  const groups = Array.from(groupMap.values()).sort((a, b) => {
    return statusRank[a.status] - statusRank[b.status] || a.namespace.localeCompare(b.namespace);
  });

  return {
    entries,
    groups,
    totalCount: entries.length,
    worldCount,
    clientCount
  };
}

/**
 * Produce an explicit-selection cleanup plan from an OrphanReport.
 *
 * Only entries explicitly listed in selectedKeys are scheduled for deletion.
 * Accepts either plain fullKey ("old-mod.flag") or scoped key ("world:old-mod.flag" /
 * "client:old-mod.flag"). Enforces isGM permission boundary for world deletions
 * and refuses to delete "core" or protected namespaces even on forged inputs.
 *
 * @param {OrphanReport} report
 * @param {ReadonlySet<string> | readonly string[]} selectedKeys
 * @param {{ isGM: boolean; protectedNamespaces?: ReadonlySet<string> | readonly string[] }} options
 * @returns {OrphanCleanupPlan}
 */
export function buildOrphanCleanupPlan(report, selectedKeys, options) {
  const isGM = Boolean(options?.isGM);
  const selectedSet = toStringSet(selectedKeys);
  const protectedNamespaces = toStringSet(options?.protectedNamespaces);
  protectedNamespaces.add("core");

  /** @type {string[]} */
  const acceptedKeys = [];
  /** @type {Array<{ fullKey: string; documentId: string | null }>} */
  const worldDeletes = [];
  /** @type {Array<{ fullKey: string }>} */
  const clientDeletes = [];
  /** @type {string[]} */
  const skippedForbidden = [];

  /** @type {Set<string>} */
  const seenAccepted = new Set();

  for (const entry of report.entries ?? []) {
    const scopedId = `${entry.storageScope}:${entry.fullKey}`;
    if (!selectedSet.has(entry.fullKey) && !selectedSet.has(scopedId)) continue;

    if (protectedNamespaces.has(entry.namespace)) {
      if (!skippedForbidden.includes(entry.fullKey)) {
        skippedForbidden.push(entry.fullKey);
      }
      continue;
    }

    if (entry.storageScope === "world") {
      if (!isGM || !entry.canDelete) {
        if (!skippedForbidden.includes(entry.fullKey)) {
          skippedForbidden.push(entry.fullKey);
        }
        continue;
      }
      if (!seenAccepted.has(scopedId)) {
        seenAccepted.add(scopedId);
        acceptedKeys.push(entry.fullKey);
        worldDeletes.push({ fullKey: entry.fullKey, documentId: entry.documentId ?? null });
      }
    } else if (entry.storageScope === "client") {
      if (!entry.canDelete) {
        if (!skippedForbidden.includes(entry.fullKey)) {
          skippedForbidden.push(entry.fullKey);
        }
        continue;
      }
      if (!seenAccepted.has(scopedId)) {
        seenAccepted.add(scopedId);
        acceptedKeys.push(entry.fullKey);
        clientDeletes.push({ fullKey: entry.fullKey });
      }
    }
  }

  return {
    selectedKeys: Array.from(new Set(acceptedKeys)),
    worldDeletes,
    clientDeletes,
    skippedForbidden
  };
}
