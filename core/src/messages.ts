/**
 * AUTO-GENERATED FROM core/asyncapi.yaml. DO NOT EDIT MANUALLY.
 *
 * Run `npm run asyncapi:generate` to regenerate.
 *
 * Source of truth: the yaml at core/asyncapi.yaml.
 * Editors and clients in any language can consume the spec directly.
 */

export type ServerMessage =
  | ProviderCapabilities
  | AgentCreated
  | AgentClosed
  | AgentSelected
  | ExistingAgents
  | AgentStatus
  | AgentToolStart
  | AgentToolDone
  | AgentToolsClear
  | AgentToolPermission
  | AgentToolPermissionClear
  | SubagentToolStart
  | SubagentToolDone
  | SubagentClear
  | SubagentToolPermission
  | AgentTeamInfo
  | AgentContextUsage
  | AgentSessionMeta
  | ArchivedSessions
  | SessionArchiveResult
  | SessionRestoreResult
  | SessionInspection
  | SessionProcessStopped
  | SessionFootprint
  | FootprintPathRevealed
  | ArchivedDeleteResult
  | QuotaStatus
  | PermissionRequests
  | PermissionDecisionResult
  | AssistSettings
  | MachineRam
  | AgentTokenUsage
  | LayoutLoaded
  | FurnitureAssetsLoaded
  | CharacterSpritesLoaded
  | PetSpritesLoaded
  | FloorTilesLoaded
  | WallTilesLoaded
  | CarpetTilesLoaded
  | OfficeAccess
  | SettingsLoaded
  | BypassPermissionsUpdated
  | HooksStatus
  | HooksConsentRequest
  | ExternalAssetDirectoriesUpdated
  | AreaMappingsLoaded
  | DirectoriesLoaded
  | DirectorySaved
  | DirectoryRejected
  | DirectorySuggestions
  | TerminalAvailability
  | TerminalSessionOpened
  | TerminalSessionClosed
  | AgentDiagnostics
  | PastSessions
  | PastSessionsTrashed;

export type ClientMessage =
  | WebviewReady
  | LaunchAgent
  | FocusAgent
  | CloseAgent
  | SaveAgentSeats
  | SaveLayout
  | SetSoundEnabled
  | SetLastSeenVersion
  | SetAlwaysShowLabels
  | SetGhostHeadlessAgents
  | SetHooksEnabled
  | HooksConsentResponse
  | SetHooksInfoShown
  | SetWatchAllSessions
  | ExportLayout
  | ImportLayout
  | OpenSessionsFolder
  | AddExternalAssetDirectory
  | RemoveExternalAssetDirectory
  | SaveAreaMappings
  | SetShowAreas
  | SetBypassPermissions
  | SetShowHostDirectories
  | SaveDirectory
  | RemoveDirectory
  | RequestDirectorySuggestions
  | RequestDiagnostics
  | ArchiveSession
  | RestoreSession
  | InspectSession
  | StopSessionProcess
  | InspectFootprint
  | RevealFootprintPath
  | DeleteArchived
  | SetClaudeQuotaReader
  | DecidePermission
  | SetAssistSettings
  | PageVisibility
  | RequestMachineRam
  | RequestTokenUsage
  | RequestPastSessions
  | TrashPastSessions;

export interface ProviderCapabilities {
  type: 'providerCapabilities';
  readingTools: string[];
  subagentToolNames: string[];
}

export interface AgentCreated {
  type: 'agentCreated';
  id: number;
  directoryName?: string;
  isExternal?: boolean;
  palette?: number;
  hueShift?: number;
}

export interface AgentClosed {
  type: 'agentClosed';
  id: number;
}

export interface AgentSelected {
  type: 'agentSelected';
  id: number;
}

export interface ExistingAgents {
  type: 'existingAgents';
  agents: number[];
  agentMeta: Record<string, AgentSeatMeta>;
  directoryNames: Record<string, string>;
  externalAgents: Record<string, boolean>;
}

export interface AgentSeatMeta {
  palette?: number;
  hueShift?: number;
  seatId?: string;
}

export interface AgentStatus {
  type: 'agentStatus';
  id: number;
  status: AgentActivityStatus;
  awaitingInput?: boolean;
}

export type AgentActivityStatus = 'active' | 'waiting';

export interface AgentToolStart {
  type: 'agentToolStart';
  id: number;
  toolId: string;
  status: string;
  toolName?: string;
  permissionActive?: boolean;
  runInBackground?: boolean;
  isTeammateSpawn?: boolean;
}

export interface AgentToolDone {
  type: 'agentToolDone';
  id: number;
  toolId: string;
}

export interface AgentToolsClear {
  type: 'agentToolsClear';
  id: number;
}

export interface AgentToolPermission {
  type: 'agentToolPermission';
  id: number;
}

export interface AgentToolPermissionClear {
  type: 'agentToolPermissionClear';
  id: number;
}

export interface SubagentToolStart {
  type: 'subagentToolStart';
  id: number;
  parentToolId: string;
  toolId: string;
  status: string;
}

export interface SubagentToolDone {
  type: 'subagentToolDone';
  id: number;
  parentToolId: string;
  toolId: string;
}

export interface SubagentClear {
  type: 'subagentClear';
  id: number;
  parentToolId: string;
}

export interface SubagentToolPermission {
  type: 'subagentToolPermission';
  id: number;
  parentToolId: string;
}

export interface AgentTeamInfo {
  type: 'agentTeamInfo';
  id: number;
  teamName?: string;
  agentName?: string;
  isTeamLead?: boolean;
  leadAgentId?: number;
  teamUsesTmux?: boolean;
}

export interface AgentContextUsage {
  type: 'agentContextUsage';
  id: number;
  contextTokens: number;
  maxContextTokens: number;
}

export interface AgentSessionMeta {
  type: 'agentSessionMeta';
  id: number;
  provider?: SessionProvider;
  pid?: number;
  name?: string;
  rssBytes?: number;
  status?: string;
  statusSince?: number;
  project?: string;
  origin?: SessionOrigin;
}

export type SessionProvider = 'claude' | 'codex';

export type SessionOrigin = 'app' | 'terminal' | 'remote' | 'sdk';

export interface ArchivedSessions {
  type: 'archivedSessions';
  sessions: ArchivedSessionEntry[];
}

export interface ArchivedSessionEntry {
  sessionId: string;
  provider: SessionProvider;
  name?: string;
  folder?: string;
  cwd?: string;
  entrypoint?: string;
  file?: string;
  archivedAt: number;
}

export interface SessionArchiveResult {
  type: 'sessionArchiveResult';
  id: number;
  ok: boolean;
  reason?: string;
  provider?: SessionProvider;
  sessionId?: string;
  stopped?: AnonymousSchema_95;
}

export interface AnonymousSchema_95 {
  done: number;
  skipped: number;
}

export interface SessionRestoreResult {
  type: 'sessionRestoreResult';
  sessionId: string;
  ok: boolean;
  reason?: string;
}

export interface SessionInspection {
  type: 'sessionInspection';
  id: number;
  ok: boolean;
  processes?: SessionProcess[];
  mcpProcesses?: SessionProcess[];
  breakdown?: ProcessKindTotal[];
  mcpCount?: number;
  git?: AnonymousSchema_123;
  gitError?: string;
  lastPrompt?: string;
  lastReply?: string;
}

export interface SessionProcess {
  pid: number;
  start: string;
  name: string;
  ports: number[];
  inbound: number;
  orphan: boolean;
  suggest: boolean;
  note?: string;
  rss?: number;
  kind?: ProcessKind;
  elapsedMs?: number;
  longRunning?: boolean;
}

export type ProcessKind =
  | 'engine'
  | 'supabase'
  | 'chromeDevtools'
  | 'gitnexus'
  | 'mcpOther'
  | 'playwright'
  | 'devServer'
  | 'node'
  | 'other';

export interface ProcessKindTotal {
  kind: ProcessKind;
  bytes: number;
  count: number;
}

export interface AnonymousSchema_123 {
  branch: string;
  changed: number;
  unpushed: number | null;
}

export interface SessionProcessStopped {
  type: 'sessionProcessStopped';
  id: number;
  pid: number;
  result: StopResult;
}

export type StopResult = 'stopped' | 'gone' | 'refused' | 'failed';

export interface SessionFootprint {
  type: 'sessionFootprint';
  id: number;
  ok: boolean;
  reason?: string;
  transcript?: string;
  firstAt?: string;
  lastAt?: string;
  folders?: FootprintPlace[];
  worktrees?: FootprintPlace[];
  branches?: FootprintBranch[];
  commits?: FootprintTally;
  pushes?: FootprintTally;
  prs?: FootprintPr[];
  written?: FootprintPlace[];
  edits?: number;
  editedFiles?: number;
  subagentFiles?: number;
  truncated?: boolean;
  capped?: boolean;
}

export interface FootprintPlace {
  path: string;
  exists: boolean | null;
}

export interface FootprintBranch {
  name: string;
  made: boolean;
  exists: boolean | null;
}

export interface FootprintTally {
  ok: number;
  failed: number;
  unknown: number;
}

export interface FootprintPr {
  url: string | null;
}

export interface FootprintPathRevealed {
  type: 'footprintPathRevealed';
  id: number;
  path: string;
  ok: boolean;
  reason?: string;
}

export interface ArchivedDeleteResult {
  type: 'archivedDeleteResult';
  total: number;
  ok: number;
  items: number;
  refused: Record<string, number>;
}

export interface QuotaStatus {
  type: 'quotaStatus';
  claude?: ProviderQuota;
  codex?: ProviderQuota;
  claudeReader?: ClaudeReaderState;
}

export interface ProviderQuota {
  fiveHour?: QuotaWindow;
  sevenDay?: QuotaWindow;
  updatedAt: number;
  source?: QuotaSource;
}

export interface QuotaWindow {
  usedPercent: number;
  resetsAt: number;
}

export type QuotaSource = 'live' | 'log';

export type ClaudeReaderState = 'none' | 'ours' | 'other';

export interface PermissionRequests {
  type: 'permissionRequests';
  requests: PermissionRequestEntry[];
}

export interface PermissionRequestEntry {
  requestId: string;
  sessionId: string;
  agentId?: number;
  toolName: string;
  summary: string;
  cwd?: string;
  createdAt: number;
  expiresAt: number;
}

export interface PermissionDecisionResult {
  type: 'permissionDecisionResult';
  requestId: string;
  ok: boolean;
  reason?: string;
}

export interface AssistSettings {
  type: 'assistSettings';
  approveFromPage: boolean;
  notifyMac: boolean;
  holdSeconds: number;
}

export interface MachineRam {
  type: 'machineRam';
  ok: boolean;
  totalBytes?: number;
  usedBytes?: number;
  freeBytes?: number;
  pressure?: MemoryPressure;
  swapUsedBytes?: number;
  sessionsBytes?: number;
  sessionCount?: number;
  codexBytes?: number;
  codexProcessCount?: number;
  breakdown?: MachineKindTotal[];
  top?: MachineRamSession[];
  measuredAt?: number;
}

export type MemoryPressure = 'normal' | 'warn' | 'critical';

export interface MachineKindTotal {
  kind: MachineKind;
  bytes: number;
  count: number;
}

export type MachineKind =
  | 'engine'
  | 'supabase'
  | 'chromeDevtools'
  | 'gitnexus'
  | 'mcpOther'
  | 'playwright'
  | 'devServer'
  | 'node'
  | 'other'
  | 'codexApp';

export interface MachineRamSession {
  name: string;
  bytes: number;
  agentId?: number;
  provider?: SessionProvider;
}

export interface AgentTokenUsage {
  type: 'agentTokenUsage';
  id: number;
  ok: boolean;
  inputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  outputTokens?: number;
  turns?: number;
  compactions?: number;
  cacheHitRate?: number;
  tokensPerSecond?: number;
  speedScope?: TokenSpeedScope;
  format?: TokenFormat;
  history?: TokenHistory;
}

export type TokenSpeedScope = 'message' | 'turn';

export type TokenFormat = 'claude' | 'codex';

export type TokenHistory = 'reading' | 'complete' | 'failed';

export interface LayoutLoaded {
  type: 'layoutLoaded';
  layout: Record<string, any> | null;
  wasReset?: boolean;
}

export interface FurnitureAssetsLoaded {
  type: 'furnitureAssetsLoaded';
  catalog: FurnitureAssetMessage[];
  sprites: Record<string, string[][]>;
}

export interface FurnitureAssetMessage {
  id: string;
  name: string;
  label: string;
  category: string;
  file: string;
  width: number;
  height: number;
  footprintW: number;
  footprintH: number;
  isDesk: boolean;
  canPlaceOnWalls: boolean;
  groupId?: string;
  canPlaceOnSurfaces?: boolean;
  backgroundTiles?: number;
  orientation?: string;
  state?: string;
  mirrorSide?: boolean;
  rotationScheme?: string;
  animationGroup?: string;
  frame?: number;
}

export interface CharacterSpritesLoaded {
  type: 'characterSpritesLoaded';
  characters: CharacterSpriteSet[];
}

export interface CharacterSpriteSet {
  down: string[][][];
  up: string[][][];
  right: string[][][];
}

export interface PetSpritesLoaded {
  type: 'petSpritesLoaded';
  pets: PetSpriteFrameSet[];
  petNames: string[];
}

export interface PetSpriteFrameSet {
  walkDown: string[][][];
  idleDown: string[][][];
  walkUp: string[][][];
  idleUp: string[][][];
  walkRight: string[][][];
}

export interface FloorTilesLoaded {
  type: 'floorTilesLoaded';
  sprites: string[][][];
}

export interface WallTilesLoaded {
  type: 'wallTilesLoaded';
  sets: string[][][][];
}

export interface CarpetTilesLoaded {
  type: 'carpetTilesLoaded';
  sets: string[][][][];
}

export interface OfficeAccess {
  type: 'officeAccess';
  readOnly: boolean;
}

export interface SettingsLoaded {
  type: 'settingsLoaded';
  soundEnabled: boolean;
  lastSeenVersion: string;
  extensionVersion: string;
  buildSha?: string;
  buildTime?: string;
  watchAllSessions: boolean;
  alwaysShowLabels: boolean;
  ghostHeadlessAgents: boolean;
  hooksEnabled: boolean;
  hooksInfoShown: boolean;
  externalAssetDirectories: string[];
  showAreas: boolean;
  bypassPermissions: boolean;
  showHostDirectories: boolean;
}

export interface BypassPermissionsUpdated {
  type: 'bypassPermissionsUpdated';
  enabled: boolean;
}

export interface HooksStatus {
  type: 'hooksStatus';
  providerId: string;
  installed: boolean;
}

export interface HooksConsentRequest {
  type: 'hooksConsentRequest';
  providerId: string;
  headline: string;
  disclosure: string;
}

export interface ExternalAssetDirectoriesUpdated {
  type: 'externalAssetDirectoriesUpdated';
  dirs: string[];
}

export interface AreaMappingsLoaded {
  type: 'areaMappingsLoaded';
  mappings: Record<string, string[]>;
}

export interface DirectoriesLoaded {
  type: 'directoriesLoaded';
  directories: Directory[];
}

export interface Directory {
  name: string;
  path: string;
  source: DirectorySource;
}

export type DirectorySource = 'user' | 'host';

export interface DirectorySaved {
  type: 'directorySaved';
  directory: Directory;
}

export interface DirectoryRejected {
  type: 'directoryRejected';
  path: string;
  reason: string;
}

export interface DirectorySuggestions {
  type: 'directorySuggestions';
  paths: string[];
}

export interface TerminalAvailability {
  type: 'terminalAvailability';
  available: boolean;
  reason?: string;
}

export interface TerminalSessionOpened {
  type: 'terminalSessionOpened';
  agentId: number;
}

export interface TerminalSessionClosed {
  type: 'terminalSessionClosed';
  agentId: number;
  exitCode?: number;
}

export interface AgentDiagnostics {
  type: 'agentDiagnostics';
  agents: Record<string, any>[];
}

export interface PastSessions {
  type: 'pastSessions';
  sessions: PastSessionEntry[];
  total: number;
  failed?: boolean;
}

export interface PastSessionEntry {
  sessionId: string;
  title?: string;
  lastPrompt?: string;
  cwd?: string;
  project?: string;
  folder?: string;
  lastActivity?: number;
  updatedAt: number;
  sizeBytes: number;
  transcriptBytes: number;
  sideBytes: number;
  historyBytes: number;
  archived: boolean;
  inClaudeApp?: boolean;
}

export interface PastSessionsTrashed {
  type: 'pastSessionsTrashed';
  total: number;
  ok: number;
  items: number;
  refused: Record<string, number>;
}

export interface WebviewReady {
  type: 'webviewReady';
}

export interface LaunchAgent {
  type: 'launchAgent';
  directoryPath?: string;
}

export interface FocusAgent {
  type: 'focusAgent';
  id: number;
}

export interface CloseAgent {
  type: 'closeAgent';
  id: number;
}

export interface SaveAgentSeats {
  type: 'saveAgentSeats';
  seats: Record<string, SeatAssignment>;
}

export interface SeatAssignment {
  palette: number;
  hueShift: number;
  seatId: string | null;
}

export interface SaveLayout {
  type: 'saveLayout';
  layout: Record<string, any>;
}

export interface SetSoundEnabled {
  type: 'setSoundEnabled';
  enabled: boolean;
}

export interface SetLastSeenVersion {
  type: 'setLastSeenVersion';
  version: string;
}

export interface SetAlwaysShowLabels {
  type: 'setAlwaysShowLabels';
  enabled: boolean;
}

export interface SetGhostHeadlessAgents {
  type: 'setGhostHeadlessAgents';
  enabled: boolean;
}

export interface SetHooksEnabled {
  type: 'setHooksEnabled';
  providerId: string;
  enabled: boolean;
}

export interface HooksConsentResponse {
  type: 'hooksConsentResponse';
  providerId: string;
  choice: HooksConsentChoice;
}

export type HooksConsentChoice = 'install' | 'notNow' | 'never';

export interface SetHooksInfoShown {
  type: 'setHooksInfoShown';
}

export interface SetWatchAllSessions {
  type: 'setWatchAllSessions';
  enabled: boolean;
}

export interface ExportLayout {
  type: 'exportLayout';
}

export interface ImportLayout {
  type: 'importLayout';
}

export interface OpenSessionsFolder {
  type: 'openSessionsFolder';
}

export interface AddExternalAssetDirectory {
  type: 'addExternalAssetDirectory';
  path?: string;
}

export interface RemoveExternalAssetDirectory {
  type: 'removeExternalAssetDirectory';
  path: string;
}

export interface SaveAreaMappings {
  type: 'saveAreaMappings';
  mappings: Record<string, string[]>;
}

export interface SetShowAreas {
  type: 'setShowAreas';
  enabled: boolean;
}

export interface SetBypassPermissions {
  type: 'setBypassPermissions';
  enabled: boolean;
}

export interface SetShowHostDirectories {
  type: 'setShowHostDirectories';
  enabled: boolean;
}

export interface SaveDirectory {
  type: 'saveDirectory';
  name: string;
  path: string;
  previousPath?: string;
}

export interface RemoveDirectory {
  type: 'removeDirectory';
  path: string;
}

export interface RequestDirectorySuggestions {
  type: 'requestDirectorySuggestions';
}

export interface RequestDiagnostics {
  type: 'requestDiagnostics';
}

export interface ArchiveSession {
  type: 'archiveSession';
  id: number;
  folder?: string;
  stop?: AnonymousSchema_446[];
}

export interface AnonymousSchema_446 {
  pid: number;
  start: string;
}

export interface RestoreSession {
  type: 'restoreSession';
  sessionId: string;
}

export interface InspectSession {
  type: 'inspectSession';
  id: number;
}

export interface StopSessionProcess {
  type: 'stopSessionProcess';
  id: number;
  pid: number;
  start: string;
}

export interface InspectFootprint {
  type: 'inspectFootprint';
  id: number;
}

export interface RevealFootprintPath {
  type: 'revealFootprintPath';
  id: number;
  path: string;
}

export interface DeleteArchived {
  type: 'deleteArchived';
  sessionIds: string[];
}

export interface SetClaudeQuotaReader {
  type: 'setClaudeQuotaReader';
  enabled: boolean;
}

export interface DecidePermission {
  type: 'decidePermission';
  requestId: string;
  decision: PermissionDecision;
}

export type PermissionDecision = 'allow' | 'deny' | 'ask';

export interface SetAssistSettings {
  type: 'setAssistSettings';
  approveFromPage?: boolean;
  notifyMac?: boolean;
}

export interface PageVisibility {
  type: 'pageVisibility';
  visible: boolean;
}

export interface RequestMachineRam {
  type: 'requestMachineRam';
}

export interface RequestTokenUsage {
  type: 'requestTokenUsage';
  id: number;
}

export interface RequestPastSessions {
  type: 'requestPastSessions';
}

export interface TrashPastSessions {
  type: 'trashPastSessions';
  sessionIds: string[];
}
