/**
 * Shared domain, search, change-plan, snapshot, orphan cleanup, preference,
 * UI view state, and public API contracts for Config Lens.
 * Kept outside module/ so release archives remain zero-build native ESM.
 */

export type WorkbenchMode = "settings" | "keybindings";

export type NavView = "domains" | "ecosystems" | "sources" | "favorites";

export type SettingScope = "world" | "user" | "client";

export type SourceKind = "core" | "system" | "module";

export type SettingControlKind =
  | "boolean"
  | "number"
  | "range"
  | "select"
  | "text"
  | "color"
  | "file"
  | "json"
  | "unknown";

export type BuiltinDomainId =
  | "ui-layout"
  | "chat-rolls"
  | "canvas-tokens"
  | "combat-automation"
  | "audio-visuals"
  | "performance-rendering"
  | "permissions-system"
  | "other";

export type ModifierKey = "Control" | "Shift" | "Alt" | "Meta";

export type PrecedenceLabel = "priority" | "normal" | "deferred";

export type ChangeKind = "setting" | "keybinding";

export type SearchHitSource =
  | "title"
  | "hint"
  | "choice"
  | "module"
  | "key"
  | "english"
  | "menu"
  | "binding";

export type StatusBucketId = "starred" | "modified" | "recent" | "reload" | "conflicts";

export type WorkbenchDrawer = "none" | "plan" | "snapshots" | "orphans" | "mouse";

/* -------------------------------------------------------------------------- */
/*  Raw Adapter Inputs (pure domain boundary)                                 */
/* -------------------------------------------------------------------------- */

export interface RawPackageMeta {
  id: string;
  title?: string;
  version?: string;
  active?: boolean;
  kind?: SourceKind;
  description?: string;
  requires?: readonly string[];
  recommends?: readonly string[];
  conflicts?: readonly string[];
}

export interface RawSettingConfig {
  fullKey?: string;
  namespace: string;
  key: string;
  name?: string;
  hint?: string;
  englishName?: string;
  englishHint?: string;
  scope?: SettingScope | string;
  config?: boolean;
  type?: unknown;
  typeName?: string;
  choices?: Record<string, string> | null;
  englishChoices?: Record<string, string> | null;
  range?: { min: number; max: number; step?: number } | null;
  filePicker?: string | boolean | null;
  default?: unknown;
  value?: unknown;
  requiresReload?: boolean;
  integer?: boolean;
  nullable?: boolean;
}

export interface RawMenuConfig {
  fullKey?: string;
  namespace: string;
  key: string;
  name?: string;
  label?: string;
  hint?: string;
  englishName?: string;
  englishLabel?: string;
  englishHint?: string;
  icon?: string;
  restricted?: boolean;
  type?: unknown;
}

export interface RawKeybindingCombo {
  key: string;
  modifiers?: readonly string[];
  logicalKey?: string;
}

export interface KeybindingCombo {
  key: string;
  modifiers: ModifierKey[];
  logicalKey?: string;
}

export interface RawKeybindingAction {
  id?: string;
  namespace: string;
  action: string;
  name?: string;
  hint?: string;
  englishName?: string;
  englishHint?: string;
  editable?: readonly RawKeybindingCombo[];
  uneditable?: readonly RawKeybindingCombo[];
  current?: readonly RawKeybindingCombo[];
  currentEditable?: readonly RawKeybindingCombo[];
  reservedModifiers?: readonly string[];
  precedence?: number;
  order?: number;
  restricted?: boolean;
  repeat?: boolean;
}

export interface RawMouseAction {
  id: string;
  category?: string;
  name: string;
  hint?: string;
  englishName?: string;
  englishHint?: string;
  binding: string;
  modifiers?: readonly string[];
  restricted?: boolean;
}

export interface CatalogBuildInput {
  isGM: boolean;
  locale?: string;
  system?: RawPackageMeta | null;
  modules?: readonly RawPackageMeta[];
  settings?: readonly RawSettingConfig[];
  menus?: readonly RawMenuConfig[];
  keybindings?: readonly RawKeybindingAction[];
  mouseActions?: readonly RawMouseAction[];
  prefs?: Partial<UserPreferences> | null;
  recentChanges?: readonly RecentChangeRecord[];
}

/* -------------------------------------------------------------------------- */
/*  Normalized Catalog & Navigation Models                                    */
/* -------------------------------------------------------------------------- */

export interface SettingChoiceOption {
  value: string;
  label: string;
  englishLabel: string;
}

export interface SettingRange {
  min: number;
  max: number;
  step: number;
  integer: boolean;
}

export interface SettingRecord {
  kind: "setting";
  id: string;
  namespace: string;
  key: string;
  sourceKind: SourceKind;
  sourceTitle: string;
  name: string;
  hint: string;
  englishName: string;
  englishHint: string;
  scope: SettingScope;
  config: boolean;
  playerVisible: boolean;
  editable: boolean;
  controlKind: SettingControlKind;
  valueType: "boolean" | "number" | "string" | "object" | "array" | "unknown";
  choices: SettingChoiceOption[] | null;
  range: SettingRange | null;
  filePicker: string | null;
  defaultValue: unknown;
  currentValue: unknown;
  isModified: boolean;
  requiresReload: boolean;
  domainId: BuiltinDomainId;
  customGroupIds: string[];
  starred: boolean;
  nullable: boolean;
  integer: boolean;
}

export interface MenuRecord {
  kind: "menu";
  id: string;
  namespace: string;
  key: string;
  sourceKind: SourceKind;
  sourceTitle: string;
  name: string;
  label: string;
  hint: string;
  englishName: string;
  englishLabel: string;
  englishHint: string;
  icon: string;
  restricted: boolean;
  playerVisible: boolean;
  domainId: BuiltinDomainId;
  customGroupIds: string[];
  starred: boolean;
}

export interface KeybindingRecord {
  kind: "keybinding";
  id: string;
  namespace: string;
  action: string;
  sourceKind: SourceKind;
  sourceTitle: string;
  name: string;
  hint: string;
  englishName: string;
  englishHint: string;
  restricted: boolean;
  playerVisible: boolean;
  repeat: boolean;
  precedence: number;
  precedenceLabel: PrecedenceLabel;
  order: number;
  reservedModifiers: ModifierKey[];
  uneditable: KeybindingCombo[];
  defaultEditable: KeybindingCombo[];
  currentEditable: KeybindingCombo[];
  effectiveBindings: KeybindingCombo[];
  isModified: boolean;
  isUnbound: boolean;
  hasUneditable: boolean;
  conflictKeys: string[];
  hasConflict: boolean;
  domainId: BuiltinDomainId;
  customGroupIds: string[];
  starred: boolean;
}

export interface MouseActionRecord {
  kind: "mouse";
  id: string;
  category: string;
  name: string;
  hint: string;
  englishName: string;
  englishHint: string;
  binding: string;
  modifiers: ModifierKey[];
  restricted: boolean;
  playerVisible: boolean;
}

export interface KeybindingConflictParticipant {
  actionId: string;
  namespace: string;
  sourceTitle: string;
  name: string;
  precedence: number;
  precedenceLabel: PrecedenceLabel;
  order: number;
  uneditable: boolean;
  restricted: boolean;
  rank: number;
  combo: KeybindingCombo;
}

export interface KeybindingConflictGroup {
  comboKey: string;
  combo: KeybindingCombo;
  displayCombo: string;
  participants: KeybindingConflictParticipant[];
  isConflict: boolean;
}

export interface SourceDirectoryEntry {
  id: string;
  kind: SourceKind;
  title: string;
  version: string;
  settingCount: number;
  menuCount: number;
  keybindingCount: number;
  modifiedSettingCount: number;
  modifiedKeybindingCount: number;
  conflictKeybindingCount: number;
  totalVisibleSettingsMode: number;
  totalVisibleKeybindingsMode: number;
  ecosystemId: string;
  requires: string[];
  recommends: string[];
}

export interface DomainNavGroup {
  id: string;
  labelKey: string | null;
  label: string;
  icon: string;
  isCustom: boolean;
  settingIds: string[];
  menuIds: string[];
  keybindingIds: string[];
  modifiedSettingCount: number;
  modifiedKeybindingCount: number;
  conflictCount: number;
}

export interface EcosystemMemberNode {
  id: string;
  title: string;
  depth: number;
  parentId: string | null;
  settingCount: number;
  menuCount: number;
  keybindingCount: number;
  modifiedSettingCount: number;
  modifiedKeybindingCount: number;
  conflictCount: number;
}

export interface EcosystemNavGroup {
  id: string;
  kind: "core-system" | "ecosystem" | "library" | "standalone";
  title: string;
  anchorIds: string[];
  members: EcosystemMemberNode[];
  settingCount: number;
  menuCount: number;
  keybindingCount: number;
  modifiedSettingCount: number;
  modifiedKeybindingCount: number;
  conflictCount: number;
}

export interface FavoritesNavBucket {
  id: StatusBucketId;
  mode: WorkbenchMode | "both";
  labelKey: string;
  icon: string;
  itemIds: string[];
  count: number;
}

export interface ConfigCatalog {
  isGM: boolean;
  locale: string;
  settings: Map<string, SettingRecord>;
  settingsList: SettingRecord[];
  allSettings: Map<string, SettingRecord>;
  menus: Map<string, MenuRecord>;
  menusList: MenuRecord[];
  keybindings: Map<string, KeybindingRecord>;
  keybindingsList: KeybindingRecord[];
  allKeybindings: Map<string, KeybindingRecord>;
  mouseActions: MouseActionRecord[];
  sources: Map<string, SourceDirectoryEntry>;
  sourcesList: SourceDirectoryEntry[];
  domains: DomainNavGroup[];
  ecosystems: EcosystemNavGroup[];
  favoritesBuckets: {
    settings: FavoritesNavBucket[];
    keybindings: FavoritesNavBucket[];
  };
  conflicts: Map<string, KeybindingConflictGroup>;
  comboIndex: Map<string, KeybindingConflictGroup>;
}

/* -------------------------------------------------------------------------- */
/*  Search & Filter Contracts                                                 */
/* -------------------------------------------------------------------------- */

export interface SettingsFilterState {
  scopes: SettingScope[];
  modifiedOnly: boolean;
  starredOnly: boolean;
  reloadOnly: boolean;
  menusOnly: boolean;
  playerVisibleOnly: boolean;
}

export interface KeybindingsFilterState {
  conflictsOnly: boolean;
  modifiedOnly: boolean;
  unboundOnly: boolean;
  hasUneditableOnly: boolean;
  starredOnly: boolean;
}

export interface HighlightRange {
  start: number;
  end: number;
}

export interface SearchHitAttribution {
  source: SearchHitSource;
  text: string;
  ranges: HighlightRange[];
  score: number;
}

export interface SearchResultItem {
  kind: "setting" | "menu" | "keybinding";
  id: string;
  namespace: string;
  sourceTitle: string;
  domainId: string;
  score: number;
  primarySource: SearchHitSource;
  hits: SearchHitAttribution[];
  record: SettingRecord | MenuRecord | KeybindingRecord;
}

export interface SearchGroupDistribution {
  groupId: string;
  label: string;
  count: number;
}

export interface SearchQueryOptions {
  mode: WorkbenchMode;
  query: string;
  settingsFilter?: Partial<SettingsFilterState>;
  keybindingsFilter?: Partial<KeybindingsFilterState>;
  groupBy?: "source" | "domain";
  limit?: number;
}

export interface SearchResult {
  mode: WorkbenchMode;
  query: string;
  total: number;
  items: SearchResultItem[];
  distribution: SearchGroupDistribution[];
}

export interface KeyComboLookupResult {
  combo: KeybindingCombo;
  comboKey: string;
  displayCombo: string;
  matches: KeybindingConflictParticipant[];
  hasConflict: boolean;
}

/* -------------------------------------------------------------------------- */
/*  Change Plan, Validation & Recent History                                  */
/* -------------------------------------------------------------------------- */

export interface ValidationIssue {
  code: string;
  messageKey: string;
  params?: Record<string, unknown>;
}

export interface ValidationResult<T = unknown> {
  ok: boolean;
  value?: T;
  issues: ValidationIssue[];
}

export interface KeybindingValidationOptions {
  protectedKeys?: readonly string[];
  reservedModifiers?: readonly string[];
  uneditable?: readonly KeybindingCombo[];
}

export interface SettingDraftEntry {
  kind: "setting";
  id: string;
  namespace: string;
  key: string;
  name: string;
  sourceTitle: string;
  scope: SettingScope;
  requiresReload: boolean;
  beforeValue: unknown;
  afterValue: unknown;
  defaultValue: unknown;
  isResetToDefault: boolean;
  beforeDisplay: string;
  afterDisplay: string;
}

export interface KeybindingDraftEntry {
  kind: "keybinding";
  id: string;
  namespace: string;
  action: string;
  name: string;
  sourceTitle: string;
  scope: "client";
  requiresReload: false;
  beforeValue: KeybindingCombo[];
  afterValue: KeybindingCombo[];
  defaultValue: KeybindingCombo[];
  isResetToDefault: boolean;
  beforeDisplay: string;
  afterDisplay: string;
}

export type ChangePlanEntry = SettingDraftEntry | KeybindingDraftEntry;

export interface ChangePlanState {
  settings: Map<string, SettingDraftEntry>;
  keybindings: Map<string, KeybindingDraftEntry>;
}

export interface ReloadImpactSummary {
  required: boolean;
  worldReloadRequired: boolean;
  clientReloadRequired: boolean;
  worldEntries: SettingDraftEntry[];
  clientEntries: SettingDraftEntry[];
  allEntries: SettingDraftEntry[];
}

export interface ChangePlanSummary {
  totalCount: number;
  settingCount: number;
  keybindingCount: number;
  entries: ChangePlanEntry[];
  reload: ReloadImpactSummary;
}

export interface RecentChangeRecord {
  id: string;
  kind: ChangeKind;
  namespace: string;
  label: string;
  sourceTitle: string;
  scope: SettingScope;
  beforeValue: unknown;
  afterValue: unknown;
  timestamp: number;
}

/* -------------------------------------------------------------------------- */
/*  Snapshots, Restore Points & Orphan Cleanup                                */
/* -------------------------------------------------------------------------- */

export type SnapshotSchemaVersion = 1;

export type SnapshotPresetMode =
  | "all"
  | "modules"
  | "scopes"
  | "modified"
  | "player-preset"
  | "restore-point";

export interface SnapshotExportOptions {
  preset?: SnapshotPresetMode;
  label?: string;
  modules?: readonly string[];
  scopes?: readonly SettingScope[];
  modifiedOnly?: boolean;
  includeKeybindings?: boolean;
  worldId?: string;
  systemId?: string;
  foundryVersion?: string;
  moduleVersion?: string;
  createdAt?: string;
}

export interface SnapshotSettingEntry {
  namespace: string;
  key: string;
  scope: SettingScope;
  value: unknown;
}

export interface SnapshotKeybindingEntry {
  namespace: string;
  action: string;
  bindings: KeybindingCombo[];
}

export interface ConfigSnapshotEnvelope {
  schemaVersion: SnapshotSchemaVersion;
  producer: "config-lens";
  moduleVersion: string;
  createdAt: string;
  worldId: string;
  systemId: string;
  foundryVersion: string;
  label: string;
  preset: SnapshotPresetMode;
  filters: {
    modules: string[];
    scopes: SettingScope[];
    modifiedOnly: boolean;
    includeKeybindings: boolean;
  };
  settings: Record<string, SnapshotSettingEntry>;
  keybindings: Record<string, SnapshotKeybindingEntry>;
}

export interface SnapshotParseResult {
  ok: boolean;
  snapshot?: ConfigSnapshotEnvelope;
  errors: ValidationIssue[];
}

export type SnapshotDiffStatus = "changed" | "unchanged" | "unregistered" | "forbidden" | "invalid";

export interface SnapshotDiffEntry {
  id: string;
  kind: ChangeKind;
  namespace: string;
  keyOrAction: string;
  name: string;
  sourceTitle: string;
  scope: SettingScope;
  status: SnapshotDiffStatus;
  selected: boolean;
  requiresReload: boolean;
  currentValue: unknown;
  incomingValue: unknown;
  currentDisplay: string;
  incomingDisplay: string;
  reasonCode?: string;
}

export interface SnapshotDiffPreview {
  snapshot: ConfigSnapshotEnvelope;
  entries: SnapshotDiffEntry[];
  counts: {
    total: number;
    selectable: number;
    changed: number;
    unchanged: number;
    unregistered: number;
    forbidden: number;
    invalid: number;
  };
}

export interface RestorePointRecord {
  id: string;
  label: string;
  createdAt: string;
  settingCount: number;
  keybindingCount: number;
  snapshot: ConfigSnapshotEnvelope;
}

export type OrphanStorageScope = "world" | "client";

export type OrphanNamespaceStatus = "uninstalled" | "disabled" | "unknown-key";

export interface RawStoredKeyEntry {
  fullKey: string;
  namespace: string;
  key: string;
  storageScope: OrphanStorageScope;
  documentId?: string | null;
  rawValue?: unknown;
}

export interface OrphanDetectionInput {
  isGM: boolean;
  systemId: string;
  registeredSettingKeys: ReadonlySet<string> | readonly string[];
  activeModuleIds: ReadonlySet<string> | readonly string[];
  installedModules: ReadonlyMap<string, { id: string; title?: string; active?: boolean }> | readonly RawPackageMeta[];
  worldEntries: readonly RawStoredKeyEntry[];
  clientEntries: readonly RawStoredKeyEntry[];
  protectedNamespaces?: ReadonlySet<string> | readonly string[];
}

export interface OrphanSettingRecord {
  fullKey: string;
  namespace: string;
  key: string;
  storageScope: OrphanStorageScope;
  status: OrphanNamespaceStatus;
  moduleTitle: string | null;
  documentId: string | null;
  valuePreview: string;
  canDelete: boolean;
}

export interface OrphanNamespaceGroup {
  namespace: string;
  moduleTitle: string | null;
  status: OrphanNamespaceStatus;
  entries: OrphanSettingRecord[];
  worldCount: number;
  clientCount: number;
}

export interface OrphanReport {
  entries: OrphanSettingRecord[];
  groups: OrphanNamespaceGroup[];
  totalCount: number;
  worldCount: number;
  clientCount: number;
}

export interface OrphanCleanupPlan {
  selectedKeys: string[];
  worldDeletes: Array<{ fullKey: string; documentId: string | null }>;
  clientDeletes: Array<{ fullKey: string }>;
  skippedForbidden: string[];
}

/* -------------------------------------------------------------------------- */
/*  Preferences, UI View State & Adapter Results                              */
/* -------------------------------------------------------------------------- */

export interface CustomDomainGroup {
  id: string;
  name: string;
  itemIds: string[];
}

export interface WorkbenchAnchor {
  kind: "setting" | "menu" | "keybinding" | "source" | "domain";
  id: string;
  namespace?: string;
}

export interface WindowPositionPref {
  left?: number;
  top?: number;
  width?: number;
  height?: number;
}

export interface UserPreferences {
  starredSettings: string[];
  starredMenus: string[];
  starredKeybindings: string[];
  customGroups: CustomDomainGroup[];
  lastMode: WorkbenchMode;
  lastNavView: NavView;
  lastSelection: {
    settings: string | null;
    keybindings: string | null;
  };
  collapsedGroups: string[];
  lastAnchor: WorkbenchAnchor | null;
  troubleshootMode: boolean;
}

export interface WorkbenchViewState {
  mode: WorkbenchMode;
  navView: NavView;
  selectedNavId: string | null;
  query: string;
  keyCaptureSearch: boolean;
  capturedSearchCombo: KeybindingCombo | null;
  activeMatchIndex: number;
  anchor: WorkbenchAnchor | null;
  troubleshootMode: boolean;
  settingsFilter: SettingsFilterState;
  keybindingsFilter: KeybindingsFilterState;
  collapsedGroupIds: Set<string>;
  expandedHintIds: Set<string>;
  drawerOpen: WorkbenchDrawer;
  recordingTarget: { actionId: string; bindingIndex: number | null } | null;
  moduleKeybindingsExpanded: boolean;
}

export interface ApplyChangePlanResult {
  appliedSettings: string[];
  appliedKeybindings: string[];
  failed: Array<{ id: string; kind: ChangeKind; error: string }>;
  reload: ReloadImpactSummary;
  restorePoint?: RestorePointRecord | null;
}

export interface OrphanCleanupResult {
  deletedWorld: string[];
  deletedClient: string[];
  failed: Array<{ fullKey: string; error: string }>;
}

/* -------------------------------------------------------------------------- */
/*  Public Module API                                                         */
/* -------------------------------------------------------------------------- */

export interface ConfigLensOpenOptions {
  mode?: WorkbenchMode;
  navView?: NavView;
  moduleId?: string;
  domainId?: string;
  settingKey?: string;
  actionId?: string;
  query?: string;
  drawer?: WorkbenchDrawer;
}

export interface ConfigLensApi {
  readonly apiVersion: 1;
  open(options?: ConfigLensOpenOptions): Promise<unknown>;
  openSettings(options?: Omit<ConfigLensOpenOptions, "mode">): Promise<unknown>;
  openKeybindings(options?: Omit<ConfigLensOpenOptions, "mode">): Promise<unknown>;
  focusSetting(fullKey: string): Promise<unknown>;
  focusKeybinding(actionId: string): Promise<unknown>;
  focusModule(moduleId: string, mode?: WorkbenchMode): Promise<unknown>;
  openNativeSettings(): unknown;
  openNativeControls(): unknown;
}
