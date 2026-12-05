// @ts-check

/**
 * Config Lens ApplicationV2 Dual-Mode Workbench.
 * Shows every visible setting or keybinding on one continuous page with an
 * outline rail, three section arrangements, in-place search and filter chips,
 * key-capture reverse lookup, direct editing, conflict firing order, reviewable
 * change plans, snapshots/restore points, and orphaned setting cleanup.
 */

import {
  areSettingValuesEquivalent,
  BUILTIN_DOMAINS,
  buildConfigCatalog,
  canonicalizeSettingValue,
  detectKeybindingConflicts,
  formatComboDisplay,
  normalizeColorValue
} from "./catalog.mjs";
import {
  addEditableKeybinding,
  areKeybindingListsEqual,
  clearChangePlan,
  createChangePlan,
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
  normalizeRecordedCombo,
  searchCatalog
} from "./search.mjs";
import {buildPageOutline, normalizeArrangement, normalizeCustomGroupId} from "./outline.mjs";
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
 * @typedef {import('../../types/config-lens.d.ts').HighlightRange} HighlightRange
 * @typedef {import('../../types/config-lens.d.ts').KeyComboLookupResult} KeyComboLookupResult
 * @typedef {import('../../types/config-lens.d.ts').KeybindingCombo} KeybindingCombo
 * @typedef {import('../../types/config-lens.d.ts').KeybindingConflictGroup} KeybindingConflictGroup
 * @typedef {import('../../types/config-lens.d.ts').KeybindingRecord} KeybindingRecord
 * @typedef {import('../../types/config-lens.d.ts').KeybindingsFilterState} KeybindingsFilterState
 * @typedef {import('../../types/config-lens.d.ts').MenuRecord} MenuRecord
 * @typedef {import('../../types/config-lens.d.ts').OrphanReport} OrphanReport
 * @typedef {import('../../types/config-lens.d.ts').PageArrangement} PageArrangement
 * @typedef {import('../../types/config-lens.d.ts').PageGroup} PageGroup
 * @typedef {import('../../types/config-lens.d.ts').PageOutline} PageOutline
 * @typedef {import('../../types/config-lens.d.ts').PageSection} PageSection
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

/**
 * Entries the page shows under the current query and filter chips.
 * `active` is false when neither is set and the whole page is visible.
 * @typedef {{
 *   active: boolean;
 *   hasQuery: boolean;
 *   items: Map<string, SearchResultItem>;
 *   total: number;
 *   weakCount: number;
 *   matchOrder: Array<{ kind: SearchResultItem["kind"]; id: string; sectionId: string }>;
 *   sectionCounts: Map<string, number>;
 * }} PageVisibility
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
 *   expanded?: boolean | null,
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
  if (options.expanded !== null && options.expanded !== undefined) {
    node.setAttribute("aria-expanded", String(options.expanded));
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
 * Hide Foundry's tooltip when the element it describes was removed by a re-render;
 * otherwise the tooltip stays on screen with no element to leave.
 */
function dismissDetachedTooltip() {
  if (typeof game === "undefined" || typeof document === "undefined") return;
  const manager = /** @type {{ element?: HTMLElement | null, deactivate?: () => void } | undefined} */ (
    /** @type {unknown} */ (game.tooltip)
  );
  if (manager?.element && !document.body.contains(manager.element)) manager.deactivate?.();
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
    return JSON.stringify(canonicalizeSettingValue(value), null, 2);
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
    classes: ["config-lens-app", "bifrost-theme"],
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
  /** @type {PageOutline | null} */
  #outline = null;
  /** @type {ConfigCatalog | null} */
  #outlineCatalog = null;
  /** @type {Map<string, PageSection>} */
  #sectionById = new Map();
  /** @type {PageVisibility | null} */
  #visibility = null;
  /** Entry at the top of the page when a search started, restored if no match is selected. */
  /** @type {WorkbenchAnchor | null} */
  #preSearchAnchor = null;
  /** @type {Map<string, HTMLElement>} */
  #railItems = new Map();
  /** @type {string | null} */
  #renderedRailKey = null;
  #scrollSpyFrame = 0;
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
  #orphanDormantOpen = false;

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
          classes: ["config-lens-dialog", "bifrost-theme"],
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
    this.#renderedRailKey = null;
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

    this.#exportScopes = catalog.isGM ? new Set(["world", "user", "client"]) : new Set(["user", "client"]);

    this.#view = {
      mode,
      arrangement: normalizeArrangement(this.#prefs.lastArrangement),
      query: "",
      keyCaptureSearch: false,
      capturedSearchCombo: null,
      activeMatchIndex: -1,
      showWeakMatches: false,
      anchor: this.#prefs.lastAnchors?.[mode] ?? null,
      activeSectionId: null,
      troubleshootMode: Boolean(this.#prefs.troubleshootMode),
      settingsFilter: {...this.#prefs.lastFilters.settings},
      keybindingsFilter: {...this.#prefs.lastFilters.keybindings},
      collapsedSections: new Set(this.#prefs.collapsedSections ?? []),
      expandedKeybindingSections: new Set(),
      expandedHintIds: new Set(),
      drawerOpen: "none",
      recordingTarget: null
    };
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
   * Apply programmatic open options: switch mode or arrangement, reveal a module,
   * domain, setting, or keybinding, set a query, or open a drawer.
   * Preserves any existing unsaved drafts.
   * @param {ConfigLensOpenOptions} options
   */
  applyOpenOptions(options) {
    const view = this.#requireView();
    const catalog = this.#requireCatalog();
    const previousMode = view.mode;

    if (options.mode === "settings" || options.mode === "keybindings") view.mode = options.mode;
    if (options.settingKey) view.mode = "settings";
    if (options.actionId) view.mode = "keybindings";
    if (options.arrangement) view.arrangement = normalizeArrangement(options.arrangement);
    if (options.domainId) view.arrangement = "domain";

    /** @type {{ kind: "item", id: string } | { kind: "namespace", id: string } | { kind: "group", id: string } | null} */
    let reveal = null;
    if (options.settingKey) {
      const rec = catalog.settings.get(options.settingKey);
      view.anchor = {kind: "setting", id: options.settingKey, namespace: rec?.namespace};
      reveal = {kind: "item", id: options.settingKey};
    } else if (options.actionId) {
      const kb = catalog.keybindings.get(options.actionId);
      view.anchor = {kind: "keybinding", id: options.actionId, namespace: kb?.namespace};
      reveal = {kind: "item", id: options.actionId};
    } else if (options.moduleId) {
      reveal = {kind: "namespace", id: options.moduleId};
    } else if (options.domainId) {
      reveal = {kind: "group", id: options.domainId};
    } else if (view.mode !== previousMode) {
      view.anchor = this.#prefs.lastAnchors?.[view.mode] ?? null;
    }

    if (reveal || typeof options.query === "string" || view.mode !== previousMode) {
      view.query = typeof options.query === "string" ? options.query : "";
      view.activeMatchIndex = view.query.trim() ? 0 : -1;
      view.showWeakMatches = false;
    }
    if (options.drawer) {
      view.drawerOpen = options.drawer;
      if (options.drawer === "orphans") this.#refreshOrphans();
    }

    view.recordingTarget = null;
    view.keyCaptureSearch = false;
    view.capturedSearchCombo = null;
    this.#keyLookupResult = null;
    this.#recordingError = null;
    this.#persistViewPreferences();
    this.#renderAll();

    if (reveal?.kind === "item") this.#revealItem(reveal.id, "center");
    else if (reveal?.kind === "namespace") this.#scrollToNamespace(reveal.id);
    else if (reveal?.kind === "group") this.#scrollToGroup(reveal.id);
    else this.#scrollToAnchor("start");
  }

  #persistViewPreferences() {
    if (!this.#view) return;
    const view = this.#view;
    const topAnchor = this.#captureTopAnchor() ?? view.anchor;
    this.#prefs = {
      ...this.#prefs,
      lastMode: view.mode,
      lastArrangement: view.arrangement,
      collapsedSections: Array.from(view.collapsedSections),
      lastAnchors: {...this.#prefs.lastAnchors, [view.mode]: topAnchor},
      lastFilters: {
        settings: {...view.settingsFilter},
        keybindings: {...view.keybindingsFilter}
      },
      troubleshootMode: view.troubleshootMode
    };
    void saveUserPreferences(this.#prefs);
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

    main.addEventListener("scroll", () => {
      if (this.#scrollSpyFrame) return;
      const schedule = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (/** @type {() => void} */ cb) => setTimeout(cb, 16);
      this.#scrollSpyFrame = Number(schedule(() => {
        this.#scrollSpyFrame = 0;
        this.#updateScrollSpy();
      }));
    }, {passive: true});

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
      view.query.trim().length > 0 &&
      (this.#visibility?.matchOrder.length ?? 0) > 0 &&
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

  /** @param {{ resetRailScroll?: boolean }} [options] */
  #renderAll({resetRailScroll = false} = {}) {
    this.#renderTopbar();
    this.#renderCommandbar();
    this.#renderMain();
    this.#renderRail({resetScroll: resetRailScroll});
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

    const settingsBtn = el("button", "cl-mode-btn");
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

    const kbBtn = el("button", "cl-mode-btn");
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
      className: "cl-btn cl-btn--quiet",
      tooltip: l("Troubleshoot.Tooltip"),
      pressed: view.troubleshootMode
    });
    troubleshootBtn.addEventListener("click", () => {
      const anchor = this.#captureTopAnchor();
      view.troubleshootMode = !view.troubleshootMode;
      this.#persistViewPreferences();
      this.#renderTopbar();
      this.#renderMain();
      if (anchor) this.#revealItem(anchor.id, "start");
    });
    tools.append(troubleshootBtn);

    if (view.mode === "keybindings") {
      const mouseBtn = btn({
        action: "open-mouse-drawer",
        iconClass: "fa-solid fa-computer-mouse",
        label: l("Footer.MouseRef"),
        className: "cl-btn cl-btn--quiet",
        expanded: view.drawerOpen === "mouse"
      });
      mouseBtn.addEventListener("click", () => this.#toggleDrawer("mouse"));
      tools.append(mouseBtn);
    }

    const snapshotsBtn = btn({
      action: "open-snapshots-drawer",
      iconClass: "fa-solid fa-box-archive",
      label: l("Footer.Snapshots"),
      className: "cl-btn cl-btn--quiet",
      expanded: view.drawerOpen === "snapshots"
    });
    snapshotsBtn.addEventListener("click", () => this.#toggleDrawer("snapshots"));
    tools.append(snapshotsBtn);

    const orphansBtn = btn({
      action: "open-orphans-drawer",
      iconClass: "fa-solid fa-broom",
      label: l("Footer.Orphans"),
      className: "cl-btn cl-btn--quiet",
      expanded: view.drawerOpen === "orphans"
    });
    orphansBtn.addEventListener("click", () => {
      if (view.drawerOpen !== "orphans") this.#refreshOrphans();
      this.#toggleDrawer("orphans");
    });
    tools.append(orphansBtn);

    this.#topbarEl.replaceChildren(switcher, tools);
    dismissDetachedTooltip();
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
    input.addEventListener("input", () => this.#onQueryInput(input.value));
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
    const totalMatches = this.#visibility?.matchOrder.length ?? 0;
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
      className: "cl-btn",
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
        const chip = el("button", `cl-chip ${spec.cls}`, spec.label);
        chip.type = "button";
        chip.dataset.filterScope = spec.scope;
        chip.setAttribute("aria-pressed", String(active));
        chip.addEventListener("click", () => {
          const next = new Set(f.scopes);
          if (next.has(spec.scope)) next.delete(spec.scope);
          else next.add(spec.scope);
          f.scopes = Array.from(next);
          this.#onFiltersChanged();
        });
        chipsRow.append(chip);
      }

      chipsRow.append(el("span", "cl-chip-sep"));

      /** @type {Array<{ key: "modifiedOnly" | "starredOnly" | "recentOnly" | "reloadOnly" | "menusOnly" | "playerVisibleOnly", label: string, gmOnly?: boolean }>} */
      const toggles = [
        {key: "modifiedOnly", label: l("Filter.ModifiedOnly")},
        {key: "starredOnly", label: l("Filter.StarredOnly")},
        {key: "recentOnly", label: l("Filter.RecentOnly")},
        {key: "reloadOnly", label: l("Filter.ReloadOnly")},
        {key: "menusOnly", label: l("Filter.MenusOnly")},
        {key: "playerVisibleOnly", label: l("Filter.PlayerVisibleOnly"), gmOnly: true}
      ];
      for (const spec of toggles) {
        if (spec.gmOnly && !catalog.isGM) continue;
        const active = Boolean(f[spec.key]);
        const chip = el("button", "cl-chip", spec.label);
        chip.type = "button";
        chip.dataset.filterFlag = spec.key;
        chip.setAttribute("aria-pressed", String(active));
        chip.addEventListener("click", () => {
          f[spec.key] = !f[spec.key];
          this.#onFiltersChanged();
        });
        chipsRow.append(chip);
      }

      if (hasActiveSettingsFilter(f)) {
        const resetBtn = btn({
          action: "reset-filters",
          label: l("Filter.ResetFilters"),
          className: "cl-btn cl-btn--quiet cl-btn--xs"
        });
        resetBtn.addEventListener("click", () => this.#resetFilters());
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
        const chip = el("button", `cl-chip${spec.danger ? " cl-chip--danger" : ""}`, spec.label);
        chip.type = "button";
        chip.dataset.filterFlag = spec.key;
        chip.setAttribute("aria-pressed", String(active));
        chip.addEventListener("click", () => {
          f[spec.key] = !f[spec.key];
          this.#onFiltersChanged();
        });
        chipsRow.append(chip);
      }

      if (hasActiveKeybindingsFilter(f)) {
        const resetBtn = btn({
          action: "reset-filters",
          label: l("Filter.ResetFilters"),
          className: "cl-btn cl-btn--quiet cl-btn--xs"
        });
        resetBtn.addEventListener("click", () => this.#resetFilters());
        chipsRow.append(resetBtn);
      }
    }

    this.#commandbarEl.replaceChildren(topRow, chipsRow);
    dismissDetachedTooltip();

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
    const total = this.#visibility?.matchOrder.length ?? 0;
    if (nav) nav.hidden = !(view.query.trim().length > 0 && total > 0);
    if (pos) pos.textContent = total ? `${Math.max(1, view.activeMatchIndex + 1)} / ${total}` : "";
  }

  /* -------------------------------------------------------------------------- */
  /*  Outline Rail                                                              */
  /* -------------------------------------------------------------------------- */

  /** @returns {PageOutline} */
  #getOutline() {
    const view = this.#requireView();
    const catalog = this.#requireCatalog();
    const cached = this.#outline;
    if (cached && cached.mode === view.mode && cached.arrangement === view.arrangement && this.#outlineCatalog === catalog) {
      return cached;
    }
    const outline = buildPageOutline(catalog, {
      mode: view.mode,
      arrangement: view.arrangement,
      moduleDomains: this.#prefs.moduleDomains,
      customGroups: this.#prefs.customGroups
    });
    this.#outline = outline;
    this.#outlineCatalog = catalog;
    this.#sectionById = new Map(outline.sections.map(s => [s.id, s]));
    return outline;
  }

  /**
   * @param {PageSection} section
   * @returns {string}
   */
  #sectionTitle(section) {
    return section.sourceKind === "core" ? l("Source.Core") : section.title;
  }

  /**
   * Count entries, modified entries, and conflicts of one section in the current mode,
   * including staged drafts so counts follow edits immediately.
   * @param {PageSection} section
   * @param {ReturnType<typeof detectKeybindingConflicts>} liveConflicts
   */
  #sectionStats(section, liveConflicts) {
    const catalog = this.#requireCatalog();
    const view = this.#requireView();
    if (view.mode === "settings") {
      let modified = 0;
      for (const id of section.settingIds) {
        const setting = catalog.settings.get(id);
        if (setting && this.#isSettingEffectivelyModified(setting)) modified++;
      }
      return {total: section.settingIds.length + section.menuIds.length, modified, conflicts: 0};
    }
    let modified = 0;
    let conflicts = 0;
    for (const id of section.keybindingIds) {
      const kb = catalog.keybindings.get(id);
      if (!kb) continue;
      if (kb.isModified || this.#plan.keybindings.has(id)) modified++;
      if ((liveConflicts.conflictKeysByAction.get(id)?.length ?? 0) > 0) conflicts++;
    }
    return {total: section.keybindingIds.length, modified, conflicts};
  }

  /** @param {SettingRecord} setting */
  #isSettingEffectivelyModified(setting) {
    return !areSettingValuesEquivalent(getEffectiveSettingValue(this.#plan, setting), setting.defaultValue, setting);
  }

  /** @param {PageGroup} group */
  #groupTitle(group) {
    if (group.labelKey) {
      const localized = l(group.labelKey);
      if (localized !== group.labelKey) return localized;
    }
    return group.label || group.id;
  }

  /** @param {{ resetScroll?: boolean }} [options] */
  #renderRail({resetScroll = false} = {}) {
    if (!this.#railEl) return;
    const view = this.#requireView();
    const outline = this.#getOutline();
    const liveConflicts = this.#getLiveConflicts();
    const vis = this.#visibility;
    const railKey = `${view.mode}:${view.arrangement}`;
    const prevOutlineTop = !resetScroll && this.#renderedRailKey === railKey
      ? (/** @type {HTMLElement | null} */ (this.#railEl.querySelector(".cl-outline"))?.scrollTop ?? 0)
      : 0;

    const switcher = el("div", "cl-arrangement");
    switcher.setAttribute("role", "radiogroup");
    switcher.setAttribute("aria-label", l("Arrangement.Label"));
    /** @type {Array<{ id: PageArrangement, icon: string }>} */
    const specs = [
      {id: "source", icon: "fa-solid fa-cubes"},
      {id: "domain", icon: "fa-solid fa-layer-group"},
      {id: "ecosystem", icon: "fa-solid fa-diagram-project"}
    ];
    for (const spec of specs) {
      const active = view.arrangement === spec.id;
      const option = el("button", "cl-arrangement__option");
      option.type = "button";
      option.dataset.arrangement = spec.id;
      option.setAttribute("role", "radio");
      option.setAttribute("aria-checked", String(active));
      setTooltip(option, l(`CONFIGLENS.Arrangement.${spec.id}Hint`));
      option.append(ic(spec.icon), el("span", "", l(`CONFIGLENS.Arrangement.${spec.id}`)));
      option.addEventListener("click", () => this.#setArrangement(spec.id));
      switcher.append(option);
    }

    const list = el("nav", "cl-outline");
    list.setAttribute("aria-label", l("Outline.Label"));
    /** @type {Map<string, HTMLElement>} */
    const items = new Map();

    for (const group of outline.groups) {
      const sections = group.sectionIds
        .map(id => this.#sectionById.get(id))
        .filter(/** @returns {s is PageSection} */ s => Boolean(s));
      if (!sections.length) continue;
      if (group.kind !== "all") {
        const groupHits = vis?.active ? sections.reduce((sum, s) => sum + (vis.sectionCounts.get(s.id) ?? 0), 0) : null;
        const head = el("button", `cl-outline__group${groupHits === 0 ? " is-dimmed" : ""}`);
        head.type = "button";
        head.dataset.groupId = group.id;
        head.append(ic(`cl-outline__icon ${group.icon || "fa-solid fa-folder"}`), el("span", "cl-outline__label", this.#groupTitle(group)));
        if (groupHits !== null) head.append(el("span", "cl-outline__count", groupHits));
        head.addEventListener("click", () => this.#scrollToGroup(group.id));
        list.append(head);
      }

      for (const section of sections) {
        const stats = this.#sectionStats(section, liveConflicts);
        const hits = vis?.active ? (vis.sectionCounts.get(section.id) ?? 0) : null;
        const isActive = view.activeSectionId === section.id;
        const item = el("button", `cl-outline__item${hits === 0 ? " is-dimmed" : ""}`);
        item.type = "button";
        if (isActive) item.setAttribute("aria-current", "location");
        item.dataset.sectionId = section.id;
        item.style.setProperty("--depth", String(section.depth));
        const label = el("span", "cl-outline__label", this.#sectionTitle(section));
        setTooltip(item, this.#sectionTitle(section));
        item.append(label);
        if (stats.conflicts > 0) {
          const dot = el("span", "cl-outline__dot cl-outline__dot--conflict");
          setTooltip(dot, t("Outline.ConflictTooltip", {count: stats.conflicts}));
          item.append(dot);
        } else if (stats.modified > 0) {
          const dot = el("span", "cl-outline__dot cl-outline__dot--modified");
          setTooltip(dot, t("Outline.ModifiedTooltip", {count: stats.modified}));
          item.append(dot);
        }
        const countEl = el("span", "cl-outline__count", hits ?? stats.total);
        setTooltip(countEl, hits !== null ? t("Outline.HitsTooltip", {count: hits}) : t("Outline.TotalTooltip", {count: stats.total}));
        item.append(countEl);
        item.disabled = hits === 0;
        item.addEventListener("click", () => this.#scrollToSection(section.id));
        items.set(section.id, item);
        list.append(item);
      }
    }

    this.#railItems = items;
    this.#railEl.replaceChildren(switcher, list);
    list.scrollTop = prevOutlineTop;
    this.#renderedRailKey = railKey;
    dismissDetachedTooltip();
  }

  /** @param {PageArrangement} arrangement */
  #setArrangement(arrangement) {
    const view = this.#requireView();
    if (view.arrangement === arrangement) return;
    const anchor = this.#captureTopAnchor();
    view.arrangement = arrangement;
    this.#persistViewPreferences();
    this.#renderMain();
    this.#renderRail({resetScroll: true});
    if (anchor) {
      view.anchor = anchor;
      this.#revealItem(anchor.id, "start");
    } else if (this.#mainEl) {
      this.#mainEl.scrollTop = 0;
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Single-Page Main Content                                                  */
  /* -------------------------------------------------------------------------- */

  /**
   * Decide which entries the page shows under the current query and filter chips,
   * listing matches in page order with per-section hit counts.
   * @param {PageOutline} outline
   * @param {ReturnType<typeof detectKeybindingConflicts>} liveConflicts
   * @returns {PageVisibility}
   */
  #computeVisibility(outline, liveConflicts) {
    const catalog = this.#requireCatalog();
    const view = this.#requireView();
    const hasQuery = view.query.trim().length > 0;
    const hasFilter = view.mode === "settings"
      ? hasActiveSettingsFilter(view.settingsFilter)
      : hasActiveKeybindingsFilter(view.keybindingsFilter);

    /** @type {PageVisibility} */
    const vis = {
      active: hasQuery || hasFilter,
      hasQuery,
      items: new Map(),
      total: 0,
      weakCount: 0,
      matchOrder: [],
      sectionCounts: new Map()
    };
    if (!vis.active) {
      this.#lastSearchResult = null;
      return vis;
    }

    /** @type {SearchResult} */
    let res;
    if (view.mode === "settings") {
      res = searchCatalog(catalog, {mode: "settings", query: view.query, settingsFilter: view.settingsFilter});
    } else {
      const f = view.keybindingsFilter;
      res = searchCatalog(catalog, {
        mode: "keybindings",
        query: view.query,
        keybindingsFilter: {...f, conflictsOnly: false, modifiedOnly: false, unboundOnly: false}
      });
      res = {
        ...res,
        items: res.items.filter(item => {
          const kb = /** @type {KeybindingRecord} */ (item.record);
          const eff = getEffectiveKeybindings(this.#plan, kb);
          /** @type {KeybindingRecord} */
          const overlaid = {
            ...kb,
            hasConflict: (liveConflicts.conflictKeysByAction.get(kb.id)?.length ?? 0) > 0,
            isUnbound: kb.uneditable.length === 0 && eff.length === 0,
            isModified: kb.isModified || this.#plan.keybindings.has(kb.id)
          };
          return matchesKeybindingsFilter(overlaid, f);
        })
      };
    }
    this.#lastSearchResult = res;

    const strong = res.items.filter(item => item.tier === "strong");
    const showWeak = view.showWeakMatches || strong.length === 0;
    const shown = showWeak ? res.items : strong;
    vis.weakCount = res.items.length - shown.length;
    vis.total = shown.length;
    for (const item of shown) vis.items.set(item.id, item);

    for (const section of outline.sections) {
      const ids = view.mode === "settings" ? [...section.menuIds, ...section.settingIds] : section.keybindingIds;
      let count = 0;
      for (const id of ids) {
        const item = vis.items.get(id);
        if (!item) continue;
        vis.matchOrder.push({kind: item.kind, id, sectionId: section.id});
        count++;
      }
      vis.sectionCounts.set(section.id, count);
    }
    return vis;
  }

  #renderMain() {
    if (!this.#mainEl) return;
    const prevMainScroll = this.#mainEl.scrollTop;
    const catalog = this.#requireCatalog();
    const view = this.#requireView();
    const liveConflicts = this.#getLiveConflicts();
    /** @type {HTMLElement[]} */
    const nodes = [];

    // Key-capture reverse lookup replaces the page with its ranked result list.
    if (view.keyCaptureSearch || view.capturedSearchCombo) {
      this.#visibility = null;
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
      }
      this.#mainEl.replaceChildren(...nodes);
      this.#mainEl.scrollTop = prevMainScroll;
      dismissDetachedTooltip();
      return;
    }

    const outline = this.#getOutline();
    const vis = this.#computeVisibility(outline, liveConflicts);
    this.#visibility = vis;
    if (vis.matchOrder.length === 0) {
      view.activeMatchIndex = -1;
    } else if (view.activeMatchIndex >= vis.matchOrder.length || view.activeMatchIndex < 0) {
      view.activeMatchIndex = vis.hasQuery ? 0 : -1;
    }

    if (vis.active) nodes.push(this.#buildResultsBanner(vis));
    if (view.mode === "keybindings" && view.keybindingsFilter.conflictsOnly) {
      const overview = this.#buildConflictOverview(liveConflicts, vis);
      if (overview) nodes.push(overview);
    }

    const page = el("div", "cl-page");
    for (const group of outline.groups) {
      const sections = group.sectionIds
        .map(id => this.#sectionById.get(id))
        .filter(/** @returns {s is PageSection} */ s => Boolean(s))
        .filter(s => !vis.active || (vis.sectionCounts.get(s.id) ?? 0) > 0);
      if (!sections.length) continue;
      if (group.kind !== "all") page.append(this.#buildGroupHeading(group, sections, vis));
      for (const section of sections) {
        page.append(this.#buildSection(section, vis, liveConflicts));
      }
    }

    if (!page.childElementCount) {
      const empty = vis.active
        ? this.#buildEmptyState("fa-solid fa-magnifying-glass", l("Search.NoResults"))
        : this.#buildEmptyState(
          view.mode === "settings" ? "fa-solid fa-sliders" : "fa-solid fa-keyboard",
          view.mode === "settings" ? l("Setting.NoSettings") : l("Keybinding.NoKeybindings")
        );
      const hasFilter = view.mode === "settings"
        ? hasActiveSettingsFilter(view.settingsFilter)
        : hasActiveKeybindingsFilter(view.keybindingsFilter);
      if (hasFilter) {
        const clr = btn({label: l("Search.ClearFilters"), className: "cl-btn"});
        clr.addEventListener("click", () => this.#resetFilters());
        empty.append(clr);
      }
      nodes.push(empty);
    } else {
      nodes.push(page);
    }

    this.#mainEl.replaceChildren(...nodes);
    this.#mainEl.scrollTop = prevMainScroll;
    dismissDetachedTooltip();
    this.#syncSearchNavChrome();
    this.#updateScrollSpy();
  }

  /**
   * @param {PageVisibility} vis
   */
  #buildResultsBanner(vis) {
    const view = this.#requireView();
    const banner = el("div", "cl-search-banner");
    const top = el("div", "cl-search-banner__top");
    const summaryText = vis.total === 1 ? l("Search.SummaryOne") : t("Search.Summary", {count: vis.total});
    top.append(el("strong", "", summaryText));

    const actions = el("div", "cl-search-banner__actions");
    if (vis.weakCount > 0 || (view.showWeakMatches && vis.hasQuery)) {
      const weakBtn = btn({
        action: "toggle-weak-matches",
        label: view.showWeakMatches ? l("Search.HideWeak") : t("Search.ShowWeak", {count: vis.weakCount}),
        className: "cl-btn cl-btn--quiet cl-btn--xs",
        pressed: view.showWeakMatches
      });
      weakBtn.addEventListener("click", () => {
        view.showWeakMatches = !view.showWeakMatches;
        this.#renderPage();
      });
      actions.append(weakBtn);
    }
    if (vis.hasQuery) {
      const clearBtn = btn({
        action: "banner-clear-search",
        iconClass: "fa-solid fa-xmark",
        label: l("Search.Clear"),
        className: "cl-btn cl-btn--quiet cl-btn--xs"
      });
      clearBtn.addEventListener("click", () => this.#clearSearchPreservingAnchor());
      actions.append(clearBtn);
    }
    top.append(actions);
    banner.append(top);
    return banner;
  }

  /**
   * @param {PageGroup} group
   * @param {PageSection[]} sections
   * @param {PageVisibility} vis
   */
  #buildGroupHeading(group, sections, vis) {
    const heading = el("div", "cl-group-heading");
    heading.dataset.groupId = group.id;
    const title = el("h2", "cl-group-heading__title");
    title.append(ic(group.icon || "fa-solid fa-folder"), el("span", "", this.#groupTitle(group)));
    heading.append(title);
    const count = vis.active
      ? t("Section.HitsCount", {count: sections.reduce((sum, s) => sum + (vis.sectionCounts.get(s.id) ?? 0), 0)})
      : t("Section.ModulesCount", {count: sections.length});
    heading.append(el("span", "cl-group-heading__meta", count));

    if (group.kind === "custom") {
      const actions = el("div", "cl-group-heading__actions");
      const renameBtn = btn({
        action: "rename-custom-group",
        iconClass: "fa-solid fa-pen",
        tooltip: l("CustomGroup.Rename"),
        className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs"
      });
      renameBtn.addEventListener("click", () => {
        void this.#promptRenameCustomGroup(group.id);
      });
      const delBtn = btn({
        action: "delete-custom-group",
        iconClass: "fa-solid fa-trash",
        tooltip: l("CustomGroup.Delete"),
        className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs"
      });
      delBtn.addEventListener("click", () => this.#deleteCustomGroup(group.id));
      actions.append(renameBtn, delBtn);
      heading.append(actions);
    }
    return heading;
  }

  /**
   * @param {PageSection} section
   * @param {PageVisibility} vis
   * @param {ReturnType<typeof detectKeybindingConflicts>} liveConflicts
   */
  #buildSection(section, vis, liveConflicts) {
    const catalog = this.#requireCatalog();
    const view = this.#requireView();
    const collapsed = !vis.active && view.collapsedSections.has(`${view.mode}:${section.id}`);
    const wrap = el("section", `cl-section${collapsed ? " is-collapsed" : ""}`);
    wrap.dataset.sectionId = section.id;
    wrap.dataset.namespace = section.namespace;
    wrap.append(this.#buildSectionHeader(section, vis, collapsed, liveConflicts));

    const body = el("div", "cl-section__body");
    body.hidden = collapsed;
    if (!collapsed) {
      const activeId = vis.matchOrder[view.activeMatchIndex]?.id ?? null;
      /** @param {string} id */
      const shows = id => !vis.active || vis.items.has(id);
      /** @param {HTMLElement} row @param {string} id */
      const markActive = (row, id) => {
        if (id === activeId) row.classList.add("is-match-active");
        return row;
      };

      if (view.mode === "settings") {
        for (const id of section.menuIds) {
          const menu = catalog.menus.get(id);
          if (menu && shows(id)) body.append(markActive(this.#buildMenuRow(menu, {searchItem: vis.items.get(id)}), id));
        }
        for (const id of section.settingIds) {
          const setting = catalog.settings.get(id);
          if (setting && shows(id)) body.append(markActive(this.#buildSettingRow(setting, {searchItem: vis.items.get(id)}), id));
        }
        if (!vis.active && section.keybindingIds.length > 0) {
          body.append(this.#buildEmbeddedKeybindings(section, liveConflicts));
        }
      } else {
        for (const id of section.keybindingIds) {
          const kb = catalog.keybindings.get(id);
          if (kb && shows(id)) body.append(markActive(this.#buildKeybindingRow(kb, liveConflicts, {searchItem: vis.items.get(id)}), id));
        }
      }
    }
    wrap.append(body);
    return wrap;
  }

  /**
   * @param {PageSection} section
   * @param {PageVisibility | null} vis
   * @param {boolean} collapsed
   * @param {ReturnType<typeof detectKeybindingConflicts>} liveConflicts
   */
  #buildSectionHeader(section, vis, collapsed, liveConflicts) {
    const view = this.#requireView();
    const header = el("header", "cl-section__head");

    const toggle = el("button", "cl-section__toggle");
    toggle.type = "button";
    toggle.dataset.action = "toggle-section";
    toggle.setAttribute("aria-expanded", String(!collapsed));
    toggle.disabled = Boolean(vis?.active);
    toggle.append(
      ic(collapsed ? "fa-solid fa-chevron-right" : "fa-solid fa-chevron-down"),
      el("h3", "cl-section__title", this.#sectionTitle(section))
    );
    toggle.addEventListener("click", () => this.#toggleSection(section.id));
    header.append(toggle);

    const stats = this.#sectionStats(section, liveConflicts);
    const meta = el("div", "cl-section__meta");
    if (vis?.active) {
      meta.append(el("span", "", t("Section.HitsCount", {count: vis.sectionCounts.get(section.id) ?? 0})));
    } else if (view.mode === "settings") {
      const parts = [t("Source.SettingsCount", {count: section.settingIds.length})];
      if (section.menuIds.length) parts.push(t("Source.MenusCount", {count: section.menuIds.length}));
      meta.append(el("span", "", parts.join(" · ")));
    } else {
      meta.append(el("span", "", t("Source.KeybindingsCount", {count: section.keybindingIds.length})));
    }
    if (stats.modified > 0) meta.append(el("span", "cl-badge cl-badge--modified", t("Section.ModifiedCount", {count: stats.modified})));
    if (stats.conflicts > 0) meta.append(el("span", "cl-badge cl-badge--conflict", t("Section.ConflictCount", {count: stats.conflicts})));
    header.append(meta);

    const actions = el("div", "cl-section__actions");
    if (view.arrangement === "domain" && section.sourceKind === "module" && section.domainPart === null) {
      const moveBtn = btn({
        action: "move-module-domain",
        iconClass: "fa-solid fa-folder-tree",
        tooltip: l("Section.MoveDomain"),
        className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs"
      });
      moveBtn.addEventListener("click", () => {
        void this.#promptMoveModuleDomain(section);
      });
      actions.append(moveBtn);
    }
    const siblings = getSiblingIntegrations();
    if (section.sourceKind === "module") {
      const modId = section.namespace;
      if (siblings.hasModManager) {
        const mmBtn = btn({
          action: "jump-mod-manager",
          iconClass: "fa-solid fa-diagram-project",
          tooltip: l("Integration.OpenModManager"),
          className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs"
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
          tooltip: l("Integration.OpenRuntimeMonitor"),
          className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs"
        });
        rmBtn.addEventListener("click", () => {
          void siblings.openRuntimeMonitor({moduleId: modId, tab: "hooks"});
        });
        actions.append(rmBtn);
      }
    }
    if (actions.childElementCount) header.append(actions);
    return header;
  }

  /** @param {string} sectionId */
  #toggleSection(sectionId) {
    const view = this.#requireView();
    const key = `${view.mode}:${sectionId}`;
    if (view.collapsedSections.has(key)) view.collapsedSections.delete(key);
    else view.collapsedSections.add(key);
    this.#persistViewPreferences();
    this.#refreshSection(sectionId);
  }

  /**
   * Rebuild one section in place, keeping the page scroll position.
   * @param {string} sectionId
   */
  #refreshSection(sectionId) {
    const section = this.#sectionById.get(sectionId);
    const current = this.#findSectionEl(sectionId);
    if (!section || !current || !this.#visibility) {
      this.#renderMain();
      return;
    }
    current.replaceWith(this.#buildSection(section, this.#visibility, this.#getLiveConflicts()));
    this.#updateScrollSpy();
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
  /*  Submenu Entry & Setting Row Renderers                                     */
  /* -------------------------------------------------------------------------- */

  /**
   * Build the hover/focus-revealed secondary actions shared by entry rows.
   * @param {"setting" | "menu" | "keybinding"} kind
   * @param {string} id
   * @param {boolean} starred
   */
  #buildQuietActions(kind, id, starred) {
    const quiet = el("div", "cl-row__quiet");
    quiet.append(this.#buildStarButton(kind, id, starred));
    const copyBtn = btn({
      action: "copy-key",
      iconClass: "fa-regular fa-copy",
      tooltip: t("Setting.CopyKey", {key: id}),
      className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs"
    });
    copyBtn.addEventListener("click", () => this.#copyKey(id));
    quiet.append(copyBtn);
    return quiet;
  }

  /**
   * @param {MenuRecord} menu
   * @param {{ searchItem?: SearchResultItem }} [opts]
   */
  #buildMenuRow(menu, opts = {}) {
    const view = this.#requireView();
    const isAnchor = view.anchor?.kind === "menu" && view.anchor.id === menu.id;
    const row = el("div", `cl-menu-row${isAnchor ? " is-anchor" : ""}`);
    row.dataset.itemKind = "menu";
    row.dataset.itemId = menu.id;

    row.append(ic(`cl-menu-row__icon ${menu.icon || "fa-solid fa-sliders"}`));

    const info = el("div", "cl-row__info");
    const titleLine = el("div", "cl-row__titleline");
    const nameEl = el("span", "cl-row__name");
    const titleHit = opts.searchItem?.hits.find(h => h.source === "menu" || h.source === "title");
    renderHighlightedText(nameEl, menu.name, titleHit?.ranges);
    titleLine.append(nameEl);
    if (menu.restricted) titleLine.append(el("span", "cl-badge cl-badge--world", l("Menu.Restricted")));
    if (opts.searchItem) {
      titleLine.append(el("span", "cl-badge cl-badge--hit", l(`CONFIGLENS.HitSource.${opts.searchItem.primarySource}`)));
    }
    info.append(titleLine);
    if (menu.hint) {
      const hintEl = el("p", "cl-row__hint is-clamped");
      const hintHit = opts.searchItem?.hits.find(h => h.source === "hint");
      renderHighlightedText(hintEl, menu.hint, hintHit?.ranges);
      info.append(hintEl);
    }
    if (view.troubleshootMode) {
      const ts = el("div", "cl-troubleshoot-strip");
      ts.append(el("code", "", menu.id));
      if (menu.englishName && menu.englishName !== menu.name) {
        ts.append(el("span", "", t("Setting.OriginalEnglish", {text: menu.englishName})));
      }
      info.append(ts);
    }
    const snippet = buildSearchSnippetStrip(opts.searchItem, view.troubleshootMode);
    if (snippet) info.append(snippet);

    const controls = el("div", "cl-row__controls");
    const actions = el("div", "cl-control-actions");
    actions.append(this.#buildQuietActions("menu", menu.id, menu.starred));
    const openBtn = btn({
      action: "open-submenu",
      iconClass: "fa-solid fa-arrow-up-right-from-square",
      label: l("Menu.Open"),
      className: "cl-btn cl-btn--xs",
      tooltip: l("Menu.DraftPreserved")
    });
    openBtn.addEventListener("click", () => {
      view.anchor = {kind: "menu", id: menu.id, namespace: menu.namespace};
      openSettingSubmenu(menu.id);
    });
    actions.append(openBtn);
    controls.append(actions);

    row.append(info, controls);
    return row;
  }

  /**
   * @param {SettingRecord} setting
   * @param {{ searchItem?: SearchResultItem, showSource?: boolean }} [opts]
   */
  #buildSettingRow(setting, opts = {}) {
    const view = this.#requireView();
    const draft = this.#plan.settings.get(setting.id);
    const isDirty = Boolean(draft);
    const effectiveValue = getEffectiveSettingValue(this.#plan, setting);
    const effectiveModified = !areSettingValuesEquivalent(effectiveValue, setting.defaultValue, setting);
    const isAnchor = view.anchor?.kind === "setting" && view.anchor.id === setting.id;

    const row = el("div", `cl-row${isDirty ? " is-dirty" : ""}${effectiveModified ? " is-modified" : ""}${isAnchor ? " is-anchor" : ""}`);
    row.dataset.itemKind = "setting";
    row.dataset.itemId = setting.id;
    row.dataset.scope = setting.scope;

    const info = el("div", "cl-row__info");
    const titleLine = el("div", "cl-row__titleline");

    const nameEl = el("span", "cl-row__name");
    const titleHit = opts.searchItem?.hits.find(h => h.source === "title");
    renderHighlightedText(nameEl, setting.name, titleHit?.ranges);
    titleLine.append(nameEl);

    const scopeBadge = el("span", `cl-badge cl-badge--${setting.scope}`, l(`CONFIGLENS.Scope.${setting.scope}`));
    setTooltip(scopeBadge, l(`CONFIGLENS.ScopeHint.${setting.scope}`));
    titleLine.append(scopeBadge);

    if (isDirty) {
      const dirtyBtn = el("button", "cl-badge cl-badge--dirty cl-badge--action");
      dirtyBtn.type = "button";
      dirtyBtn.dataset.action = "revert-setting-draft";
      dirtyBtn.append(el("span", "", l("Setting.Unsaved")), ic("fa-solid fa-xmark"));
      setTooltip(dirtyBtn, t("Setting.RevertDraftTo", {value: formatSettingValue(setting.currentValue, setting)}));
      dirtyBtn.addEventListener("click", () => {
        this.#plan = revertDraftToCurrent(this.#plan, "setting", setting.id);
        this.#validationErrors.delete(setting.id);
        this.#rawJsonDrafts.delete(setting.id);
        this.#afterPlanChange([setting.id]);
      });
      titleLine.append(dirtyBtn);
    } else if (effectiveModified) {
      const modBadge = el("span", "cl-badge cl-badge--modified", l("Setting.Modified"));
      setTooltip(modBadge, t("Setting.DefaultValue", {value: formatSettingValue(setting.defaultValue, setting)}));
      titleLine.append(modBadge);
    }

    if (setting.requiresReload) {
      const reloadBadge = el("span", "cl-badge cl-badge--reload");
      reloadBadge.append(ic("fa-solid fa-rotate"), el("span", "", l("Setting.RequiresReload")));
      setTooltip(
        reloadBadge,
        setting.scope === "world" ? l("Setting.RequiresReloadWorld") : l("Setting.RequiresReloadClient")
      );
      titleLine.append(reloadBadge);
    }

    if (opts.showSource) {
      titleLine.append(el("span", "cl-badge", setting.sourceTitle));
    }
    if (opts.searchItem) {
      titleLine.append(el("span", "cl-badge cl-badge--hit", l(`CONFIGLENS.HitSource.${opts.searchItem.primarySource}`)));
    }

    info.append(titleLine);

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
          this.#refreshItems([setting.id]);
        });
        info.append(toggleHint);
      }
    }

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
    actions.append(this.#buildQuietActions("setting", setting.id, setting.starred));
    if (setting.editable && effectiveModified) {
      const resetBtn = btn({
        action: "reset-setting-default",
        iconClass: "fa-solid fa-eraser",
        label: l("Setting.ResetDefaultShort"),
        tooltip: t("Setting.DefaultValue", {value: formatSettingValue(setting.defaultValue, setting)}),
        className: "cl-btn cl-btn--quiet cl-btn--xs"
      });
      resetBtn.addEventListener("click", () => {
        const res = stageResetSettingToDefault(this.#plan, setting);
        this.#plan = res.plan;
        this.#validationErrors.delete(setting.id);
        this.#rawJsonDrafts.delete(setting.id);
        view.anchor = {kind: "setting", id: setting.id, namespace: setting.namespace};
        this.#afterPlanChange([setting.id]);
      });
      actions.append(resetBtn);
    }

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
        this.#refreshItems([setting.id]);
        return;
      }
      this.#validationErrors.delete(setting.id);
      this.#rawJsonDrafts.delete(setting.id);
      this.#plan = res.plan;
      this.#afterPlanChange([setting.id]);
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
      const normalizedColor = normalizeColorValue(value);
      const strVal = typeof normalizedColor === "string" && /^#[0-9a-f]{6}$/.test(normalizedColor) ? normalizedColor : "#000000";
      const picker = el("input");
      picker.type = "color";
      picker.value = strVal;
      picker.disabled = disabled;
      picker.setAttribute("aria-label", setting.name);

      const textInput = el("input", `cl-input${isInvalid ? " cl-input--invalid" : ""}`);
      textInput.type = "text";
      textInput.value = value instanceof Number ? strVal : String(value ?? "");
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
   * Collapsible keybinding block at the end of a settings-mode section.
   * @param {PageSection} section
   * @param {ReturnType<typeof detectKeybindingConflicts>} liveConflicts
   */
  #buildEmbeddedKeybindings(section, liveConflicts) {
    const catalog = this.#requireCatalog();
    const view = this.#requireView();
    const expanded = view.expandedKeybindingSections.has(section.id);
    const keybindings = section.keybindingIds
      .map(id => catalog.keybindings.get(id))
      .filter(/** @returns {kb is KeybindingRecord} */ kb => Boolean(kb));
    const wrap = el("div", "cl-embedded-kb");
    const head = el("div", "cl-embedded-kb__head");

    const toggleBtn = btn({
      action: "toggle-module-keybindings",
      iconClass: expanded ? "fa-solid fa-chevron-down" : "fa-solid fa-chevron-right",
      label: t("ModuleKeybindings.SectionTitle", {count: keybindings.length}),
      className: "cl-btn cl-btn--quiet cl-btn--xs",
      pressed: expanded
    });
    toggleBtn.addEventListener("click", () => {
      if (view.expandedKeybindingSections.has(section.id)) view.expandedKeybindingSections.delete(section.id);
      else view.expandedKeybindingSections.add(section.id);
      this.#refreshSection(section.id);
    });

    const openModeBtn = btn({
      action: "jump-module-keybindings",
      iconClass: "fa-solid fa-keyboard",
      label: l("ModuleKeybindings.OpenInKeybindings"),
      className: "cl-btn cl-btn--quiet cl-btn--xs"
    });
    openModeBtn.addEventListener("click", () => {
      this.applyOpenOptions({mode: "keybindings", moduleId: section.namespace});
    });

    head.append(toggleBtn, openModeBtn);
    wrap.append(head);

    if (expanded) {
      const body = el("div", "cl-embedded-kb__body");
      for (const kb of keybindings) {
        body.append(this.#buildKeybindingRow(kb, liveConflicts));
      }
      wrap.append(body);
    }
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

    if (kb.precedenceLabel !== "normal") {
      titleLine.append(el("span", "cl-badge cl-badge--precedence", l(`CONFIGLENS.Keybinding.Precedence.${kb.precedenceLabel}`)));
    }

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
      const dirtyBtn = el("button", "cl-badge cl-badge--dirty cl-badge--action");
      dirtyBtn.type = "button";
      dirtyBtn.dataset.action = "revert-keybinding-draft";
      dirtyBtn.append(el("span", "", l("Setting.Unsaved")), ic("fa-solid fa-xmark"));
      setTooltip(dirtyBtn, t("Setting.RevertDraftTo", {value: formatKeybindingList(kb.currentEditable, l("Keybinding.Unbound"))}));
      dirtyBtn.addEventListener("click", () => {
        this.#plan = revertDraftToCurrent(this.#plan, "keybinding", kb.id);
        this.#afterPlanChange();
      });
      titleLine.append(dirtyBtn);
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

    const actions = el("div", "cl-control-actions");
    if (opts.showLocate) {
      const locateBtn = btn({
        action: "locate-in-page",
        iconClass: "fa-solid fa-location-crosshairs",
        label: l("Search.LocateInPage"),
        className: "cl-btn cl-btn--quiet cl-btn--xs"
      });
      locateBtn.addEventListener("click", () => this.#locateItem("keybinding", kb.id));
      actions.append(locateBtn);
    }
    actions.append(this.#buildQuietActions("keybinding", kb.id, kb.starred));

    if (!areKeybindingListsEqual(editableBindings, kb.defaultEditable)) {
      const resetBtn = btn({
        action: "reset-keybinding-default",
        iconClass: "fa-solid fa-eraser",
        label: l("Setting.ResetDefaultShort"),
        tooltip: t("Setting.DefaultValue", {value: formatKeybindingList(kb.defaultEditable, l("Keybinding.Unbound"))}),
        className: "cl-btn cl-btn--quiet cl-btn--xs"
      });
      resetBtn.addEventListener("click", () => {
        const res = stageResetKeybindingToDefault(this.#plan, kb, {isGM: this.#requireCatalog().isGM});
        this.#plan = res.plan;
        view.anchor = {kind: "keybinding", id: kb.id, namespace: kb.namespace};
        this.#afterPlanChange();
      });
      actions.append(resetBtn);
    }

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

    // One line per conflicting combination: who fires first and who is pre-empted.
    for (const comboKey of conflictKeys) {
      const group = liveConflicts.conflicts.get(comboKey);
      if (group) row.append(this.#buildConflictNote(group, kb.id));
    }

    return row;
  }

  /**
   * @param {KeybindingConflictGroup} group
   * @param {string} actionId
   */
  #buildConflictNote(group, actionId) {
    const note = el("div", "cl-conflict-note");
    note.append(ic("fa-solid fa-triangle-exclamation"));
    const self = group.participants.find(p => p.actionId === actionId);
    const others = group.participants.filter(p => p.actionId !== actionId);
    const first = group.participants[0];
    const names = others.map(p => `${p.name} (${p.sourceTitle})`).join(", ");
    const text = self && self.rank === 1
      ? t("Keybinding.ConflictFiresFirst", {combo: group.displayCombo, names})
      : t("Keybinding.ConflictPreempted", {combo: group.displayCombo, name: `${first?.name ?? ""} (${first?.sourceTitle ?? ""})`});
    note.append(el("span", "cl-conflict-note__text", text));
    for (const other of others) {
      const jumpBtn = btn({
        action: "jump-conflict-action",
        iconClass: "fa-solid fa-arrow-right",
        tooltip: t("Keybinding.JumpTo", {name: other.name}),
        className: "cl-btn cl-btn--quiet cl-btn--icon cl-btn--xs"
      });
      jumpBtn.addEventListener("click", () => this.#locateItem("keybinding", other.actionId));
      note.append(jumpBtn);
    }
    return note;
  }

  /**
   * Firing order of every live conflict shown once at the top of the page while the
   * conflicts-only chip is active.
   * @param {ReturnType<typeof detectKeybindingConflicts>} liveConflicts
   * @param {PageVisibility} vis
   * @returns {HTMLElement | null}
   */
  #buildConflictOverview(liveConflicts, vis) {
    const groups = [...liveConflicts.conflicts.values()]
      .filter(group => group.participants.some(p => vis.items.has(p.actionId)));
    if (!groups.length) return null;
    const wrap = el("div", "cl-conflict-overview");
    wrap.append(el("h4", "cl-conflict-overview__title", t("Keybinding.ConflictOverview", {count: groups.length})));
    const list = el("div", "cl-conflict-overview__list");
    for (const group of groups) list.append(this.#buildConflictOrderLine(group));
    wrap.append(list);
    return wrap;
  }

  /**
   * One line per conflicting combination: the combo, then its actions in firing order.
   * @param {KeybindingConflictGroup} group
   */
  #buildConflictOrderLine(group) {
    const line = el("div", "cl-conflict-line");
    line.append(el("span", "cl-binding-pill cl-binding-pill--locked", group.displayCombo));
    group.participants.forEach((p, index) => {
      if (index > 0) line.append(ic("cl-conflict-line__sep fa-solid fa-angle-right"));
      const chip = el("button", `cl-conflict-line__action${p.rank === 1 ? " is-first" : ""}`);
      chip.type = "button";
      chip.dataset.action = "jump-conflict-action";
      setTooltip(chip, `${t("Keybinding.JumpTo", {name: p.name})} · ${p.sourceTitle}`);
      chip.append(el("span", "cl-conflict-rank" + (p.rank === 1 ? " is-first" : ""), `#${p.rank}`), el("span", "", p.name));
      chip.addEventListener("click", () => this.#locateItem("keybinding", p.actionId));
      line.append(chip);
    });
    return line;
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
    const wrap = el("div", "cl-recent");
    const header = el("div", "cl-recent__head");
    const titles = el("div", "cl-recent__titles");
    titles.append(el("h4", "cl-recent__title", l("Recent.Title")));
    const actions = el("div", "cl-recent__actions");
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
        this.#renderPage();
        this.#renderFooter();
        this.#renderDrawer();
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
      className: "cl-btn cl-btn--xs",
      expanded: view.drawerOpen === "plan",
      disabled: summary.totalCount === 0 && this.#recentChanges.length === 0 && view.drawerOpen !== "plan"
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
              classes: ["config-lens-dialog", "bifrost-theme"],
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

    const escapeAttr = (/** @type {string} */ value) => String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    const prevDrawer = /** @type {HTMLElement | null} */ (this.#drawerBackdropEl.querySelector(".cl-drawer"));
    const prevBodyScroll = /** @type {HTMLElement | null} */ (prevDrawer?.querySelector(".cl-drawer__body"))?.scrollTop ?? 0;
    const prevNestedScrolls = prevDrawer
      ? Array.from(prevDrawer.querySelectorAll(".cl-list")).map(node => node.scrollTop)
      : [];
    const activeEl = typeof HTMLElement !== "undefined"
      && document.activeElement instanceof HTMLElement
      && this.#drawerBackdropEl.contains(document.activeElement)
      ? document.activeElement
      : null;
    /** @type {string | null} */
    let focusSelector = null;
    if (activeEl) {
      if (activeEl.dataset.orphanKey) {
        focusSelector = `input[data-orphan-key="${escapeAttr(activeEl.dataset.orphanKey)}"]`;
      } else {
        const entryId = activeEl.closest("tr[data-snapshot-entry-id]")?.getAttribute("data-snapshot-entry-id");
        if (entryId) {
          focusSelector = `tr[data-snapshot-entry-id="${escapeAttr(entryId)}"] input[type="checkbox"]`;
        } else if (activeEl.dataset.action) {
          focusSelector = `[data-action="${escapeAttr(activeEl.dataset.action)}"]`;
        }
      }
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

    const sameDrawer = Boolean(
      prevDrawer
      && prevDrawer.dataset.drawer === content.dataset.drawer
      && prevDrawer.dataset.snapshotTab === content.dataset.snapshotTab
    );
    if (sameDrawer) {
      const nextBody = /** @type {HTMLElement | null} */ (content.querySelector(".cl-drawer__body"));
      if (nextBody) nextBody.scrollTop = prevBodyScroll;
      const nextNested = content.querySelectorAll(".cl-list");
      for (let i = 0; i < prevNestedScrolls.length && i < nextNested.length; i++) {
        nextNested[i].scrollTop = prevNestedScrolls[i];
      }
      if (focusSelector) {
        /** @type {HTMLElement | null} */ (content.querySelector(focusSelector))?.focus({preventScroll: true});
      }
    }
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

    body.append(this.#buildRecentChangesView());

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
    drawer.dataset.snapshotTab = this.#snapshotTab;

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
        className: "cl-btn cl-btn--xs cl-btn--quiet",
        pressed: this.#snapshotTab === spec.id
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
      const chip = el("button", "cl-chip", p.label);
      chip.type = "button";
      chip.setAttribute("aria-pressed", String(this.#exportPreset === p.id));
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

    if (this.#exportPreset !== "modified") {
      const modOnlyLabel = el("label", "cl-check-row");
      const modOnlyCb = el("input");
      modOnlyCb.type = "checkbox";
      modOnlyCb.checked = this.#exportModifiedOnly;
      modOnlyCb.addEventListener("change", () => {
        this.#exportModifiedOnly = modOnlyCb.checked;
      });
      modOnlyLabel.append(modOnlyCb, el("span", "", l("Snapshot.ModifiedOnly")));
      metaCard.append(modOnlyLabel);
    }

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
      const removable = report.groups.filter(g => g.status !== "disabled");
      const dormant = report.groups.filter(g => g.status === "disabled");
      const uninstalledEntries = report.entries.filter(e => e.status === "uninstalled" && e.canDelete);

      const bar = el("div", "cl-footer__left");
      const selAllBtn = btn({
        action: "orphan-select-all",
        label: t("Orphan.SelectUninstalled", {count: uninstalledEntries.length}),
        className: "cl-btn cl-btn--xs",
        disabled: uninstalledEntries.length === 0
      });
      selAllBtn.addEventListener("click", () => {
        for (const entry of uninstalledEntries) this.#orphanSelected.add(`${entry.storageScope}:${entry.fullKey}`);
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

      for (const group of removable) body.append(this.#buildOrphanGroup(group));

      if (dormant.length) {
        const details = el("details", "cl-orphan-dormant");
        details.dataset.role = "orphan-dormant";
        details.open = this.#orphanDormantOpen;
        details.addEventListener("toggle", () => {
          this.#orphanDormantOpen = details.open;
        });
        const dormantCount = dormant.reduce((sum, g) => sum + g.entries.length, 0);
        const summary = el("summary", "cl-orphan-dormant__summary");
        summary.append(ic("fa-solid fa-box-archive"), el("span", "", t("Orphan.DormantTitle", {count: dormantCount})));
        details.append(summary, el("p", "cl-row__meta", l("Orphan.DormantHint")));
        for (const group of dormant) details.append(this.#buildOrphanGroup(group));
        body.append(details);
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

  /**
   * @param {OrphanReport["groups"][number]} group
   */
  #buildOrphanGroup(group) {
    const sec = el("div", "cl-field-card");
    sec.dataset.orphanStatus = group.status;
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
      cb.dataset.orphanKey = scopedId;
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
    return sec;
  }

  /** @param {OrphanReport} report */
  async #confirmAndDeleteOrphans(report) {
    const count = this.#orphanSelected.size;
    if (count === 0) return;

    const DialogV2Class = typeof foundry !== "undefined" ? foundry?.applications?.api?.DialogV2 : undefined;
    if (typeof DialogV2Class?.confirm === "function") {
      const ok = await DialogV2Class.confirm({
        modal: true,
        classes: ["config-lens-dialog", "bifrost-theme"],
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
    const node = el("button", "cl-star-btn");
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
    const catalog = this.#requireCatalog();
    const field = kind === "setting"
      ? "starredSettings"
      : (kind === "menu" ? "starredMenus" : "starredKeybindings");
    const next = new Set(this.#prefs[field]);
    const starred = !next.has(id);
    if (starred) next.add(id);
    else next.delete(id);
    this.#prefs = {...this.#prefs, [field]: Array.from(next)};
    void saveUserPreferences(this.#prefs);
    const record = kind === "setting" ? catalog.settings.get(id) : (kind === "menu" ? catalog.menus.get(id) : catalog.keybindings.get(id));
    if (record) record.starred = starred;
    const view = this.#requireView();
    const filtering = view.mode === "keybindings" ? view.keybindingsFilter.starredOnly : view.settingsFilter.starredOnly;
    if (filtering) this.#renderPage();
    else this.#refreshItems([id]);
  }

  /** @param {string} id */
  #copyKey(id) {
    const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
    if (!clipboard?.writeText) {
      notify(id, "info");
      return;
    }
    clipboard.writeText(id).then(
      () => notify(t("Setting.KeyCopied", {key: id}), "info"),
      () => notify(id, "info")
    );
  }

  /**
   * Let the user choose the domain a module joins, or create a custom group for it.
   * @param {PageSection} section
   */
  async #promptMoveModuleDomain(section) {
    const current = this.#prefs.moduleDomains[section.namespace] ?? "";
    const optionHtml = [
      `<option value="" ${current ? "" : "selected"}>${escapeHtml(l("Section.DomainAuto"))}</option>`,
      ...BUILTIN_DOMAINS.map(d => {
        const label = l(d.labelKey);
        return `<option value="${escapeHtml(d.id)}" ${current === d.id ? "selected" : ""}>${escapeHtml(label === d.labelKey ? d.fallbackLabel : label)}</option>`;
      }),
      ...this.#prefs.customGroups.map(g => `<option value="${escapeHtml(g.id)}" ${current === g.id ? "selected" : ""}>${escapeHtml(g.name)}</option>`)
    ].join("");
    const content = `<div class="cl-dialog-form">
      <label>${escapeHtml(l("Section.DomainSelect"))}<select name="domain">${optionHtml}</select></label>
      <label>${escapeHtml(l("Section.DomainNewGroup"))}<input type="text" name="newGroup" placeholder="${escapeHtml(l("CustomGroup.NamePlaceholder"))}"></label>
    </div>`;

    const DialogV2Class = typeof foundry !== "undefined" ? foundry?.applications?.api?.DialogV2 : undefined;
    const promptFn = /** @type {((opts: Record<string, unknown>) => Promise<unknown>) | undefined} */ (
      /** @type {unknown} */ (DialogV2Class?.prompt)
    );
    if (typeof promptFn !== "function") return;
    const choice = await promptFn.call(DialogV2Class, {
      modal: true,
      classes: ["config-lens-dialog", "bifrost-theme"],
      window: {title: t("Section.MoveDomainTitle", {module: this.#sectionTitle(section)})},
      content,
      ok: {
        label: l("Plan.Apply"),
        callback: (/** @type {Event} */ _ev, /** @type {HTMLButtonElement} */ button) => {
          const form = button.form;
          const select = /** @type {HTMLSelectElement | null} */ (form?.querySelector('select[name="domain"]') ?? null);
          const input = /** @type {HTMLInputElement | null} */ (form?.querySelector('input[name="newGroup"]') ?? null);
          return {domain: select?.value ?? "", newGroup: input?.value ?? ""};
        }
      }
    });
    if (!choice || typeof choice !== "object") return;
    const {domain, newGroup} = /** @type {{ domain: string, newGroup: string }} */ (choice);

    let target = domain;
    let customGroups = this.#prefs.customGroups;
    if (newGroup.trim()) {
      target = normalizeCustomGroupId(Date.now().toString(36));
      customGroups = [...customGroups, {id: target, name: newGroup.trim()}];
    }
    const moduleDomains = {...this.#prefs.moduleDomains};
    if (target) moduleDomains[section.namespace] = target;
    else delete moduleDomains[section.namespace];
    this.#updateOutlinePrefs({moduleDomains, customGroups});
    this.#scrollToNamespace(section.namespace);
  }

  /** @param {string} groupId */
  async #promptRenameCustomGroup(groupId) {
    const targetId = normalizeCustomGroupId(groupId);
    const existing = this.#prefs.customGroups.find(g => normalizeCustomGroupId(g.id) === targetId);
    if (!existing) return;
    const name = await this.#promptTextDialog(l("CustomGroup.Rename"), l("CustomGroup.NamePlaceholder"), existing.name);
    if (!name || !name.trim()) return;
    this.#updateOutlinePrefs({
      customGroups: this.#prefs.customGroups.map(g =>
        normalizeCustomGroupId(g.id) === targetId ? {id: targetId, name: name.trim()} : g
      )
    });
  }

  /**
   * Delete a custom group; its modules return to their inferred domains.
   * @param {string} groupId
   */
  #deleteCustomGroup(groupId) {
    const targetId = normalizeCustomGroupId(groupId);
    const moduleDomains = Object.fromEntries(
      Object.entries(this.#prefs.moduleDomains).filter(([, domain]) => normalizeCustomGroupId(domain) !== targetId)
    );
    this.#updateOutlinePrefs({
      moduleDomains,
      customGroups: this.#prefs.customGroups.filter(g => normalizeCustomGroupId(g.id) !== targetId)
    });
  }

  /**
   * Persist domain assignments or custom groups and rebuild the page outline.
   * @param {Partial<Pick<UserPreferences, "moduleDomains" | "customGroups">>} patch
   */
  #updateOutlinePrefs(patch) {
    this.#prefs = {...this.#prefs, ...patch};
    void saveUserPreferences(this.#prefs);
    this.#outline = null;
    this.#renderPage();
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
        classes: ["config-lens-dialog", "bifrost-theme"],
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
    this.#persistViewPreferences();
    view.mode = nextMode;
    view.query = "";
    view.activeMatchIndex = -1;
    view.showWeakMatches = false;
    view.recordingTarget = null;
    view.keyCaptureSearch = false;
    view.capturedSearchCombo = null;
    view.anchor = this.#prefs.lastAnchors?.[nextMode] ?? null;
    this.#keyLookupResult = null;
    this.#recordingError = null;
    this.#persistViewPreferences();
    this.#renderAll({resetRailScroll: true});
    if (view.anchor) this.#scrollToAnchor("start");
    else if (this.#mainEl) this.#mainEl.scrollTop = 0;
  }

  /** Re-render everything that depends on the visible entry set. */
  #renderPage() {
    this.#renderCommandbar();
    this.#renderMain();
    this.#renderRail();
  }

  /** @param {string} value */
  #onQueryInput(value) {
    const view = this.#requireView();
    const wasSearching = view.query.trim().length > 0;
    if (!wasSearching && value.trim()) {
      this.#preSearchAnchor = this.#captureTopAnchor();
    }
    view.query = value;
    view.activeMatchIndex = value.trim() ? 0 : -1;
    view.showWeakMatches = false;
    view.capturedSearchCombo = null;
    this.#keyLookupResult = null;
    if (!value.trim() && wasSearching) {
      this.#clearSearchPreservingAnchor();
      return;
    }
    this.#renderMain();
    this.#renderRail();
    if (this.#mainEl) this.#mainEl.scrollTop = 0;
  }

  #onFiltersChanged() {
    this.#persistViewPreferences();
    this.#renderPage();
    if (this.#mainEl) this.#mainEl.scrollTop = 0;
  }

  #resetFilters() {
    const view = this.#requireView();
    view.settingsFilter = createDefaultSettingsFilter();
    view.keybindingsFilter = createDefaultKeybindingsFilter();
    this.#onFiltersChanged();
  }

  /**
   * Leave search and lookup, then reveal an entry in its section on the page.
   * @param {"setting" | "menu" | "keybinding"} kind
   * @param {string} id
   */
  #locateItem(kind, id) {
    const view = this.#requireView();
    const catalog = this.#requireCatalog();
    const targetMode = kind === "keybinding" ? "keybindings" : "settings";
    if (view.mode !== targetMode) {
      this.#persistViewPreferences();
      view.mode = targetMode;
    }
    view.query = "";
    view.activeMatchIndex = -1;
    view.keyCaptureSearch = false;
    view.capturedSearchCombo = null;
    this.#keyLookupResult = null;
    const namespace = kind === "keybinding" ? catalog.keybindings.get(id)?.namespace : (kind === "menu" ? catalog.menus.get(id)?.namespace : catalog.settings.get(id)?.namespace);
    view.anchor = {kind, id, namespace};
    this.#persistViewPreferences();
    this.#renderAll();
    this.#revealItem(id, "center");
  }

  /**
   * Clear the search, restore the full page, and keep the selected match in view.
   * Arrangement and collapsed sections stay as they were before the search.
   */
  #clearSearchPreservingAnchor() {
    const view = this.#requireView();
    const active = this.#visibility?.matchOrder[view.activeMatchIndex];
    if (view.query.trim() && active) {
      const catalog = this.#requireCatalog();
      const record = active.kind === "keybinding"
        ? catalog.keybindings.get(active.id)
        : (active.kind === "menu" ? catalog.menus.get(active.id) : catalog.settings.get(active.id));
      view.anchor = {kind: active.kind, id: active.id, namespace: record?.namespace};
    } else if (this.#preSearchAnchor) {
      view.anchor = this.#preSearchAnchor;
    }
    this.#preSearchAnchor = null;
    view.query = "";
    view.activeMatchIndex = -1;
    view.showWeakMatches = false;
    this.#renderPage();
    if (view.anchor) this.#revealItem(view.anchor.id, "center");
    this.#persistViewPreferences();
  }

  #clearKeyLookup() {
    const view = this.#requireView();
    view.keyCaptureSearch = false;
    view.capturedSearchCombo = null;
    this.#keyLookupResult = null;
    this.#renderCommandbar();
    this.#renderMain();
    this.#renderRail();
  }

  /** @param {1 | -1} delta */
  #stepSearchMatch(delta) {
    const order = this.#visibility?.matchOrder ?? [];
    if (!order.length) return;
    const view = this.#requireView();
    const previous = order[view.activeMatchIndex]?.id ?? null;
    const base = view.activeMatchIndex < 0 ? 0 : view.activeMatchIndex;
    view.activeMatchIndex = (base + delta + order.length) % order.length;
    const current = order[view.activeMatchIndex];
    if (this.#mainEl) {
      if (previous) this.#findItemEl(previous)?.classList.remove("is-match-active");
      const target = this.#findItemEl(current.id);
      target?.classList.add("is-match-active");
      if (target && typeof target.scrollIntoView === "function") target.scrollIntoView({block: "nearest"});
    }
    this.#syncSearchNavChrome();
  }

  /**
   * @param {string} id
   * @returns {HTMLElement | null}
   */
  #findItemEl(id) {
    if (!this.#mainEl) return null;
    const escaped = typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(id) : id.replace(/"/g, '\\"');
    return this.#mainEl.querySelector(`[data-item-id="${escaped}"]`);
  }

  /**
   * @param {string} sectionId
   * @returns {HTMLElement | null}
   */
  #findSectionEl(sectionId) {
    if (!this.#mainEl) return null;
    const escaped = typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(sectionId) : sectionId.replace(/"/g, '\\"');
    return this.#mainEl.querySelector(`.cl-section[data-section-id="${escaped}"]`);
  }

  /**
   * The first entry whose row is at the top of the scrolled page.
   * @returns {WorkbenchAnchor | null}
   */
  #captureTopAnchor() {
    if (!this.#mainEl || !this.#view || this.#view.query.trim() || this.#view.capturedSearchCombo) return null;
    const rows = /** @type {NodeListOf<HTMLElement>} */ (this.#mainEl.querySelectorAll("[data-item-id]"));
    if (!rows.length) return null;
    const top = this.#mainEl.getBoundingClientRect().top;
    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      if (rect.height === 0 && rect.top === 0) break;
      if (rect.bottom > top + 48) {
        const kind = /** @type {WorkbenchAnchor["kind"]} */ (row.dataset.itemKind);
        const id = row.dataset.itemId ?? "";
        if (!id || (kind !== "setting" && kind !== "menu" && kind !== "keybinding")) return null;
        return {kind, id, namespace: row.closest(".cl-section")?.getAttribute("data-namespace") ?? undefined};
      }
    }
    return null;
  }

  /**
   * Scroll an entry into view, expanding its section when it is collapsed.
   * @param {string} id
   * @param {ScrollLogicalPosition} [block]
   */
  #revealItem(id, block = "center") {
    const view = this.#requireView();
    let target = this.#findItemEl(id);
    if (!target) {
      const outline = this.#getOutline();
      const section = outline.sections.find(s => s.settingIds.includes(id) || s.menuIds.includes(id) || s.keybindingIds.includes(id));
      if (!section) return;
      const key = `${view.mode}:${section.id}`;
      if (view.collapsedSections.has(key)) {
        view.collapsedSections.delete(key);
        this.#refreshSection(section.id);
        this.#renderRail();
      } else if (view.mode === "settings" && section.keybindingIds.includes(id)) {
        view.expandedKeybindingSections.add(section.id);
        this.#refreshSection(section.id);
      }
      target = this.#findItemEl(id);
    }
    if (target && typeof target.scrollIntoView === "function") target.scrollIntoView({block});
    this.#updateScrollSpy();
  }

  /** @param {ScrollLogicalPosition} [block] */
  #scrollToAnchor(block = "start") {
    const anchor = this.#view?.anchor;
    if (!anchor) return;
    this.#revealItem(anchor.id, block);
  }

  /**
   * Scroll a section header to the top, expanding the section first.
   * @param {string} sectionId
   */
  #scrollToSection(sectionId) {
    const view = this.#requireView();
    const key = `${view.mode}:${sectionId}`;
    if (view.collapsedSections.has(key) && !this.#visibility?.active) {
      view.collapsedSections.delete(key);
      this.#persistViewPreferences();
      this.#refreshSection(sectionId);
    }
    const target = this.#findSectionEl(sectionId);
    if (target && typeof target.scrollIntoView === "function") target.scrollIntoView({block: "start"});
    view.activeSectionId = sectionId;
    this.#updateScrollSpy();
  }

  /** @param {string} namespace */
  #scrollToNamespace(namespace) {
    const section = this.#getOutline().sections.find(s => s.namespace === namespace);
    if (section) this.#scrollToSection(section.id);
  }

  /** @param {string} groupId */
  #scrollToGroup(groupId) {
    if (!this.#mainEl) return;
    const escaped = typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(groupId) : groupId.replace(/"/g, '\\"');
    const target = this.#mainEl.querySelector(`.cl-group-heading[data-group-id="${escaped}"]`);
    if (target && typeof target.scrollIntoView === "function") target.scrollIntoView({block: "start"});
    this.#updateScrollSpy();
  }

  /** Highlight the outline entry of the section at the top of the scrolled page. */
  #updateScrollSpy() {
    if (!this.#mainEl || !this.#view) return;
    const sections = /** @type {NodeListOf<HTMLElement>} */ (this.#mainEl.querySelectorAll(".cl-section"));
    if (!sections.length) return;
    const top = this.#mainEl.getBoundingClientRect().top + 8;
    let current = sections[0].dataset.sectionId ?? null;
    for (const section of sections) {
      if (section.getBoundingClientRect().top <= top) current = section.dataset.sectionId ?? current;
      else break;
    }
    if (!current || current === this.#view.activeSectionId) return;
    this.#railItems.get(this.#view.activeSectionId ?? "")?.removeAttribute("aria-current");
    this.#view.activeSectionId = current;
    const item = this.#railItems.get(current);
    if (item) {
      item.setAttribute("aria-current", "location");
      if (typeof item.scrollIntoView === "function") item.scrollIntoView({block: "nearest"});
    }
  }

  /**
   * Rebuild the rows of specific entries in place, keeping scroll position and
   * keyboard focus inside the rebuilt row.
   * @param {readonly string[]} ids
   */
  #refreshItems(ids) {
    const catalog = this.#requireCatalog();
    const vis = this.#visibility;
    const liveConflicts = this.#getLiveConflicts();
    const activeId = vis?.matchOrder[this.#requireView().activeMatchIndex]?.id ?? null;
    for (const id of ids) {
      const current = this.#findItemEl(id);
      if (!current) continue;
      const focused = document.activeElement && current.contains(document.activeElement)
        ? /** @type {HTMLElement} */ (document.activeElement)
        : null;
      const focusKey = focused?.dataset.settingInput ? `[data-setting-input="${focused.dataset.settingInput}"]` : (focused?.dataset.action ? `[data-action="${focused.dataset.action}"]` : null);
      const searchItem = vis?.items.get(id);
      /** @type {HTMLElement | null} */
      let next = null;
      if (current.dataset.itemKind === "setting") {
        const setting = catalog.settings.get(id);
        if (setting) next = this.#buildSettingRow(setting, {searchItem});
      } else if (current.dataset.itemKind === "menu") {
        const menu = catalog.menus.get(id);
        if (menu) next = this.#buildMenuRow(menu, {searchItem});
      } else {
        const kb = catalog.keybindings.get(id);
        if (kb) next = this.#buildKeybindingRow(kb, liveConflicts, {searchItem});
      }
      if (!next) continue;
      if (id === activeId) next.classList.add("is-match-active");
      current.replaceWith(next);
      dismissDetachedTooltip();
      if (focusKey) /** @type {HTMLElement | null} */ (next.querySelector(focusKey))?.focus({preventScroll: true});
    }
  }

  /**
   * Refresh the UI after the change plan changed. When only specific settings
   * changed and no search or filter is active, their rows and section headers are
   * rebuilt in place; otherwise the page re-renders.
   * @param {readonly string[]} [changedIds]
   */
  #afterPlanChange(changedIds) {
    const view = this.#requireView();
    if (changedIds?.length && !this.#visibility?.active && view.mode === "settings") {
      this.#refreshItems(changedIds);
      const liveConflicts = this.#getLiveConflicts();
      const touched = new Set(changedIds.map(id => this.#findItemEl(id)?.closest(".cl-section")?.getAttribute("data-section-id")).filter(Boolean));
      for (const sectionId of touched) {
        const section = this.#sectionById.get(/** @type {string} */ (sectionId));
        const sectionEl = this.#findSectionEl(/** @type {string} */ (sectionId));
        const head = sectionEl?.querySelector(".cl-section__head");
        if (section && head && this.#visibility) {
          head.replaceWith(this.#buildSectionHeader(section, this.#visibility, false, liveConflicts));
        }
      }
      this.#renderRail();
    } else {
      this.#renderMain();
      this.#renderRail();
    }
    this.#renderFooter();
    if (view.drawerOpen === "plan") {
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
