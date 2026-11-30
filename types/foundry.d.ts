/**
 * Minimal Foundry V13 configuration augmentations for Config Lens.
 * Core Foundry globals and types are provided by `fvtt-types`.
 * Kept outside module/ so release archives remain zero-build native ESM.
 */

import type {
  ConfigLensApi,
  RecentChangeRecord,
  RestorePointRecord,
  UserPreferences,
  WindowPositionPref,
} from "./config-lens.d.ts";

declare module "fvtt-types/configuration" {
  interface ModuleConfig {
    "config-lens": {
      api?: ConfigLensApi;
    };
    "mod-manager": {
      api?: {
        readonly apiVersion?: number;
        open?: (options?: {
          filter?: string;
          query?: string;
          action?: string | null;
        }) => Promise<unknown>;
      };
    };
    "sidebar-layout": {
      api?: {
        registerAction?: (action: {
          id: string;
          label: string;
          icon?: string;
          onClick: () => void;
          visible?: () => boolean;
        }) => boolean | void;
        unregisterAction?: (id: string) => boolean | void;
      };
    };
    "event-trace": {
      api?: {
        open?: (filter?: {
          kind?: string;
          uuid?: string;
          messageId?: string;
          moduleId?: string;
          query?: string;
        }) => Promise<unknown>;
      };
    };
    "runtime-monitor": {
      api?: {
        open?: (focus?: {
          tab?: string;
          moduleId?: string;
          hookName?: string;
        }) => Promise<unknown>;
      };
    };
  }

  interface SettingConfig {
    "config-lens.useNativeSettings": boolean;
    "config-lens.useNativeControls": boolean;
    "config-lens.userPrefs": Partial<UserPreferences>;
    "config-lens.recentChanges": RecentChangeRecord[];
    "config-lens.restorePoints": RestorePointRecord[];
    "config-lens.windowPosition": WindowPositionPref;
  }
}
