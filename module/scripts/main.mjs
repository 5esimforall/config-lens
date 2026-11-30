// @ts-check

/**
 * Foundry V13 runtime entry point for Config Lens.
 * - Registers client settings, settings submenu launcher, and optional keybindings.
 * - Intercepts native Settings sidebar "Configure Settings" & "Configure Controls"
 *   buttons in capture phase unless the respective native toggle is enabled.
 * - Exposes `ConfigLensApi` on `game.modules.get("config-lens").api`.
 * - Optionally registers quick actions with `sidebar-layout` when active.
 */

import {ConfigLensApp, openConfigLens} from "./app.mjs";
import {
  createDefaultUserPreferences,
  isUsingNativeControls,
  isUsingNativeSettings,
  MODULE_ID,
  openNativeControls,
  openNativeSettings,
  SETTINGS
} from "./storage-adapter.mjs";

/**
 * @typedef {import('../../types/config-lens.d.ts').ConfigLensApi} ConfigLensApi
 * @typedef {import('../../types/config-lens.d.ts').ConfigLensOpenOptions} ConfigLensOpenOptions
 * @typedef {import('../../types/config-lens.d.ts').WorkbenchMode} WorkbenchMode
 */

const CONFIGURE_SELECTOR = 'button[data-app="configure"]';
const CONTROLS_SELECTOR = 'button[data-app="controls"], button[data-app="keybindings"]';

/**
 * @param {string} key
 * @returns {string}
 */
const l = key => (typeof game !== "undefined" ? game.i18n?.localize(`CONFIGLENS.${key}`) : undefined) ?? `CONFIGLENS.${key}`;

/**
 * Update visual markers on native Settings sidebar buttons to reflect active interception state.
 * @param {HTMLElement | null | undefined} root
 */
export function syncSettingsSidebarButtons(root) {
  if (!root?.querySelector) return;
  const configureBtn = /** @type {HTMLButtonElement | null} */ (root.querySelector(CONFIGURE_SELECTOR));
  if (configureBtn) {
    if (isUsingNativeSettings()) {
      delete configureBtn.dataset.configLens;
    } else {
      configureBtn.dataset.configLens = "settings";
    }
  }
  const controlsBtn = /** @type {HTMLButtonElement | null} */ (root.querySelector(CONTROLS_SELECTOR));
  if (controlsBtn) {
    if (isUsingNativeControls()) {
      delete controlsBtn.dataset.configLens;
    } else {
      controlsBtn.dataset.configLens = "keybindings";
    }
  }
}

/**
 * Install capture-phase click interception on the Settings sidebar tab.
 * Intercepting before Foundry's delegated action handler allows instant switching
 * between Config Lens and Foundry's native Settings/Controls dialogs without reload.
 * @param {HTMLElement | null | undefined} root
 * @param {(options?: ConfigLensOpenOptions) => Promise<unknown>} [opener]
 */
export function interceptSettingsSidebar(root, opener = openConfigLens) {
  if (!root?.addEventListener) return;
  if (root.dataset.configLensInterceptor === "true") {
    syncSettingsSidebarButtons(root);
    return;
  }
  root.dataset.configLensInterceptor = "true";
  root.addEventListener("click", event => {
    const target = /** @type {Element | null} */ (event.target);
    if (!target?.closest) return;

    const configureBtn = target.closest(CONFIGURE_SELECTOR);
    if (configureBtn) {
      if (isUsingNativeSettings()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      void opener({mode: "settings"});
      return;
    }

    const controlsBtn = target.closest(CONTROLS_SELECTOR);
    if (controlsBtn) {
      if (isUsingNativeControls()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      void opener({mode: "keybindings"});
    }
  }, true);
  syncSettingsSidebarButtons(root);
}

/**
 * Construct the public module API object conforming to `ConfigLensApi`.
 * @param {(options?: ConfigLensOpenOptions) => Promise<unknown>} [opener]
 * @returns {ConfigLensApi}
 */
export function createPublicApi(opener = openConfigLens) {
  /** @type {ConfigLensApi} */
  const api = {
    apiVersion: 1,
    open: options => opener(options),
    openSettings: options => opener({...options, mode: "settings"}),
    openKeybindings: options => opener({...options, mode: "keybindings"}),
    focusSetting: fullKey => {
      const namespace = String(fullKey).split(".")[0] ?? "";
      return opener({
        mode: "settings",
        navView: "sources",
        moduleId: namespace || undefined,
        settingKey: String(fullKey)
      });
    },
    focusKeybinding: actionId => {
      const namespace = String(actionId).split(".")[0] ?? "";
      return opener({
        mode: "keybindings",
        navView: "sources",
        moduleId: namespace || undefined,
        actionId: String(actionId)
      });
    },
    focusModule: (moduleId, mode = "settings") => opener({
      mode,
      navView: "sources",
      moduleId: String(moduleId)
    }),
    openNativeSettings: () => openNativeSettings(),
    openNativeControls: () => openNativeControls()
  };
  return api;
}

/**
 * Register all Config Lens settings, submenu launcher, keybindings, and hooks.
 * @param {{
 *   HooksObj?: typeof Hooks,
 *   opener?: (options?: ConfigLensOpenOptions) => Promise<unknown>
 * }} [options]
 * @returns {{ api: ConfigLensApi }}
 */
export function bootstrapConfigLens(options = {}) {
  const HooksObj = options.HooksObj ?? (typeof Hooks !== "undefined" ? Hooks : undefined);
  const opener = options.opener ?? openConfigLens;
  const api = createPublicApi(opener);

  if (!HooksObj || typeof HooksObj.on !== "function") {
    return {api};
  }

  /**
   * @template {Hooks.HookName} K
   * @param {K} hook
   * @param {Hooks.Function<K>} fn
   */
  const registerOnce = (hook, fn) => (
    typeof HooksObj.once === "function"
      ? HooksObj.once(hook, fn)
      : HooksObj.on(hook, fn)
  );

  registerOnce("init", () => {
    if (typeof game === "undefined" || !game.settings) return;

    game.settings.register(MODULE_ID, SETTINGS.USE_NATIVE_SETTINGS, {
      name: "CONFIGLENS.Settings.UseNativeSettings.Name",
      hint: "CONFIGLENS.Settings.UseNativeSettings.Hint",
      scope: "client",
      config: true,
      type: Boolean,
      default: false
    });

    game.settings.register(MODULE_ID, SETTINGS.USE_NATIVE_CONTROLS, {
      name: "CONFIGLENS.Settings.UseNativeControls.Name",
      hint: "CONFIGLENS.Settings.UseNativeControls.Hint",
      scope: "client",
      config: true,
      type: Boolean,
      default: false
    });

    game.settings.register(MODULE_ID, SETTINGS.USER_PREFS, {
      name: "CONFIGLENS.Title",
      scope: "client",
      config: false,
      type: Object,
      default: createDefaultUserPreferences()
    });

    game.settings.register(MODULE_ID, SETTINGS.RECENT_CHANGES, {
      name: "CONFIGLENS.Recent.Title",
      scope: "client",
      config: false,
      type: Array,
      default: []
    });

    game.settings.register(MODULE_ID, SETTINGS.RESTORE_POINTS, {
      name: "CONFIGLENS.Snapshot.RestorePointsTab",
      scope: "client",
      config: false,
      type: Array,
      default: []
    });

    const registerUntyped = /** @type {(ns: string, key: string, data: Record<string, unknown>) => void} */ (
      /** @type {unknown} */ (game.settings.register.bind(game.settings))
    );
    registerUntyped(MODULE_ID, SETTINGS.WINDOW_POSITION, {
      name: "CONFIGLENS.Title",
      scope: "client",
      config: false,
      type: Object,
      default: {}
    });

    game.settings.registerMenu(MODULE_ID, "openWorkbench", {
      name: "CONFIGLENS.Settings.OpenMenu.Name",
      label: "CONFIGLENS.Settings.OpenMenu.Label",
      hint: "CONFIGLENS.Settings.OpenMenu.Hint",
      icon: "fa-solid fa-sliders",
      type: ConfigLensApp,
      restricted: false
    });

    if (game.keybindings?.register) {
      game.keybindings.register(MODULE_ID, "openSettings", {
        name: "CONFIGLENS.Keybind.OpenSettings.Name",
        hint: "CONFIGLENS.Keybind.OpenSettings.Hint",
        editable: [],
        restricted: false,
        onDown: () => {
          void opener({mode: "settings"});
          return true;
        }
      });

      game.keybindings.register(MODULE_ID, "openKeybindings", {
        name: "CONFIGLENS.Keybind.OpenKeybindings.Name",
        hint: "CONFIGLENS.Keybind.OpenKeybindings.Hint",
        editable: [],
        restricted: false,
        onDown: () => {
          void opener({mode: "keybindings"});
          return true;
        }
      });
    }

    const selfMod = game.modules?.get?.(MODULE_ID);
    if (selfMod) {
      selfMod.api = api;
    }
  });

  registerOnce("ready", () => {
    if (typeof game === "undefined") return;
    const selfMod = game.modules?.get?.(MODULE_ID);
    if (selfMod) {
      selfMod.api = api;
    }

    const sidebarLayout = game.modules?.get?.("sidebar-layout");
    if (sidebarLayout?.active && typeof sidebarLayout.api?.registerAction === "function") {
      sidebarLayout.api.registerAction({
        id: `${MODULE_ID}.settings`,
        label: l("Integration.SidebarSettingsAction"),
        icon: "fa-solid fa-sliders",
        onClick: () => {
          void opener({mode: "settings"});
        }
      });
      sidebarLayout.api.registerAction({
        id: `${MODULE_ID}.keybindings`,
        label: l("Integration.SidebarControlsAction"),
        icon: "fa-solid fa-keyboard",
        onClick: () => {
          void opener({mode: "keybindings"});
        }
      });
    }
  });

  HooksObj.on("renderSettings", (_app, html) => {
    const htmlLike = /** @type {HTMLElement & { [index: number]: HTMLElement | undefined }} */ (html);
    const root = htmlLike?.[0] ?? html;
    interceptSettingsSidebar(root, opener);
  });

  HooksObj.on("clientSettingChanged", key => {
    if (
      key !== `${MODULE_ID}.${SETTINGS.USE_NATIVE_SETTINGS}` &&
      key !== `${MODULE_ID}.${SETTINGS.USE_NATIVE_CONTROLS}`
    ) {
      return;
    }
    const settingsEl = typeof ui !== "undefined" ? ui.settings?.element : null;
    syncSettingsSidebarButtons(settingsEl);
  });

  return {api};
}

export const runtime = typeof Hooks !== "undefined" && typeof Hooks.on === "function"
  ? bootstrapConfigLens()
  : null;
