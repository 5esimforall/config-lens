import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {JSDOM} from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {url: "http://localhost/"});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.HTMLInputElement = dom.window.HTMLInputElement;
globalThis.HTMLButtonElement = dom.window.HTMLButtonElement;
globalThis.Event = dom.window.Event;
globalThis.KeyboardEvent = dom.window.KeyboardEvent;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.CustomEvent = dom.window.CustomEvent;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.CSS = {
  escape: value => String(value).replace(/[^a-zA-Z0-9_-]/g, ch => `\\${ch}`)
};
if (!globalThis.URL.createObjectURL) {
  globalThis.URL.createObjectURL = () => "blob:mock";
  globalThis.URL.revokeObjectURL = () => {};
}

const enTable = JSON.parse(readFileSync(new URL("../module/lang/en.json", import.meta.url), "utf8"));
const cnTable = JSON.parse(readFileSync(new URL("../module/lang/cn.json", import.meta.url), "utf8"));

/* -------------------------------------------------------------------------- */
/*  Foundry V13 Mock Harness                                                  */
/* -------------------------------------------------------------------------- */

const envState = {
  lang: "en",
  isGM: true,
  dialogConfirmResult: true,
  confirmCalls: [],
  notifications: [],
  settingSetCalls: [],
  keybindingSetCalls: [],
  nativeSettingsOpened: 0,
  nativeControlsOpened: 0,
  submenuOpened: [],
  reloads: [],
  deletedWorldDocIds: [],
  sidebarLayoutActions: [],
  modManagerCalls: [],
  eventTraceCalls: [],
  runtimeMonitorCalls: [],
  hooks: new Map()
};

function createLocalStorageMock() {
  const store = new Map();
  return {
    get length() { return store.size; },
    key(index) { return Array.from(store.keys())[index] ?? null; },
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(String(key), String(value)); },
    removeItem(key) { store.delete(String(key)); },
    clear() { store.clear(); },
    _raw: store
  };
}

class ApplicationV2 {
  static DEFAULT_OPTIONS = {position: {width: 1120, height: 760}};
  static #seq = 0;
  element = null;
  options = {};
  rendered = false;

  constructor(options = {}) {
    this.options = this._initializeApplicationOptions({
      ...this.constructor.DEFAULT_OPTIONS,
      ...options,
      position: {
        ...(this.constructor.DEFAULT_OPTIONS.position ?? {}),
        ...(options.position ?? {})
      }
    });
    this.id = `app-${ApplicationV2.#seq++}`;
  }

  _initializeApplicationOptions(options) {
    return options;
  }

  async render() {
    const frame = document.createElement("div");
    frame.className = "application config-lens-app";
    const content = document.createElement("div");
    content.className = "window-content config-lens-content";
    frame.append(content);
    this.element = frame;
    const result = await this._renderHTML({}, {isFirstRender: true});
    this._replaceHTML(result, content, {});
    document.body.append(frame);
    this.rendered = true;
    await this._onRender({}, {isFirstRender: true});
    return this;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  async _onRender() {}
  _onClose() {}
  _onPosition() {}
  bringToFront() {}

  async close() {
    this.rendered = false;
    this.element?.remove();
    this.element = null;
    this._onClose();
    return this;
  }
}

class DialogV2 {
  static async confirm(options) {
    envState.confirmCalls.push(options);
    return envState.dialogConfirmResult;
  }
}

class MockSubmenuApp extends ApplicationV2 {
  async render(opts) {
    envState.submenuOpened.push({kind: "v2", opts});
    return this;
  }
}

class MockLegacySubmenu {
  render(force) {
    envState.submenuOpened.push({kind: "v1", force});
    return this;
  }
}

class MockSettingsConfig {
  static async reloadConfirm(opts) {
    envState.reloads.push({kind: "world-confirm", opts});
    return true;
  }
  render() {
    envState.nativeSettingsOpened++;
    return this;
  }
}

class MockControlsConfig {
  render() {
    envState.nativeControlsOpened++;
    return this;
  }
}

globalThis.Hooks = {
  on(event, fn) {
    if (!envState.hooks.has(event)) envState.hooks.set(event, []);
    envState.hooks.get(event).push(fn);
    return fn;
  },
  once(event, fn) {
    const wrapper = (...args) => {
      globalThis.Hooks.off(event, wrapper);
      return fn(...args);
    };
    return globalThis.Hooks.on(event, wrapper);
  },
  off(event, fn) {
    const list = envState.hooks.get(event);
    if (!list) return;
    const idx = list.indexOf(fn);
    if (idx >= 0) list.splice(idx, 1);
  },
  callAll(event, ...args) {
    for (const fn of [...(envState.hooks.get(event) ?? [])]) {
      fn(...args);
    }
  }
};

globalThis.foundry = {
  applications: {
    api: {ApplicationV2, DialogV2},
    settings: {SettingsConfig: MockSettingsConfig},
    sidebar: {apps: {ControlsConfig: MockControlsConfig}}
  },
  helpers: {
    interaction: {
      KeyboardManager: {
        PROTECTED_KEYS: ["F5", "F11", "F12", "CapsLock"]
      }
    }
  },
  utils: {
    debouncedReload: () => {
      envState.reloads.push({kind: "debouncedReload"});
    }
  }
};

globalThis.ui = {
  notifications: {
    info: msg => envState.notifications.push({level: "info", msg}),
    warn: msg => envState.notifications.push({level: "warn", msg}),
    error: msg => envState.notifications.push({level: "error", msg})
  },
  settings: {element: null}
};

function setupMockWorld({isGM = true, lang = "en", withSiblings = false} = {}) {
  envState.lang = lang;
  envState.isGM = isGM;
  envState.dialogConfirmResult = true;
  envState.confirmCalls.length = 0;
  envState.notifications.length = 0;
  envState.settingSetCalls.length = 0;
  envState.keybindingSetCalls.length = 0;
  envState.nativeSettingsOpened = 0;
  envState.nativeControlsOpened = 0;
  envState.submenuOpened.length = 0;
  envState.reloads.length = 0;
  envState.deletedWorldDocIds.length = 0;
  envState.sidebarLayoutActions.length = 0;
  envState.modManagerCalls.length = 0;
  envState.eventTraceCalls.length = 0;
  envState.runtimeMonitorCalls.length = 0;
  envState.hooks.clear();
  document.body.replaceChildren();

  const clientStorage = createLocalStorageMock();
  clientStorage.setItem("retired-mod.legacyFlag", JSON.stringify(true));
  clientStorage.setItem("core.language", JSON.stringify("en"));

  const worldDocs = [
    {
      id: "doc-orphan-world-1",
      key: "retired-mod.worldSetting",
      value: JSON.stringify("stale"),
      async delete() {
        envState.deletedWorldDocIds.push(this.id);
        const idx = worldDocs.indexOf(this);
        if (idx >= 0) worldDocs.splice(idx, 1);
      }
    },
    {
      id: "doc-disabled-mod-1",
      key: "disabled-mod.oldMode",
      value: JSON.stringify(2),
      async delete() {
        envState.deletedWorldDocIds.push(this.id);
        const idx = worldDocs.indexOf(this);
        if (idx >= 0) worldDocs.splice(idx, 1);
      }
    },
    {
      id: "doc-active-1",
      key: "combat-mod.autoRoll",
      value: JSON.stringify(true),
      async delete() {
        envState.deletedWorldDocIds.push(this.id);
      }
    }
  ];

  const settingValues = new Map([
    ["core.keybindings", {}],
    ["core.performanceMode", 2],
    ["combat-mod.autoRoll", false],
    ["combat-mod.maxTargets", 5],
    ["combat-mod.customRules", {enabled: true}],
    ["ui-mod.compactSidebar", false],
    ["ui-mod.themeColor", "#336699"],
    ["config-lens.useNativeSettings", false],
    ["config-lens.useNativeControls", false],
    ["config-lens.userPrefs", {}],
    ["config-lens.recentChanges", []],
    ["config-lens.restorePoints", []],
    ["config-lens.windowPosition", {}]
  ]);

  const registeredSettings = new Map([
    ["core.performanceMode", {
      namespace: "core",
      key: "performanceMode",
      name: "TEST.PerfName",
      hint: "TEST.PerfHint",
      scope: "client",
      config: true,
      type: Number,
      choices: {0: "Low", 1: "Medium", 2: "High"},
      default: 2,
      requiresReload: true
    }],
    ["combat-mod.autoRoll", {
      namespace: "combat-mod",
      key: "autoRoll",
      name: "TEST.AutoRollName",
      hint: "TEST.AutoRollHint",
      scope: "world",
      config: true,
      type: Boolean,
      default: false,
      requiresReload: true
    }],
    ["combat-mod.maxTargets", {
      namespace: "combat-mod",
      key: "maxTargets",
      name: "Max Targets",
      hint: "Maximum simultaneous combat targets.",
      scope: "world",
      config: true,
      type: Number,
      range: {min: 1, max: 20, step: 1},
      default: 5,
      requiresReload: false
    }],
    ["combat-mod.customRules", {
      namespace: "combat-mod",
      key: "customRules",
      name: "Custom Rules JSON",
      hint: "Structured rules override object.",
      scope: "world",
      config: true,
      type: Object,
      default: {enabled: true},
      requiresReload: false
    }],
    ["ui-mod.compactSidebar", {
      namespace: "ui-mod",
      key: "compactSidebar",
      name: "TEST.CompactName",
      hint: "TEST.CompactHint",
      scope: "client",
      config: true,
      type: Boolean,
      default: false,
      requiresReload: false
    }],
    ["ui-mod.themeColor", {
      namespace: "ui-mod",
      key: "themeColor",
      name: "Accent Color",
      hint: "Personal highlight color synced per user.",
      scope: "user",
      config: true,
      type: {constructor: {name: "ColorField"}},
      default: "#336699",
      requiresReload: false
    }]
  ]);

  const registeredMenus = new Map([
    ["combat-mod.rulesMenu", {
      namespace: "combat-mod",
      key: "rulesMenu",
      name: "Combat Rules Editor",
      label: "Configure Combat Rules",
      hint: "GM-only advanced rules submenu.",
      icon: "fa-solid fa-swords",
      type: MockSubmenuApp,
      restricted: true
    }],
    ["ui-mod.layoutMenu", {
      namespace: "ui-mod",
      key: "layoutMenu",
      name: "Layout Presets",
      label: "Open Layout Presets",
      hint: "Personal layout presets dialog.",
      icon: "fa-solid fa-table-columns",
      type: MockLegacySubmenu,
      restricted: false
    }]
  ]);

  const keybindingActions = new Map([
    ["core.pause", {
      namespace: "core",
      name: "Pause Game",
      hint: "Toggle game pause state.",
      uneditable: [{key: "Space", modifiers: []}],
      editable: [{key: "KeyP", modifiers: ["Control"]}],
      reservedModifiers: [],
      precedence: 0,
      order: 1,
      restricted: true
    }],
    ["combat-mod.quickPing", {
      namespace: "combat-mod",
      name: "Quick Tactical Ping",
      hint: "Send a tactical ping.",
      uneditable: [],
      editable: [{key: "KeyP", modifiers: ["Control"]}],
      reservedModifiers: ["Alt"],
      precedence: 1,
      order: 2,
      restricted: false
    }],
    ["ui-mod.toggleHud", {
      namespace: "ui-mod",
      name: "Toggle Compact HUD",
      hint: "Toggle compact user HUD.",
      uneditable: [],
      editable: [{key: "KeyH", modifiers: ["Shift"]}],
      reservedModifiers: [],
      precedence: 1,
      order: 3,
      restricted: false
    }]
  ]);

  const activeKeybindingEdits = new Map();

  const modulesMap = new Map([
    ["config-lens", {id: "config-lens", title: "Config Lens", version: "0.1.0", active: true, relationships: {}}],
    ["combat-mod", {id: "combat-mod", title: "Combat Enhancer", version: "2.0.0", active: true, relationships: {}}],
    ["ui-mod", {id: "ui-mod", title: "UI Polish", version: "1.2.0", active: true, relationships: {}}],
    ["disabled-mod", {id: "disabled-mod", title: "Disabled Old Mod", version: "0.9.0", active: false, relationships: {}}]
  ]);

  if (withSiblings) {
    modulesMap.set("mod-manager", {
      id: "mod-manager",
      title: "Mod Manager",
      active: true,
      api: {open: async opts => { envState.modManagerCalls.push(opts); }}
    });
    modulesMap.set("event-trace", {
      id: "event-trace",
      title: "Event Trace",
      active: true,
      api: {open: async opts => { envState.eventTraceCalls.push(opts); }}
    });
    modulesMap.set("runtime-monitor", {
      id: "runtime-monitor",
      title: "Runtime Monitor",
      active: true,
      api: {open: async opts => { envState.runtimeMonitorCalls.push(opts); }}
    });
    modulesMap.set("sidebar-layout", {
      id: "sidebar-layout",
      title: "Sidebar Layout",
      active: true,
      api: {registerAction: cfg => { envState.sidebarLayoutActions.push(cfg); return true; }}
    });
  }

  const enExtras = {
    "TEST.PerfName": "Performance Mode",
    "TEST.PerfHint": "Adjust graphics rendering quality.",
    "TEST.AutoRollName": "Auto Roll Initiative",
    "TEST.AutoRollHint": "Automatically roll initiative when combat starts.",
    "TEST.CompactName": "Compact Sidebar",
    "TEST.CompactHint": "Make sidebar rows tighter for smaller displays."
  };
  const cnExtras = {
    "TEST.PerfName": "性能模式",
    "TEST.PerfHint": "调整图形渲染质量。",
    "TEST.AutoRollName": "自动投掷先攻",
    "TEST.AutoRollHint": "进入战斗时自动投掷先攻。",
    "TEST.CompactName": "紧凑侧栏",
    "TEST.CompactHint": "在较小屏幕上让侧栏行更紧凑。"
  };

  const activeDict = lang === "cn" ? {...cnTable, ...cnExtras} : {...enTable, ...enExtras};
  const fallbackDict = {...enTable, ...enExtras};

  const localize = key => activeDict[key] ?? fallbackDict[key] ?? key;

  globalThis.game = {
    version: "13.351",
    world: {id: "test-world", title: "Test World"},
    system: {id: "dnd5e", title: "D&D 5e", version: "5.2.5", relationships: {}},
    user: {id: isGM ? "gm-1" : "player-1", isGM, can: () => isGM},
    modules: modulesMap,
    i18n: {
      lang,
      translations: activeDict,
      _fallback: fallbackDict,
      has: (key, fb = true) => Object.hasOwn(activeDict, key) || (fb && Object.hasOwn(fallbackDict, key)),
      localize,
      format: (key, data = {}) => localize(key).replace(/\{(\w+)\}/g, (_, name) => String(data[name] ?? ""))
    },
    settings: {
      settings: registeredSettings,
      menus: registeredMenus,
      storage: new Map([
        ["world", worldDocs],
        ["client", clientStorage]
      ]),
      sheet: new MockSettingsConfig(),
      register(ns, key, cfg) {
        const fullKey = `${ns}.${key}`;
        registeredSettings.set(fullKey, {namespace: ns, key, ...cfg});
        if (!settingValues.has(fullKey)) settingValues.set(fullKey, cfg.default);
      },
      registerMenu(ns, key, cfg) {
        registeredMenus.set(`${ns}.${key}`, {namespace: ns, key, ...cfg});
      },
      get(ns, key) {
        const fullKey = `${ns}.${key}`;
        if (settingValues.has(fullKey)) return settingValues.get(fullKey);
        return registeredSettings.get(fullKey)?.default;
      },
      async set(ns, key, value) {
        const fullKey = `${ns}.${key}`;
        settingValues.set(fullKey, value);
        envState.settingSetCalls.push({ns, key, value});
        if (registeredSettings.get(fullKey)?.scope === "client") {
          globalThis.Hooks.callAll("clientSettingChanged", fullKey, value);
        }
        return value;
      }
    },
    keybindings: {
      actions: keybindingActions,
      activeKeys: new Map(),
      register(ns, action, cfg) {
        keybindingActions.set(`${ns}.${action}`, {namespace: ns, ...cfg});
      },
      get(ns, action) {
        const id = `${ns}.${action}`;
        const cfg = keybindingActions.get(id);
        if (!cfg) return [];
        const editable = activeKeybindingEdits.has(id) ? activeKeybindingEdits.get(id) : (cfg.editable ?? []);
        return [...(cfg.uneditable ?? []), ...editable];
      },
      async set(ns, action, bindings) {
        const id = `${ns}.${action}`;
        envState.keybindingSetCalls.push({ns, action, bindings});
        const storedMap = {...(settingValues.get("core.keybindings") ?? {})};
        if (bindings === undefined) {
          activeKeybindingEdits.delete(id);
          delete storedMap[id];
        } else {
          activeKeybindingEdits.set(id, bindings);
          storedMap[id] = bindings;
        }
        settingValues.set("core.keybindings", storedMap);
      }
    },
    socket: {
      emit(evt) {
        envState.reloads.push({kind: "socket", evt});
      }
    }
  };

  return {clientStorage, worldDocs, settingValues};
}

const {ConfigLensApp, openConfigLens, getActiveConfigLensApp} = await import("../module/scripts/app.mjs");
const {bootstrapConfigLens, interceptSettingsSidebar} = await import("../module/scripts/main.mjs");
const {normalizeUserPreferences, toFoundryKeybindings} = await import("../module/scripts/storage-adapter.mjs");

function dispatchKey(key, code, opts = {}) {
  const ev = new KeyboardEvent("keydown", {
    key,
    code,
    ctrlKey: Boolean(opts.ctrlKey),
    altKey: Boolean(opts.altKey),
    shiftKey: Boolean(opts.shiftKey),
    metaKey: Boolean(opts.metaKey),
    bubbles: true,
    cancelable: true
  });
  (opts.target ?? document).dispatchEvent(ev);
  return ev;
}

/* -------------------------------------------------------------------------- */
/*  Tests                                                                     */
/* -------------------------------------------------------------------------- */

test("direct setting editing -> dirty diff drawer -> Apply stays open + reload transparency + reset to default", async () => {
  setupMockWorld({isGM: true});
  const app = await openConfigLens({mode: "settings", moduleId: "combat-mod"});

  // Edit world boolean setting requiring reload (combat-mod.autoRoll)
  const autoRollInput = app.element.querySelector('input[data-setting-input="combat-mod.autoRoll"]');
  assert.ok(autoRollInput, "autoRoll checkbox should render");
  autoRollInput.checked = true;
  autoRollInput.dispatchEvent(new Event("change", {bubbles: true}));

  // Verify live JSON validation rejects malformed JSON without losing state
  const jsonInput = app.element.querySelector('textarea[data-setting-input="combat-mod.customRules"]');
  assert.ok(jsonInput, "JSON setting textarea should render");
  jsonInput.value = "{bad json";
  jsonInput.dispatchEvent(new Event("input", {bubbles: true}));
  assert.ok(app.element.querySelector(".cl-validation-msg"), "live JSON validation error should show");
  jsonInput.value = '{"enabled":false}';
  jsonInput.dispatchEvent(new Event("input", {bubbles: true}));
  assert.equal(app.element.querySelector(".cl-validation-msg"), null, "valid JSON clears error");

  assert.equal(app.getChangePlanSummary().totalCount, 2);

  // Open Dirty Diff drawer and verify before -> after + reload trigger notice
  app.element.querySelector('button[data-action="toggle-plan-drawer"]').click();
  const planDrawer = app.element.querySelector('section[data-drawer="plan"]');
  assert.ok(planDrawer, "plan drawer should open");
  assert.equal(planDrawer.querySelectorAll(".cl-diff-row").length, 2);
  assert.ok(planDrawer.querySelector(".cl-reload-box"), "reload impact box should list world reload trigger");

  // Click Apply (NOT Apply & Close) -> must commit AND stay open!
  app.element.querySelector('button[data-action="apply-plan"]').click();
  await new Promise(r => setTimeout(r, 15));

  assert.equal(app.rendered, true, "Config Lens must stay open after clicking Apply");
  assert.equal(app.getChangePlanSummary().totalCount, 0, "plan should be empty after Apply");
  assert.equal(game.settings.get("combat-mod", "autoRoll"), true);
  assert.deepEqual(game.settings.get("combat-mod", "customRules"), {enabled: false});

  // Transparent post-apply Reload Banner offers Reload Now vs Reload Later
  const reloadBanner = app.element.querySelector(".cl-post-reload-banner");
  assert.equal(reloadBanner.hidden, false, "post-apply reload banner should appear");
  reloadBanner.querySelector('button[data-action="reload-later"]').click();
  assert.equal(reloadBanner.hidden, true, "Reload Later dismisses banner without closing window");

  // Single-item Reset to Default stages default and persists on Apply
  const row = app.element.querySelector('[data-item-id="combat-mod.autoRoll"]');
  const resetBtn = row.querySelector('button[data-action="reset-setting-default"]');
  assert.equal(resetBtn.disabled, false);
  resetBtn.click();
  assert.equal(app.getChangePlanSummary().totalCount, 1);
  app.element.querySelector('button[data-action="apply-plan"]').click();
  await new Promise(r => setTimeout(r, 15));
  assert.equal(game.settings.get("combat-mod", "autoRoll"), false);

  await app.close({allowUnsaved: true});
});

test("submenu launch preserves Config Lens window and unsaved drafts", async () => {
  setupMockWorld({isGM: true});
  const app = await openConfigLens({mode: "settings", moduleId: "combat-mod"});

  const autoRollInput = app.element.querySelector('input[data-setting-input="combat-mod.autoRoll"]');
  autoRollInput.checked = true;
  autoRollInput.dispatchEvent(new Event("change", {bubbles: true}));
  assert.equal(app.hasUnsavedChanges(), true);

  const openSubmenuBtn = app.element.querySelector('[data-item-id="combat-mod.rulesMenu"] button[data-action="open-submenu"]');
  assert.ok(openSubmenuBtn, "submenu card button should render");
  openSubmenuBtn.click();

  assert.equal(envState.submenuOpened.length, 1);
  assert.equal(envState.submenuOpened[0].kind, "v2");
  assert.equal(app.rendered, true, "window must stay open when launching submenu");
  assert.equal(app.hasUnsavedChanges(), true, "unsaved draft must be preserved");

  await app.close({allowUnsaved: true});
});

test("keybinding recording isolates Esc & Slash, enforces protected/reserved keys, shows conflicts, and resets via undefined", async () => {
  setupMockWorld({isGM: true});
  const app = await openConfigLens({mode: "keybindings", moduleId: "combat-mod"});

  // Ctrl+P is shared by core.pause (priority, fires first) and combat-mod.quickPing (normal):
  // the pre-empted row says who fires first, the winning row names who it beats.
  const kbRow = app.element.querySelector('[data-item-id="combat-mod.quickPing"]');
  assert.ok(kbRow.classList.contains("has-conflict"), "conflicted action should be flagged");
  const note = kbRow.querySelector(".cl-conflict-note");
  assert.ok(note?.textContent.includes("pre-empted by Pause Game"), `pre-empted note expected, got: ${note?.textContent}`);
  assert.equal(kbRow.querySelectorAll(".cl-conflict-note").length, 1, "one note per conflicting combination");
  const pauseNote = app.element.querySelector('[data-item-id="core.pause"] .cl-conflict-note');
  assert.ok(pauseNote?.textContent.includes("fires before Quick Tactical Ping"));
  assert.ok(app.element.querySelector('[data-item-id="core.pause"] .cl-badge--precedence'), "non-normal precedence is labelled");
  assert.equal(kbRow.querySelector(".cl-badge--precedence"), null, "normal precedence is not labelled");

  // Start recording -> Esc must cancel recording ONLY, NOT close window!
  kbRow.querySelector('button[data-action="add-keybinding"]').click();
  assert.ok(app.element.querySelector('[data-recording-active="true"]'));
  const escEv = dispatchKey("Escape", "Escape");
  assert.equal(escEv.defaultPrevented, true);
  assert.equal(app.rendered, true, "Esc during recording must NOT close Config Lens");
  assert.equal(app.element.querySelector('[data-recording-active="true"]'), null);

  // Start recording -> protected key F5 rejected with validation error
  app.element.querySelector('[data-item-id="combat-mod.quickPing"] button[data-action="add-keybinding"]').click();
  dispatchKey("F5", "F5");
  assert.ok(app.element.querySelector(".cl-validation-msg"), "protected key F5 must show validation error");

  // Reserved modifier Alt rejected on combat-mod.quickPing
  dispatchKey("k", "KeyK", {altKey: true});
  assert.ok(app.element.querySelector(".cl-validation-msg"), "reserved modifier Alt must show validation error");

  // Pressing `/` while recording binds Slash and does NOT focus search input!
  const searchInput = app.element.querySelector(".cl-search input");
  dispatchKey("/", "Slash");
  assert.notEqual(document.activeElement, searchInput, "Slash during recording must not focus search");
  assert.equal(app.getChangePlanSummary().keybindingCount, 1);

  // Apply keybinding edit -> zero reload!
  app.element.querySelector('button[data-action="apply-plan"]').click();
  await new Promise(r => setTimeout(r, 15));
  assert.equal(envState.keybindingSetCalls.length, 1);
  assert.equal(app.element.querySelector(".cl-post-reload-banner").hidden, true, "keybindings must never require reload");

  // Reset keybinding to default -> Apply calls game.keybindings.set(ns, action, undefined)
  app.element.querySelector('[data-item-id="combat-mod.quickPing"] button[data-action="reset-keybinding-default"]').click();
  app.element.querySelector('button[data-action="apply-plan"]').click();
  await new Promise(r => setTimeout(r, 15));
  assert.equal(envState.keybindingSetCalls.at(-1).bindings, undefined, "reverting keybinding to default must pass undefined");

  await app.close({allowUnsaved: true});
});

test("key-combo reverse lookup finds all bound actions ordered by precedence", async () => {
  setupMockWorld({isGM: true});
  const app = await openConfigLens({mode: "keybindings"});

  app.element.querySelector('button[data-action="toggle-key-capture-search"]').click();
  assert.equal(app.getViewState().keyCaptureSearch, true);

  // Press Ctrl+P -> finds both core.pause (#1) and combat-mod.quickPing (#2)
  dispatchKey("p", "KeyP", {ctrlKey: true});
  const banner = app.element.querySelector(".cl-keylookup-banner");
  assert.ok(banner, "key lookup banner should render");
  const matchedIds = Array.from(app.element.querySelectorAll('.cl-kb-row[data-item-kind="keybinding"]')).map(r => r.dataset.itemId);
  assert.deepEqual(matchedIds, ["core.pause", "combat-mod.quickPing"]);

  // Esc clears lookup without closing window
  dispatchKey("Escape", "Escape");
  assert.equal(app.rendered, true);
  assert.equal(app.getViewState().capturedSearchCombo, null);

  await app.close({allowUnsaved: true});
});

test("bilingual/pinyin search, Troubleshoot mode, and search-clear anchor preservation", async () => {
  setupMockWorld({isGM: true, lang: "cn"});
  const app = await openConfigLens({mode: "settings", arrangement: "domain"});

  // Search by pinyin "jincou" for "紧凑侧栏" (ui-mod.compactSidebar)
  const searchInput = app.element.querySelector(".cl-search input");
  searchInput.value = "jincou";
  searchInput.dispatchEvent(new Event("input", {bubbles: true}));

  const hitRows = app.element.querySelectorAll('[data-item-id="ui-mod.compactSidebar"]');
  assert.equal(hitRows.length, 1, "pinyin search should match 紧凑侧栏");

  // Toggle troubleshoot mode -> reveals namespace.key and original English
  app.element.querySelector('button[data-action="toggle-troubleshoot"]').click();
  const tsText = app.element.querySelector('[data-item-id="ui-mod.compactSidebar"] .cl-troubleshoot-strip')?.textContent ?? "";
  assert.ok(tsText.includes("ui-mod.compactSidebar"), "troubleshoot mode must show namespace.key");
  assert.ok(tsText.includes("Compact Sidebar"), "troubleshoot mode must show original English fallback");

  // Search filters the page in place: only the hit's section remains, and the outline counts hits.
  assert.equal(app.element.querySelectorAll(".cl-main .cl-section").length, 1);
  assert.equal(app.element.querySelector('.cl-outline__item[data-section-id="ui-mod"] .cl-outline__count')?.textContent, "1");
  assert.equal(app.element.querySelector('.cl-outline__item[data-section-id="combat-mod"]')?.disabled, true, "sections without hits are dimmed");

  // Clear search -> the full page returns in the same arrangement with the match anchored.
  app.element.querySelector('button[data-action="clear-search"]').click();
  assert.equal(app.getViewState().query, "");
  assert.equal(app.getViewState().arrangement, "domain", "clearing search never switches the arrangement");
  assert.ok(app.element.querySelector('[data-item-id="combat-mod.autoRoll"]'), "the full page is restored");
  const anchored = app.element.querySelector('[data-item-id="ui-mod.compactSidebar"]');
  assert.ok(anchored?.classList.contains("is-anchor"), "anchored setting must remain highlighted after clearing search");

  await app.close({allowUnsaved: true});
});

test("strict GM vs Player permission boundaries in UI, snapshot import diff, and orphan cleanup", async () => {
  setupMockWorld({isGM: false});
  const app = await openConfigLens({mode: "settings", arrangement: "domain"});

  // Non-GM must NOT see World scope chip or Player Visible chip
  assert.equal(app.element.querySelector('[data-filter-scope="world"]'), null, "Player must not see World scope filter");
  assert.equal(app.element.querySelector('[data-filter-flag="playerVisibleOnly"]'), null, "Player must not see GM-only Player Visible filter");

  // Searching for GM-only world setting "Auto Roll" returns 0 results for Player
  const searchInput = app.element.querySelector(".cl-search input");
  searchInput.value = "Auto Roll";
  searchInput.dispatchEvent(new Event("input", {bubbles: true}));
  assert.equal(app.element.querySelector('[data-item-id="combat-mod.autoRoll"]'), null, "Player must never see world settings");
  assert.equal(app.element.querySelector('[data-item-id="combat-mod.rulesMenu"]'), null, "Player must never see restricted menus");

  // Snapshot Import Diff: world setting must be marked forbidden with disabled checkbox, client setting allowed!
  app.element.querySelector('button[data-action="open-snapshots-drawer"]').click();
  app.element.querySelector('button[data-snapshot-tab="import"]').click();
  const ta = app.element.querySelector('textarea[data-role="snapshot-import-text"]');
  ta.value = JSON.stringify({
    schemaVersion: 1,
    producer: "config-lens",
    moduleVersion: "0.1.0",
    createdAt: new Date().toISOString(),
    worldId: "other",
    systemId: "dnd5e",
    foundryVersion: "13.351",
    label: "Mixed Snapshot",
    preset: "all",
    filters: {modules: [], scopes: ["world", "client"], modifiedOnly: false, includeKeybindings: true},
    settings: {
      "combat-mod.autoRoll": {namespace: "combat-mod", key: "autoRoll", scope: "world", value: true},
      "ui-mod.compactSidebar": {namespace: "ui-mod", key: "compactSidebar", scope: "client", value: true}
    },
    keybindings: {
      "core.pause": {namespace: "core", action: "pause", bindings: [{key: "KeyX", modifiers: ["Control"]}]}
    }
  });
  ta.dispatchEvent(new Event("input", {bubbles: true}));
  app.element.querySelector('button[data-action="inspect-snapshot-diff"]').click();

  const worldDiffRow = app.element.querySelector('tr[data-snapshot-entry-id="combat-mod.autoRoll"]');
  const clientDiffRow = app.element.querySelector('tr[data-snapshot-entry-id="ui-mod.compactSidebar"]');
  const restrictedKbRow = app.element.querySelector('tr[data-snapshot-entry-id="core.pause"]');
  assert.equal(worldDiffRow.dataset.snapshotStatus, "forbidden");
  assert.equal(worldDiffRow.querySelector('input[type="checkbox"]').disabled, true);
  assert.equal(restrictedKbRow.dataset.snapshotStatus, "forbidden");
  assert.equal(clientDiffRow.dataset.snapshotStatus, "changed");

  // Stage selected -> ONLY client setting enters change plan
  app.element.querySelector('button[data-action="stage-snapshot-selected"]').click();
  const stagedIds = app.getChangePlanSummary().entries.map(e => e.id);
  assert.deepEqual(stagedIds, ["ui-mod.compactSidebar"]);

  // Orphans drawer for Player: world orphans cannot be checked, client orphan can
  app.element.querySelector('button[data-action="open-orphans-drawer"]').click();
  const orphanDrawer = app.element.querySelector('section[data-drawer="orphans"]');
  const checkboxes = Array.from(orphanDrawer.querySelectorAll('input[type="checkbox"]'));
  assert.ok(checkboxes.some(cb => !cb.disabled), "Player can select client orphans");
  assert.ok(checkboxes.every(cb => !cb.checked), "Nothing is pre-selected for deletion");

  await app.close({allowUnsaved: true});
});

test("GM orphan cleanup removes only explicitly selected orphaned keys and never touches core/active modules", async () => {
  const {clientStorage} = setupMockWorld({isGM: true});
  const app = await openConfigLens({mode: "settings", drawer: "orphans"});

  const orphanDrawer = app.element.querySelector('section[data-drawer="orphans"]');
  assert.ok(orphanDrawer);
  const text = orphanDrawer.textContent;
  assert.ok(text.includes("retired-mod.worldSetting"));
  assert.ok(text.includes("retired-mod.legacyFlag"));
  assert.ok(text.includes("disabled-mod.oldMode"));
  assert.ok(!text.includes("core.language"), "core keys must never be flagged as orphans");
  assert.ok(!text.includes("combat-mod.autoRoll"), "active registered keys must never be flagged as orphans");

  // Settings of a merely disabled module are kept apart in a collapsed section.
  const dormant = orphanDrawer.querySelector('[data-role="orphan-dormant"]');
  assert.ok(dormant?.textContent.includes("disabled-mod.oldMode"), "disabled-module settings sit in the kept section");
  assert.equal(dormant.open, false, "kept section starts collapsed");

  // Batch selection covers uninstalled modules only.
  orphanDrawer.querySelector('button[data-action="orphan-select-all"]').click();
  app.element.querySelector('button[data-action="delete-selected-orphans"]').click();
  await new Promise(r => setTimeout(r, 15));

  assert.equal(envState.confirmCalls.length, 1, "orphan deletion must require confirmation");
  assert.deepEqual(envState.deletedWorldDocIds.sort(), ["doc-orphan-world-1"], "batch cleanup leaves disabled modules alone");
  assert.equal(clientStorage.getItem("retired-mod.legacyFlag"), null);
  assert.equal(clientStorage.getItem("core.language"), JSON.stringify("en"), "core storage must remain intact");

  // A disabled module's setting is deleted only when ticked explicitly.
  const dormantRow = Array.from(app.element.querySelectorAll('[data-role="orphan-dormant"] .cl-check-row'))
    .find(row => row.textContent.includes("disabled-mod.oldMode"));
  const dormantCb = dormantRow.querySelector('input[type="checkbox"]');
  dormantCb.checked = true;
  dormantCb.dispatchEvent(new Event("change", {bubbles: true}));
  app.element.querySelector('button[data-action="delete-selected-orphans"]').click();
  await new Promise(r => setTimeout(r, 15));
  assert.deepEqual(envState.deletedWorldDocIds.sort(), ["doc-disabled-mod-1", "doc-orphan-world-1"]);

  await app.close({allowUnsaved: true});
});

test("native sidebar interception, instant native toggles, footer fallback buttons, public API & unsaved close guard", async () => {
  setupMockWorld({isGM: true, withSiblings: true});
  const {api} = bootstrapConfigLens({HooksObj: globalThis.Hooks});

  // Trigger init & ready hooks
  globalThis.Hooks.callAll("init");
  globalThis.Hooks.callAll("ready");

  assert.equal(game.modules.get("config-lens").api.apiVersion, 1);
  assert.equal(envState.sidebarLayoutActions.length, 2, "sidebar-layout receives Settings & Keybindings actions when active");

  // Build mock native Settings sidebar with native click listeners
  const sidebar = document.createElement("section");
  sidebar.innerHTML = `
    <button type="button" data-action="openApp" data-app="configure">Configure Settings</button>
    <button type="button" data-action="openApp" data-app="controls">Configure Controls</button>
  `;
  document.body.append(sidebar);
  ui.settings.element = sidebar;

  let nativeConfigureClicks = 0;
  let nativeControlsClicks = 0;
  const configureBtn = sidebar.querySelector('button[data-app="configure"]');
  const controlsBtn = sidebar.querySelector('button[data-app="controls"]');
  configureBtn.addEventListener("click", () => { nativeConfigureClicks++; });
  controlsBtn.addEventListener("click", () => { nativeControlsClicks++; });

  globalThis.Hooks.callAll("renderSettings", ui.settings, sidebar);

  // Default: intercepted -> opens Config Lens in settings mode
  configureBtn.click();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(nativeConfigureClicks, 0);
  assert.equal(getActiveConfigLensApp()?.getViewState().mode, "settings");

  // Clicking Configure Controls switches Config Lens to keybindings mode
  controlsBtn.click();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(nativeControlsClicks, 0);
  assert.equal(getActiveConfigLensApp()?.getViewState().mode, "keybindings");

  // Footer native fallback buttons open native SettingsConfig / ControlsConfig directly
  const active = getActiveConfigLensApp();
  active.element.querySelector('button[data-action="open-native-settings"]').click();
  active.element.querySelector('button[data-action="open-native-controls"]').click();
  assert.equal(envState.nativeSettingsOpened, 1);
  assert.equal(envState.nativeControlsOpened, 1);

  // Unsaved-changes close guard: decline keeps window open, confirm closes
  await api.focusSetting("ui-mod.compactSidebar");
  const cb = active.element.querySelector('input[data-setting-input="ui-mod.compactSidebar"]');
  cb.checked = true;
  cb.dispatchEvent(new Event("change", {bubbles: true}));
  envState.dialogConfirmResult = false;
  await active.close();
  assert.equal(active.rendered, true, "declining unsaved close dialog must keep workbench open");
  envState.dialogConfirmResult = true;
  await active.close();
  assert.equal(active.rendered, false, "confirming unsaved close dialog closes workbench");

  // Instant toggle: enabling useNativeSettings immediately bypasses interception without reload!
  await game.settings.set("config-lens", "useNativeSettings", true);
  configureBtn.click();
  assert.equal(nativeConfigureClicks, 1, "enabling useNativeSettings lets native Settings open immediately");
  assert.equal(getActiveConfigLensApp(), null);
});

test("one page with outline: arrangements, collapse, embedded keybindings, recent filter & rollback, restore points, mouse reference", async () => {
  setupMockWorld({isGM: true});
  const app = await openConfigLens({mode: "settings", arrangement: "source", moduleId: "combat-mod"});

  // Every visible source is a section on one page, and the outline lists the same sections in order.
  const sectionIds = Array.from(app.element.querySelectorAll(".cl-main .cl-section")).map(n => n.dataset.sectionId);
  assert.equal(sectionIds[0], "core");
  assert.ok(sectionIds.includes("combat-mod") && sectionIds.includes("ui-mod"));
  assert.ok(sectionIds.indexOf("combat-mod") < sectionIds.indexOf("ui-mod"), "modules follow title order");
  const outlineIds = Array.from(app.element.querySelectorAll(".cl-outline__item")).map(n => n.dataset.sectionId);
  assert.deepEqual(outlineIds, sectionIds);

  // Submenus are entry rows at the top of their module's section.
  const combat = app.element.querySelector('.cl-section[data-section-id="combat-mod"]');
  const firstEntry = combat.querySelector(".cl-section__body > [data-item-id]");
  assert.equal(firstEntry?.dataset.itemKind, "menu");
  assert.equal(combat.querySelectorAll(".cl-menu-row button").length >= 1, true);

  // Embedded per-module keybindings, collapsed by default.
  assert.equal(combat.querySelector('.cl-embedded-kb [data-item-id="combat-mod.quickPing"]'), null);
  combat.querySelector('button[data-action="toggle-module-keybindings"]').click();
  assert.ok(app.element.querySelector('.cl-section[data-section-id="combat-mod"] .cl-embedded-kb [data-item-id="combat-mod.quickPing"]'));

  // Domain arrangement: group headings; modules appear once; core parts are split by domain.
  app.element.querySelector('button[data-arrangement="domain"]').click();
  assert.equal(app.getViewState().arrangement, "domain");
  assert.ok(app.element.querySelectorAll(".cl-group-heading").length > 0);
  for (const ns of ["combat-mod", "ui-mod"]) {
    assert.equal(app.element.querySelectorAll(`.cl-section[data-namespace="${ns}"]`).length, 1, `${ns} appears once`);
  }
  assert.ok(Array.from(app.element.querySelectorAll('.cl-section[data-namespace="core"]')).every(n => n.dataset.sectionId.startsWith("core@")));

  app.element.querySelector('button[data-arrangement="ecosystem"]').click();
  assert.equal(app.getViewState().arrangement, "ecosystem");
  app.element.querySelector('button[data-arrangement="source"]').click();

  // Collapsing a section hides its rows and is remembered; revealing an entry expands it again.
  app.element.querySelector('.cl-section[data-section-id="ui-mod"] button[data-action="toggle-section"]').click();
  assert.equal(app.element.querySelector('[data-item-id="ui-mod.compactSidebar"]'), null);
  assert.ok(game.settings.get("config-lens", "userPrefs")?.collapsedSections?.includes("settings:ui-mod"));
  await openConfigLens({settingKey: "ui-mod.compactSidebar"});
  assert.ok(app.element.querySelector('[data-item-id="ui-mod.compactSidebar"]'), "revealing an entry expands its section");

  // Edit & apply a client setting, then find it with the Recent chip and stage a rollback from the review drawer.
  const compactCb = app.element.querySelector('input[data-setting-input="ui-mod.compactSidebar"]');
  compactCb.checked = true;
  compactCb.dispatchEvent(new Event("change", {bubbles: true}));
  app.element.querySelector('button[data-action="apply-plan"]').click();
  await new Promise(r => setTimeout(r, 15));
  assert.equal(game.settings.get("ui-mod", "compactSidebar"), true);

  app.element.querySelector('button[data-filter-flag="recentOnly"]').click();
  const recentIds = Array.from(app.element.querySelectorAll(".cl-main [data-item-id]")).map(n => n.dataset.itemId);
  assert.deepEqual(recentIds, ["ui-mod.compactSidebar"]);
  app.element.querySelector('button[data-filter-flag="recentOnly"]').click();

  app.element.querySelector('button[data-action="toggle-plan-drawer"]').click();
  const rbBtn = app.element.querySelector('section[data-drawer="plan"] button[data-action="rollback-recent"]');
  assert.ok(rbBtn, "recent change rollback lives in the review drawer");
  rbBtn.click();
  assert.equal(app.getChangePlanSummary().totalCount, 1);
  app.element.querySelector('button[data-action="discard-plan"]').click();

  // Snapshots -> Restore Points capture & preview restore
  app.element.querySelector('button[data-action="open-snapshots-drawer"]').click();
  app.element.querySelector('button[data-snapshot-tab="restore"]').click();
  app.element.querySelector('button[data-action="create-restore-point"]').click();
  await new Promise(r => setTimeout(r, 15));
  const previewBtn = app.element.querySelector('button[data-action="preview-restore-point"]');
  assert.ok(previewBtn, "saved restore point should list Preview Restore action");
  previewBtn.click();
  assert.ok(app.element.querySelector('tr[data-snapshot-entry-id="ui-mod.compactSidebar"]'));

  // Keybindings mode -> Mouse Controls Reference drawer
  app.element.querySelector('button[data-action="close-drawer"]').click();
  app.element.querySelector('button[data-action="switch-mode"][data-mode="keybindings"]').click();
  app.element.querySelector('button[data-action="open-mouse-drawer"]').click();
  const mouseDrawer = app.element.querySelector('section[data-drawer="mouse"]');
  assert.ok(mouseDrawer && mouseDrawer.querySelectorAll(".cl-mouse-card").length > 0, "mouse reference drawer should list readonly controls");

  await app.close({allowUnsaved: true});
});

test("edits refresh only their row, modified flags follow drafts, and secondary actions stay out of the way", async () => {
  setupMockWorld({isGM: true});
  const app = await openConfigLens({mode: "settings", arrangement: "source"});

  const row = app.element.querySelector('[data-item-id="ui-mod.compactSidebar"]');
  const otherRow = app.element.querySelector('[data-item-id="combat-mod.autoRoll"]');
  assert.equal(row.querySelector('button[data-action="reset-setting-default"]'), null, "restore default appears only when modified");
  assert.ok(row.querySelector(".cl-row__quiet button[data-action='toggle-star']"));
  assert.ok(row.querySelector(".cl-row__quiet button[data-action='copy-key']"));

  const cb = row.querySelector('input[data-setting-input="ui-mod.compactSidebar"]');
  cb.checked = true;
  cb.dispatchEvent(new Event("change", {bubbles: true}));

  const edited = app.element.querySelector('[data-item-id="ui-mod.compactSidebar"]');
  assert.notEqual(edited, row, "the edited row is rebuilt");
  assert.equal(app.element.querySelector('[data-item-id="combat-mod.autoRoll"]'), otherRow, "other rows stay untouched");
  assert.ok(edited.classList.contains("is-dirty"));
  assert.ok(edited.querySelector('button[data-action="reset-setting-default"]'), "restore default appears once the draft differs");
  assert.match(app.element.querySelector('.cl-section[data-section-id="ui-mod"] .cl-section__meta')?.textContent ?? "", /1 modified/);
  assert.ok(app.element.querySelector('.cl-outline__item[data-section-id="ui-mod"] .cl-outline__dot--modified'));

  // The Unsaved badge undoes the draft.
  edited.querySelector('button[data-action="revert-setting-draft"]').click();
  assert.equal(app.getChangePlanSummary().totalCount, 0);
  const reverted = app.element.querySelector('[data-item-id="ui-mod.compactSidebar"]');
  assert.equal(reverted.classList.contains("is-dirty"), false);
  assert.equal(app.element.querySelector('.cl-outline__item[data-section-id="ui-mod"] .cl-outline__dot--modified'), null);

  // Stars update in place and stay visible without hover.
  reverted.querySelector('button[data-action="toggle-star"]').click();
  const starred = app.element.querySelector('[data-item-id="ui-mod.compactSidebar"] .cl-star-btn');
  assert.equal(starred.getAttribute("aria-pressed"), "true");
  assert.ok(game.settings.get("config-lens", "userPrefs")?.starredSettings.includes("ui-mod.compactSidebar"));

  // Filter chips persist with the window state and scroll the page to the top.
  app.element.querySelector('button[data-filter-flag="starredOnly"]').click();
  assert.deepEqual(Array.from(app.element.querySelectorAll(".cl-main [data-item-id]")).map(n => n.dataset.itemId), ["ui-mod.compactSidebar"]);
  assert.equal(game.settings.get("config-lens", "userPrefs")?.lastFilters.settings.starredOnly, true);
  app.element.querySelector('button[data-action="reset-filters"]').click();

  await app.close({allowUnsaved: true});
});

test("conflicts-only chip shows each conflicting combination once in firing order", async () => {
  setupMockWorld({isGM: true});
  const app = await openConfigLens({mode: "keybindings"});
  app.element.querySelector('button[data-filter-flag="conflictsOnly"]').click();

  const lines = Array.from(app.element.querySelectorAll(".cl-conflict-overview .cl-conflict-line"));
  assert.equal(lines.length, 1, "Ctrl+P conflict listed once");
  const order = Array.from(lines[0].querySelectorAll(".cl-conflict-line__action")).map(n => n.textContent);
  assert.deepEqual(order, ["#1Pause Game", "#2Quick Tactical Ping"]);
  const visibleRows = Array.from(app.element.querySelectorAll(".cl-main .cl-kb-row")).map(n => n.dataset.itemId).sort();
  assert.deepEqual(visibleRows, ["combat-mod.quickPing", "core.pause"]);

  // Jumping from the overview leaves the filter, reveals the row, and anchors it.
  lines[0].querySelectorAll(".cl-conflict-line__action")[1].click();
  const target = app.element.querySelector('[data-item-id="combat-mod.quickPing"]');
  assert.ok(target?.classList.contains("is-anchor"));

  await app.close({allowUnsaved: true});
});

test("regressions: Foundry-prefixed menu.key, custom group create/rename/delete, library labels, single conflicts pill, match snippet, sticky import foot & Meta->Control", async () => {
  setupMockWorld({isGM: true, lang: "cn"});

  // 1. Live Foundry V13 stores menu.key already prefixed as "core.uiConfigMenu"
  game.settings.menus.set("core.uiConfigMenu", {
    namespace: "core",
    key: "core.uiConfigMenu",
    name: "UI Configuration",
    label: "Configure UI",
    hint: "Core UI appearance settings.",
    icon: "fa-solid fa-palette",
    type: MockSubmenuApp,
    restricted: false
  });

  // Add a shared foundation library (2 sub-hubs + a direct consumer) to produce a `lib:lib-shared` group
  game.modules.set("lib-shared", {
    id: "lib-shared",
    title: "Lib Shared Core",
    version: "1.0.0",
    active: true,
    relationships: {}
  });
  game.modules.set("hub-a", {
    id: "hub-a",
    title: "Hub A",
    version: "1.0.0",
    active: true,
    relationships: {requires: [{id: "lib-shared"}]}
  });
  game.modules.set("leaf-a", {
    id: "leaf-a",
    title: "Leaf A",
    version: "1.0.0",
    active: true,
    relationships: {requires: [{id: "hub-a"}]}
  });
  game.modules.set("hub-b", {
    id: "hub-b",
    title: "Hub B",
    version: "1.0.0",
    active: true,
    relationships: {requires: [{id: "lib-shared"}]}
  });
  game.modules.set("leaf-b", {
    id: "leaf-b",
    title: "Leaf B",
    version: "1.0.0",
    active: true,
    relationships: {requires: [{id: "hub-b"}]}
  });
  game.modules.set("ext-c", {
    id: "ext-c",
    title: "Direct Consumer C",
    version: "1.0.0",
    active: true,
    relationships: {requires: [{id: "lib-shared"}]}
  });
  game.settings.settings.set("lib-shared.enabled", {
    namespace: "lib-shared",
    key: "enabled",
    name: "Lib Enabled",
    scope: "client",
    config: true,
    type: Boolean,
    default: true
  });
  game.settings.settings.set("ext-c.flag", {
    namespace: "ext-c",
    key: "flag",
    name: "Ext C Flag",
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });

  // Wire DialogV2.prompt mock for the domain dialog and custom group rename
  let nextPromptReply = {domain: "", newGroup: "Session Prep"};
  foundry.applications.api.DialogV2.prompt = async () => nextPromptReply;

  const app = await openConfigLens({mode: "settings", moduleId: "core"});

  // 1a. Submenu must have id="core.uiConfigMenu" (not "core.core.uiConfigMenu") and open cleanly
  assert.equal(app.element.querySelector('[data-item-id="core.core.uiConfigMenu"]'), null, "must not double-prefix menu key");
  const uiMenuCard = app.element.querySelector('[data-item-id="core.uiConfigMenu"]');
  assert.ok(uiMenuCard, "core.uiConfigMenu card must render");
  uiMenuCard.querySelector('button[data-action="open-submenu"]').click();
  assert.equal(envState.submenuOpened.length, 1, "prefixed Foundry submenu must open cleanly");

  // 2. Domain arrangement: move a module into a new custom group, rename it, delete it
  app.element.querySelector('button[data-arrangement="domain"]').click();
  app.element.querySelector('.cl-section[data-section-id="ui-mod"] button[data-action="move-module-domain"]').click();
  await new Promise(r => setTimeout(r, 15));
  const groupOf = sectionId => {
    let node = app.element.querySelector(`.cl-section[data-section-id="${sectionId}"]`)?.previousElementSibling;
    while (node && !node.classList.contains("cl-group-heading")) node = node.previousElementSibling;
    return node;
  };
  const created = groupOf("ui-mod");
  const createdId = created?.dataset.groupId;
  assert.ok(createdId?.startsWith("custom:"), `module must move into the new custom group (got ${createdId})`);
  assert.ok(created.textContent.includes("Session Prep"));
  assert.equal(game.settings.get("config-lens", "userPrefs")?.moduleDomains["ui-mod"], createdId);

  nextPromptReply = "Combat Prep";
  created.querySelector('button[data-action="rename-custom-group"]').click();
  await new Promise(r => setTimeout(r, 15));
  assert.ok(groupOf("ui-mod")?.textContent.includes("Combat Prep"));

  groupOf("ui-mod").querySelector('button[data-action="delete-custom-group"]').click();
  await new Promise(r => setTimeout(r, 15));
  assert.equal(app.element.querySelector(`.cl-group-heading[data-group-id="${createdId}"]`), null, "deleted custom group disappears");
  assert.equal(groupOf("ui-mod")?.dataset.groupId.startsWith("custom:"), false, "its module returns to an inferred domain");
  assert.equal(game.settings.get("config-lens", "userPrefs")?.moduleDomains["ui-mod"], undefined);

  // 3. Individual lib:* ecosystem group keeps module title instead of generic Shared Libraries
  app.element.querySelector('button[data-arrangement="ecosystem"]').click();
  const libHeading = app.element.querySelector('.cl-group-heading[data-group-id="eco:lib:lib-shared"]');
  assert.ok(libHeading, "lib:lib-shared ecosystem group should exist");
  assert.ok(libHeading.textContent.includes("Lib Shared Core"));

  // 4. Keybindings outline marks the conflicting module with one dot and one count
  app.element.querySelector('button[data-action="switch-mode"][data-mode="keybindings"]').click();
  const combatOutline = app.element.querySelector('.cl-outline__item[data-section-id="combat-mod"]');
  assert.ok(combatOutline?.querySelector(".cl-outline__dot--conflict"));
  assert.equal(combatOutline.querySelectorAll(".cl-outline__count").length, 1);

  // 5. Search matched-snippet strip shows highlighted evidence for non-inline hit (key / english) with Troubleshoot OFF
  app.element.querySelector('button[data-action="switch-mode"][data-mode="settings"]').click();
  const searchInput = app.element.querySelector(".cl-search input");
  searchInput.value = "compactSidebar";
  searchInput.dispatchEvent(new Event("input", {bubbles: true}));
  const snippet = app.element.querySelector('[data-item-id="ui-mod.compactSidebar"] .cl-match-snippet');
  assert.ok(snippet, "key search match must render matched-snippet strip even when Troubleshoot is off");
  assert.ok(snippet.querySelector("mark.cl-mark"), "matched snippet must highlight matched substring");

  // 6. Snapshots Import tab renders Stage CTA inside sticky .cl-drawer__foot
  app.element.querySelector('button[data-action="open-snapshots-drawer"]').click();
  app.element.querySelector('button[data-snapshot-tab="import"]').click();
  const ta = app.element.querySelector('textarea[data-role="snapshot-import-text"]');
  ta.value = JSON.stringify({
    schemaVersion: 1,
    producer: "config-lens",
    moduleVersion: "0.1.0",
    createdAt: new Date().toISOString(),
    worldId: "other",
    systemId: "dnd5e",
    foundryVersion: "13.351",
    label: "Meta Keybind Snapshot",
    preset: "all",
    filters: {modules: [], scopes: ["client"], modifiedOnly: false, includeKeybindings: true},
    settings: {},
    keybindings: {
      "ui-mod.toggleHud": {namespace: "ui-mod", action: "toggleHud", bindings: [{key: "KeyJ", modifiers: ["Meta", "Shift"]}]}
    }
  });
  ta.dispatchEvent(new Event("input", {bubbles: true}));
  app.element.querySelector('button[data-action="inspect-snapshot-diff"]').click();
  const stickyStageBtn = app.element.querySelector('section[data-drawer="snapshots"] > .cl-drawer__foot button[data-action="stage-snapshot-selected"]');
  assert.ok(stickyStageBtn, "Stage Selected CTA must reside in sticky .cl-drawer__foot");

  // 7. Meta modifier normalizes to Control before calling game.keybindings.set
  stickyStageBtn.click();
  app.element.querySelector('button[data-action="drawer-apply"]').click();
  await new Promise(r => setTimeout(r, 15));
  assert.deepEqual(envState.keybindingSetCalls.at(-1)?.bindings, [{key: "KeyJ", modifiers: ["Control", "Shift"]}]);
  assert.deepEqual(
    toFoundryKeybindings([{key: "KeyK", modifiers: ["Control", "Meta"]}]),
    [{key: "KeyK", modifiers: ["Control"]}]
  );

  delete foundry.applications.api.DialogV2.prompt;
  await app.close({allowUnsaved: true});
});

test("preferences saved by the old four-view layout normalize to the single-page shape", () => {
  const prefs = normalizeUserPreferences({
    starredSettings: ["core.maxFPS"],
    customGroups: [{id: "session", name: "Session Prep", itemIds: ["core.maxFPS"]}, {id: "", name: "Broken"}],
    lastMode: "keybindings",
    lastNavView: "favorites",
    lastSelection: {settings: "domains", keybindings: "conflicts"},
    collapsedGroups: ["eco:midi-qol"],
    lastAnchor: {kind: "source", id: "core"},
    moduleDomains: {"ui-mod": "audio-visuals", "bad": 3},
    lastFilters: {settings: {modifiedOnly: true, scopes: ["world", "bogus"]}}
  });
  assert.deepEqual(prefs.customGroups, [{id: "custom:session", name: "Session Prep"}], "groups keep id and name only");
  assert.deepEqual(prefs.moduleDomains, {"ui-mod": "audio-visuals"});
  assert.equal(prefs.lastMode, "keybindings");
  assert.equal(prefs.lastArrangement, "source", "old nav views map to the default arrangement");
  assert.deepEqual(prefs.collapsedSections, []);
  assert.deepEqual(prefs.lastAnchors, {settings: null, keybindings: null});
  assert.equal(prefs.lastFilters.settings.modifiedOnly, true);
  assert.deepEqual(prefs.lastFilters.settings.scopes, ["world"]);
  assert.equal(prefs.lastFilters.keybindings.conflictsOnly, false);
  assert.equal("lastNavView" in prefs || "lastSelection" in prefs || "collapsedGroups" in prefs, false);
});

test("preserves outline, main, and drawer scroll positions across edits and drawer toggles", async () => {
  setupMockWorld({isGM: true, lang: "en"});
  const app = await openConfigLens({mode: "settings"});

  const mainEl = app.element.querySelector(".cl-main");
  assert.ok(mainEl);
  const origMainReplace = mainEl.replaceChildren.bind(mainEl);
  mainEl.replaceChildren = (...nodes) => {
    mainEl.scrollTop = 0;
    return origMainReplace(...nodes);
  };

  // 1. Editing a setting preserves outline rail scroll even though #renderRail replaces .cl-outline
  const outlineBefore = app.element.querySelector(".cl-outline");
  assert.ok(outlineBefore);
  outlineBefore.scrollTop = 180;
  const autoRollToggle = app.element.querySelector('[data-item-id="combat-mod.autoRoll"] input[type="checkbox"]');
  assert.ok(autoRollToggle);
  autoRollToggle.checked = true;
  autoRollToggle.dispatchEvent(new Event("change", {bubbles: true}));
  assert.equal(app.element.querySelector(".cl-outline")?.scrollTop, 180);

  // 2. While filtered (which triggers full #renderMain rebuild), editing a setting preserves .cl-main.scrollTop
  const searchInput = app.element.querySelector(".cl-search input");
  searchInput.value = "combat";
  searchInput.dispatchEvent(new Event("input", {bubbles: true}));
  mainEl.scrollTop = 260;
  const autoRollFiltered = app.element.querySelector('[data-item-id="combat-mod.autoRoll"] input[type="checkbox"]');
  assert.ok(autoRollFiltered);
  autoRollFiltered.checked = false;
  autoRollFiltered.dispatchEvent(new Event("change", {bubbles: true}));
  assert.equal(mainEl.scrollTop, 260);

  // Keybindings recording start calls #renderMain() and also preserves .cl-main.scrollTop
  app.element.querySelector('button[data-action="switch-mode"][data-mode="keybindings"]').click();
  assert.equal(app.element.querySelector(".cl-outline")?.scrollTop, 0);
  mainEl.scrollTop = 240;
  const recordBtn = app.element.querySelector('button[data-action="add-keybinding"]');
  assert.ok(recordBtn);
  recordBtn.click();
  assert.equal(mainEl.scrollTop, 240);

  // Typing a search query explicitly resets .cl-main.scrollTop to top
  const kbSearch = app.element.querySelector(".cl-search input");
  kbSearch.value = "quick";
  kbSearch.dispatchEvent(new Event("input", {bubbles: true}));
  assert.equal(mainEl.scrollTop, 0);

  // 3. Orphans drawer preserves .cl-drawer__body.scrollTop and focused checkbox across selection toggles
  app.applyOpenOptions({drawer: "orphans"});
  const orphanBody = app.element.querySelector('section[data-drawer="orphans"] .cl-drawer__body');
  assert.ok(orphanBody);
  orphanBody.scrollTop = 220;
  const orphanCb = orphanBody.querySelector('input[data-orphan-key]');
  assert.ok(orphanCb);
  const orphanKey = orphanCb.dataset.orphanKey;
  orphanCb.focus();
  orphanCb.checked = true;
  orphanCb.dispatchEvent(new Event("change", {bubbles: true}));
  assert.equal(app.element.querySelector('section[data-drawer="orphans"] .cl-drawer__body')?.scrollTop, 220);
  assert.equal(document.activeElement?.getAttribute("data-orphan-key"), orphanKey);

  app.element.querySelector('button[data-action="orphan-select-all"]')?.click();
  assert.equal(app.element.querySelector('section[data-drawer="orphans"] .cl-drawer__body')?.scrollTop, 220);

  // 4. Snapshot Import drawer preserves .cl-drawer__body.scrollTop across Select All/None/checkbox, resets on tab switch
  app.element.querySelector('button[data-action="open-snapshots-drawer"]').click();
  app.element.querySelector('button[data-snapshot-tab="import"]').click();
  const ta = app.element.querySelector('textarea[data-role="snapshot-import-text"]');
  ta.value = JSON.stringify({
    schemaVersion: 1,
    producer: "config-lens",
    moduleVersion: "0.1.0",
    createdAt: new Date().toISOString(),
    worldId: "other",
    systemId: "dnd5e",
    foundryVersion: "13.351",
    label: "Scroll Diff Snapshot",
    preset: "all",
    filters: {modules: [], scopes: ["world", "client"], modifiedOnly: false, includeKeybindings: true},
    settings: {
      "combat-mod.autoRoll": {namespace: "combat-mod", key: "autoRoll", scope: "world", value: true}
    },
    keybindings: {}
  });
  ta.dispatchEvent(new Event("input", {bubbles: true}));
  app.element.querySelector('button[data-action="inspect-snapshot-diff"]').click();

  const importBody = app.element.querySelector('section[data-drawer="snapshots"] .cl-drawer__body');
  assert.ok(importBody);
  importBody.scrollTop = 175;
  app.element.querySelector('button[data-action="snapshot-select-none"]').click();
  assert.equal(app.element.querySelector('section[data-drawer="snapshots"] .cl-drawer__body')?.scrollTop, 175);

  const rowCb = app.element.querySelector('tr[data-snapshot-entry-id="combat-mod.autoRoll"] input[type="checkbox"]');
  assert.ok(rowCb);
  rowCb.focus();
  rowCb.checked = true;
  rowCb.dispatchEvent(new Event("change", {bubbles: true}));
  assert.equal(app.element.querySelector('section[data-drawer="snapshots"] .cl-drawer__body')?.scrollTop, 175);
  assert.equal(document.activeElement?.closest("tr")?.getAttribute("data-snapshot-entry-id"), "combat-mod.autoRoll");

  // Switching snapshot tab resets drawer body scroll to top
  app.element.querySelector('button[data-snapshot-tab="export"]').click();
  assert.equal(app.element.querySelector('section[data-drawer="snapshots"] .cl-drawer__body')?.scrollTop, 0);

  await app.close({allowUnsaved: true});
});
