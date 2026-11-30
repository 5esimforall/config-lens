// @ts-check

/**
 * Config Lens ApplicationV2 Dual-Mode Workbench.
 * Provides unified Settings & Keybindings management with 4 navigation views,
 * bilingual/pinyin/key search, key-capture reverse lookup, direct setting editing,
 * safe keybinding recording with conflict execution order, reviewable dirty-diff
 * change plans, snapshots/presets/restore points, and orphaned setting cleanup.
 */

import {
  buildConfigCatalog,
  detectKeybindingConflicts,
  formatComboDisplay,
  getComboKey
} from "./catalog.mjs";
import {
  addEditableKeybinding,
  clearChangePlan,
  createChangePlan,
  deepEqual,
  formatKeybindingList,
  formatSettingValue,
  getEffectiveKeybindings,
  getEffectiveSettingValue,
  hasPendingChanges,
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
  summarizeChangePlan
} from "./change-plan.mjs";
import {
  createDefaultKeybindingsFilter,
  createDefaultSettingsFilter,
  hasActiveKeybindingsFilter,
  hasActiveSettingsFilter,
  lookupKeybindingByCombo,
  matchesKeybindingsFilter,
  matchesSettingsFilter,
  normalizeRecordedCombo,
  searchCatalog
} from "./search.mjs";
import {
  buildOrphanCleanupPlan,
  buildSnapshot,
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
} from "./snapshot.mjs";
import {
  applyChangePlan,
  executeOrphanCleanup,
  getSiblingIntegrations,
  MODULE_ID,
  openFilePicker,
  openNativeControls,
  openNativeSettings,
  openSettingSubmenu,
  readCatalogInput,
  readOrphanDetectionInput,
  readProtectedKeys,
  readRecentChanges,
  readRestorePoints,
  readUserPreferences,
  readWindowPosition,
  saveRecentChanges,
  saveRestorePoints,
  saveUserPreferences,
  saveWindowPosition,
  triggerReload
} from "./storage-adapter.mjs";

/**
 * @typedef {import('../../types/config-lens.d.ts').ChangeKind} ChangeKind
 * @typedef {import('../../types/config-lens.d.ts').ChangePlanEntry} ChangePlanEntry
 * @typedef {import('../../types/config-lens.d.ts').ChangePlanState} ChangePlanState
 * @typedef {import('../../types/config-lens.d.ts').ChangePlanSummary} ChangePlanSummary
 * @typedef {import('../../types/config-lens.d.ts').ConfigCatalog} ConfigCatalog
 * @typedef {import('../../types/config-lens.d.ts').ConfigLensOpenOptions} ConfigLensOpenOptions
 * @typedef {import('../../types/config-lens.d.ts').CustomDomainGroup} CustomDomainGroup
 * @typedef {import('../../types/config-lens.d.ts').DomainNavGroup} DomainNavGroup
 * @typedef {import('../../types/config-lens.d.ts').HighlightRange} HighlightRange
 * @typedef {import('../../types/config-lens.d.ts').KeyComboLookupResult} KeyComboLookupResult
 * @typedef {import('../../types/config-lens.d.ts').KeybindingCombo} KeybindingCombo
 * @typedef {import('../../types/config-lens.d.ts').KeybindingConflictGroup} KeybindingConflictGroup
 * @typedef {import('../../types/config-lens.d.ts').KeybindingRecord} KeybindingRecord
 * @typedef {import('../../types/config-lens.d.ts').KeybindingsFilterState} KeybindingsFilterState
 * @typedef {import('../../types/config-lens.d.ts').MenuRecord} MenuRecord
 * @typedef {import('../../types/config-lens.d.ts').NavView} NavView
 * @typedef {import('../../types/config-lens.d.ts').OrphanReport} OrphanReport
 * @typedef {import('../../types/config-lens.d.ts').RecentChangeRecord} RecentChangeRecord
 * @typedef {import('../../types/config-lens.d.ts').ReloadImpactSummary} ReloadImpactSummary
 * @typedef {import('../../types/config-lens.d.ts').RestorePointRecord} RestorePointRecord
 * @typedef {import('../../types/config-lens.d.ts').SearchResult} SearchResult
 * @typedef {import('../../types/config-lens.d.ts').SearchResultItem} SearchResultItem
 * @typedef {import('../../types/config-lens.d.ts').SettingRecord} SettingRecord
 * @typedef {import('../../types/config-lens.d.ts').SettingScope} SettingScope
 * @typedef {import('../../types/config-lens.d.ts').SettingsFilterState} SettingsFilterState
 * @typedef {import('../../types/config-lens.d.ts').SnapshotDiffPreview} SnapshotDiffPreview
 * @typedef {import('../../types/config-lens.d.ts').SnapshotPresetMode} SnapshotPresetMode
 * @typedef {import('../../types/config-lens.d.ts').UserPreferences} UserPreferences
 * @typedef {import('../../types/config-lens.d.ts').ValidationIssue} ValidationIssue
 * @typedef {import('../../types/config-lens.d.ts').WorkbenchAnchor} WorkbenchAnchor
 * @typedef {import('../../types/config-lens.d.ts').WorkbenchDrawer} WorkbenchDrawer
 * @typedef {import('../../types/config-lens.d.ts').WorkbenchMode} WorkbenchMode
 * @typedef {import('../../types/config-lens.d.ts').WorkbenchViewState} WorkbenchViewState
 */

/** @type {ConfigLensApp | null} */
let activeApp = null;

const LONG_HINT_THRESHOLD = 130;
const SEARCHABLE_SELECT_THRESHOLD = 10;

const BaseApplicationV2 = /** @type {typeof foundry.applications.api.ApplicationV2} */ (
  typeof foundry !== "undefined" && foundry?.applications?.api?.ApplicationV2
    ? foundry.applications.api.ApplicationV2
    : class {}
);

/* -------------------------------------------------------------------------- */
/*  Localization & DOM Helpers                                                */
/* -------------------------------------------------------------------------- */

/**
 * Localize a `CONFIGLENS.*` key (accepts either short suffix or full key).
 * @param {string} key
 * @returns {string}
 */
function l(key) {
  const full = key.startsWith("CONFIGLENS.") ? key : `CONFIGLENS.${key}`;
  if (typeof game === "undefined" || !game.i18n) return full;
  return game.i18n.localize(full) ?? full;
}

/**
 * Format a `CONFIGLENS.*` key with named placeholders.
 * @param {string} key
 * @param {Record<string, unknown>} [data]
 * @returns {string}
 */
function t(key, data = {}) {
  const full = key.startsWith("CONFIGLENS.") ? key : `CONFIGLENS.${key}`;
  if (typeof game === "undefined" || !game.i18n) return full;
  /** @type {Record<string, string>} */
  const formatted = {};
  for (const [k, v] of Object.entries(data)) {
    formatted[k] = v == null ? "" : String(v);
  }
  return game.i18n.format(full, formatted) ?? full;
}

/**
 * Format a `ValidationIssue` via `game.i18n`.
 * @param {ValidationIssue} issue
 * @returns {string}
 */
function formatIssue(issue) {
  return t(issue.messageKey, issue.params ?? {});
}

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {string} [className]
 * @param {string | number | null} [text]
 * @returns {HTMLElementTagNameMap[K]}
 */
function el(tag, className = "", text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

/**
 * @param {string} iconClass
 * @returns {HTMLElement}
 */
function ic(iconClass) {
  const node = document.createElement("i");
  node.className = iconClass;
  node.setAttribute("aria-hidden", "true");
  return node;
}

/**
 * @param {HTMLElement} node
 * @param {string} text
 */
function setTooltip(node, text) {
  if (!text) return;
  node.dataset.tooltip = text;
  node.dataset.tooltipText = text;
  node.title = text;
}

/**
 * @param {{
 *   action?: string | null,
 *   label?: string,
 *   iconClass?: string | null,
 *   className?: string,
 *   tooltip?: string | null,
 *   pressed?: boolean | null,
 *   disabled?: boolean
 * }} [options]
 * @returns {HTMLButtonElement}
 */
function btn(options = {}) {
  const node = el("button", options.className ?? "cl-btn");
  node.type = "button";
  if (options.action) node.dataset.action = options.action;
  if (options.tooltip) {
    setTooltip(node, options.tooltip);
    node.setAttribute("aria-label", options.tooltip);
  }
  if (options.pressed !== null && options.pressed !== undefined) {
    node.setAttribute("aria-pressed", String(options.pressed));
  }
  if (options.disabled) node.disabled = true;
  if (options.iconClass) node.append(ic(options.iconClass));
  if (options.label) node.append(el("span", "", options.label));
  return node;
}

/**
 * Render text with optional highlight ranges wrapped in `<mark class="cl-mark">`.
 * @param {HTMLElement} target
 * @param {string} text
 * @param {readonly HighlightRange[] | null | undefined} [ranges]
 */
function renderHighlightedText(target, text, ranges = null) {
  target.replaceChildren();
  if (!text) return;
  if (!ranges || !ranges.length) {
    target.textContent = text;
    return;
  }
  let cursor = 0;
  for (const r of ranges) {
    const start = Math.max(cursor, Math.min(text.length, r.start));
    const end = Math.max(start, Math.min(text.length, r.end));
    if (start > cursor) {
      target.append(document.createTextNode(text.slice(cursor, start)));
    }
    if (end > start) {
      target.append(el("mark", "cl-mark", text.slice(start, end)));
    }
    cursor = end;
  }
  if (cursor < text.length) {
    target.append(document.createTextNode(text.slice(cursor)));
  }
}

/**
 * @param {EventTarget | null} target
 * @returns {boolean}
 */
function isEditableTarget(target) {
  if (!target || typeof target !== "object" || !("tagName" in target)) return false;
  const node = /** @type {HTMLElement} */ (target);
  return Boolean(node.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(node.tagName));
}

/**
 * @param {string} message
 * @param {"info" | "warn" | "error"} [level]
 */
function notify(message, level = "info") {
  if (typeof ui === "undefined" || !ui.notifications) return;
  if (level === "warn") ui.notifications.warn?.(message);
  else if (level === "error") ui.notifications.error?.(message);
  else ui.notifications.info?.(message);
}

/**
 * Resolve a localized label for a builtin or custom domain group.
 * @param {DomainNavGroup} domain
 * @returns {string}
 */
function domainTitle(domain) {
  if (!domain.isCustom && domain.labelKey) {
    const localized = l(domain.labelKey);
    if (localized !== domain.labelKey) return localized;
  }
  return domain.label || domain.id;
}

/**
 * Normalize a custom domain group ID to match `catalog.mjs`'s `"custom:"` prefix.
 * @param {string} id
 * @returns {string}
 */
function normalizeCustomGroupId(id) {
  const trimmed = String(id ?? "").trim();
  if (!trimmed) return "";
  return trimmed.startsWith("custom:") ? trimmed : `custom:${trimmed}`;
}

/**
 * Resolve the display label for an Ecosystem nav group.
 * Only the aggregate `"eco:libraries"` bucket maps to the generic Shared Libraries label;
 * individual `"lib:*"` groups preserve their module title.
 * @param {import('../../types/config-lens.d.ts').EcosystemNavGroup} eco
 * @returns {string}
 */
function ecosystemLabel(eco) {
  if (eco.kind === "core-system") return l("Ecosystem.CoreSystem");
  if (eco.kind === "standalone") return l("Ecosystem.Standalone");
  if (eco.id === "eco:libraries") return l("Ecosystem.Libraries");
  return eco.title || eco.id;
}

/**
 * Build a compact search-hit snippet strip with `<mark class="cl-mark">` highlights when a
 * result matched on a non-inline field (`key`, `english`, `choice`, or `binding`).
 * @param {SearchResultItem | undefined} searchItem
 * @param {boolean} troubleshootMode
 * @returns {HTMLElement | null}
 */
function buildSearchSnippetStrip(searchItem, troubleshootMode) {
  if (!searchItem || !searchItem.hits.length) return null;
  const snippetSources = new Set(
    troubleshootMode
      ? ["choice", "binding"]
      : ["key", "english", "choice", "binding"]
  );
  const primaryHit = snippetSources.has(searchItem.primarySource)
    ? searchItem.hits.find(h => h.source === searchItem.primarySource)
    : null;
  const fallbackHit = primaryHit ?? searchItem.hits.find(h => snippetSources.has(h.source)) ?? null;
  if (!fallbackHit || !fallbackHit.text) return null;

  const strip = el("div", "cl-match-snippet");
  strip.dataset.matchSource = fallbackHit.source;
  strip.append(el("span", "cl-match-snippet__label", `${l(`CONFIGLENS.HitSource.${fallbackHit.source}`)}:`));
  const valueNode = el(fallbackHit.source === "key" || fallbackHit.source === "binding" ? "code" : "span", "cl-match-snippet__text");
  renderHighlightedText(valueNode, fallbackHit.text, fallbackHit.ranges);
  strip.append(valueNode);
  return strip;
}

/**
 * Escape a string for safe HTML interpolation inside DialogV2 content.
 * @param {string} text
 * @returns {string}
 */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Safely encode a value for editing inside a JSON textarea.
 * @param {unknown} value
 * @returns {string}
 */
function serializeJsonInput(value) {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value ?? null, null, 2);
  } catch {
    return String(value ?? "");
  }
}

/* -------------------------------------------------------------------------- */
/*  ConfigLensApp (Foundry V13 ApplicationV2)                                 */
/* -------------------------------------------------------------------------- */

export class ConfigLensApp extends BaseApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "config-lens-app",
    tag: "div",
    classes: ["config-lens-app"],
    window: {
      title: "CONFIGLENS.Title",
      icon: "fa-solid fa-sliders",
      resizable: true,
      minimizable: false,
      contentClasses: ["config-lens-content"]
    },
    position: {width: 1120, height: 760}
  };

  /** @type {ConfigCatalog | null} */
  #catalog = null;
  /** @type {UserPreferences} */
  #prefs = readUserPreferences();
  /** @type {RecentChangeRecord[]} */
  #recentChanges = [];
  /** @type {RestorePointRecord[]} */
  #restorePoints = [];
  /** @type {ChangePlanState} */
  #plan = createChangePlan();
  /** @type {WorkbenchViewState | null} */
  #view = null;
  /** @type {Map<string, string>} */
  #validationErrors = new Map();
  /** @type {Map<string, string>} */
  #rawJsonDrafts = new Map();
  /** @type {Map<string, string>} */
  #selectFilterTerms = new Map();
  /** @type {string | null} */
  #recordingError = null;
  /** @type {KeyComboLookupResult | null} */
  #keyLookupResult = null;
  /** @type {SearchResult | null} */
  #lastSearchResult = null;
  /** @type {ReloadImpactSummary | null} */
  #pendingReloadNotice = null;

  /* Drawer sub-states */
  /** @type {"export" | "import" | "restore"} */
  #snapshotTab = "export";
  /** @type {SnapshotPresetMode} */
  #exportPreset = "all";
  /** @type {Set<string>} */
  #exportModules = new Set();
  /** @type {Set<SettingScope>} */
  #exportScopes = new Set(["world", "user", "client"]);
  #exportModifiedOnly = false;
  #exportIncludeKeybindings = true;
  #exportLabel = "";
  #importText = "";
  /** @type {string[]} */
  #importErrors = [];
  /** @type {SnapshotDiffPreview | null} */
  #importPreview = null;
  /** @type {OrphanReport | null} */
  #orphanReport = null;
  /** @type {Set<string>} */
  #orphanSelected = new Set();

  /* DOM refs & timers */
  /** @type {HTMLElement | null} */
  #shell = null;
  /** @type {HTMLInputElement | null} */
  #searchInput = null;
  /** @type {HTMLElement | null} */
  #topbarEl = null;
  /** @type {HTMLElement | null} */
  #commandbarEl = null;
  /** @type {HTMLElement | null} */
  #railEl = null;
  /** @type {HTMLElement | null} */
  #mainEl = null;
  /** @type {HTMLElement | null} */
  #reloadBannerEl = null;
  /** @type {HTMLElement | null} */
  #footerEl = null;
  /** @type {HTMLElement | null} */
  #drawerBackdropEl = null;
  /** @type {((event: KeyboardEvent) => void) | null} */
  #boundKeydown = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  #positionTimer = undefined;
  /** @type {ConfigLensOpenOptions | null} */
  #initialOptions = null;
  #busy = false;
  #isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(String(navigator.platform || navigator.userAgent || ""));

  /**
   * @param {Record<string, unknown> & { configLensOptions?: ConfigLensOpenOptions }} [options]
   */
  constructor(options = {}) {
    const {configLensOptions, ...appOptions} = options ?? {};
    super(appOptions);
    this.#initialOptions = configLensOptions ?? null;
  }

  /** @returns {ConfigCatalog} */
  #requireCatalog() {
    if (!this.#catalog) this.#reloadCatalog();
    return /** @type {ConfigCatalog} */ (this.#catalog);
  }

  /** @returns {WorkbenchViewState} */
  #requireView() {
    if (!this.#view) this.#initState();
    return /** @type {WorkbenchViewState} */ (this.#view);
  }

  /** Whether any staged setting or keybinding changes exist. */
  hasUnsavedChanges() {
    return hasPendingChanges(this.#plan);
  }

  /** Expose current view state for tests & diagnostics. */
  getViewState() {
    return this.#requireView();
  }

  /** Expose current change plan summary for tests & diagnostics. */
  getChangePlanSummary() {
    return summarizeChangePlan(this.#plan);
  }

  /**
   * @override
   * @param {import("fvtt-types/utils").DeepPartial<foundry.applications.api.ApplicationV2.Configuration>} options
   * @returns {foundry.applications.api.ApplicationV2.Configuration}
   */
  _initializeApplicationOptions(options) {
    const initialized = super._initializeApplicationOptions(options);
    const saved = readWindowPosition();
    if (saved) initialized.position = {...initialized.position, ...saved};
    const rawW = initialized.position?.width;
    const rawH = initialized.position?.height;
    const baseW = typeof rawW === "number" ? rawW : 1120;
    const baseH = typeof rawH === "number" ? rawH : 760;
    const winW = typeof window !== "undefined" ? window.innerWidth : 1280;
    const winH = typeof window !== "undefined" ? window.innerHeight : 800;
    initialized.position = {
      ...initialized.position,
      width: Math.min(baseW, Math.max(760, winW - 24)),
      height: Math.min(baseH, Math.max(520, winH - 24))
    };
    return initialized;
  }

  /**
   * @override
   * @param {foundry.applications.api.ApplicationV2.RenderContext} _context
   * @param {import("fvtt-types/utils").DeepPartial<foundry.applications.api.ApplicationV2.RenderOptions>} _options
   * @returns {Promise<HTMLDivElement>}
   */
  async _renderHTML(_context, _options) {
    if (!this.#view) this.#initState();
    const shell = this.#buildShell();
    this.#shell = shell;
    return shell;
  }

  /**
   * @override
   * @param {unknown} result
   * @param {HTMLElement} content
   * @param {import("fvtt-types/utils").DeepPartial<foundry.applications.api.ApplicationV2.RenderOptions>} _options
   */
  _replaceHTML(result, content, _options) {
    content.replaceChildren(/** @type {Node} */ (result));
  }

  /**
   * @override
   * @param {import("fvtt-types/utils").DeepPartial<foundry.applications.api.ApplicationV2.RenderContext>} context
   * @param {import("fvtt-types/utils").DeepPartial<foundry.applications.api.ApplicationV2.RenderOptions>} options
   */
  async _onRender(context, options) {
    await super._onRender(context, options);
    if (activeApp && activeApp !== this) {
      if (activeApp.hasUnsavedChanges()) {
        if (this.#initialOptions) activeApp.applyOpenOptions(this.#initialOptions);
        await this.close({allowUnsaved: true, animate: false});
        return;
      }
      activeApp.close({allowUnsaved: true, animate: false}).catch(() => {});
    }
    activeApp = this;
    this.#attachGlobalEvents();
    if (this.#initialOptions) {
      const opts = this.#initialOptions;
      this.#initialOptions = null;
      this.applyOpenOptions(opts);
    } else {
      this.#renderAll();
      this.#scrollToAnchor();
    }
  }

  /**
   * @override
   * @param {import("fvtt-types/utils").DeepPartial<foundry.applications.api.ApplicationV2.ClosingOptions> & { allowUnsaved?: boolean }} [options]
   * @returns {Promise<this>}
   */
  async close(options = {}) {
    if (!options.allowUnsaved && hasPendingChanges(this.#plan)) {
      const summary = summarizeChangePlan(this.#plan);
      const DialogV2Class = typeof foundry !== "undefined" ? foundry?.applications?.api?.DialogV2 : undefined;
      if (typeof DialogV2Class?.confirm === "function") {
        const proceed = await DialogV2Class.confirm({
          modal: true,
          window: {title: l("Plan.UnsavedCloseTitle")},
          content: `<p>${escapeHtml(t("Plan.UnsavedCloseBody", {count: summary.totalCount}))}</p>`,
          yes: {label: l("Plan.DiscardAndClose")},
          no: {label: l("Plan.KeepEditing"), default: true}
        });
        if (!proceed) return this;
      }
    }
    this.#persistViewPreferences();
    return super.close(options);
  }

  /**
   * @override
   * @param {foundry.applications.api.ApplicationV2.Position} position
   */
  _onPosition(position) {
    super._onPosition(position);
    const geometry = {
      left: Number(position.left),
      top: Number(position.top),
      width: Number(position.width),
      height: Number(position.height)
    };
    if (!Object.values(geometry).every(Number.isFinite)) return;
    clearTimeout(this.#positionTimer);
    this.#positionTimer = setTimeout(() => {
      void saveWindowPosition(geometry);
    }, 300);
  }

  /**
   * @override
   * @param {import("fvtt-types/utils").DeepPartial<foundry.applications.api.ApplicationV2.RenderOptions>} options
   */
  _onClose(options) {
    super._onClose(options);
    clearTimeout(this.#positionTimer);
    if (this.#boundKeydown) {
      document.removeEventListener("keydown", this.#boundKeydown, true);
      this.#boundKeydown = null;
    }
    if (activeApp === this) activeApp = null;
  }

  /* -------------------------------------------------------------------------- */
  /*  Initialization, Options & Persistence                                     */
  /* -------------------------------------------------------------------------- */

  #initState() {
    this.#prefs = readUserPreferences();
    this.#recentChanges = readRecentChanges();
    this.#restorePoints = readRestorePoints();
    this.#plan = createChangePlan();
    this.#validationErrors.clear();
    this.#rawJsonDrafts.clear();
    this.#pendingReloadNotice = null;
    this.#reloadCatalog();

    const catalog = this.#requireCatalog();
    const mode = this.#prefs.lastMode === "keybindings" ? "keybindings" : "settings";
    const navView = this.#prefs.lastNavView ?? "domains";
    const initialSelected = this.#prefs.lastSelection?.[mode] ?? null;

    this.#exportScopes = catalog.isGM ? new Set(["world", "user", "client"]) : new Set(["user", "client"]);

    this.#view = {
      mode,
      navView,
      selectedNavId: initialSelected,
      query: "",
      keyCaptureSearch: false,
      capturedSearchCombo: null,
      activeMatchIndex: -1,
      anchor: this.#prefs.lastAnchor ?? null,
      troubleshootMode: Boolean(this.#prefs.troubleshootMode),
      settingsFilter: createDefaultSettingsFilter(),
      keybindingsFilter: createDefaultKeybindingsFilter(),
      collapsedGroupIds: new Set(this.#prefs.collapsedGroups ?? []),
      expandedHintIds: new Set(),
      drawerOpen: "none",
      recordingTarget: null,
      moduleKeybindingsExpanded: false
    };

    this.#ensureValidSelection();
  }

  #reloadCatalog() {
    const input = readCatalogInput({
      prefs: this.#prefs,
      recentChanges: this.#recentChanges
    });
    this.#catalog = buildConfigCatalog(input);
    this.#plan = reconcileChangePlan(this.#plan, this.#catalog);
  }

  /**
   * Apply programmatic open options (switching mode, navigating to a module/domain/setting/keybinding/drawer).
   * Preserves any existing unsaved drafts cleanly.
   * @param {ConfigLensOpenOptions} options
   */
  applyOpenOptions(options) {
    const view = this.#requireView();
    const catalog = this.#requireCatalog();

    if (options.mode === "settings" || options.mode === "keybindings") {
      view.mode = options.mode;
    }
    if (options.navView) {
      view.navView = options.navView;
    }
    if (options.moduleId) {
      view.navView = "sources";
      view.selectedNavId = options.moduleId;
      view.anchor = {kind: "source", id: options.moduleId, namespace: options.moduleId};
    }
    if (options.domainId) {
      view.navView = "domains";
      view.selectedNavId = options.domainId;
      view.anchor = {kind: "domain", id: options.domainId};
    }
    if (options.settingKey) {
      const rec = catalog.settings.get(options.settingKey);
      view.mode = "settings";
      view.navView = "sources";
      view.selectedNavId = rec?.namespace ?? options.settingKey.split(".")[0] ?? null;
      view.query = "";
      view.anchor = {kind: "setting", id: options.settingKey, namespace: view.selectedNavId ?? undefined};
    }
    if (options.actionId) {
      const kb = catalog.keybindings.get(options.actionId);
      view.mode = "keybindings";
      view.navView = "sources";
      view.selectedNavId = kb?.namespace ?? options.actionId.split(".")[0] ?? null;
      view.query = "";
      view.anchor = {kind: "keybinding", id: options.actionId, namespace: view.selectedNavId ?? undefined};
    }
    if (typeof options.query === "string") {
      view.query = options.query;
      view.activeMatchIndex = options.query.trim() ? 0 : -1;
    }
    if (options.drawer) {
      view.drawerOpen = options.drawer;
      if (options.drawer === "orphans") this.#refreshOrphans();
    }

    view.recordingTarget = null;
    view.keyCaptureSearch = false;
    this.#recordingError = null;
    this.#ensureValidSelection();
    this.#persistViewPreferences();
    this.#renderAll();
    this.#scrollToAnchor();
  }

  #ensureValidSelection() {
    const view = this.#requireView();
    const catalog = this.#requireCatalog();

    if (view.navView === "domains") {
      const valid = catalog.domains.some(d => d.id === view.selectedNavId);
      if (!valid) {
        const firstNonEmpty = catalog.domains.find(d =>
          view.mode === "settings"
            ? (d.settingIds.length + d.menuIds.length) > 0
            : d.keybindingIds.length > 0
        ) ?? catalog.domains[0];
        view.selectedNavId = firstNonEmpty?.id ?? null;
      }
      return;
    }

    if (view.navView === "ecosystems") {
      const allIds = new Set();
      for (const eco of catalog.ecosystems) {
        allIds.add(`eco:${eco.id}`);
        for (const member of eco.members) allIds.add(`src:${member.id}`);
      }
      if (!view.selectedNavId || !allIds.has(view.selectedNavId)) {
        const firstEco = catalog.ecosystems.find(e =>
          view.mode === "settings"
            ? (e.settingCount + e.menuCount) > 0
            : e.keybindingCount > 0
        ) ?? catalog.ecosystems[0];
        view.selectedNavId = firstEco ? `eco:${firstEco.id}` : null;
      }
      return;
    }

    if (view.navView === "sources") {
      const visibleSources = this.#getVisibleSources();
      const valid = visibleSources.some(s => s.id === view.selectedNavId);
      if (!valid) {
        view.selectedNavId = visibleSources[0]?.id ?? null;
      }
      return;
    }

    if (view.navView === "favorites") {
      const buckets = this.#getActiveBuckets();
      const valid = buckets.some(b => b.id === view.selectedNavId);
      if (!valid) {
        view.selectedNavId = buckets[0]?.id ?? null;
      }
    }
  }

  #persistViewPreferences() {
    if (!this.#view) return;
    const nextSelection = {
      ...this.#prefs.lastSelection,
      [this.#view.mode]: this.#view.selectedNavId
    };
    this.#prefs = {
      ...this.#prefs,
      lastMode: this.#view.mode,
      lastNavView: this.#view.navView,
      lastSelection: nextSelection,
      collapsedGroups: Array.from(this.#view.collapsedGroupIds),
      lastAnchor: this.#view.anchor,
      troubleshootMode: this.#view.troubleshootMode
    };
    void saveUserPreferences(this.#prefs);
  }

  /** @returns {import('../../types/config-lens.d.ts').SourceDirectoryEntry[]} */
  #getVisibleSources() {
    const catalog = this.#requireCatalog();
    const mode = this.#requireView().mode;
    return catalog.sourcesList.filter(src =>
      mode === "settings" ? src.totalVisibleSettingsMode > 0 : src.totalVisibleKeybindingsMode > 0
    );
  }

  /** @returns {import('../../types/config-lens.d.ts').FavoritesNavBucket[]} */
  #getActiveBuckets() {
    const catalog = this.#requireCatalog();
    const mode = this.#requireView().mode;
    return mode === "settings"
      ? catalog.favoritesBuckets.settings
      : catalog.favoritesBuckets.keybindings;
  }

  /**
   * Build draft keybinding overlay map for live conflict detection & reverse lookup.
   * @returns {Map<string, KeybindingCombo[]>}
   */
  #getDraftKeybindingsMap() {
    /** @type {Map<string, KeybindingCombo[]>} */
    const map = new Map();
    for (const [id, entry] of this.#plan.keybindings.entries()) {
      map.set(id, entry.afterValue);
    }
    return map;
  }

  /**
   * Compute live keybinding conflicts incorporating any staged keybinding drafts.
   */
  #getLiveConflicts() {
    const catalog = this.#requireCatalog();
    return detectKeybindingConflicts(catalog.keybindingsList, {
      draftBindings: this.#getDraftKeybindingsMap(),
      mac: this.#isMac
    });
  }

  /* -------------------------------------------------------------------------- */
  /*  Shell Construction & Global Keyboard Handling                             */
  /* -------------------------------------------------------------------------- */

  #buildShell() {
    const shell = el("div", "cl-shell");
    const topbar = el("header", "cl-topbar");
    const commandbar = el("div", "cl-commandbar");
    const workspace = el("div", "cl-workspace");
    const rail = el("aside", "cl-rail");
    const main = el("main", "cl-main");
    workspace.append(rail, main);
    const reloadBanner = el("div", "cl-post-reload-banner");
    reloadBanner.hidden = true;
    const footer = el("footer", "cl-footer");
    const drawerBackdrop = el("div", "cl-drawer-backdrop");
    drawerBackdrop.hidden = true;

    shell.append(topbar, commandbar, workspace, reloadBanner, footer, drawerBackdrop);

    this.#topbarEl = topbar;
    this.#commandbarEl = commandbar;
    this.#railEl = rail;
    this.#mainEl = main;
    this.#reloadBannerEl = reloadBanner;
    this.#footerEl = footer;
    this.#drawerBackdropEl = drawerBackdrop;

    drawerBackdrop.addEventListener("click", event => {
      if (event.target === drawerBackdrop) {
        this.#closeDrawer();
      }
    });

    return shell;
  }

  #attachGlobalEvents() {
    if (this.#boundKeydown) {
      document.removeEventListener("keydown", this.#boundKeydown, true);
    }
    this.#boundKeydown = event => this.#handleKeydown(event);
    document.addEventListener("keydown", this.#boundKeydown, true);
  }

  /**
   * Central keyboard handler:
   * - Recording / Key-Capture Reverse Lookup isolates `/` and `Esc` completely.
   * - Otherwise `/` focuses search, ArrowUp/ArrowDown cycles matches, and layered `Esc`
   *   closes drawer -> clears search (preserving anchor) -> lets Foundry close window.
   * @param {KeyboardEvent} event
   */
  #handleKeydown(event) {
    if (!this.rendered || !this.#shell) return;
    const view = this.#requireView();

    // 1. Keybinding Recording Mode — complete isolation of `/` and `Esc`!
    if (view.recordingTarget) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      if (event.key === "Escape" || event.code === "Escape") {
        view.recordingTarget = null;
        this.#recordingError = null;
        this.#renderMain();
        return;
      }

      const combo = normalizeRecordedCombo(event, {treatMetaAsControl: this.#isMac});
      if (!combo) return; // Ignore standalone modifier press while waiting for main key.
      this.#commitRecordedKeybinding(combo);
      return;
    }

    // 2. Key-Capture Reverse Lookup Mode — isolate `/` and `Esc`!
    if (view.keyCaptureSearch) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      if (event.key === "Escape" || event.code === "Escape") {
        view.keyCaptureSearch = false;
        this.#renderCommandbar();
        this.#renderMain();
        return;
      }

      const combo = normalizeRecordedCombo(event, {treatMetaAsControl: this.#isMac});
      if (!combo) return;

      const catalog = this.#requireCatalog();
      view.capturedSearchCombo = combo;
      view.keyCaptureSearch = false;
      this.#keyLookupResult = lookupKeybindingByCombo(catalog, combo, {
        draftBindings: this.#getDraftKeybindingsMap(),
        treatMetaAsControl: this.#isMac,
        mac: this.#isMac
      });
      this.#renderCommandbar();
      this.#renderMain();
      return;
    }

    // Ensure events outside our window (e.g. an open submenu or DialogV2) are not stolen.
    const activeEl = document.activeElement;
    const focusInsideApp = !activeEl || activeEl === document.body || this.element?.contains(activeEl);
    if (!focusInsideApp) return;

    // 3. `/` focuses search input when not typing in an editable control.
    if (event.key === "/" && !event.ctrlKey && !event.altKey && !event.metaKey && !isEditableTarget(event.target)) {
      event.preventDefault();
      event.stopPropagation();
      this.#searchInput?.focus();
      this.#searchInput?.select();
      return;
    }

    // 4. Arrow navigation across search matches.
    if (
      (event.key === "ArrowDown" || event.key === "ArrowUp") &&
      this.#lastSearchResult &&
      this.#lastSearchResult.items.length > 0 &&
      view.drawerOpen === "none"
    ) {
      const targetTag = event.target && "tagName" in event.target ? /** @type {HTMLElement} */ (event.target).tagName : "";
      if (targetTag !== "SELECT" && targetTag !== "TEXTAREA") {
        event.preventDefault();
        event.stopPropagation();
        this.#stepSearchMatch(event.key === "ArrowDown" ? 1 : -1);
        return;
      }
    }

    // 5. Layered Escape: close drawer -> clear key lookup -> clear search (preserve anchor) -> bubble to Foundry close.
    if (event.key === "Escape" || event.code === "Escape") {
      if (view.drawerOpen !== "none") {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.#closeDrawer();
        return;
      }
      if (view.capturedSearchCombo) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.#clearKeyLookup();
        return;
      }
      if (view.query.trim().length > 0) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        this.#clearSearchPreservingAnchor();
      }
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Full & Partial Rendering                                                  */
  /* -------------------------------------------------------------------------- */

  #renderAll() {
    this.#renderTopbar();
    this.#renderCommandbar();
    this.#renderRail();
    this.#renderMain();
    this.#renderReloadBanner();
    this.#renderFooter();
    this.#renderDrawer();
  }

  #renderTopbar() {
    if (!this.#topbarEl) return;
    const catalog = this.#requireCatalog();
    const view = this.#requireView();

    const switcher = el("div", "cl-mode-switcher");
    switcher.setAttribute("role", "tablist");
    switcher.setAttribute("aria-label", l("Mode.Label"));

    const settingsBtn = el("button", `cl-mode-btn${view.mode === "settings" ? " is-active" : ""}`);
    settingsBtn.type = "button";
    settingsBtn.dataset.action = "switch-mode";
    settingsBtn.dataset.mode = "settings";
    settingsBtn.setAttribute("role", "tab");
    settingsBtn.setAttribute("aria-selected", String(view.mode === "settings"));
    settingsBtn.append(
      ic("fa-solid fa-sliders"),
      el("span", "", l("Mode.Settings")),
      el("span", "cl-mode-btn__count", catalog.settingsList.length + catalog.menusList.length)
    );
    settingsBtn.addEventListener("click", () => this.#switchMode("settings"));

    const kbBtn = el("button", `cl-mode-btn${view.mode === "keybindings" ? " is-active" : ""}`);
    kbBtn.type = "button";
    kbBtn.dataset.action = "switch-mode";
    kbBtn.dataset.mode = "keybindings";
    kbBtn.setAttribute("role", "tab");
    kbBtn.setAttribute("aria-selected", String(view.mode === "keybindings"));
    kbBtn.append(
      ic("fa-solid fa-keyboard"),
      el("span", "", l("Mode.Keybindings")),
      el("span", "cl-mode-btn__count", catalog.keybindingsList.length)
    );
    kbBtn.addEventListener("click", () => this.#switchMode("keybindings"));

    switcher.append(settingsBtn, kbBtn);

    const tools = el("div", "cl-topbar__tools");

    const troubleshootBtn = btn({
      action: "toggle-troubleshoot",
      iconClass: "fa-solid fa-bug",
      label: l("Troubleshoot.Toggle"),
      className: `cl-btn${view.troubleshootMode ? " cl-btn--active" : " cl-btn--quiet"}`,
      tooltip: l("Troubleshoot.Tooltip"),
      pressed: view.troubleshootMode
    });
    troubleshootBtn.addEventListener("click", () => {
      view.troubleshootMode = !view.troubleshootMode;
      this.#persistViewPreferences();
      this.#renderTopbar();
      this.#renderMain();
    });
    tools.append(troubleshootBtn);

    if (view.mode === "keybindings") {
      const mouseBtn = btn({
        action: "open-mouse-drawer",
        iconClass: "fa-solid fa-computer-mouse",
        label: l("Footer.MouseRef"),
        className: `cl-btn${view.drawerOpen === "mouse" ? " cl-btn--active" : " cl-btn--quiet"}`
      });
      mouseBtn.addEventListener("click", () => this.#toggleDrawer("mouse"));
      tools.append(mouseBtn);
    }

    const snapshotsBtn = btn({
      action: "open-snapshots-drawer",
      iconClass: "fa-solid fa-box-archive",
      label: l("Footer.Snapshots"),
      className: `cl-btn${view.drawerOpen === "snapshots" ? " cl-btn--active" : " cl-btn--quiet"}`
    });
    snapshotsBtn.addEventListener("click", () => this.#toggleDrawer("snapshots"));
    tools.append(snapshotsBtn);

    const orphansBtn = btn({
      action: "open-orphans-drawer",
      iconClass: "fa-solid fa-broom",
      label: l("Footer.Orphans"),
      className: `cl-btn${view.drawerOpen === "orphans" ? " cl-btn--active" : " cl-btn--quiet"}`
    });
    orphansBtn.addEventListener("click", () => {
      if (view.drawerOpen !== "orphans") this.#refreshOrphans();
      this.#toggleDrawer("orphans");
    });
    tools.append(orphansBtn);

    this.#topbarEl.replaceChildren(switcher, tools);
  }

  #renderCommandbar() {
    if (!this.#commandbarEl) return;
    const catalog = this.#requireCatalog();
    const view = this.#requireView();

    // Preserve focus & caret if search input is currently focused.
    const prevInput = this.#searchInput;
    const hadSearchFocus = Boolean(prevInput && document.activeElement === prevInput);
    const selStart = hadSearchFocus && prevInput ? prevInput.selectionStart : null;
    const selEnd = hadSearchFocus && prevInput ? prevInput.selectionEnd : null;

    const topRow = el("div", "cl-commandbar__row");

    // Search box
    const searchWrap = el("label", `cl-search${view.keyCaptureSearch ? " is-recording" : ""}`);
    searchWrap.append(ic("fa-solid fa-magnifying-glass"));
    const input = el("input");
    input.type = "search";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.value = view.query;
    input.placeholder = view.keyCaptureSearch
      ? l("Search.KeyCaptureActive")
      : (view.mode === "keybindings" ? l("Search.PlaceholderKeybindings") : l("Search.Placeholder"));
    input.setAttribute("aria-label", l("Search.Label"));
    input.addEventListener("input", () => {
      view.query = input.value;
      view.activeMatchIndex = view.query.trim() ? 0 : -1;
      view.capturedSearchCombo = null;
      this.#keyLookupResult = null;
      this.#renderMain();
      this.#syncSearchNavChrome();
    });
    this.#searchInput = input;

    const kbdHint = el("kbd", "cl-kbd", "/");
    kbdHint.hidden = Boolean(view.query);

    const clearBtn = el("button", "cl-search__clear");
    clearBtn.type = "button";
    clearBtn.dataset.action = "clear-search";
    clearBtn.hidden = !view.query;
    setTooltip(clearBtn, l("Search.Clear"));
    clearBtn.setAttribute("aria-label", l("Search.Clear"));
    clearBtn.append(ic("fa-solid fa-xmark"));
    clearBtn.addEventListener("click", () => this.#clearSearchPreservingAnchor());

    searchWrap.append(input, kbdHint, clearBtn);
    topRow.append(searchWrap);

    // Match Up/Down navigation controls
    const searchNav = el("div", "cl-search-nav");
    searchNav.dataset.role = "search-nav";
    const totalMatches = this.#lastSearchResult?.items.length ?? 0;
    searchNav.hidden = !(view.query.trim().length > 0 && totalMatches > 0);
    const posSpan = el("span", "cl-search-nav__pos", totalMatches ? `${Math.max(1, view.activeMatchIndex + 1)} / ${totalMatches}` : "");
    posSpan.dataset.role = "search-nav-pos";
    const prevBtn = btn({
      action: "search-prev",
      iconClass: "fa-solid fa-chevron-up",
      className: "cl-btn cl-btn--icon cl-btn--xs",
      tooltip: l("Search.JumpPrev")
    });
    prevBtn.addEventListener("click", () => this.#stepSearchMatch(-1));
    const nextBtn = btn({
      action: "search-next",
      iconClass: "fa-solid fa-chevron-down",
      className: "cl-btn cl-btn--icon cl-btn--xs",
      tooltip: l("Search.JumpNext")
    });
    nextBtn.addEventListener("click", () => this.#stepSearchMatch(1));
    searchNav.append(posSpan, prevBtn, nextBtn);
    topRow.append(searchNav);

    // One-click Key-Capture Reverse Lookup button
    const keyCaptureBtn = btn({
      action: "toggle-key-capture-search",
      iconClass: "fa-solid fa-keyboard",
      label: view.keyCaptureSearch ? l("Search.KeyCaptureActive") : l("Search.KeyCaptureToggle"),
      className: `cl-btn${view.keyCaptureSearch || view.capturedSearchCombo ? " cl-btn--active" : ""}`,
      tooltip: l("Search.KeyCapturePrompt"),
      pressed: view.keyCaptureSearch
    });
    keyCaptureBtn.addEventListener("click", () => {
      view.recordingTarget = null;
      this.#recordingError = null;
      view.keyCaptureSearch = !view.keyCaptureSearch;
      if (view.keyCaptureSearch) {
        view.capturedSearchCombo = null;
        this.#keyLookupResult = null;
      }
      this.#renderCommandbar();
      this.#renderMain();
    });
    topRow.append(keyCaptureBtn);

    // Filter chips row
    const chipsRow = el("div", "cl-chips");
    if (view.mode === "settings") {
      const f = view.settingsFilter;
      /** @type {Array<{ scope: SettingScope, label: string, cls: string }>} */
      const scopeSpecs = [
        ...(catalog.isGM ? [{scope: /** @type {SettingScope} */ ("world"), label: l("Filter.ScopeWorld"), cls: "cl-chip--world"}] : []),
        {scope: /** @type {SettingScope} */ ("user"), label: l("Filter.ScopeUser"), cls: "cl-chip--user"},
        {scope: /** @type {SettingScope} */ ("client"), label: l("Filter.ScopeClient"), cls: "cl-chip--client"}
      ];
      for (const spec of scopeSpecs) {
        const active = f.scopes.includes(spec.scope);
        const chip = el("button", `cl-chip ${spec.cls}${active ? " is-active" : ""}`, spec.label);
        chip.type = "button";
        chip.dataset.filterScope = spec.scope;
        chip.setAttribute("aria-pressed", String(active));
        chip.addEventListener("click", () => {
          const next = new Set(f.scopes);
          if (next.has(spec.scope)) next.delete(spec.scope);
          else next.add(spec.scope);
          f.scopes = Array.from(next);
          this.#renderCommandbar();
          this.#renderMain();
        });
        chipsRow.append(chip);
      }

      chipsRow.append(el("span", "cl-chip-sep"));

      /** @type {Array<{ key: "modifiedOnly" | "starredOnly" | "reloadOnly" | "menusOnly" | "playerVisibleOnly", label: string, gmOnly?: boolean }>} */
      const toggles = [
        {key: "modifiedOnly", label: l("Filter.ModifiedOnly")},
        {key: "starredOnly", label: l("Filter.StarredOnly")},
        {key: "reloadOnly", label: l("Filter.ReloadOnly")},
        {key: "menusOnly", label: l("Filter.MenusOnly")},
        {key: "playerVisibleOnly", label: l("Filter.PlayerVisibleOnly"), gmOnly: true}
      ];
      for (const spec of toggles) {
        if (spec.gmOnly && !catalog.isGM) continue;
        const active = Boolean(f[spec.key]);
        const chip = el("button", `cl-chip${active ? " is-active" : ""}`, spec.label);
        chip.type = "button";
        chip.dataset.filterFlag = spec.key;
        chip.setAttribute("aria-pressed", String(active));
        chip.addEventListener("click", () => {
          f[spec.key] = !f[spec.key];
          this.#renderCommandbar();
          this.#renderMain();
        });
        chipsRow.append(chip);
      }

      if (hasActiveSettingsFilter(f)) {
        const resetBtn = btn({
          action: "reset-filters",
          label: l("Filter.ResetFilters"),
          className: "cl-btn cl-btn--quiet cl-btn--xs"
        });
        resetBtn.addEventListener("click", () => {
          view.settingsFilter = createDefaultSettingsFilter();
          this.#renderCommandbar();
          this.#renderMain();
        });
        chipsRow.append(resetBtn);
      }
    } else {
      const f = view.keybindingsFilter;
      /** @type {Array<{ key: "conflictsOnly" | "modifiedOnly" | "unboundOnly" | "hasUneditableOnly" | "starredOnly", label: string, danger?: boolean }>} */
      const toggles = [
        {key: "conflictsOnly", label: l("Filter.ConflictsOnly"), danger: true},
        {key: "modifiedOnly", label: l("Filter.ModifiedOnly")},
        {key: "unboundOnly", label: l("Filter.UnboundOnly")},
        {key: "hasUneditableOnly", label: l("Filter.HasUneditableOnly")},
        {key: "starredOnly", label: l("Filter.StarredOnly")}
      ];
      for (const spec of toggles) {
        const active = Boolean(f[spec.key]);
        const chip = el("button", `cl-chip${spec.danger ? " cl-chip--danger" : ""}${active ? " is-active" : ""}`, spec.label);
        chip.type = "button";
        chip.dataset.filterFlag = spec.key;
        chip.setAttribute("aria-pressed", String(active));
        chip.addEventListener("click", () => {
          f[spec.key] = !f[spec.key];
          this.#renderCommandbar();
          this.#renderMain();
        });
        chipsRow.append(chip);
      }

      if (hasActiveKeybindingsFilter(f)) {
        const resetBtn = btn({
          action: "reset-filters",
          label: l("Filter.ResetFilters"),
          className: "cl-btn cl-btn--quiet cl-btn--xs"
        });
        resetBtn.addEventListener("click", () => {
          view.keybindingsFilter = createDefaultKeybindingsFilter();
          this.#renderCommandbar();
          this.#renderMain();
        });
        chipsRow.append(resetBtn);
      }
    }

    this.#commandbarEl.replaceChildren(topRow, chipsRow);

    if (hadSearchFocus && this.#searchInput) {
      this.#searchInput.focus();
      if (selStart !== null && selEnd !== null) {
        try {
          this.#searchInput.setSelectionRange(selStart, selEnd);
        } catch {
          // Ignore selection range errors on search inputs in some engines.
        }
      }
    }
  }

  #syncSearchNavChrome() {
    if (!this.#commandbarEl) return;
    const view = this.#requireView();
    const kbd = /** @type {HTMLElement | null} */ (this.#commandbarEl.querySelector(".cl-kbd"));
    const clear = /** @type {HTMLElement | null} */ (this.#commandbarEl.querySelector(".cl-search__clear"));
    const nav = /** @type {HTMLElement | null} */ (this.#commandbarEl.querySelector('[data-role="search-nav"]'));
    const pos = /** @type {HTMLElement | null} */ (this.#commandbarEl.querySelector('[data-role="search-nav-pos"]'));
    if (kbd) kbd.hidden = Boolean(view.query);
    if (clear) clear.hidden = !view.query;
    const total = this.#lastSearchResult?.items.length ?? 0;
    if (nav) nav.hidden = !(view.query.trim().length > 0 && total > 0);
    if (pos) pos.textContent = total ? `${Math.max(1, view.activeMatchIndex + 1)} / ${total}` : "";
  }

  /* -------------------------------------------------------------------------- */
  /*  Left Navigation Rail (4 Views)                                            */
  /* -------------------------------------------------------------------------- */

  #renderRail() {
    if (!this.#railEl) return;
    const catalog = this.#requireCatalog();
    const view = this.#requireView();

    const tabs = el("nav", "cl-nav-tabs");
    tabs.setAttribute("aria-label", l("Nav.Label"));
    /** @type {Array<{ id: NavView, label: string, icon: string }>} */
    const tabSpecs = [
      {id: "domains", label: l("Nav.Domains"), icon: "fa-solid fa-layer-group"},
      {id: "ecosystems", label: l("Nav.Ecosystems"), icon: "fa-solid fa-diagram-project"},
      {id: "sources", label: l("Nav.Sources"), icon: "fa-solid fa-cubes"},
      {id: "favorites", label: l("Nav.Favorites"), icon: "fa-solid fa-star"}
    ];
    for (const spec of tabSpecs) {
      const tab = el("button", `cl-nav-tab${view.navView === spec.id ? " is-active" : ""}`);
      tab.type = "button";
      tab.dataset.navView = spec.id;
      tab.setAttribute("aria-pressed", String(view.navView === spec.id));
      tab.append(ic(spec.icon), el("span", "", spec.label));
      tab.addEventListener("click", () => {
        view.navView = spec.id;
        this.#ensureValidSelection();
        this.#persistViewPreferences();
        this.#renderRail();
        this.#renderMain();
      });
      tabs.append(tab);
    }

    const body = el("div", "cl-rail__body");
    const liveConflicts = this.#getLiveConflicts();

    if (view.navView === "domains") {
      const builtins = catalog.domains.filter(d => !d.isCustom);
      for (const domain of builtins) {
        const count = view.mode === "settings"
          ? domain.settingIds.length + domain.menuIds.length
          : domain.keybindingIds.length;
        const modCount = view.mode === "settings" ? domain.modifiedSettingCount : domain.modifiedKeybindingCount;
        const conflictCount = view.mode === "keybindings"
          ? domain.keybindingIds.filter(id => (liveConflicts.conflictKeysByAction.get(id)?.length ?? 0) > 0).length
          : 0;
        body.append(this.#buildNavItem({
          id: domain.id,
          label: domainTitle(domain),
          icon: domain.icon || "fa-solid fa-folder",
          count,
          modCount,
          conflictCount,
          active: view.selectedNavId === domain.id,
          onClick: () => this.#selectNav(domain.id, {kind: "domain", id: domain.id})
        }));
      }

      // Custom groups header + create button
      const customHead = el("div", "cl-rail__section-title");
      customHead.append(el("span", "", l("CustomGroup.Title")));
      const addGroupBtn = btn({
        action: "create-custom-group",
        iconClass: "fa-solid fa-plus",
        label: l("CustomGroup.Add"),
        className: "cl-btn cl-btn--quiet cl-btn--xs"
      });
      addGroupBtn.addEventListener("click", () => {
        void this.#promptCreateCustomGroup();
      });
      customHead.append(addGroupBtn);
      body.append(customHead);

      const customs = catalog.domains.filter(d => d.isCustom);
      for (const cg of customs) {
        const count = view.mode === "settings"
          ? cg.settingIds.length + cg.menuIds.length
          : cg.keybindingIds.length;
        body.append(this.#buildNavItem({
          id: cg.id,
          label: cg.label,
          icon: "fa-solid fa-folder-bookmark",
          count,
          modCount: view.mode === "settings" ? cg.modifiedSettingCount : cg.modifiedKeybindingCount,
          conflictCount: 0,
          active: view.selectedNavId === cg.id,
          onClick: () => this.#selectNav(cg.id, {kind: "domain", id: cg.id})
        }));
      }
    } else if (view.navView === "ecosystems") {
      // Collapse / Expand all control
      const ecoBar = el("div", "cl-rail__section-title");
      const allCollapsed = catalog.ecosystems.length > 0 && catalog.ecosystems.every(e => view.collapsedGroupIds.has(e.id));
      const toggleAll = btn({
        action: "toggle-all-ecosystems",
        label: allCollapsed ? l("Nav.ExpandAll") : l("Nav.CollapseAll"),
        className: "cl-btn cl-btn--quiet cl-btn--xs"
      });
      toggleAll.addEventListener("click", () => {
        if (allCollapsed) view.collapsedGroupIds.clear();
        else for (const eco of catalog.ecosystems) view.collapsedGroupIds.add(eco.id);
        this.#persistViewPreferences();
        this.#renderRail();
      });
      ecoBar.append(el("span", "", l("Nav.Ecosystems")), toggleAll);
      body.append(ecoBar);

      for (const eco of catalog.ecosystems) {
        const count = view.mode === "settings" ? eco.settingCount + eco.menuCount : eco.keybindingCount;
        if (count === 0) continue;
        const collapsed = view.collapsedGroupIds.has(eco.id);
        const ecoKey = `eco:${eco.id}`;
        const wrap = el("div", "cl-eco-group");
        const head = el("div", "cl-eco-group__head");
        const expBtn = el("button", "cl-eco-group__toggle");
        expBtn.type = "button";
        expBtn.dataset.action = "toggle-ecosystem";
        expBtn.dataset.ecoId = eco.id;
        expBtn.append(ic(collapsed ? "fa-solid fa-caret-right" : "fa-solid fa-caret-down"));
        expBtn.addEventListener("click", () => {
          if (view.collapsedGroupIds.has(eco.id)) view.collapsedGroupIds.delete(eco.id);
          else view.collapsedGroupIds.add(eco.id);
          this.#persistViewPreferences();
          this.#renderRail();
        });

        const ecoLabel = ecosystemLabel(eco);

        const ecoNavItem = this.#buildNavItem({
          id: ecoKey,
          label: ecoLabel,
          icon: eco.kind === "ecosystem" ? "fa-solid fa-diagram-project" : (eco.kind === "library" ? "fa-solid fa-book" : "fa-solid fa-cubes"),
          count,
          modCount: view.mode === "settings" ? eco.modifiedSettingCount : eco.modifiedKeybindingCount,
          conflictCount: view.mode === "keybindings" ? eco.conflictCount : 0,
          active: view.selectedNavId === ecoKey,
          onClick: () => this.#selectNav(ecoKey, null)
        });
        head.append(expBtn, ecoNavItem);
        wrap.append(head);

        const membersBox = el("div", "cl-eco-members");
        membersBox.hidden = collapsed;
        for (const member of eco.members) {
          const mCount = view.mode === "settings" ? member.settingCount + member.menuCount : member.keybindingCount;
          if (mCount === 0) continue;
          const memberKey = `src:${member.id}`;
          const memberBtn = this.#buildNavItem({
            id: memberKey,
            label: member.title,
            icon: member.depth > 0 ? "fa-solid fa-plug" : "fa-solid fa-cube",
            count: mCount,
            modCount: view.mode === "settings" ? member.modifiedSettingCount : member.modifiedKeybindingCount,
            conflictCount: view.mode === "keybindings" ? member.conflictCount : 0,
            active: view.selectedNavId === memberKey,
            onClick: () => this.#selectNav(memberKey, {kind: "source", id: member.id, namespace: member.id})
          });
          memberBtn.classList.add("cl-nav-item--nested");
          memberBtn.style.setProperty("--depth", String(Math.min(3, member.depth)));
          membersBox.append(memberBtn);
        }
        wrap.append(membersBox);
        body.append(wrap);
      }
    } else if (view.navView === "sources") {
      const visible = this.#getVisibleSources();
      const hiddenCount = Math.max(0, catalog.sourcesList.length - visible.length);
      for (const src of visible) {
        const count = view.mode === "settings" ? src.totalVisibleSettingsMode : src.totalVisibleKeybindingsMode;
        const modCount = view.mode === "settings" ? src.modifiedSettingCount : src.modifiedKeybindingCount;
        const conflictCount = view.mode === "keybindings"
          ? catalog.keybindingsList.filter(kb => kb.namespace === src.id && (liveConflicts.conflictKeysByAction.get(kb.id)?.length ?? 0) > 0).length
          : 0;
        const label = src.kind === "core" ? l("Source.Core") : src.title;
        body.append(this.#buildNavItem({
          id: src.id,
          label,
          icon: src.kind === "core" ? "fa-solid fa-gear" : (src.kind === "system" ? "fa-solid fa-dragon" : "fa-solid fa-cube"),
          count,
          modCount,
          conflictCount,
          active: view.selectedNavId === src.id,
          onClick: () => this.#selectNav(src.id, {kind: "source", id: src.id, namespace: src.id})
        }));
      }
      if (hiddenCount > 0) {
        const note = el("div", "cl-rail__section-title", t("Nav.HiddenEmpty", {count: hiddenCount}));
        body.append(note);
      }
    } else {
      const buckets = this.#getActiveBuckets();
      for (const bucket of buckets) {
        let count = bucket.count;
        if (bucket.id === "conflicts") {
          count = catalog.keybindingsList.filter(kb => (liveConflicts.conflictKeysByAction.get(kb.id)?.length ?? 0) > 0).length;
        }
        body.append(this.#buildNavItem({
          id: bucket.id,
          label: l(bucket.labelKey),
          icon: bucket.icon || "fa-solid fa-star",
          count,
          modCount: 0,
          conflictCount: bucket.id === "conflicts" ? count : 0,
          hideTotalCount: bucket.id === "conflicts",
          active: view.selectedNavId === bucket.id,
          onClick: () => this.#selectNav(bucket.id, null)
        }));
      }
    }

    this.#railEl.replaceChildren(tabs, body);
  }

  /**
   * @param {{
   *   id: string,
   *   label: string,
   *   icon: string,
   *   count: number,
   *   modCount: number,
   *   conflictCount: number,
   *   hideTotalCount?: boolean,
   *   active: boolean,
   *   onClick: () => void
   * }} spec
   * @returns {HTMLButtonElement}
   */
  #buildNavItem(spec) {
    const item = el("button", `cl-nav-item${spec.active ? " is-active" : ""}`);
    item.type = "button";
    item.dataset.navId = spec.id;
    item.append(
      ic(`cl-nav-item__icon ${spec.icon}`),
      el("span", "cl-nav-item__label", spec.label)
    );
    const badges = el("span", "cl-nav-item__badges");
    if (spec.conflictCount > 0) {
      badges.append(el("span", "cl-pill-count cl-pill-count--conflict", spec.conflictCount));
    }
    if (spec.modCount > 0) {
      badges.append(el("span", "cl-pill-count cl-pill-count--mod", spec.modCount));
    }
    if (!spec.hideTotalCount || (spec.conflictCount === 0 && spec.modCount === 0)) {
      badges.append(el("span", "cl-pill-count", spec.count));
    }
    item.append(badges);
    item.addEventListener("click", spec.onClick);
    return item;
  }

  /**
   * @param {string} navId
   * @param {WorkbenchAnchor | null} anchor
   */
  #selectNav(navId, anchor) {
    const view = this.#requireView();
    view.selectedNavId = navId;
    if (anchor) view.anchor = anchor;
    // Selecting a nav item exits search query if user was inspecting search results.
    if (view.query.trim()) {
      view.query = "";
      view.activeMatchIndex = -1;
      this.#lastSearchResult = null;
      this.#renderCommandbar();
    }
    this.#persistViewPreferences();
    this.#renderRail();
    this.#renderMain();
  }

  /* -------------------------------------------------------------------------- */
  /*  Main Content Pane                                                         */
  /* -------------------------------------------------------------------------- */

  #renderMain() {
    if (!this.#mainEl) return;
    const catalog = this.#requireCatalog();
    const view = this.#requireView();
    const liveConflicts = this.#getLiveConflicts();
    /** @type {HTMLElement[]} */
    const nodes = [];

    // 1. Key-Capture Reverse Lookup active or showing captured results
    if (view.keyCaptureSearch || view.capturedSearchCombo) {
      nodes.push(this.#buildKeyLookupPanel());
      if (view.capturedSearchCombo && this.#keyLookupResult) {
        if (!this.#keyLookupResult.matches.length) {
          nodes.push(this.#buildEmptyState(
            "fa-solid fa-keyboard",
            t("Search.KeyCaptureNoMatch", {combo: this.#keyLookupResult.displayCombo})
          ));
        } else {
          const list = el("div", "cl-list");
          for (const participant of this.#keyLookupResult.matches) {
            const kb = catalog.keybindings.get(participant.actionId);
            if (kb) {
              list.append(this.#buildKeybindingRow(kb, liveConflicts, {
                showSource: true,
                showLocate: true,
                rankBadge: participant.rank
              }));
            }
          }
          nodes.push(list);
        }
        this.#mainEl.replaceChildren(...nodes);
        return;
      }
    }

    // 2. Global Text Search OR active filter chips with global search
    const hasQuery = view.query.trim().length > 0;
    const hasFilter = view.mode === "settings"
      ? hasActiveSettingsFilter(view.settingsFilter)
      : hasActiveKeybindingsFilter(view.keybindingsFilter);

    if (hasQuery) {
      const searchRes = searchCatalog(catalog, {
        mode: view.mode,
        query: view.query,
        settingsFilter: view.settingsFilter,
        keybindingsFilter: view.keybindingsFilter,
        groupBy: view.navView === "domains" ? "domain" : "source"
      });
      this.#lastSearchResult = searchRes;
      if (view.activeMatchIndex >= searchRes.items.length) {
        view.activeMatchIndex = searchRes.items.length > 0 ? 0 : -1;
      }
      this.#syncSearchNavChrome();
      nodes.push(this.#buildSearchBanner(searchRes));

      if (!searchRes.items.length) {
        const empty = this.#buildEmptyState("fa-solid fa-magnifying-glass", l("Search.NoResults"));
        if (hasFilter) {
          const clr = btn({label: l("Search.ClearFilters"), className: "cl-btn"});
          clr.addEventListener("click", () => {
            view.settingsFilter = createDefaultSettingsFilter();
            view.keybindingsFilter = createDefaultKeybindingsFilter();
            this.#renderCommandbar();
            this.#renderMain();
          });
          empty.append(clr);
        }
        nodes.push(empty);
      } else {
        const list = el("div", "cl-list");
        searchRes.items.forEach((item, idx) => {
          const isActiveMatch = idx === view.activeMatchIndex;
          if (item.kind === "menu") {
            const card = this.#buildMenuCard(/** @type {MenuRecord} */ (item.record), {
              searchItem: item,
              showSource: true,
              showLocate: true
            });
            if (isActiveMatch) card.classList.add("is-match-active");
            list.append(card);
          } else if (item.kind === "setting") {
            const row = this.#buildSettingRow(/** @type {SettingRecord} */ (item.record), {
              searchItem: item,
              showSource: true,
              showLocate: true
            });
            if (isActiveMatch) row.classList.add("is-match-active");
            list.append(row);
          } else {
            const row = this.#buildKeybindingRow(/** @type {KeybindingRecord} */ (item.record), liveConflicts, {
              searchItem: item,
              showSource: true,
              showLocate: true
            });
            if (isActiveMatch) row.classList.add("is-match-active");
            list.append(row);
          }
        });
        nodes.push(list);
      }

      this.#mainEl.replaceChildren(...nodes);
      return;
    }

    this.#lastSearchResult = null;
    this.#syncSearchNavChrome();

    // 3. Special "Recent Changes" bucket in Favorites & Status view
    if (view.navView === "favorites" && view.selectedNavId === "recent") {
      nodes.push(this.#buildRecentChangesView());
      this.#mainEl.replaceChildren(...nodes);
      return;
    }

    // 4. Standard Nav View Content (Domains, Ecosystems, Sources, Favorites buckets)
    const section = this.#resolveNavSection(liveConflicts);
    nodes.push(this.#buildSectionHeader(section));

    if (view.mode === "settings") {
      // Apply active settings filter chips
      let menus = section.menus;
      let settings = section.settings;
      if (hasFilter) {
        menus = menus.filter(m => matchesSettingsFilter(m, view.settingsFilter));
        settings = settings.filter(s => matchesSettingsFilter(s, view.settingsFilter));
        // If current narrow nav section has 0 matches under active filter chips, fall back to global matches.
        if (menus.length === 0 && settings.length === 0) {
          const globalRes = searchCatalog(catalog, {
            mode: "settings",
            query: "",
            settingsFilter: view.settingsFilter
          });
          menus = globalRes.items.filter(i => i.kind === "menu").map(i => /** @type {MenuRecord} */ (i.record));
          settings = globalRes.items.filter(i => i.kind === "setting").map(i => /** @type {SettingRecord} */ (i.record));
          section.showSourceBadges = true;
        }
      }

      // Prominent Submenu Cards section
      if (menus.length > 0) {
        const menuBlock = el("section", "cl-section-block");
        const head = el("div", "cl-section-block__head");
        head.append(el("h4", "cl-section-block__title", `${l("Menu.SectionTitle")} (${menus.length})`));
        const grid = el("div", "cl-menus-grid");
        for (const menu of menus) {
          grid.append(this.#buildMenuCard(menu, {
            showSource: section.showSourceBadges,
            showLocate: section.showSourceBadges
          }));
        }
        menuBlock.append(head, grid);
        nodes.push(menuBlock);
      }

      // Settings rows
      if (settings.length > 0) {
        const list = el("div", "cl-list");
        for (const setting of settings) {
          list.append(this.#buildSettingRow(setting, {
            showSource: section.showSourceBadges,
            showLocate: section.showSourceBadges
          }));
        }
        nodes.push(list);
      } else if (menus.length === 0) {
        nodes.push(this.#buildEmptyState(
          "fa-solid fa-sliders",
          section.isCustomGroup ? l("CustomGroup.Empty") : l("Setting.NoSettings")
        ));
      }

      // Collapsible Per-Module Keybindings section inside single-source view (DESIGN.md §3)
      if (section.sourceModuleId && !view.settingsFilter.menusOnly) {
        const modKbs = catalog.keybindingsList.filter(kb => kb.namespace === section.sourceModuleId);
        if (modKbs.length > 0) {
          nodes.push(this.#buildEmbeddedModuleKeybindings(section.sourceModuleId, modKbs, liveConflicts));
        }
      }
    } else {
      // Keybindings Mode
      let kbs = section.keybindings;
      if (hasFilter) {
        // Use live conflicts when filtering conflictsOnly!
        const kbMatchesFilter = /** @param {KeybindingRecord} kb */ kb => {
          const eff = getEffectiveKeybindings(this.#plan, kb);
          const hasLiveConflict = (liveConflicts.conflictKeysByAction.get(kb.id)?.length ?? 0) > 0;
          /** @type {KeybindingRecord} */
          const overlaid = {
            ...kb,
            hasConflict: hasLiveConflict,
            isUnbound: kb.uneditable.length === 0 && eff.length === 0,
            isModified: kb.isModified || this.#plan.keybindings.has(kb.id)
          };
          return matchesKeybindingsFilter(overlaid, view.keybindingsFilter);
        };
        kbs = kbs.filter(kbMatchesFilter);
        if (kbs.length === 0) {
          kbs = catalog.keybindingsList.filter(kbMatchesFilter);
          section.showSourceBadges = true;
        }
      }

      if (kbs.length > 0) {
        const list = el("div", "cl-list");
        for (const kb of kbs) {
          list.append(this.#buildKeybindingRow(kb, liveConflicts, {
            showSource: section.showSourceBadges,
            showLocate: section.showSourceBadges
          }));
        }
        nodes.push(list);
      } else {
        nodes.push(this.#buildEmptyState("fa-solid fa-keyboard", l("Keybinding.NoKeybindings")));
      }
    }

    this.#mainEl.replaceChildren(...nodes);
  }

  /**
   * Resolve the settings, menus, and keybindings belonging to the currently selected nav item.
   * @param {ReturnType<typeof detectKeybindingConflicts>} liveConflicts
   */
  #resolveNavSection(liveConflicts) {
    const catalog = this.#requireCatalog();
    const view = this.#requireView();

    /** @type {{
     *   title: string,
     *   subtitle: string,
     *   settings: SettingRecord[],
     *   menus: MenuRecord[],
     *   keybindings: KeybindingRecord[],
     *   showSourceBadges: boolean,
     *   sourceModuleId: string | null,
     *   domainId: string | null,
     *   isCustomGroup: boolean,
     *   customGroupId: string | null
     * }} */
    const result = {
      title: l("Title"),
      subtitle: "",
      settings: [],
      menus: [],
      keybindings: [],
      showSourceBadges: true,
      sourceModuleId: null,
      domainId: null,
      isCustomGroup: false,
      customGroupId: null
    };

    if (view.navView === "domains") {
      const domain = catalog.domains.find(d => d.id === view.selectedNavId) ?? catalog.domains[0];
      if (!domain) return result;
      result.title = domainTitle(domain);
      result.domainId = domain.id;
      result.isCustomGroup = domain.isCustom;
      result.customGroupId = domain.isCustom ? domain.id : null;
      result.settings = domain.settingIds.map(id => catalog.settings.get(id)).filter(/** @returns {x is SettingRecord} */ x => Boolean(x));
      result.menus = domain.menuIds.map(id => catalog.menus.get(id)).filter(/** @returns {x is MenuRecord} */ x => Boolean(x));
      result.keybindings = domain.keybindingIds.map(id => catalog.keybindings.get(id)).filter(/** @returns {x is KeybindingRecord} */ x => Boolean(x));
      result.subtitle = view.mode === "settings"
        ? `${t("Source.SettingsCount", {count: result.settings.length})} · ${t("Source.MenusCount", {count: result.menus.length})}`
        : t("Source.KeybindingsCount", {count: result.keybindings.length});
      return result;
    }

    if (view.navView === "ecosystems") {
      const sel = view.selectedNavId ?? "";
      if (sel.startsWith("src:")) {
        const modId = sel.slice(4);
        const src = catalog.sources.get(modId);
        result.title = src ? (src.kind === "core" ? l("Source.Core") : src.title) : modId;
        result.sourceModuleId = modId;
        result.showSourceBadges = false;
        result.settings = catalog.settingsList.filter(s => s.namespace === modId);
        result.menus = catalog.menusList.filter(m => m.namespace === modId);
        result.keybindings = catalog.keybindingsList.filter(kb => kb.namespace === modId);
        result.subtitle = src?.version ? `v${src.version}` : modId;
        return result;
      }
      const ecoId = sel.startsWith("eco:") ? sel.slice(4) : sel;
      const eco = catalog.ecosystems.find(e => e.id === ecoId) ?? catalog.ecosystems[0];
      if (!eco) return result;
      const memberIds = new Set(eco.members.map(m => m.id));
      result.title = ecosystemLabel(eco);
      result.subtitle = t("Ecosystem.Extensions", {count: eco.members.length});
      result.settings = catalog.settingsList.filter(s => memberIds.has(s.namespace));
      result.menus = catalog.menusList.filter(m => memberIds.has(m.namespace));
      result.keybindings = catalog.keybindingsList.filter(kb => memberIds.has(kb.namespace));
      if (eco.members.length === 1) {
        result.sourceModuleId = eco.members[0].id;
        result.showSourceBadges = false;
      }
      return result;
    }

    if (view.navView === "sources") {
      const modId = view.selectedNavId ?? "";
      const src = catalog.sources.get(modId);
      result.title = src ? (src.kind === "core" ? l("Source.Core") : src.title) : modId;
      result.sourceModuleId = modId || null;
      result.showSourceBadges = false;
      result.settings = catalog.settingsList.filter(s => s.namespace === modId);
      result.menus = catalog.menusList.filter(m => m.namespace === modId);
      result.keybindings = catalog.keybindingsList.filter(kb => kb.namespace === modId);
      const parts = [];
      if (src?.version) parts.push(`v${src.version}`);
      parts.push(t("Source.SettingsCount", {count: result.settings.length}));
      if (result.menus.length) parts.push(t("Source.MenusCount", {count: result.menus.length}));
      if (result.keybindings.length) parts.push(t("Source.KeybindingsCount", {count: result.keybindings.length}));
      result.subtitle = parts.join(" · ");
      return result;
    }

    // Favorites & Status buckets
    const bucketId = view.selectedNavId ?? "starred";
    const bucket = this.#getActiveBuckets().find(b => b.id === bucketId);
    result.title = bucket ? l(bucket.labelKey) : l("Nav.Favorites");
    if (view.mode === "settings") {
      if (bucketId === "starred") {
        result.settings = catalog.settingsList.filter(s => s.starred);
        result.menus = catalog.menusList.filter(m => m.starred);
      } else if (bucketId === "modified") {
        result.settings = catalog.settingsList.filter(s => s.isModified || this.#plan.settings.has(s.id));
      } else if (bucketId === "reload") {
        result.settings = catalog.settingsList.filter(s => s.requiresReload);
      }
    } else {
      if (bucketId === "conflicts") {
        result.keybindings = catalog.keybindingsList.filter(kb => (liveConflicts.conflictKeysByAction.get(kb.id)?.length ?? 0) > 0);
      } else if (bucketId === "modified") {
        result.keybindings = catalog.keybindingsList.filter(kb => kb.isModified || this.#plan.keybindings.has(kb.id));
      } else if (bucketId === "starred") {
        result.keybindings = catalog.keybindingsList.filter(kb => kb.starred);
      }
    }
    return result;
  }

  /**
   * @param {{
   *   title: string,
   *   subtitle: string,
   *   settings: SettingRecord[],
   *   menus: MenuRecord[],
   *   keybindings: KeybindingRecord[],
   *   showSourceBadges: boolean,
   *   sourceModuleId: string | null,
   *   domainId: string | null,
   *   isCustomGroup: boolean,
   *   customGroupId: string | null
   * }} section
   */
  #buildSectionHeader(section) {
    const header = el("div", "cl-view-header");
    const titles = el("div", "cl-view-header__titles");
    titles.append(el("h3", "cl-view-header__title", section.title));
    if (section.subtitle) {
      titles.append(el("div", "cl-view-header__sub", section.subtitle));
    }

    const actions = el("div", "cl-view-header__actions");
    const siblings = getSiblingIntegrations();

    // Custom group management actions (rename / delete)
    if (section.isCustomGroup && section.customGroupId) {
      const groupId = section.customGroupId;
      const renameBtn = btn({
        action: "rename-custom-group",
        iconClass: "fa-solid fa-pen",
        label: l("CustomGroup.Rename"),
        className: "cl-btn cl-btn--quiet cl-btn--xs"
      });
      renameBtn.addEventListener("click", () => {
        void this.#promptRenameCustomGroup(groupId);
      });
      const delBtn = btn({
        action: "delete-custom-group",
        iconClass: "fa-solid fa-trash",
        label: l("CustomGroup.Delete"),
        className: "cl-btn cl-btn--danger cl-btn--xs"
      });
      delBtn.addEventListener("click", () => {
        this.#deleteCustomGroup(groupId);
      });
      actions.append(renameBtn, delBtn);
    }

    // Optional sibling module jumps (silently hidden when absent)
    if (section.sourceModuleId && section.sourceModuleId !== "core") {
      const modId = section.sourceModuleId;
      if (siblings.hasModManager) {
        const mmBtn = btn({
          action: "jump-mod-manager",
          iconClass: "fa-solid fa-diagram-project",
          label: l("Integration.OpenModManager"),
          className: "cl-btn cl-btn--quiet cl-btn--xs"
        });
        mmBtn.addEventListener("click", () => {
          void siblings.openModManager(modId);
        });
        actions.append(mmBtn);
      }
      if (siblings.hasRuntimeMonitor) {
        const rmBtn = btn({
          action: "jump-runtime-monitor",
          iconClass: "fa-solid fa-gauge-high",
          label: l("Integration.OpenRuntimeMonitor"),
          className: "cl-btn cl-btn--quiet cl-btn--xs"
        });
        rmBtn.addEventListener("click", () => {
          void siblings.openRuntimeMonitor({moduleId: modId, tab: "hooks"});
        });
        actions.append(rmBtn);
      }
    } else if (section.domainId === "performance-rendering" && siblings.hasRuntimeMonitor) {
      const rmBtn = btn({
        action: "jump-runtime-monitor-canvas",
        iconClass: "fa-solid fa-gauge-high",
        label: l("Integration.OpenRuntimeMonitor"),
        className: "cl-btn cl-btn--quiet cl-btn--xs"
      });
      rmBtn.addEventListener("click", () => {
        void siblings.openRuntimeMonitor({tab: "canvas"});
      });
      actions.append(rmBtn);
    }

    header.append(titles, actions);
    return header;
  }

  /**
   * @param {SearchResult} searchRes
   */
  #buildSearchBanner(searchRes) {
    const banner = el("div", "cl-search-banner");
    const top = el("div", "cl-search-banner__top");
    const summaryText = searchRes.total === 1
      ? l("Search.SummaryOne")
      : t("Search.Summary", {count: searchRes.total, groups: searchRes.distribution.length});
    top.append(el("strong", "", summaryText));

    const clearBtn = btn({
      action: "banner-clear-search",
      iconClass: "fa-solid fa-xmark",
      label: l("Search.Clear"),
      className: "cl-btn cl-btn--quiet cl-btn--xs"
    });
    clearBtn.addEventListener("click", () => this.#clearSearchPreservingAnchor());
    top.append(clearBtn);
    banner.append(top);

    if (searchRes.distribution.length > 0) {
      const dist = el("div", "cl-search-dist");
      for (const group of searchRes.distribution.slice(0, 12)) {
        const chip = el("button", "cl-dist-chip", `${group.label} (${group.count})`);
        chip.type = "button";
        chip.addEventListener("click", () => {
          const idx = searchRes.items.findIndex(item => item.namespace === group.groupId || item.domainId === group.groupId);
          if (idx >= 0) {
            this.#requireView().activeMatchIndex = idx;
            this.#updateAnchorFromSearchItem(searchRes.items[idx]);
            this.#syncSearchNavChrome();
            this.#renderMain();
            this.#scrollToActiveMatch();
          }
        });
        dist.append(chip);
      }
      banner.append(dist);
    }

    return banner;
  }

  #buildKeyLookupPanel() {
    const view = this.#requireView();
    const banner = el("div", "cl-keylookup-banner");
    const head = el("div", "cl-keylookup-banner__head");

    if (view.keyCaptureSearch) {
      head.append(
        el("strong", "", l("Search.KeyCaptureActive")),
        el("span", "", l("Search.KeyCapturePrompt"))
      );
      const cancelBtn = btn({
        action: "cancel-key-capture",
        label: l("Keybinding.CancelRecord"),
        className: "cl-btn cl-btn--xs"
      });
      cancelBtn.addEventListener("click", () => {
        view.keyCaptureSearch = false;
        this.#renderCommandbar();
        this.#renderMain();
      });
      head.append(cancelBtn);
    } else if (this.#keyLookupResult) {
      const left = el("div", "cl-row__titleline");
      left.append(
        el("span", "cl-keylookup-combo", this.#keyLookupResult.displayCombo),
        el("strong", "", t("Search.KeyCaptureMatches", {
          count: this.#keyLookupResult.matches.length,
          combo: this.#keyLookupResult.displayCombo
        }))
      );
      if (this.#keyLookupResult.hasConflict) {
        left.append(el("span", "cl-badge cl-badge--conflict", t("Keybinding.ConflictBadge", {
          count: this.#keyLookupResult.matches.length
        })));
      }
      const clearBtn = btn({
        action: "clear-key-lookup",
        iconClass: "fa-solid fa-xmark",
        label: l("Search.KeyCaptureClear"),
        className: "cl-btn cl-btn--xs"
      });
      clearBtn.addEventListener("click", () => this.#clearKeyLookup());
      head.append(left, clearBtn);
    }

    banner.append(head);
    return banner;
  }

  /* -------------------------------------------------------------------------- */
  /*  Submenu Card & Setting Row Renderers                                      */
  /* -------------------------------------------------------------------------- */

  /**
   * @param {MenuRecord} menu
   * @param {{ searchItem?: SearchResultItem, showSource?: boolean, showLocate?: boolean }} [opts]
   */
  #buildMenuCard(menu, opts = {}) {
    const view = this.#requireView();
    const isAnchor = view.anchor?.kind === "menu" && view.anchor.id === menu.id;
    const card = el("article", `cl-menu-card${isAnchor ? " is-anchor" : ""}`);
    card.dataset.itemKind = "menu";
    card.dataset.itemId = menu.id;

    const head = el("div", "cl-menu-card__head");
    const nameEl = el("div", "cl-menu-card__name");
    nameEl.append(ic(menu.icon || "fa-solid fa-sliders"));
    const titleSpan = el("span");
    const titleHit = opts.searchItem?.hits.find(h => h.source === "menu" || h.source === "title");
    renderHighlightedText(titleSpan, menu.name, titleHit?.ranges);
    nameEl.append(titleSpan);

    const headBadges = el("div", "cl-control-actions");
    if (menu.restricted) {
      headBadges.append(el("span", "cl-badge cl-badge--world", l("Menu.Restricted")));
    }
    if (opts.searchItem) {
      headBadges.append(el("span", "cl-badge cl-badge--hit", l(`CONFIGLENS.HitSource.${opts.searchItem.primarySource}`)));
    }
    const starBtn = this.#buildStarButton("menu", menu.id, menu.starred);
    headBadges.append(starBtn);
    head.append(nameEl, headBadges);
    card.append(head);

    if (menu.hint) {
      const hintP = el("p", "cl-menu-card__hint");
      const hintHit = opts.searchItem?.hits.find(h => h.source === "hint");
      renderHighlightedText(hintP, menu.hint, hintHit?.ranges);
      card.append(hintP);
    }

    if (view.troubleshootMode) {
      const ts = el("div", "cl-troubleshoot-strip");
      ts.append(el("code", "", menu.id));
      if (menu.englishName && menu.englishName !== menu.name) {
        ts.append(el("span", "", t("Setting.OriginalEnglish", {text: menu.englishName})));
      }
      card.append(ts);
    }

    const menuSnippet = buildSearchSnippetStrip(opts.searchItem, view.troubleshootMode);
    if (menuSnippet) card.append(menuSnippet);

    const foot = el("div", "cl-menu-card__foot");
    const meta = el("div", "cl-row__meta");
    if (opts.showSource) {
      meta.append(el("span", "cl-badge", menu.sourceTitle));
    }
    const footActions = el("div", "cl-control-actions");
    if (opts.showLocate) {
      const locateBtn = btn({
        action: "locate-in-module",
        iconClass: "fa-solid fa-location-crosshairs",
        tooltip: l("Search.LocateInModule"),
        className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs"
      });
      locateBtn.addEventListener("click", () => this.#locateInModule("menu", menu.id, menu.namespace));
      footActions.append(locateBtn);
    }
    footActions.append(this.#buildCustomGroupButton(menu.id));

    const openBtn = btn({
      action: "open-submenu",
      iconClass: menu.icon || "fa-solid fa-arrow-up-right-from-square",
      label: menu.label || l("Menu.Open"),
      className: "cl-btn cl-btn--primary cl-btn--xs",
      tooltip: l("Menu.DraftPreserved")
    });
    openBtn.addEventListener("click", () => {
      view.anchor = {kind: "menu", id: menu.id, namespace: menu.namespace};
      openSettingSubmenu(menu.id);
    });
    footActions.append(openBtn);
    foot.append(meta, footActions);
    card.append(foot);

    return card;
  }

  /**
   * @param {SettingRecord} setting
   * @param {{ searchItem?: SearchResultItem, showSource?: boolean, showLocate?: boolean }} [opts]
   */
  #buildSettingRow(setting, opts = {}) {
    const view = this.#requireView();
    const draft = this.#plan.settings.get(setting.id);
    const isDirty = Boolean(draft);
    const effectiveValue = getEffectiveSettingValue(this.#plan, setting);
    const effectiveModified = !deepEqual(effectiveValue, setting.defaultValue);
    const isAnchor = view.anchor?.kind === "setting" && view.anchor.id === setting.id;

    const row = el("div", `cl-row${isDirty ? " is-dirty" : ""}${effectiveModified ? " is-modified" : ""}${isAnchor ? " is-anchor" : ""}`);
    row.dataset.itemKind = "setting";
    row.dataset.itemId = setting.id;
    row.dataset.scope = setting.scope;

    // Left column: title, badges, collapsible hint, troubleshoot strip
    const info = el("div", "cl-row__info");
    const titleLine = el("div", "cl-row__titleline");

    const nameEl = el("span", "cl-row__name");
    const titleHit = opts.searchItem?.hits.find(h => h.source === "title");
    renderHighlightedText(nameEl, setting.name, titleHit?.ranges);
    titleLine.append(nameEl);

    // Scope badge
    const scopeBadge = el("span", `cl-badge cl-badge--${setting.scope}`, l(`CONFIGLENS.Scope.${setting.scope}`));
    setTooltip(scopeBadge, l(`CONFIGLENS.ScopeHint.${setting.scope}`));
    titleLine.append(scopeBadge);

    // Modified badge with hover default value preview
    if (effectiveModified) {
      const modBadge = el("span", "cl-badge cl-badge--modified", l("Setting.Modified"));
      setTooltip(modBadge, t("Setting.DefaultValue", {value: formatSettingValue(setting.defaultValue, setting)}));
      titleLine.append(modBadge);
    }

    // Unsaved draft badge
    if (isDirty) {
      titleLine.append(el("span", "cl-badge cl-badge--dirty", l("Setting.Unsaved")));
    }

    // Requires reload badge
    if (setting.requiresReload) {
      const reloadBadge = el("span", "cl-badge cl-badge--reload");
      reloadBadge.append(ic("fa-solid fa-rotate"), el("span", "", l("Setting.RequiresReload")));
      setTooltip(
        reloadBadge,
        setting.scope === "world" ? l("Setting.RequiresReloadWorld") : l("Setting.RequiresReloadClient")
      );
      titleLine.append(reloadBadge);
    }

    // Source badge in cross-module/search views
    if (opts.showSource) {
      titleLine.append(el("span", "cl-badge", setting.sourceTitle));
    }

    // Search hit attribution badge
    if (opts.searchItem) {
      titleLine.append(el("span", "cl-badge cl-badge--hit", l(`CONFIGLENS.HitSource.${opts.searchItem.primarySource}`)));
    }

    info.append(titleLine);

    // Collapsible long hint
    if (setting.hint) {
      const isLong = setting.hint.length > LONG_HINT_THRESHOLD;
      const expanded = view.expandedHintIds.has(setting.id);
      const hintEl = el("p", `cl-row__hint${isLong && !expanded ? " is-clamped" : ""}`);
      const hintHit = opts.searchItem?.hits.find(h => h.source === "hint");
      renderHighlightedText(hintEl, setting.hint, hintHit?.ranges);
      info.append(hintEl);

      if (isLong) {
        const toggleHint = el("button", "cl-hint-toggle", expanded ? l("Setting.CollapseHint") : l("Setting.ExpandHint"));
        toggleHint.type = "button";
        toggleHint.addEventListener("click", () => {
          if (view.expandedHintIds.has(setting.id)) view.expandedHintIds.delete(setting.id);
          else view.expandedHintIds.add(setting.id);
          this.#renderMain();
        });
        info.append(toggleHint);
      }
    }

    // Troubleshoot strip (namespace.key + English + optional Event Trace link)
    if (view.troubleshootMode) {
      const ts = el("div", "cl-troubleshoot-strip");
      const keyCode = el("code");
      const keyHit = opts.searchItem?.hits.find(h => h.source === "key");
      renderHighlightedText(keyCode, setting.id, keyHit?.ranges);
      ts.append(keyCode);

      if (setting.englishName && setting.englishName !== setting.name) {
        const enSpan = el("span");
        const enHit = opts.searchItem?.hits.find(h => h.source === "english");
        renderHighlightedText(enSpan, t("Setting.OriginalEnglish", {text: setting.englishName}), enHit?.ranges);
        ts.append(enSpan);
      }

      const siblings = getSiblingIntegrations();
      if (siblings.hasEventTrace && setting.scope === "world") {
        const etBtn = btn({
          action: "jump-event-trace",
          iconClass: "fa-solid fa-clock-rotate-left",
          label: l("Integration.OpenEventTrace"),
          className: "cl-btn cl-btn--quiet cl-btn--xs"
        });
        etBtn.addEventListener("click", () => {
          void siblings.openEventTrace({moduleId: setting.namespace, query: setting.id});
        });
        ts.append(etBtn);
      }
      info.append(ts);
    }

    const settingSnippet = buildSearchSnippetStrip(opts.searchItem, view.troubleshootMode);
    if (settingSnippet) info.append(settingSnippet);

    // Right column: native control + validation error + quick actions
    const controls = el("div", "cl-row__controls");
    const controlLine = el("div", "cl-control-line");
    controlLine.append(this.#buildSettingControl(setting, effectiveValue));
    controls.append(controlLine);

    const errMsg = this.#validationErrors.get(setting.id);
    if (errMsg) {
      const errEl = el("div", "cl-validation-msg");
      errEl.append(ic("fa-solid fa-circle-exclamation"), el("span", "", errMsg));
      controls.append(errEl);
    }

    const actions = el("div", "cl-control-actions");

    if (opts.showLocate) {
      const locateBtn = btn({
        action: "locate-in-module",
        iconClass: "fa-solid fa-location-crosshairs",
        tooltip: l("Search.LocateInModule"),
        className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs"
      });
      locateBtn.addEventListener("click", () => this.#locateInModule("setting", setting.id, setting.namespace));
      actions.append(locateBtn);
    }

    actions.append(this.#buildStarButton("setting", setting.id, setting.starred));
    actions.append(this.#buildCustomGroupButton(setting.id));

    if (isDirty) {
      const revertBtn = btn({
        action: "revert-setting-draft",
        iconClass: "fa-solid fa-rotate-left",
        tooltip: l("Setting.RevertDraft"),
        className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs"
      });
      revertBtn.addEventListener("click", () => {
        this.#plan = revertDraftToCurrent(this.#plan, "setting", setting.id);
        this.#validationErrors.delete(setting.id);
        this.#rawJsonDrafts.delete(setting.id);
        this.#afterPlanChange();
      });
      actions.append(revertBtn);
    }

    const resetBtn = btn({
      action: "reset-setting-default",
      iconClass: "fa-solid fa-arrow-rotate-left",
      tooltip: `${l("Setting.ResetDefault")} (${t("Setting.DefaultValue", {value: formatSettingValue(setting.defaultValue, setting)})})`,
      className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs",
      disabled: !setting.editable || !effectiveModified
    });
    resetBtn.addEventListener("click", () => {
      const res = stageResetSettingToDefault(this.#plan, setting);
      this.#plan = res.plan;
      this.#validationErrors.delete(setting.id);
      this.#rawJsonDrafts.delete(setting.id);
      view.anchor = {kind: "setting", id: setting.id, namespace: setting.namespace};
      this.#afterPlanChange();
    });
    actions.append(resetBtn);

    controls.append(actions);
    row.append(info, controls);
    return row;
  }

  /**
   * Build the direct native editor widget for a `SettingRecord`.
   * @param {SettingRecord} setting
   * @param {unknown} value
   * @returns {HTMLElement}
   */
  #buildSettingControl(setting, value) {
    const disabled = !setting.editable;
    const isInvalid = this.#validationErrors.has(setting.id);

    /** @param {unknown} nextVal */
    const commitStage = nextVal => {
      const view = this.#requireView();
      view.anchor = {kind: "setting", id: setting.id, namespace: setting.namespace};
      const res = stageSettingChange(this.#plan, setting, nextVal);
      if (!res.validation.ok) {
        const first = res.validation.issues[0];
        this.#validationErrors.set(setting.id, first ? formatIssue(first) : l("Validation.Required"));
        this.#renderMain();
        return;
      }
      this.#validationErrors.delete(setting.id);
      this.#rawJsonDrafts.delete(setting.id);
      this.#plan = res.plan;
      this.#afterPlanChange();
    };

    if (setting.controlKind === "boolean") {
      const label = el("label", "cl-switch");
      const cb = el("input");
      cb.type = "checkbox";
      cb.checked = Boolean(value);
      cb.disabled = disabled;
      cb.dataset.settingInput = setting.id;
      cb.setAttribute("aria-label", setting.name);
      cb.addEventListener("change", () => commitStage(cb.checked));
      label.append(cb, el("span", "cl-switch__track"));
      return label;
    }

    if (setting.controlKind === "select" && setting.choices && setting.choices.length > 0) {
      const wrap = el("div", "cl-select-wrap");
      const filterTerm = this.#selectFilterTerms.get(setting.id) ?? "";
      const select = el("select", "cl-select");
      select.disabled = disabled;
      select.dataset.settingInput = setting.id;
      select.setAttribute("aria-label", setting.name);

      const populateOptions = /** @param {string} term */ term => {
        select.replaceChildren();
        const lower = term.trim().toLowerCase();
        const currentStr = String(value ?? "");
        for (const ch of setting.choices ?? []) {
          const matches = !lower ||
            ch.label.toLowerCase().includes(lower) ||
            ch.englishLabel.toLowerCase().includes(lower) ||
            ch.value.toLowerCase().includes(lower) ||
            ch.value === currentStr;
          if (!matches) continue;
          const opt = el("option", "", ch.label);
          opt.value = ch.value;
          opt.selected = ch.value === currentStr;
          select.append(opt);
        }
      };

      if (setting.choices.length >= SEARCHABLE_SELECT_THRESHOLD) {
        const filterInput = el("input", "cl-input cl-select-filter");
        filterInput.type = "search";
        filterInput.value = filterTerm;
        filterInput.placeholder = l("Setting.FilterChoices");
        filterInput.disabled = disabled;
        filterInput.addEventListener("input", () => {
          this.#selectFilterTerms.set(setting.id, filterInput.value);
          populateOptions(filterInput.value);
        });
        wrap.append(filterInput);
      }

      populateOptions(filterTerm);
      select.addEventListener("change", () => {
        const coerced = setting.valueType === "number" ? Number(select.value) : select.value;
        commitStage(coerced);
      });
      wrap.append(select);
      return wrap;
    }

    if (setting.controlKind === "range" && setting.range) {
      const wrap = el("div", "cl-range-wrap");
      const rangeInput = el("input");
      rangeInput.type = "range";
      rangeInput.min = String(setting.range.min);
      rangeInput.max = String(setting.range.max);
      rangeInput.step = String(setting.range.step);
      rangeInput.value = String(value ?? setting.range.min);
      rangeInput.disabled = disabled;
      rangeInput.setAttribute("aria-label", setting.name);

      const numInput = el("input", `cl-input${isInvalid ? " cl-input--invalid" : ""}`);
      numInput.type = "number";
      numInput.min = String(setting.range.min);
      numInput.max = String(setting.range.max);
      numInput.step = String(setting.range.step);
      numInput.value = String(value ?? "");
      numInput.disabled = disabled;
      numInput.dataset.settingInput = setting.id;
      numInput.setAttribute("aria-label", setting.name);

      rangeInput.addEventListener("input", () => {
        numInput.value = rangeInput.value;
      });
      rangeInput.addEventListener("change", () => commitStage(Number(rangeInput.value)));
      numInput.addEventListener("change", () => {
        rangeInput.value = numInput.value;
        commitStage(numInput.value === "" ? "" : Number(numInput.value));
      });

      wrap.append(rangeInput, numInput);
      return wrap;
    }

    if (setting.controlKind === "number") {
      const numInput = el("input", `cl-input${isInvalid ? " cl-input--invalid" : ""}`);
      numInput.type = "number";
      if (setting.range) {
        numInput.min = String(setting.range.min);
        numInput.max = String(setting.range.max);
        numInput.step = String(setting.range.step);
      } else if (setting.integer) {
        numInput.step = "1";
      } else {
        numInput.step = "any";
      }
      numInput.value = value === null || value === undefined ? "" : String(value);
      numInput.disabled = disabled;
      numInput.dataset.settingInput = setting.id;
      numInput.setAttribute("aria-label", setting.name);
      numInput.addEventListener("change", () => {
        commitStage(numInput.value === "" ? null : Number(numInput.value));
      });
      return numInput;
    }

    if (setting.controlKind === "color") {
      const wrap = el("div", "cl-color-wrap");
      const strVal = typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000";
      const picker = el("input");
      picker.type = "color";
      picker.value = strVal;
      picker.disabled = disabled;
      picker.setAttribute("aria-label", setting.name);

      const textInput = el("input", `cl-input${isInvalid ? " cl-input--invalid" : ""}`);
      textInput.type = "text";
      textInput.value = String(value ?? "");
      textInput.disabled = disabled;
      textInput.dataset.settingInput = setting.id;
      textInput.setAttribute("aria-label", setting.name);

      picker.addEventListener("change", () => {
        textInput.value = picker.value;
        commitStage(picker.value);
      });
      textInput.addEventListener("change", () => commitStage(textInput.value.trim()));
      wrap.append(picker, textInput);
      return wrap;
    }

    if (setting.controlKind === "file") {
      const wrap = el("div", "cl-file-wrap");
      const textInput = el("input", `cl-input${isInvalid ? " cl-input--invalid" : ""}`);
      textInput.type = "text";
      textInput.value = String(value ?? "");
      textInput.disabled = disabled;
      textInput.dataset.settingInput = setting.id;
      textInput.setAttribute("aria-label", setting.name);
      textInput.addEventListener("change", () => commitStage(textInput.value.trim()));

      const browseBtn = btn({
        action: "browse-file",
        iconClass: "fa-solid fa-folder-open",
        tooltip: l("Setting.BrowseFile"),
        className: "cl-btn cl-btn--icon",
        disabled
      });
      browseBtn.addEventListener("click", () => {
        openFilePicker({
          type: setting.filePicker,
          current: textInput.value,
          onSelect: path => {
            textInput.value = path;
            commitStage(path);
          }
        });
      });

      wrap.append(textInput, browseBtn);
      return wrap;
    }

    if (setting.controlKind === "json") {
      const ta = el("textarea", `cl-textarea${isInvalid ? " cl-textarea--invalid" : ""}`);
      ta.value = this.#rawJsonDrafts.has(setting.id)
        ? /** @type {string} */ (this.#rawJsonDrafts.get(setting.id))
        : serializeJsonInput(value);
      ta.disabled = disabled;
      ta.dataset.settingInput = setting.id;
      ta.setAttribute("aria-label", setting.name);
      ta.addEventListener("input", () => {
        this.#rawJsonDrafts.set(setting.id, ta.value);
        const res = stageSettingChange(this.#plan, setting, ta.value);
        const controlsContainer = ta.closest(".cl-row__controls");
        const existingErr = controlsContainer?.querySelector(".cl-validation-msg") ?? null;
        if (!res.validation.ok) {
          const first = res.validation.issues[0];
          const msg = first ? formatIssue(first) : l("Validation.Required");
          this.#validationErrors.set(setting.id, msg);
          ta.classList.add("cl-textarea--invalid");
          if (existingErr) {
            const span = existingErr.querySelector("span");
            if (span) span.textContent = msg;
          } else if (controlsContainer) {
            const errEl = el("div", "cl-validation-msg");
            errEl.append(ic("fa-solid fa-circle-exclamation"), el("span", "", msg));
            controlsContainer.insertBefore(errEl, controlsContainer.querySelector(".cl-control-actions"));
          }
          return;
        }
        this.#validationErrors.delete(setting.id);
        ta.classList.remove("cl-textarea--invalid");
        existingErr?.remove();
        this.#plan = res.plan;
        this.#renderFooter();
      });
      ta.addEventListener("change", () => {
        this.#rawJsonDrafts.set(setting.id, ta.value);
        commitStage(ta.value);
      });
      return ta;
    }

    // Default text / unknown input
    const textInput = el("input", `cl-input${isInvalid ? " cl-input--invalid" : ""}`);
    textInput.type = "text";
    textInput.value = value === null || value === undefined ? "" : String(value);
    textInput.disabled = disabled;
    textInput.dataset.settingInput = setting.id;
    textInput.setAttribute("aria-label", setting.name);
    textInput.addEventListener("change", () => commitStage(textInput.value));
    return textInput;
  }

  /* -------------------------------------------------------------------------- */
  /*  Keybinding Rows, Recorder, Conflicts & Embedded Module Keybindings        */
  /* -------------------------------------------------------------------------- */

  /**
   * @param {string} moduleId
   * @param {KeybindingRecord[]} keybindings
   * @param {ReturnType<typeof detectKeybindingConflicts>} liveConflicts
   */
  #buildEmbeddedModuleKeybindings(moduleId, keybindings, liveConflicts) {
    const view = this.#requireView();
    const wrap = el("section", "cl-embedded-kb");
    const head = el("div", "cl-embedded-kb__head");

    const toggleBtn = btn({
      action: "toggle-module-keybindings",
      iconClass: view.moduleKeybindingsExpanded ? "fa-solid fa-chevron-down" : "fa-solid fa-chevron-right",
      label: t("ModuleKeybindings.SectionTitle", {count: keybindings.length}),
      className: "cl-btn cl-btn--quiet cl-btn--xs"
    });
    toggleBtn.addEventListener("click", () => {
      view.moduleKeybindingsExpanded = !view.moduleKeybindingsExpanded;
      this.#renderMain();
    });

    const openModeBtn = btn({
      action: "jump-module-keybindings",
      iconClass: "fa-solid fa-keyboard",
      label: l("ModuleKeybindings.OpenInKeybindings"),
      className: "cl-btn cl-btn--xs"
    });
    openModeBtn.addEventListener("click", () => {
      this.applyOpenOptions({mode: "keybindings", navView: "sources", moduleId});
    });

    head.append(toggleBtn, openModeBtn);
    wrap.append(head);

    const body = el("div", "cl-embedded-kb__body");
    body.hidden = !view.moduleKeybindingsExpanded;
    if (view.moduleKeybindingsExpanded) {
      for (const kb of keybindings) {
        body.append(this.#buildKeybindingRow(kb, liveConflicts, {showSource: false, showLocate: false}));
      }
    }
    wrap.append(body);
    return wrap;
  }

  /**
   * @param {KeybindingRecord} kb
   * @param {ReturnType<typeof detectKeybindingConflicts>} liveConflicts
   * @param {{ searchItem?: SearchResultItem, showSource?: boolean, showLocate?: boolean, rankBadge?: number }} [opts]
   */
  #buildKeybindingRow(kb, liveConflicts, opts = {}) {
    const view = this.#requireView();
    const draft = this.#plan.keybindings.get(kb.id);
    const isDirty = Boolean(draft);
    const editableBindings = getEffectiveKeybindings(this.#plan, kb);
    const conflictKeys = liveConflicts.conflictKeysByAction.get(kb.id) ?? [];
    const hasConflict = conflictKeys.length > 0;
    const isModified = isDirty || kb.isModified;
    const isAnchor = view.anchor?.kind === "keybinding" && view.anchor.id === kb.id;
    const isRecordingHere = view.recordingTarget?.actionId === kb.id;

    const row = el("div", `cl-kb-row${isDirty ? " is-dirty" : ""}${hasConflict ? " has-conflict" : ""}${isAnchor ? " is-anchor" : ""}`);
    row.dataset.itemKind = "keybinding";
    row.dataset.itemId = kb.id;

    const top = el("div", "cl-kb-row__top");
    const info = el("div", "cl-row__info");
    const titleLine = el("div", "cl-row__titleline");

    if (typeof opts.rankBadge === "number") {
      const rankEl = el("span", `cl-conflict-rank${opts.rankBadge === 1 ? " is-first" : ""}`, `#${opts.rankBadge}`);
      titleLine.append(rankEl);
    }

    const nameEl = el("span", "cl-row__name");
    const titleHit = opts.searchItem?.hits.find(h => h.source === "title");
    renderHighlightedText(nameEl, kb.name, titleHit?.ranges);
    titleLine.append(nameEl);

    if (opts.showSource) {
      titleLine.append(el("span", "cl-badge", kb.sourceTitle));
    }

    titleLine.append(el("span", "cl-badge", l(`CONFIGLENS.Keybinding.Precedence.${kb.precedenceLabel}`)));

    if (kb.restricted) {
      titleLine.append(el("span", "cl-badge cl-badge--world", l("Keybinding.Restricted")));
    }
    if (kb.repeat) {
      titleLine.append(el("span", "cl-badge", l("Keybinding.Repeat")));
    }
    if (hasConflict) {
      titleLine.append(el("span", "cl-badge cl-badge--conflict", t("Keybinding.ConflictBadge", {count: conflictKeys.length})));
    }
    if (isDirty) {
      titleLine.append(el("span", "cl-badge cl-badge--dirty", l("Setting.Unsaved")));
    } else if (isModified) {
      const modBadge = el("span", "cl-badge cl-badge--modified", l("Setting.Modified"));
      setTooltip(modBadge, t("Setting.DefaultValue", {value: formatKeybindingList(kb.defaultEditable, l("Keybinding.Unbound"))}));
      titleLine.append(modBadge);
    }
    if (opts.searchItem) {
      titleLine.append(el("span", "cl-badge cl-badge--hit", l(`CONFIGLENS.HitSource.${opts.searchItem.primarySource}`)));
    }

    info.append(titleLine);

    if (kb.hint) {
      const hintEl = el("p", "cl-row__hint");
      const hintHit = opts.searchItem?.hits.find(h => h.source === "hint");
      renderHighlightedText(hintEl, kb.hint, hintHit?.ranges);
      info.append(hintEl);
    }

    if (kb.reservedModifiers.length > 0) {
      info.append(el("div", "cl-row__meta", t("Keybinding.ReservedModifiers", {modifiers: kb.reservedModifiers.join(", ")})));
    }

    if (view.troubleshootMode) {
      const ts = el("div", "cl-troubleshoot-strip");
      ts.append(el("code", "", kb.id));
      if (kb.englishName && kb.englishName !== kb.name) {
        ts.append(el("span", "", t("Setting.OriginalEnglish", {text: kb.englishName})));
      }
      info.append(ts);
    }

    const kbSnippet = buildSearchSnippetStrip(opts.searchItem, view.troubleshootMode);
    if (kbSnippet) info.append(kbSnippet);

    // Action icons (locate, star, custom group, revert draft, reset default)
    const actions = el("div", "cl-control-actions");
    if (opts.showLocate) {
      const locateBtn = btn({
        action: "locate-in-module",
        iconClass: "fa-solid fa-location-crosshairs",
        tooltip: l("Search.LocateInModule"),
        className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs"
      });
      locateBtn.addEventListener("click", () => this.#locateInModule("keybinding", kb.id, kb.namespace));
      actions.append(locateBtn);
    }
    actions.append(this.#buildStarButton("keybinding", kb.id, kb.starred));
    actions.append(this.#buildCustomGroupButton(kb.id));

    if (isDirty) {
      const revertBtn = btn({
        action: "revert-keybinding-draft",
        iconClass: "fa-solid fa-rotate-left",
        tooltip: l("Keybinding.RevertDraft"),
        className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs"
      });
      revertBtn.addEventListener("click", () => {
        this.#plan = revertDraftToCurrent(this.#plan, "keybinding", kb.id);
        this.#afterPlanChange();
      });
      actions.append(revertBtn);
    }

    const canReset = !deepEqual(editableBindings, kb.defaultEditable);
    const resetBtn = btn({
      action: "reset-keybinding-default",
      iconClass: "fa-solid fa-arrow-rotate-left",
      tooltip: l("Keybinding.ResetDefault"),
      className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs",
      disabled: !canReset
    });
    resetBtn.addEventListener("click", () => {
      const res = stageResetKeybindingToDefault(this.#plan, kb, {isGM: this.#requireCatalog().isGM});
      this.#plan = res.plan;
      view.anchor = {kind: "keybinding", id: kb.id, namespace: kb.namespace};
      this.#afterPlanChange();
    });
    actions.append(resetBtn);

    top.append(info, actions);
    row.append(top);

    // Bindings bar: uneditable (locked) + editable (rebind/remove) + Add Binding
    const bindingsBar = el("div", "cl-kb-bindings");

    for (const lockedCombo of kb.uneditable) {
      const pill = el("span", "cl-binding-pill cl-binding-pill--locked");
      setTooltip(pill, l("Keybinding.UneditableHint"));
      pill.append(ic("fa-solid fa-lock"), el("span", "", formatComboDisplay(lockedCombo, {mac: this.#isMac})));
      bindingsBar.append(pill);
    }

    editableBindings.forEach((combo, idx) => {
      const isRecordingSlot = isRecordingHere && view.recordingTarget?.bindingIndex === idx;
      if (isRecordingSlot) {
        bindingsBar.append(this.#buildRecordingPill());
        return;
      }
      const pill = el("span", "cl-binding-pill");
      const editBtn = el("button", "cl-binding-pill__edit", formatComboDisplay(combo, {mac: this.#isMac}));
      editBtn.type = "button";
      editBtn.dataset.action = "rebind-keybinding";
      setTooltip(editBtn, l("Keybinding.Replace"));
      editBtn.addEventListener("click", () => this.#startRecording(kb.id, idx));

      const rmBtn = el("button", "cl-binding-pill__remove");
      rmBtn.type = "button";
      rmBtn.dataset.action = "remove-keybinding";
      setTooltip(rmBtn, l("Keybinding.Remove"));
      rmBtn.setAttribute("aria-label", l("Keybinding.Remove"));
      rmBtn.append(ic("fa-solid fa-xmark"));
      rmBtn.addEventListener("click", () => {
        const nextList = removeEditableKeybinding(editableBindings, idx);
        const res = stageKeybindingChange(this.#plan, kb, nextList, {
          protectedKeys: readProtectedKeys(),
          isGM: this.#requireCatalog().isGM
        });
        if (res.validation.ok) {
          this.#plan = res.plan;
          view.anchor = {kind: "keybinding", id: kb.id, namespace: kb.namespace};
          this.#afterPlanChange();
        }
      });

      pill.append(editBtn, rmBtn);
      bindingsBar.append(pill);
    });

    if (isRecordingHere && view.recordingTarget?.bindingIndex === null) {
      bindingsBar.append(this.#buildRecordingPill());
    } else {
      if (kb.uneditable.length === 0 && editableBindings.length === 0) {
        bindingsBar.append(el("span", "cl-badge", l("Keybinding.Unbound")));
      }
      const addBtn = btn({
        action: "add-keybinding",
        iconClass: "fa-solid fa-plus",
        label: l("Keybinding.Add"),
        className: "cl-btn cl-btn--xs"
      });
      addBtn.addEventListener("click", () => this.#startRecording(kb.id, null));
      bindingsBar.append(addBtn);
    }

    row.append(bindingsBar);

    if (isRecordingHere) {
      row.append(el("div", "cl-row__meta", l("Keybinding.RecordingHint")));
      if (this.#recordingError) {
        const err = el("div", "cl-validation-msg");
        err.append(ic("fa-solid fa-circle-exclamation"), el("span", "", this.#recordingError));
        row.append(err);
      }
    }

    // Conflict execution order card
    if (hasConflict) {
      for (const comboKey of conflictKeys) {
        const group = liveConflicts.conflicts.get(comboKey);
        if (!group) continue;
        row.append(this.#buildConflictBox(group, kb.id));
      }
    }

    return row;
  }

  #buildRecordingPill() {
    const pill = el("span", "cl-binding-pill cl-binding-pill--recording");
    pill.dataset.recordingActive = "true";
    pill.append(ic("fa-solid fa-circle-dot"), el("span", "", l("Keybinding.Recording")));
    const cancel = btn({
      action: "cancel-recording",
      label: l("Keybinding.CancelRecord"),
      className: "cl-btn cl-btn--quiet cl-btn--xs"
    });
    cancel.addEventListener("click", () => {
      this.#requireView().recordingTarget = null;
      this.#recordingError = null;
      this.#renderMain();
    });
    pill.append(cancel);
    return pill;
  }

  /**
   * @param {KeybindingConflictGroup} group
   * @param {string} currentActionId
   */
  #buildConflictBox(group, currentActionId) {
    const box = el("div", "cl-conflict-box");
    const head = el("div", "cl-conflict-box__head");
    head.append(
      ic("fa-solid fa-triangle-exclamation"),
      el("span", "", t("Keybinding.ConflictOrder", {combo: group.displayCombo}))
    );
    const list = el("div", "cl-conflict-list");
    for (const p of group.participants) {
      const item = el("div", "cl-conflict-item");
      const left = el("div", "cl-row__titleline");
      left.append(
        el("span", `cl-conflict-rank${p.rank === 1 ? " is-first" : ""}`, t("Keybinding.ConflictFiringRank", {
          rank: p.rank,
          precedence: l(`CONFIGLENS.Keybinding.Precedence.${p.precedenceLabel}`)
        })),
        el("strong", "", p.name),
        el("span", "cl-badge", p.sourceTitle)
      );
      if (p.uneditable) {
        left.append(el("span", "cl-badge", l("Keybinding.Uneditable")));
      }
      item.append(left);

      if (p.actionId !== currentActionId) {
        const jumpBtn = btn({
          action: "jump-conflict-action",
          iconClass: "fa-solid fa-arrow-right",
          tooltip: l("Search.LocateInModule"),
          className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs"
        });
        jumpBtn.addEventListener("click", () => this.#locateInModule("keybinding", p.actionId, p.namespace));
        item.append(jumpBtn);
      }
      list.append(item);
    }
    box.append(head, list);
    return box;
  }

  /**
   * @param {string} actionId
   * @param {number | null} bindingIndex
   */
  #startRecording(actionId, bindingIndex) {
    const view = this.#requireView();
    view.keyCaptureSearch = false;
    view.recordingTarget = {actionId, bindingIndex};
    this.#recordingError = null;
    this.#renderCommandbar();
    this.#renderMain();
  }

  /** @param {KeybindingCombo} combo */
  #commitRecordedKeybinding(combo) {
    const view = this.#requireView();
    const catalog = this.#requireCatalog();
    const target = view.recordingTarget;
    if (!target) return;
    const kb = catalog.keybindings.get(target.actionId);
    if (!kb) {
      view.recordingTarget = null;
      this.#renderMain();
      return;
    }

    const currentEditable = getEffectiveKeybindings(this.#plan, kb);
    const protectedKeys = readProtectedKeys();
    const editResult = target.bindingIndex === null
      ? addEditableKeybinding(kb, currentEditable, combo, {protectedKeys})
      : replaceEditableKeybinding(kb, currentEditable, target.bindingIndex, combo, {protectedKeys});

    if (!editResult.ok || !editResult.value) {
      const issue = editResult.issues[0];
      this.#recordingError = issue ? formatIssue(issue) : l("Validation.ProtectedKey");
      this.#renderMain();
      return;
    }

    const stageRes = stageKeybindingChange(this.#plan, kb, editResult.value, {
      protectedKeys,
      isGM: catalog.isGM
    });
    if (!stageRes.validation.ok) {
      const issue = stageRes.validation.issues[0];
      this.#recordingError = issue ? formatIssue(issue) : l("Validation.ProtectedKey");
      this.#renderMain();
      return;
    }

    this.#plan = stageRes.plan;
    view.recordingTarget = null;
    view.anchor = {kind: "keybinding", id: kb.id, namespace: kb.namespace};
    this.#recordingError = null;
    this.#afterPlanChange();
  }

  /* -------------------------------------------------------------------------- */
  /*  Recent Changes View                                                       */
  /* -------------------------------------------------------------------------- */

  #buildRecentChangesView() {
    const catalog = this.#requireCatalog();
    const wrap = el("div", "cl-section-block");
    const header = el("div", "cl-view-header");
    const titles = el("div", "cl-view-header__titles");
    titles.append(el("h3", "cl-view-header__title", l("Recent.Title")));
    const actions = el("div", "cl-view-header__actions");
    if (this.#recentChanges.length > 0) {
      const clearBtn = btn({
        action: "clear-recent",
        iconClass: "fa-solid fa-trash",
        label: l("Recent.Clear"),
        className: "cl-btn cl-btn--quiet cl-btn--xs"
      });
      clearBtn.addEventListener("click", () => {
        this.#recentChanges = [];
        void saveRecentChanges([]);
        this.#reloadCatalog();
        this.#renderRail();
        this.#renderMain();
      });
      actions.append(clearBtn);
    }
    header.append(titles, actions);
    wrap.append(header);

    if (!this.#recentChanges.length) {
      wrap.append(this.#buildEmptyState("fa-solid fa-clock-rotate-left", l("Recent.Empty")));
      return wrap;
    }

    const list = el("div", "cl-list");
    for (const rec of this.#recentChanges) {
      const row = el("div", "cl-diff-row");
      const left = el("div", "cl-row__info");
      const line = el("div", "cl-row__titleline");
      line.append(
        el("strong", "", rec.label),
        el("span", "cl-badge", rec.kind === "setting" ? l("Plan.KindSetting") : l("Plan.KindKeybinding")),
        el("span", `cl-badge cl-badge--${rec.scope}`, l(`CONFIGLENS.Scope.${rec.scope}`)),
        el("span", "cl-badge", rec.sourceTitle)
      );
      left.append(line);
      left.append(el("div", "cl-row__meta", `${rec.id} · ${new Date(rec.timestamp).toLocaleString()}`));

      const vals = el("div", "cl-diff-values");
      const beforeTxt = rec.kind === "keybinding" && Array.isArray(rec.beforeValue)
        ? formatKeybindingList(rec.beforeValue, l("Keybinding.Unbound"))
        : formatSettingValue(rec.beforeValue);
      const afterTxt = rec.kind === "keybinding" && Array.isArray(rec.afterValue)
        ? formatKeybindingList(rec.afterValue, l("Keybinding.Unbound"))
        : formatSettingValue(rec.afterValue);
      vals.append(
        el("span", "cl-diff-before", beforeTxt),
        ic("fa-solid fa-arrow-right"),
        el("span", "cl-diff-after", afterTxt)
      );

      const rbBtn = btn({
        action: "rollback-recent",
        iconClass: "fa-solid fa-rotate-left",
        label: l("Recent.Rollback"),
        className: "cl-btn cl-btn--xs"
      });
      rbBtn.addEventListener("click", () => {
        const res = stageRollbackFromHistory(this.#plan, rec, catalog, {protectedKeys: readProtectedKeys()});
        if (res.ok) {
          this.#plan = res.plan;
          notify(t("Recent.RollbackStaged", {label: rec.label}), "info");
          this.#afterPlanChange();
        } else {
          notify(t("Validation.ForbiddenScope", {id: rec.id}), "warn");
        }
      });

      row.append(left, vals, rbBtn);
      list.append(row);
    }
    wrap.append(list);
    return wrap;
  }

  /* -------------------------------------------------------------------------- */
  /*  Post-Apply Reload Banner & Persistent Footer                              */
  /* -------------------------------------------------------------------------- */

  #renderReloadBanner() {
    if (!this.#reloadBannerEl) return;
    if (!this.#pendingReloadNotice || !this.#pendingReloadNotice.required) {
      this.#reloadBannerEl.hidden = true;
      this.#reloadBannerEl.replaceChildren();
      return;
    }
    const reload = this.#pendingReloadNotice;
    this.#reloadBannerEl.hidden = false;

    const info = el("div", "cl-row__titleline");
    info.append(ic("fa-solid fa-rotate"));
    const names = reload.allEntries.map(e => `${e.sourceTitle}: ${e.name}`).join(", ");
    const msgKey = reload.worldReloadRequired ? "Plan.ReloadWorldNotice" : "Plan.ReloadClientNotice";
    info.append(el("span", "", t(msgKey, {items: names})));

    const actions = el("div", "cl-footer__right");
    const reloadNow = btn({
      action: "reload-now",
      iconClass: "fa-solid fa-arrows-rotate",
      label: l("Plan.ReloadNow"),
      className: "cl-btn cl-btn--primary cl-btn--xs"
    });
    reloadNow.addEventListener("click", () => {
      void triggerReload({worldReload: reload.worldReloadRequired});
    });

    const reloadLater = btn({
      action: "reload-later",
      label: l("Plan.ReloadLater"),
      className: "cl-btn cl-btn--quiet cl-btn--xs"
    });
    reloadLater.addEventListener("click", () => {
      this.#pendingReloadNotice = null;
      this.#renderReloadBanner();
    });

    actions.append(reloadNow, reloadLater);
    this.#reloadBannerEl.replaceChildren(info, actions);
  }

  #renderFooter() {
    if (!this.#footerEl) return;
    const view = this.#requireView();
    const summary = summarizeChangePlan(this.#plan);

    const left = el("div", "cl-footer__left");
    const nativeSettingsBtn = btn({
      action: "open-native-settings",
      iconClass: "fa-solid fa-up-right-from-square",
      label: l("Footer.OpenNativeSettings"),
      className: "cl-btn cl-btn--quiet cl-btn--xs"
    });
    nativeSettingsBtn.addEventListener("click", () => {
      openNativeSettings();
    });
    const nativeControlsBtn = btn({
      action: "open-native-controls",
      iconClass: "fa-solid fa-keyboard",
      label: l("Footer.OpenNativeControls"),
      className: "cl-btn cl-btn--quiet cl-btn--xs"
    });
    nativeControlsBtn.addEventListener("click", () => {
      openNativeControls();
    });
    left.append(nativeSettingsBtn, nativeControlsBtn);

    const center = el("div", "cl-footer__center");
    const dotClass = summary.totalCount === 0
      ? "is-clean"
      : (summary.reload.required ? "is-reload" : "is-dirty");
    center.append(el("span", `cl-status-dot ${dotClass}`));
    const summaryLabel = summary.totalCount === 0
      ? l("Plan.NoPending")
      : (summary.totalCount === 1 ? l("Plan.PendingCountOne") : t("Plan.PendingCount", {count: summary.totalCount}));
    center.append(el("span", "cl-footer__summary", summaryLabel));

    if (summary.reload.required) {
      center.append(el("span", "cl-badge cl-badge--reload", t("Plan.ReloadWarningTitle", {count: summary.reload.allEntries.length})));
    }

    const reviewBtn = btn({
      action: "toggle-plan-drawer",
      iconClass: "fa-solid fa-list-check",
      label: l("Plan.ToggleDrawer"),
      className: `cl-btn cl-btn--xs${view.drawerOpen === "plan" ? " cl-btn--active" : ""}`,
      disabled: summary.totalCount === 0 && view.drawerOpen !== "plan"
    });
    reviewBtn.addEventListener("click", () => this.#toggleDrawer("plan"));
    center.append(reviewBtn);

    const right = el("div", "cl-footer__right");
    const discardBtn = btn({
      action: "discard-plan",
      label: l("Plan.ClearAll"),
      className: "cl-btn cl-btn--quiet",
      disabled: summary.totalCount === 0 || this.#busy
    });
    discardBtn.addEventListener("click", () => {
      this.#plan = clearChangePlan();
      this.#validationErrors.clear();
      this.#rawJsonDrafts.clear();
      if (view.drawerOpen === "plan") view.drawerOpen = "none";
      this.#afterPlanChange();
    });

    const applyBtn = btn({
      action: "apply-plan",
      iconClass: "fa-solid fa-check",
      label: l("Plan.Apply"),
      className: "cl-btn cl-btn--primary",
      disabled: summary.totalCount === 0 || this.#busy
    });
    applyBtn.addEventListener("click", () => {
      void this.#commitPlan({closeAfter: false});
    });

    const applyCloseBtn = btn({
      action: "apply-and-close",
      iconClass: "fa-solid fa-check-double",
      label: l("Plan.ApplyAndClose"),
      className: "cl-btn",
      disabled: summary.totalCount === 0 || this.#busy
    });
    applyCloseBtn.addEventListener("click", () => {
      void this.#commitPlan({closeAfter: true});
    });

    right.append(discardBtn, applyBtn, applyCloseBtn);
    this.#footerEl.replaceChildren(left, center, right);
  }

  /**
   * Commit all staged changes via `storage-adapter.mjs`, refresh live catalog, record recent history,
   * handle reload impact transparently, and stay open when `closeAfter` is false.
   * @param {{ closeAfter: boolean }} options
   */
  async #commitPlan(options) {
    if (this.#busy || !hasPendingChanges(this.#plan)) return;
    this.#busy = true;
    this.#renderFooter();

    const summary = summarizeChangePlan(this.#plan);
    try {
      const result = await applyChangePlan(summary);
      const appliedIds = new Set([...result.appliedSettings, ...result.appliedKeybindings]);
      const appliedEntries = summary.entries.filter(e => appliedIds.has(e.id));

      if (appliedEntries.length > 0) {
        this.#recentChanges = recordRecentChanges(this.#recentChanges, appliedEntries);
        await saveRecentChanges(this.#recentChanges);
      }

      this.#reloadCatalog();
      this.#validationErrors.clear();
      this.#rawJsonDrafts.clear();

      if (result.failed.length > 0) {
        notify(t("Plan.ApplyPartialError", {applied: appliedEntries.length, failed: result.failed.length}), "warn");
      } else {
        notify(t("Plan.ApplySuccess", {count: appliedEntries.length}), "info");
      }

      if (result.reload.required) {
        this.#pendingReloadNotice = result.reload;
      }

      if (this.#requireView().drawerOpen === "plan" && !hasPendingChanges(this.#plan)) {
        this.#requireView().drawerOpen = "none";
      }

      if (options.closeAfter && result.failed.length === 0) {
        if (result.reload.required) {
          const DialogV2Class = typeof foundry !== "undefined" ? foundry?.applications?.api?.DialogV2 : undefined;
          if (typeof DialogV2Class?.confirm === "function") {
            const listHtml = result.reload.allEntries
              .map(e => `<li><strong>${escapeHtml(e.sourceTitle)}</strong>: ${escapeHtml(e.name)}</li>`)
              .join("");
            const reloadNow = await DialogV2Class.confirm({
              modal: true,
              window: {title: l("Plan.ReloadPromptTitle")},
              content: `<p>${escapeHtml(l("Plan.ReloadPromptBody"))}</p><ul>${listHtml}</ul>`,
              yes: {label: l("Plan.ReloadNow")},
              no: {label: l("Plan.ReloadLater"), default: true}
            });
            if (reloadNow) {
              await triggerReload({worldReload: result.reload.worldReloadRequired});
            }
          }
        }
        await this.close({allowUnsaved: true});
        return;
      }
    } finally {
      this.#busy = false;
      if (this.rendered) {
        this.#renderAll();
      }
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Collapsible Drawers (Plan Diff, Snapshots, Orphans, Mouse Controls)       */
  /* -------------------------------------------------------------------------- */

  /** @param {WorkbenchDrawer} drawer */
  #toggleDrawer(drawer) {
    const view = this.#requireView();
    view.drawerOpen = view.drawerOpen === drawer ? "none" : drawer;
    this.#renderTopbar();
    this.#renderFooter();
    this.#renderDrawer();
  }

  #closeDrawer() {
    const view = this.#requireView();
    if (view.drawerOpen === "none") return;
    view.drawerOpen = "none";
    this.#renderTopbar();
    this.#renderFooter();
    this.#renderDrawer();
  }

  #renderDrawer() {
    if (!this.#drawerBackdropEl) return;
    const view = this.#requireView();
    if (view.drawerOpen === "none") {
      this.#drawerBackdropEl.hidden = true;
      this.#drawerBackdropEl.replaceChildren();
      return;
    }

    this.#drawerBackdropEl.hidden = false;
    let content;
    if (view.drawerOpen === "plan") {
      content = this.#buildPlanDrawer();
    } else if (view.drawerOpen === "snapshots") {
      content = this.#buildSnapshotsDrawer();
    } else if (view.drawerOpen === "orphans") {
      content = this.#buildOrphansDrawer();
    } else {
      content = this.#buildMouseDrawer();
    }
    this.#drawerBackdropEl.replaceChildren(content);
  }

  #buildPlanDrawer() {
    const summary = summarizeChangePlan(this.#plan);
    const drawer = el("section", "cl-drawer");
    drawer.dataset.drawer = "plan";

    const head = el("div", "cl-drawer__head");
    head.append(el("h3", "cl-drawer__title", `${l("Plan.Title")} (${summary.totalCount})`));
    const closeBtn = btn({
      action: "close-drawer",
      iconClass: "fa-solid fa-xmark",
      label: l("Plan.Close"),
      className: "cl-btn cl-btn--quiet cl-btn--xs"
    });
    closeBtn.addEventListener("click", () => this.#closeDrawer());
    head.append(closeBtn);

    const body = el("div", "cl-drawer__body");

    if (summary.reload.required) {
      const box = el("div", "cl-reload-box");
      const boxHead = el("div", "cl-reload-box__head");
      boxHead.append(el("span", "", t("Plan.ReloadWarningTitle", {count: summary.reload.allEntries.length})));
      box.append(boxHead);
      if (summary.reload.worldReloadRequired) {
        box.append(el("div", "", t("Plan.ReloadWorldNotice", {
          items: summary.reload.worldEntries.map(e => `${e.sourceTitle}: ${e.name}`).join(", ")
        })));
      }
      if (summary.reload.clientReloadRequired) {
        box.append(el("div", "", t("Plan.ReloadClientNotice", {
          items: summary.reload.clientEntries.map(e => `${e.sourceTitle}: ${e.name}`).join(", ")
        })));
      }
      body.append(box);
    } else if (summary.keybindingCount > 0) {
      body.append(el("div", "cl-row__meta", l("Plan.KeybindingsNoReload")));
    }

    if (summary.entries.length === 0) {
      body.append(this.#buildEmptyState("fa-solid fa-check-circle", l("Plan.NoPending")));
    } else {
      const list = el("div", "cl-list");
      for (const entry of summary.entries) {
        const row = el("div", "cl-diff-row");
        row.dataset.diffId = entry.id;

        const left = el("div", "cl-row__info");
        const line = el("div", "cl-row__titleline");
        line.append(
          el("strong", "", entry.name),
          el("span", "cl-badge", entry.kind === "setting" ? l("Plan.KindSetting") : l("Plan.KindKeybinding")),
          el("span", `cl-badge cl-badge--${entry.scope}`, l(`CONFIGLENS.Scope.${entry.scope}`)),
          el("span", "cl-badge", entry.sourceTitle)
        );
        if (entry.requiresReload) {
          line.append(el("span", "cl-badge cl-badge--reload", l("Setting.RequiresReload")));
        }
        left.append(line, el("div", "cl-row__meta", entry.id));

        const vals = el("div", "cl-diff-values");
        vals.append(
          el("span", "cl-diff-before", entry.beforeDisplay),
          ic("fa-solid fa-arrow-right"),
          el("span", "cl-diff-after", entry.afterDisplay)
        );

        const undoBtn = btn({
          action: "undo-plan-entry",
          iconClass: "fa-solid fa-rotate-left",
          label: l("Plan.UndoItem"),
          className: "cl-btn cl-btn--quiet cl-btn--xs"
        });
        undoBtn.addEventListener("click", () => {
          this.#plan = removeDraftEntry(this.#plan, entry.kind, entry.id);
          this.#afterPlanChange();
        });

        row.append(left, vals, undoBtn);
        list.append(row);
      }
      body.append(list);
    }

    const foot = el("div", "cl-drawer__foot");
    const discardBtn = btn({
      action: "drawer-discard-all",
      label: l("Plan.ClearAll"),
      className: "cl-btn cl-btn--quiet",
      disabled: summary.totalCount === 0
    });
    discardBtn.addEventListener("click", () => {
      this.#plan = clearChangePlan();
      this.#afterPlanChange();
    });
    const right = el("div", "cl-footer__right");
    const applyBtn = btn({
      action: "drawer-apply",
      iconClass: "fa-solid fa-check",
      label: l("Plan.Apply"),
      className: "cl-btn cl-btn--primary",
      disabled: summary.totalCount === 0 || this.#busy
    });
    applyBtn.addEventListener("click", () => {
      void this.#commitPlan({closeAfter: false});
    });
    const applyCloseBtn = btn({
      action: "drawer-apply-close",
      iconClass: "fa-solid fa-check-double",
      label: l("Plan.ApplyAndClose"),
      className: "cl-btn",
      disabled: summary.totalCount === 0 || this.#busy
    });
    applyCloseBtn.addEventListener("click", () => {
      void this.#commitPlan({closeAfter: true});
    });
    right.append(applyBtn, applyCloseBtn);
    foot.append(discardBtn, right);

    drawer.append(head, body, foot);
    return drawer;
  }

  #buildSnapshotsDrawer() {
    const catalog = this.#requireCatalog();
    const drawer = el("section", "cl-drawer");
    drawer.dataset.drawer = "snapshots";

    const head = el("div", "cl-drawer__head");
    head.append(el("h3", "cl-drawer__title", l("Snapshot.Title")));
    const closeBtn = btn({
      action: "close-drawer",
      iconClass: "fa-solid fa-xmark",
      label: l("Plan.Close"),
      className: "cl-btn cl-btn--quiet cl-btn--xs"
    });
    closeBtn.addEventListener("click", () => this.#closeDrawer());
    head.append(closeBtn);

    const body = el("div", "cl-drawer__body");

    // Sub-tabs
    const tabsBar = el("div", "cl-tabs-bar");
    /** @type {Array<{ id: "export" | "import" | "restore", label: string }>} */
    const tabSpecs = [
      {id: "export", label: l("Snapshot.ExportTab")},
      {id: "import", label: l("Snapshot.ImportTab")},
      {id: "restore", label: `${l("Snapshot.RestorePointsTab")} (${this.#restorePoints.length})`}
    ];
    for (const spec of tabSpecs) {
      const tb = btn({
        label: spec.label,
        className: `cl-btn cl-btn--xs${this.#snapshotTab === spec.id ? " cl-btn--active" : " cl-btn--quiet"}`
      });
      tb.dataset.snapshotTab = spec.id;
      tb.addEventListener("click", () => {
        this.#snapshotTab = spec.id;
        this.#renderDrawer();
      });
      tabsBar.append(tb);
    }
    body.append(tabsBar);

    if (this.#snapshotTab === "export") {
      body.append(this.#buildSnapshotExportTab(catalog));
    } else if (this.#snapshotTab === "import") {
      body.append(this.#buildSnapshotImportTab(catalog));
    } else {
      body.append(this.#buildRestorePointsTab(catalog));
    }

    drawer.append(head, body);

    if (this.#snapshotTab === "import" && this.#importPreview) {
      const preview = this.#importPreview;
      const selectedCount = preview.entries.filter(e => e.status === "changed" && e.selected).length;
      const foot = el("div", "cl-drawer__foot");
      foot.append(el("span", "cl-row__meta", t("Snapshot.PreviewSummary", preview.counts)));
      const stageBtn = btn({
        action: "stage-snapshot-selected",
        iconClass: "fa-solid fa-layer-group",
        label: t("Snapshot.ApplySelected", {count: selectedCount}),
        className: "cl-btn cl-btn--primary",
        disabled: selectedCount === 0
      });
      stageBtn.addEventListener("click", () => {
        const staged = stageSnapshotDiffSelection(this.#plan, preview, catalog, null, {
          protectedKeys: readProtectedKeys()
        });
        this.#plan = staged.plan;
        this.#requireView().drawerOpen = "plan";
        this.#afterPlanChange();
      });
      foot.append(stageBtn);
      drawer.append(foot);
    }

    return drawer;
  }

  /** @param {ConfigCatalog} catalog */
  #buildSnapshotExportTab(catalog) {
    const wrap = el("div", "cl-section-block");

    // Preset chips
    const presetCard = el("div", "cl-field-card");
    presetCard.append(el("label", "", l("Snapshot.ExportPresetLabel")));
    const presetRow = el("div", "cl-chips");
    /** @type {Array<{ id: SnapshotPresetMode, label: string, gmOnly?: boolean }>} */
    const presets = [
      {id: "all", label: l("Snapshot.PresetAll")},
      {id: "modules", label: l("Snapshot.PresetModules")},
      {id: "scopes", label: l("Snapshot.PresetScopes")},
      {id: "modified", label: l("Snapshot.PresetModified")},
      {id: "player-preset", label: l("Snapshot.PresetPlayer"), gmOnly: true}
    ];
    for (const p of presets) {
      if (p.gmOnly && !catalog.isGM) continue;
      const chip = el("button", `cl-chip${this.#exportPreset === p.id ? " is-active" : ""}`, p.label);
      chip.type = "button";
      chip.dataset.exportPreset = p.id;
      chip.addEventListener("click", () => {
        this.#exportPreset = p.id;
        if (p.id === "modified") this.#exportModifiedOnly = true;
        this.#renderDrawer();
      });
      presetRow.append(chip);
    }
    presetCard.append(presetRow);
    if (this.#exportPreset === "player-preset") {
      presetCard.append(el("div", "cl-row__meta", l("Snapshot.PlayerPresetHint")));
    }
    wrap.append(presetCard);

    const grid = el("div", "cl-form-grid");

    // Label + Options
    const metaCard = el("div", "cl-field-card");
    metaCard.append(el("label", "", l("Snapshot.LabelField")));
    const labelInput = el("input", "cl-input");
    labelInput.type = "text";
    labelInput.value = this.#exportLabel;
    labelInput.placeholder = l("Snapshot.LabelPlaceholder");
    labelInput.addEventListener("input", () => {
      this.#exportLabel = labelInput.value;
    });
    metaCard.append(labelInput);

    const modOnlyLabel = el("label", "cl-check-row");
    const modOnlyCb = el("input");
    modOnlyCb.type = "checkbox";
    modOnlyCb.checked = this.#exportPreset === "modified" || this.#exportModifiedOnly;
    modOnlyCb.disabled = this.#exportPreset === "modified";
    modOnlyCb.addEventListener("change", () => {
      this.#exportModifiedOnly = modOnlyCb.checked;
    });
    modOnlyLabel.append(modOnlyCb, el("span", "", l("Snapshot.ModifiedOnly")));
    metaCard.append(modOnlyLabel);

    const kbLabel = el("label", "cl-check-row");
    const kbCb = el("input");
    kbCb.type = "checkbox";
    kbCb.checked = this.#exportIncludeKeybindings;
    kbCb.addEventListener("change", () => {
      this.#exportIncludeKeybindings = kbCb.checked;
    });
    kbLabel.append(kbCb, el("span", "", l("Snapshot.IncludeKeybindings")));
    metaCard.append(kbLabel);
    grid.append(metaCard);

    if (this.#exportPreset === "scopes") {
      const scopesCard = el("div", "cl-field-card");
      scopesCard.append(el("label", "", l("Snapshot.SelectScopes")));
      /** @type {SettingScope[]} */
      const scopes = catalog.isGM ? ["world", "user", "client"] : ["user", "client"];
      for (const sc of scopes) {
        const row = el("label", "cl-check-row");
        const cb = el("input");
        cb.type = "checkbox";
        cb.checked = this.#exportScopes.has(sc);
        cb.addEventListener("change", () => {
          if (cb.checked) this.#exportScopes.add(sc);
          else this.#exportScopes.delete(sc);
        });
        row.append(cb, el("span", "", l(`CONFIGLENS.Scope.${sc}`)));
        scopesCard.append(row);
      }
      grid.append(scopesCard);
    }

    if (this.#exportPreset === "modules") {
      const modsCard = el("div", "cl-field-card");
      modsCard.append(el("label", "", l("Snapshot.SelectModules")));
      const list = el("div", "cl-list");
      list.style.maxHeight = "150px";
      list.style.overflowY = "auto";
      for (const src of catalog.sourcesList) {
        const row = el("label", "cl-check-row");
        const cb = el("input");
        cb.type = "checkbox";
        cb.checked = this.#exportModules.has(src.id);
        cb.addEventListener("change", () => {
          if (cb.checked) this.#exportModules.add(src.id);
          else this.#exportModules.delete(src.id);
        });
        row.append(cb, el("span", "", src.kind === "core" ? l("Source.Core") : src.title));
        list.append(row);
      }
      modsCard.append(list);
      grid.append(modsCard);
    }

    wrap.append(grid);

    const buildCurrentExport = () => buildSnapshot(catalog, {
      preset: this.#exportPreset,
      label: this.#exportLabel.trim() || this.#exportPreset,
      modules: this.#exportPreset === "modules" ? Array.from(this.#exportModules) : undefined,
      scopes: this.#exportPreset === "scopes" ? Array.from(this.#exportScopes) : undefined,
      modifiedOnly: this.#exportPreset === "modified" || this.#exportModifiedOnly,
      includeKeybindings: this.#exportIncludeKeybindings,
      worldId: typeof game !== "undefined" ? String(game.world?.id ?? "") : "",
      systemId: typeof game !== "undefined" ? String(game.system?.id ?? "") : "",
      foundryVersion: typeof game !== "undefined" ? String(game.version ?? "") : ""
    });

    const actions = el("div", "cl-footer__right");
    const saveRpBtn = btn({
      action: "save-restore-point",
      iconClass: "fa-solid fa-clock-rotate-left",
      label: l("Snapshot.CreateRestorePoint"),
      className: "cl-btn"
    });
    saveRpBtn.addEventListener("click", () => {
      void this.#saveLocalRestorePoint(this.#exportLabel.trim() || undefined);
    });

    const copyBtn = btn({
      action: "copy-snapshot-json",
      iconClass: "fa-solid fa-copy",
      label: l("Snapshot.CopyJson"),
      className: "cl-btn"
    });
    copyBtn.addEventListener("click", () => {
      const json = serializeSnapshot(buildCurrentExport());
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(json).then(() => notify(l("Snapshot.Copied"), "info"));
      } else {
        this.#importText = json;
        notify(l("Snapshot.Copied"), "info");
      }
    });

    const dlBtn = btn({
      action: "download-snapshot-json",
      iconClass: "fa-solid fa-download",
      label: l("Snapshot.Download"),
      className: "cl-btn cl-btn--primary"
    });
    dlBtn.addEventListener("click", () => {
      const snap = buildCurrentExport();
      const json = serializeSnapshot(snap);
      const blob = new Blob([json], {type: "application/json"});
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `config-lens-${this.#exportPreset}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    actions.append(saveRpBtn, copyBtn, dlBtn);
    wrap.append(actions);
    return wrap;
  }

  /** @param {ConfigCatalog} catalog */
  #buildSnapshotImportTab(catalog) {
    const wrap = el("div", "cl-section-block");

    const inputCard = el("div", "cl-field-card");
    const fileRow = el("div", "cl-footer__left");
    const fileLabel = el("label", "cl-btn cl-btn--xs");
    fileLabel.append(ic("fa-solid fa-file-import"), el("span", "", l("Snapshot.ImportFile")));
    const fileInput = el("input");
    fileInput.type = "file";
    fileInput.accept = ".json,application/json";
    fileInput.hidden = true;
    fileInput.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      void file.text().then(text => {
        this.#importText = text;
        this.#inspectImportText(catalog);
      });
    });
    fileLabel.append(fileInput);

    const rpBtn = btn({
      action: "pre-import-restore-point",
      iconClass: "fa-solid fa-shield-halved",
      label: l("Snapshot.CreateRestorePoint"),
      className: "cl-btn cl-btn--xs"
    });
    rpBtn.addEventListener("click", () => {
      void this.#saveLocalRestorePoint();
    });
    fileRow.append(fileLabel, rpBtn);
    inputCard.append(fileRow);

    inputCard.append(el("label", "", l("Snapshot.ImportPaste")));
    const ta = el("textarea", "cl-textarea");
    ta.dataset.role = "snapshot-import-text";
    ta.value = this.#importText;
    ta.placeholder = l("Snapshot.PastePlaceholder");
    ta.addEventListener("input", () => {
      this.#importText = ta.value;
    });
    inputCard.append(ta);

    const inspectBtn = btn({
      action: "inspect-snapshot-diff",
      iconClass: "fa-solid fa-magnifying-glass",
      label: l("Snapshot.ParsePreview"),
      className: "cl-btn cl-btn--primary cl-btn--xs"
    });
    inspectBtn.addEventListener("click", () => this.#inspectImportText(catalog));
    inputCard.append(inspectBtn);
    wrap.append(inputCard);

    if (this.#importErrors.length > 0) {
      for (const err of this.#importErrors) {
        const msg = el("div", "cl-validation-msg");
        msg.append(ic("fa-solid fa-circle-exclamation"), el("span", "", err));
        wrap.append(msg);
      }
    }

    if (this.#importPreview) {
      const preview = this.#importPreview;
      const summaryLine = el("div", "cl-search-banner");
      summaryLine.append(el("strong", "", t("Snapshot.PreviewSummary", preview.counts)));

      const bulkBar = el("div", "cl-footer__left");
      const selAll = btn({
        action: "snapshot-select-all",
        label: l("Snapshot.SelectAllChanged"),
        className: "cl-btn cl-btn--xs"
      });
      selAll.addEventListener("click", () => {
        this.#importPreview = setAllSnapshotDiffSelections(preview, true);
        this.#renderDrawer();
      });
      const selNone = btn({
        action: "snapshot-select-none",
        label: l("Snapshot.SelectNone"),
        className: "cl-btn cl-btn--quiet cl-btn--xs"
      });
      selNone.addEventListener("click", () => {
        this.#importPreview = setAllSnapshotDiffSelections(preview, false);
        this.#renderDrawer();
      });
      bulkBar.append(selAll, selNone);
      summaryLine.append(bulkBar);
      wrap.append(summaryLine);

      const table = el("table", "cl-table");
      const thead = el("thead");
      const trH = el("tr");
      trH.append(
        el("th", "", ""),
        el("th", "", l("Mode.Settings")),
        el("th", "", l("Plan.Before")),
        el("th", "", l("Plan.After")),
        el("th", "", "")
      );
      thead.append(trH);
      table.append(thead);

      const tbody = el("tbody");
      for (const entry of preview.entries) {
        const tr = el("tr");
        tr.dataset.snapshotEntryId = entry.id;
        tr.dataset.snapshotStatus = entry.status;

        const tdCheck = el("td");
        const cb = el("input");
        cb.type = "checkbox";
        cb.checked = entry.selected;
        cb.disabled = entry.status !== "changed";
        cb.addEventListener("change", () => {
          this.#importPreview = toggleSnapshotDiffSelection(preview, entry.id, cb.checked, entry.kind);
          this.#renderDrawer();
        });
        tdCheck.append(cb);

        const tdName = el("td");
        tdName.append(el("strong", "", entry.name), el("div", "cl-row__meta", `${entry.sourceTitle} · ${entry.id}`));

        const tdCur = el("td", "", entry.currentDisplay);
        const tdInc = el("td", "", entry.incomingDisplay);

        const statusCls = entry.status === "changed"
          ? "cl-badge--dirty"
          : (entry.status === "forbidden" || entry.status === "invalid" ? "cl-badge--conflict" : "");
        const tdStatus = el("td");
        tdStatus.append(el("span", `cl-badge ${statusCls}`, l(`CONFIGLENS.Snapshot.Status.${entry.status}`)));

        tr.append(tdCheck, tdName, tdCur, tdInc, tdStatus);
        tbody.append(tr);
      }
      table.append(tbody);
      wrap.append(table);
    }

    return wrap;
  }

  /** @param {ConfigCatalog} catalog */
  #inspectImportText(catalog) {
    const parsed = parseSnapshot(this.#importText);
    if (!parsed.ok || !parsed.snapshot) {
      this.#importErrors = parsed.errors.map(formatIssue);
      this.#importPreview = null;
      this.#renderDrawer();
      return;
    }
    this.#importErrors = [];
    this.#importPreview = buildSnapshotDiffPreview(parsed.snapshot, catalog, {
      protectedKeys: readProtectedKeys()
    });
    this.#renderDrawer();
  }

  /** @param {ConfigCatalog} catalog */
  #buildRestorePointsTab(catalog) {
    const wrap = el("div", "cl-section-block");
    const createBtn = btn({
      action: "create-restore-point",
      iconClass: "fa-solid fa-plus",
      label: l("Snapshot.CreateRestorePoint"),
      className: "cl-btn cl-btn--primary cl-btn--xs"
    });
    createBtn.addEventListener("click", () => {
      void this.#saveLocalRestorePoint();
    });
    wrap.append(createBtn);

    if (!this.#restorePoints.length) {
      wrap.append(this.#buildEmptyState("fa-solid fa-clock-rotate-left", l("Snapshot.RestorePointEmpty")));
      return wrap;
    }

    const list = el("div", "cl-list");
    for (const rp of this.#restorePoints) {
      const row = el("div", "cl-diff-row");
      const left = el("div", "cl-row__info");
      left.append(
        el("strong", "", rp.label),
        el("div", "cl-row__meta", `${new Date(rp.createdAt).toLocaleString()} · ${t("Source.SettingsCount", {count: rp.settingCount})} · ${t("Source.KeybindingsCount", {count: rp.keybindingCount})}`)
      );
      const previewBtn = btn({
        action: "preview-restore-point",
        iconClass: "fa-solid fa-magnifying-glass",
        label: l("Snapshot.RestorePointApply"),
        className: "cl-btn cl-btn--xs"
      });
      previewBtn.addEventListener("click", () => {
        this.#importPreview = previewRestorePoint(rp, catalog, {protectedKeys: readProtectedKeys()});
        this.#importErrors = [];
        this.#snapshotTab = "import";
        this.#renderDrawer();
      });
      const delBtn = btn({
        action: "delete-restore-point",
        iconClass: "fa-solid fa-trash",
        label: l("Snapshot.RestorePointDelete"),
        className: "cl-btn cl-btn--danger cl-btn--xs"
      });
      delBtn.addEventListener("click", () => {
        this.#restorePoints = removeRestorePoint(this.#restorePoints, rp.id);
        void saveRestorePoints(this.#restorePoints);
        this.#renderDrawer();
      });
      row.append(left, previewBtn, delBtn);
      list.append(row);
    }
    wrap.append(list);
    return wrap;
  }

  /** @param {string} [label] */
  async #saveLocalRestorePoint(label) {
    const catalog = this.#requireCatalog();
    const rp = createRestorePoint(catalog, {
      label: label || `Restore ${new Date().toLocaleTimeString()}`,
      worldId: typeof game !== "undefined" ? String(game.world?.id ?? "") : "",
      systemId: typeof game !== "undefined" ? String(game.system?.id ?? "") : ""
    });
    this.#restorePoints = pushRestorePoint(this.#restorePoints, rp);
    await saveRestorePoints(this.#restorePoints);
    notify(l("Snapshot.RestorePointSaved"), "info");
    this.#renderDrawer();
  }

  /* Orphaned Settings Inspector & Cleanup Drawer */

  #refreshOrphans() {
    const input = readOrphanDetectionInput();
    this.#orphanReport = detectOrphanedSettings(input);
    const validScoped = new Set(this.#orphanReport.entries.map(e => `${e.storageScope}:${e.fullKey}`));
    for (const k of Array.from(this.#orphanSelected)) {
      if (!validScoped.has(k)) this.#orphanSelected.delete(k);
    }
  }

  #buildOrphansDrawer() {
    const catalog = this.#requireCatalog();
    if (!this.#orphanReport) this.#refreshOrphans();
    const report = /** @type {OrphanReport} */ (this.#orphanReport);

    const drawer = el("section", "cl-drawer");
    drawer.dataset.drawer = "orphans";

    const head = el("div", "cl-drawer__head");
    head.append(el("h3", "cl-drawer__title", `${l("Orphan.Title")} (${report.totalCount})`));
    const headRight = el("div", "cl-footer__right");
    const refreshBtn = btn({
      action: "refresh-orphans",
      iconClass: "fa-solid fa-arrows-rotate",
      label: l("Orphan.Refresh"),
      className: "cl-btn cl-btn--quiet cl-btn--xs"
    });
    refreshBtn.addEventListener("click", () => {
      this.#refreshOrphans();
      this.#renderDrawer();
    });
    const closeBtn = btn({
      action: "close-drawer",
      iconClass: "fa-solid fa-xmark",
      label: l("Plan.Close"),
      className: "cl-btn cl-btn--quiet cl-btn--xs"
    });
    closeBtn.addEventListener("click", () => this.#closeDrawer());
    headRight.append(refreshBtn, closeBtn);
    head.append(headRight);

    const body = el("div", "cl-drawer__body");
    body.append(el("div", "cl-row__meta", l("Orphan.Subtitle")));
    if (!catalog.isGM) {
      body.append(el("div", "cl-badge cl-badge--reload", l("Orphan.ReadOnlyWorldHint")));
    }

    if (report.totalCount === 0) {
      body.append(this.#buildEmptyState("fa-solid fa-sparkles", l("Orphan.Empty")));
    } else {
      const bar = el("div", "cl-footer__left");
      const selAllBtn = btn({
        action: "orphan-select-all",
        label: l("Orphan.SelectAll"),
        className: "cl-btn cl-btn--xs"
      });
      selAllBtn.addEventListener("click", () => {
        for (const entry of report.entries) {
          if (entry.canDelete) this.#orphanSelected.add(`${entry.storageScope}:${entry.fullKey}`);
        }
        this.#renderDrawer();
      });
      const selNoneBtn = btn({
        action: "orphan-select-none",
        label: l("Orphan.SelectNone"),
        className: "cl-btn cl-btn--quiet cl-btn--xs"
      });
      selNoneBtn.addEventListener("click", () => {
        this.#orphanSelected.clear();
        this.#renderDrawer();
      });
      bar.append(selAllBtn, selNoneBtn);
      body.append(bar);

      for (const group of report.groups) {
        const sec = el("div", "cl-field-card");
        const gHead = el("div", "cl-row__titleline");
        gHead.append(
          el("strong", "", group.moduleTitle ? `${group.moduleTitle} (${group.namespace})` : group.namespace),
          el("span", "cl-badge", l(`CONFIGLENS.Orphan.Status.${group.status}`))
        );
        sec.append(gHead);

        for (const entry of group.entries) {
          const scopedId = `${entry.storageScope}:${entry.fullKey}`;
          const row = el("label", "cl-check-row");
          const cb = el("input");
          cb.type = "checkbox";
          cb.checked = this.#orphanSelected.has(scopedId);
          cb.disabled = !entry.canDelete;
          cb.addEventListener("change", () => {
            if (cb.checked) this.#orphanSelected.add(scopedId);
            else this.#orphanSelected.delete(scopedId);
            this.#renderDrawer();
          });
          row.append(
            cb,
            el("span", `cl-badge cl-badge--${entry.storageScope === "world" ? "world" : "client"}`,
              entry.storageScope === "world" ? l("Orphan.ScopeWorld") : l("Orphan.ScopeClient")),
            el("code", "", entry.fullKey),
            el("span", "cl-row__meta", entry.valuePreview)
          );
          sec.append(row);
        }
        body.append(sec);
      }
    }

    const foot = el("div", "cl-drawer__foot");
    const delCount = this.#orphanSelected.size;
    const delBtn = btn({
      action: "delete-selected-orphans",
      iconClass: "fa-solid fa-trash",
      label: t("Orphan.DeleteSelected", {count: delCount}),
      className: "cl-btn cl-btn--danger",
      disabled: delCount === 0
    });
    delBtn.addEventListener("click", () => {
      void this.#confirmAndDeleteOrphans(report);
    });
    foot.append(el("span", "cl-row__meta", ""), delBtn);

    drawer.append(head, body, foot);
    return drawer;
  }

  /** @param {OrphanReport} report */
  async #confirmAndDeleteOrphans(report) {
    const count = this.#orphanSelected.size;
    if (count === 0) return;

    const DialogV2Class = typeof foundry !== "undefined" ? foundry?.applications?.api?.DialogV2 : undefined;
    if (typeof DialogV2Class?.confirm === "function") {
      const ok = await DialogV2Class.confirm({
        modal: true,
        window: {title: l("Orphan.ConfirmDeleteTitle")},
        content: `<p>${escapeHtml(t("Orphan.ConfirmDeleteBody", {count}))}</p>`,
        yes: {label: t("Orphan.DeleteSelected", {count})},
        no: {label: l("Plan.Close"), default: true}
      });
      if (!ok) return;
    }

    const catalog = this.#requireCatalog();
    const systemId = typeof game !== "undefined" ? String(game.system?.id ?? "") : "";
    const cleanupPlan = buildOrphanCleanupPlan(report, Array.from(this.#orphanSelected), {
      isGM: catalog.isGM,
      protectedNamespaces: ["core", systemId, MODULE_ID].filter(Boolean)
    });
    const res = await executeOrphanCleanup(cleanupPlan);
    const totalDeleted = res.deletedWorld.length + res.deletedClient.length;
    this.#orphanSelected.clear();
    this.#refreshOrphans();
    notify(t("Orphan.DeleteSuccess", {count: totalDeleted}), "info");
    this.#renderDrawer();
  }

  /* Mouse Controls Readonly Reference Drawer */

  #buildMouseDrawer() {
    const catalog = this.#requireCatalog();
    const drawer = el("section", "cl-drawer");
    drawer.dataset.drawer = "mouse";

    const head = el("div", "cl-drawer__head");
    head.append(el("h3", "cl-drawer__title", l("Keybinding.MouseActionsTitle")));
    const closeBtn = btn({
      action: "close-drawer",
      iconClass: "fa-solid fa-xmark",
      label: l("Plan.Close"),
      className: "cl-btn cl-btn--quiet cl-btn--xs"
    });
    closeBtn.addEventListener("click", () => this.#closeDrawer());
    head.append(closeBtn);

    const body = el("div", "cl-drawer__body");
    if (!catalog.mouseActions.length) {
      body.append(this.#buildEmptyState("fa-solid fa-computer-mouse", l("Keybinding.MouseActionsEmpty")));
    } else {
      /** @type {Map<string, typeof catalog.mouseActions>} */
      const byCategory = new Map();
      for (const action of catalog.mouseActions) {
        const list = byCategory.get(action.category) ?? [];
        list.push(action);
        byCategory.set(action.category, list);
      }
      for (const [category, list] of byCategory.entries()) {
        const sec = el("div", "cl-section-block");
        sec.append(el("h4", "cl-section-block__title", category));
        const grid = el("div", "cl-mouse-grid");
        for (const item of list) {
          const card = el("div", "cl-mouse-card");
          const cardHead = el("div", "cl-mouse-card__head");
          cardHead.append(
            el("strong", "", item.name),
            el("span", "cl-binding-pill cl-binding-pill--locked", item.binding)
          );
          card.append(cardHead);
          if (item.hint) card.append(el("p", "cl-menu-card__hint", item.hint));
          grid.append(card);
        }
        sec.append(grid);
        body.append(sec);
      }
    }

    drawer.append(head, body);
    return drawer;
  }

  /* -------------------------------------------------------------------------- */
  /*  Starred Items, Custom Domain Groups, Navigation & Search Helpers          */
  /* -------------------------------------------------------------------------- */

  /**
   * @param {"setting" | "menu" | "keybinding"} kind
   * @param {string} id
   * @param {boolean} starred
   */
  #buildStarButton(kind, id, starred) {
    const node = el("button", `cl-star-btn${starred ? " is-starred" : ""}`);
    node.type = "button";
    node.dataset.action = "toggle-star";
    node.dataset.starKind = kind;
    node.dataset.starId = id;
    const tip = starred ? l("Setting.Unstar") : l("Setting.Star");
    setTooltip(node, tip);
    node.setAttribute("aria-label", tip);
    node.setAttribute("aria-pressed", String(starred));
    node.append(ic(starred ? "fa-solid fa-star" : "fa-regular fa-star"));
    node.addEventListener("click", () => this.#toggleStar(kind, id));
    return node;
  }

  /**
   * @param {"setting" | "menu" | "keybinding"} kind
   * @param {string} id
   */
  #toggleStar(kind, id) {
    const field = kind === "setting"
      ? "starredSettings"
      : (kind === "menu" ? "starredMenus" : "starredKeybindings");
    const next = new Set(this.#prefs[field]);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.#prefs = {...this.#prefs, [field]: Array.from(next)};
    void saveUserPreferences(this.#prefs);
    this.#reloadCatalog();
    this.#renderRail();
    this.#renderMain();
  }

  /** @param {string} itemId */
  #buildCustomGroupButton(itemId) {
    const groups = this.#prefs.customGroups;
    const assignedCount = groups.filter(g => g.itemIds.includes(itemId)).length;
    const node = btn({
      action: "manage-item-groups",
      iconClass: assignedCount > 0 ? "fa-solid fa-folder-check" : "fa-solid fa-folder-plus",
      tooltip: l("Setting.AddToGroup"),
      className: `cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs${assignedCount > 0 ? " cl-btn--active" : ""}`
    });
    node.addEventListener("click", () => {
      void this.#promptAssignCustomGroups(itemId);
    });
    return node;
  }

  async #promptCreateCustomGroup() {
    const name = await this.#promptTextDialog(l("CustomGroup.Create"), l("CustomGroup.NamePlaceholder"), "");
    if (!name || !name.trim()) return;
    const id = `custom:${Date.now().toString(36)}`;
    this.#prefs = {
      ...this.#prefs,
      customGroups: [...this.#prefs.customGroups, {id, name: name.trim(), itemIds: []}]
    };
    await saveUserPreferences(this.#prefs);
    this.#reloadCatalog();
    this.#requireView().navView = "domains";
    this.#requireView().selectedNavId = id;
    this.#renderRail();
    this.#renderMain();
  }

  /** @param {string} groupId */
  async #promptRenameCustomGroup(groupId) {
    const targetId = normalizeCustomGroupId(groupId);
    const existing = this.#prefs.customGroups.find(g => normalizeCustomGroupId(g.id) === targetId);
    if (!existing) return;
    const name = await this.#promptTextDialog(l("CustomGroup.Rename"), l("CustomGroup.NamePlaceholder"), existing.name);
    if (!name || !name.trim()) return;
    this.#prefs = {
      ...this.#prefs,
      customGroups: this.#prefs.customGroups.map(g =>
        normalizeCustomGroupId(g.id) === targetId ? {...g, id: targetId, name: name.trim()} : g
      )
    };
    await saveUserPreferences(this.#prefs);
    this.#reloadCatalog();
    this.#renderRail();
    this.#renderMain();
  }

  /** @param {string} groupId */
  #deleteCustomGroup(groupId) {
    const targetId = normalizeCustomGroupId(groupId);
    this.#prefs = {
      ...this.#prefs,
      customGroups: this.#prefs.customGroups.filter(g => normalizeCustomGroupId(g.id) !== targetId)
    };
    void saveUserPreferences(this.#prefs);
    this.#reloadCatalog();
    this.#ensureValidSelection();
    this.#renderRail();
    this.#renderMain();
  }

  /** @param {string} itemId */
  async #promptAssignCustomGroups(itemId) {
    if (!this.#prefs.customGroups.length) {
      const name = await this.#promptTextDialog(l("CustomGroup.Create"), l("CustomGroup.NamePlaceholder"), "");
      if (!name || !name.trim()) return;
      const id = `custom:${Date.now().toString(36)}`;
      this.#prefs = {
        ...this.#prefs,
        customGroups: [{id, name: name.trim(), itemIds: [itemId]}]
      };
      await saveUserPreferences(this.#prefs);
      this.#reloadCatalog();
      this.#renderRail();
      this.#renderMain();
      return;
    }

    const DialogV2Class = typeof foundry !== "undefined" ? foundry?.applications?.api?.DialogV2 : undefined;
    const promptFn = /** @type {((opts: Record<string, unknown>) => Promise<unknown>) | undefined} */ (
      /** @type {unknown} */ (DialogV2Class?.prompt)
    );
    if (typeof promptFn !== "function") {
      // Fallback for minimal test environments: toggle membership in first group.
      const first = this.#prefs.customGroups[0];
      const firstId = normalizeCustomGroupId(first.id);
      const has = first.itemIds.includes(itemId);
      const nextIds = has ? first.itemIds.filter(x => x !== itemId) : [...first.itemIds, itemId];
      this.#prefs = {
        ...this.#prefs,
        customGroups: this.#prefs.customGroups.map(g =>
          normalizeCustomGroupId(g.id) === firstId ? {...g, id: firstId, itemIds: nextIds} : g
        )
      };
      await saveUserPreferences(this.#prefs);
      this.#reloadCatalog();
      this.#renderRail();
      this.#renderMain();
      return;
    }

    const checkboxesHtml = this.#prefs.customGroups.map(g => {
      const checked = g.itemIds.includes(itemId) ? "checked" : "";
      const normId = normalizeCustomGroupId(g.id);
      return `<label class="cl-check-row"><input type="checkbox" name="group" value="${escapeHtml(normId)}" ${checked}><span>${escapeHtml(g.name)}</span></label>`;
    }).join("");

    const selectedIds = await promptFn.call(DialogV2Class, {
      modal: true,
      window: {title: l("CustomGroup.AddItem")},
      content: `<div class="cl-list">${checkboxesHtml}</div>`,
      ok: {
        label: l("Plan.Apply"),
        callback: (/** @type {Event} */ _ev, /** @type {HTMLButtonElement} */ button) => {
          const form = button.form;
          if (!form) return [];
          return Array.from(form.querySelectorAll('input[name="group"]:checked')).map(node => /** @type {HTMLInputElement} */ (node).value);
        }
      }
    });

    if (!Array.isArray(selectedIds)) return;
    const chosen = new Set(selectedIds.map(normalizeCustomGroupId));
    this.#prefs = {
      ...this.#prefs,
      customGroups: this.#prefs.customGroups.map(g => {
        const normId = normalizeCustomGroupId(g.id);
        const set = new Set(g.itemIds);
        if (chosen.has(normId)) set.add(itemId);
        else set.delete(itemId);
        return {...g, id: normId, itemIds: Array.from(set)};
      })
    };
    await saveUserPreferences(this.#prefs);
    this.#reloadCatalog();
    this.#renderRail();
    this.#renderMain();
  }

  /**
   * @param {string} title
   * @param {string} placeholder
   * @param {string} initialValue
   * @returns {Promise<string | null>}
   */
  async #promptTextDialog(title, placeholder, initialValue) {
    const DialogV2Class = typeof foundry !== "undefined" ? foundry?.applications?.api?.DialogV2 : undefined;
    const promptFn = /** @type {((opts: Record<string, unknown>) => Promise<unknown>) | undefined} */ (
      /** @type {unknown} */ (DialogV2Class?.prompt)
    );
    if (typeof promptFn === "function") {
      const val = await promptFn.call(DialogV2Class, {
        modal: true,
        window: {title},
        content: `<input type="text" name="groupName" value="${escapeHtml(initialValue)}" placeholder="${escapeHtml(placeholder)}" autofocus style="width:100%">`,
        ok: {
          label: l("Plan.Apply"),
          callback: (/** @type {Event} */ _ev, /** @type {HTMLButtonElement} */ button) => {
            const input = /** @type {HTMLInputElement | null} */ (button.form?.querySelector('input[name="groupName"]') ?? null);
            return input?.value ?? "";
          }
        }
      });
      return typeof val === "string" ? val : null;
    }
    if (typeof window !== "undefined" && typeof window.prompt === "function") {
      return window.prompt(title, initialValue);
    }
    return null;
  }

  /** @param {WorkbenchMode} nextMode */
  #switchMode(nextMode) {
    const view = this.#requireView();
    if (view.mode === nextMode) return;
    this.#prefs = {
      ...this.#prefs,
      lastSelection: {
        ...this.#prefs.lastSelection,
        [view.mode]: view.selectedNavId
      }
    };
    view.mode = nextMode;
    view.recordingTarget = null;
    view.keyCaptureSearch = false;
    view.capturedSearchCombo = null;
    this.#keyLookupResult = null;
    this.#recordingError = null;
    view.selectedNavId = this.#prefs.lastSelection?.[nextMode] ?? null;
    this.#ensureValidSelection();
    this.#persistViewPreferences();
    this.#renderAll();
  }

  /**
   * Locate a setting, menu, or keybinding inside its owning module in Source Directory.
   * @param {"setting" | "menu" | "keybinding"} kind
   * @param {string} id
   * @param {string} namespace
   */
  #locateInModule(kind, id, namespace) {
    const view = this.#requireView();
    view.mode = kind === "keybinding" ? "keybindings" : "settings";
    view.navView = "sources";
    view.selectedNavId = namespace;
    view.query = "";
    view.activeMatchIndex = -1;
    view.capturedSearchCombo = null;
    this.#keyLookupResult = null;
    view.anchor = {kind, id, namespace};
    this.#persistViewPreferences();
    this.#renderAll();
    this.#scrollToAnchor();
  }

  /**
   * Clear global search while preserving the currently anchored item in its module context.
   */
  #clearSearchPreservingAnchor() {
    const view = this.#requireView();
    if (this.#lastSearchResult && this.#lastSearchResult.items.length > 0 && view.activeMatchIndex >= 0) {
      const current = this.#lastSearchResult.items[view.activeMatchIndex];
      if (current) this.#updateAnchorFromSearchItem(current);
    }
    view.query = "";
    view.activeMatchIndex = -1;
    this.#lastSearchResult = null;

    // Anchor preservation: if anchor belongs to a specific namespace, ensure the active view displays that item!
    if (view.anchor?.namespace && (view.anchor.kind === "setting" || view.anchor.kind === "menu" || view.anchor.kind === "keybinding")) {
      view.navView = "sources";
      view.selectedNavId = view.anchor.namespace;
    }

    this.#persistViewPreferences();
    this.#renderAll();
    this.#scrollToAnchor();
  }

  #clearKeyLookup() {
    const view = this.#requireView();
    view.keyCaptureSearch = false;
    view.capturedSearchCombo = null;
    this.#keyLookupResult = null;
    this.#renderCommandbar();
    this.#renderMain();
  }

  /** @param {1 | -1} delta */
  #stepSearchMatch(delta) {
    if (!this.#lastSearchResult || !this.#lastSearchResult.items.length) return;
    const view = this.#requireView();
    const total = this.#lastSearchResult.items.length;
    const base = view.activeMatchIndex < 0 ? 0 : view.activeMatchIndex;
    view.activeMatchIndex = (base + delta + total) % total;
    const current = this.#lastSearchResult.items[view.activeMatchIndex];
    if (current) this.#updateAnchorFromSearchItem(current);
    this.#syncSearchNavChrome();
    this.#renderMain();
    this.#scrollToActiveMatch();
  }

  /** @param {SearchResultItem} item */
  #updateAnchorFromSearchItem(item) {
    this.#requireView().anchor = {
      kind: item.kind,
      id: item.id,
      namespace: item.namespace
    };
  }

  #scrollToAnchor() {
    const anchor = this.#view?.anchor;
    if (!anchor || !this.#mainEl) return;
    const escaped = typeof CSS !== "undefined" && typeof CSS.escape === "function"
      ? CSS.escape(anchor.id)
      : anchor.id.replace(/"/g, '\\"');
    const target = this.#mainEl.querySelector(`[data-item-id="${escaped}"]`);
    if (target && typeof target.scrollIntoView === "function") {
      target.scrollIntoView({block: "nearest"});
    }
  }

  #scrollToActiveMatch() {
    const target = this.#mainEl?.querySelector(".is-match-active");
    if (target && typeof target.scrollIntoView === "function") {
      target.scrollIntoView({block: "nearest"});
    }
  }

  #afterPlanChange() {
    this.#renderRail();
    this.#renderMain();
    this.#renderFooter();
    if (this.#requireView().drawerOpen === "plan") {
      this.#renderDrawer();
    }
  }

  /**
   * @param {string} iconClass
   * @param {string} message
   * @returns {HTMLElement}
   */
  #buildEmptyState(iconClass, message) {
    const box = el("div", "cl-empty");
    box.append(ic(iconClass), el("div", "", message));
    return box;
  }
}

/**
 * Open or focus the singleton Config Lens workbench with optional mode/navigation/target options.
 * @param {ConfigLensOpenOptions} [options]
 * @returns {Promise<ConfigLensApp>}
 */
export async function openConfigLens(options = {}) {
  if (activeApp && activeApp.rendered) {
    activeApp.applyOpenOptions(options);
    if (typeof activeApp.bringToFront === "function") activeApp.bringToFront();
    return activeApp;
  }
  const app = new ConfigLensApp({configLensOptions: options});
  await app.render({force: true});
  return app;
}

/**
 * Get the currently open ConfigLensApp instance, if any.
 * @returns {ConfigLensApp | null}
 */
export function getActiveConfigLensApp() {
  return activeApp;
}
